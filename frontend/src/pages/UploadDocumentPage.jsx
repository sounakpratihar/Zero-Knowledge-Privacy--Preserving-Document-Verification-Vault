import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { UploadCloud, Shield, CheckCircle2, AlertCircle } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import {
  sha256File,
  sha256StringToField,
  generateRandomFieldSalt,
  saveLocalCredentialSecrets,
} from '../utils/clientCrypto';
import PageHeader from '../components/PageHeader';

const ALLOWED_TYPES = ['application/pdf', 'image/png', 'image/jpeg'];
const MAX_BYTES = 5 * 1024 * 1024;

export default function UploadDocumentPage() {
  const navigate = useNavigate();
  const [file, setFile] = useState(null);
  const [fileHash, setFileHash] = useState('');
  const [form, setForm] = useState({
    title: '',
    documentCategory: 'age_credential',
    circuitType: 'age_verification',
    fullName: '',
    dateOfBirth: '1995-05-15',
    identifierNumber: '',
    accreditationTier: '3',
    expiryDate: '2028-12-31',
    creditScore: '760',
    annualIncome: '120000',
    debtRatio: '22',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const handleFileChange = async (e) => {
    setError('');
    const selected = e.target.files?.[0];
    if (!selected) return;

    if (!ALLOWED_TYPES.includes(selected.type)) {
      setError('Only PDF, PNG, and JPG/JPEG files are permitted.');
      return;
    }
    if (selected.size > MAX_BYTES) {
      setError('File size exceeds the 5 MB vault limit.');
      return;
    }

    setFile(selected);
    const digest = await sha256File(selected);
    setFileHash(digest);
  };

  const handleCircuitChange = (circuitType) => {
    const categoryMap = {
      age_verification: 'age_credential',
      identity_verification: 'identity',
      accreditation_verification: 'accreditation',
      eligibility_verification: 'financial_eligibility',
    };
    setForm((prev) => ({
      ...prev,
      circuitType,
      documentCategory: categoryMap[circuitType],
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!file) {
      setError('Please select a document file (PDF, PNG, or JPG).');
      return;
    }

    setError('');
    setSubmitting(true);
    try {
      const salt = generateRandomFieldSalt();
      const secret = generateRandomFieldSalt();
      let commitmentInputs = [];
      let localBundle = { circuitType: form.circuitType, salt, secret };

      if (form.circuitType === 'age_verification') {
        const [y, m, d] = form.dateOfBirth.split('-').map(Number);
        const birthDateNum = y * 10000 + m * 100 + d;
        commitmentInputs = [birthDateNum, salt, secret];
        localBundle = { ...localBundle, birthYear: y, birthMonth: m, birthDay: d };
      } else if (form.circuitType === 'identity_verification') {
        const identityNumberHash = await sha256StringToField(form.identifierNumber || 'ID-0001');
        const fullNameHash = await sha256StringToField(form.fullName || 'Holder');
        const documentHashField = await sha256StringToField(fileHash);
        commitmentInputs = [identityNumberHash, fullNameHash, documentHashField, salt];
        localBundle = { ...localBundle, identityNumberHash, fullNameHash, documentHashField };
      } else if (form.circuitType === 'accreditation_verification') {
        const [ey, em, ed] = form.expiryDate.split('-').map(Number);
        const expiryDateNum = ey * 10000 + em * 100 + ed;
        const licenseNumberHash = await sha256StringToField(form.identifierNumber || 'LIC-9001');
        const tier = Number(form.accreditationTier || 1);
        commitmentInputs = [tier, licenseNumberHash, expiryDateNum, salt];
        localBundle = { ...localBundle, accreditationTier: tier, licenseNumberHash, expiryDateNum };
      } else {
        const creditScore = Number(form.creditScore || 700);
        const annualIncome = Number(form.annualIncome || 80000);
        const debtRatio = Number(form.debtRatio || 25);
        commitmentInputs = [creditScore, annualIncome, debtRatio, salt];
        localBundle = { ...localBundle, creditScore, annualIncome, debtRatio };
      }

      // Compute BN128 Poseidon commitment matching our Circom circuits
      const commitRes = await api.post('/proofs/commitment', { inputs: commitmentInputs });
      const credentialCommitment = commitRes.data.commitment;

      // Save private witness bundle locally on device so user doesn't need to re-send raw inputs for ZK proofs
      saveLocalCredentialSecrets(credentialCommitment, localBundle);

      const fd = new FormData();
      fd.append('document', file);
      fd.append('title', form.title);
      fd.append('documentCategory', form.documentCategory);
      fd.append('circuitType', form.circuitType);
      fd.append('credentialCommitment', credentialCommitment);
      fd.append('expiresAt', new Date(`${form.expiryDate}T23:59:59Z`).toISOString());
      if (form.fullName) fd.append('fullName', form.fullName);
      if (form.dateOfBirth) fd.append('dateOfBirth', form.dateOfBirth);
      if (form.identifierNumber) fd.append('identifierNumber', form.identifierNumber);

      await api.post('/vault/upload', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      navigate('/vault');
    } catch (err) {
      setError(extractApiError(err, 'Failed to upload encrypted document'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Upload Document to Vault"
        description="Files are hashed locally with SHA-256, bound to a Poseidon commitment, and encrypted via MongoDB CSFLE."
      />

      <div className="mx-auto max-w-3xl">
        <div className="card-enterprise p-6 sm:p-8">
          {error && (
            <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Document Title
                </label>
                <input
                  type="text"
                  required
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className="input-field"
                  placeholder="e.g., National Passport / CPA License"
                />
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Zero-Knowledge Circuit Type
                </label>
                <select
                  value={form.circuitType}
                  onChange={(e) => handleCircuitChange(e.target.value)}
                  className="input-field"
                >
                  <option value="age_verification">Age Threshold Verification</option>
                  <option value="identity_verification">Identity Assertion</option>
                  <option value="accreditation_verification">Accreditation Verification</option>
                  <option value="eligibility_verification">Numeric Credit Eligibility</option>
                </select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Legal Full Name (CSFLE Encrypted)
                </label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="input-field"
                  placeholder="Alice Citizen"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Document / License ID (CSFLE Encrypted)
                </label>
                <input
                  type="text"
                  value={form.identifierNumber}
                  onChange={(e) => setForm({ ...form, identifierNumber: e.target.value })}
                  className="input-field"
                  placeholder="PASS-8811-2026"
                />
              </div>
            </div>

            {form.circuitType === 'age_verification' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Date of Birth (Private Witness + CSFLE)
                  </label>
                  <input
                    type="date"
                    required
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Credential Expiration Date
                  </label>
                  <input
                    type="date"
                    required
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
            )}

            {form.circuitType === 'accreditation_verification' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Accreditation Tier (1–5)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    required
                    value={form.accreditationTier}
                    onChange={(e) => setForm({ ...form, accreditationTier: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    License Expiration Date
                  </label>
                  <input
                    type="date"
                    required
                    value={form.expiryDate}
                    onChange={(e) => setForm({ ...form, expiryDate: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
            )}

            {form.circuitType === 'eligibility_verification' && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Credit Score
                  </label>
                  <input
                    type="number"
                    min="300"
                    max="850"
                    required
                    value={form.creditScore}
                    onChange={(e) => setForm({ ...form, creditScore: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Annual Income ($)
                  </label>
                  <input
                    type="number"
                    min="0"
                    required
                    value={form.annualIncome}
                    onChange={(e) => setForm({ ...form, annualIncome: e.target.value })}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Debt Ratio (%)
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    required
                    value={form.debtRatio}
                    onChange={(e) => setForm({ ...form, debtRatio: e.target.value })}
                    className="input-field"
                  />
                </div>
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Document File (PDF, PNG, JPG · max 5 MB)
              </label>
              <label className="flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50/70 px-6 py-8 text-center hover:border-blue-400 hover:bg-blue-50/30 transition-colors">
                <UploadCloud className="h-8 w-8 text-blue-600" />
                <p className="mt-2 text-sm font-semibold text-slate-700">
                  {file ? file.name : 'Click to select PDF, PNG, or JPG document'}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Magic bytes and SHA-256 hash are verified before encryption
                </p>
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </label>
              {fileHash && (
                <div className="mt-2.5 flex items-center gap-2 rounded-xl bg-emerald-50 px-3.5 py-2 text-xs text-emerald-800">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="truncate font-mono">SHA-256: {fileHash}</span>
                </div>
              )}
            </div>

            <div className="flex items-start gap-2.5 rounded-xl bg-slate-100 px-4 py-3 text-xs text-slate-600">
              <Shield className="mt-0.5 h-4 w-4 shrink-0 text-blue-600" />
              <span>
                Private witness values are saved in your browser keystore for local Web Worker ZK proof
                generation, and encrypted with MongoDB CSFLE before database persistence.
              </span>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              {submitting ? 'Encrypting & Uploading to Vault...' : 'Encrypt & Upload Document'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
