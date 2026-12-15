import React, { useEffect, useState } from 'react';
import { Cpu, CheckCircle2, AlertCircle, Send, ShieldCheck } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import { useZkWorker } from '../hooks/useZkWorker';
import {
  getLocalCredentialSecretsMap,
  generateRandomFieldSalt,
  sha256StringToField,
} from '../utils/clientCrypto';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';

export default function GenerateProofPage() {
  const { status, stage, error: workerError, generateProof, verifyProofLocally } = useZkWorker();
  const [docs, setDocs] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState('');
  const [circuitType, setCircuitType] = useState('age_verification');

  // Public threshold parameters
  const [minAge, setMinAge] = useState('18');
  const [orgNonce, setOrgNonce] = useState('424242');
  const [requiredTier, setRequiredTier] = useState('2');
  const [minCreditScore, setMinCreditScore] = useState('700');
  const [minAnnualIncome, setMinAnnualIncome] = useState('75000');
  const [maxDebtRatio, setMaxDebtRatio] = useState('35');

  // Private inputs (stay in browser Web Worker ONLY)
  const [dateOfBirth, setDateOfBirth] = useState('1995-05-15');
  const [fullName, setFullName] = useState('Alice Citizen');
  const [identifierNumber, setIdentifierNumber] = useState('PASS-2026-8811');
  const [accreditationTier, setAccreditationTier] = useState('3');
  const [expiryDate, setExpiryDate] = useState('2028-12-31');
  const [creditScore, setCreditScore] = useState('760');
  const [annualIncome, setAnnualIncome] = useState('120000');
  const [debtRatio, setDebtRatio] = useState('22');

  const [proofResult, setProofResult] = useState(null);
  const [localVerifyResult, setLocalVerifyResult] = useState(null);
  const [backendVerifyResult, setBackendVerifyResult] = useState(null);
  const [apiError, setApiError] = useState('');

  useEffect(() => {
    api.get('/vault').then(({ data }) => {
      const list = data.documents || [];
      setDocs(list);
      if (list.length > 0) {
        setSelectedDocId(list[0].id);
        setCircuitType(list[0].circuitType);
      }
    }).catch(() => {});
  }, []);

  const selectedDoc = docs.find((d) => d.id === selectedDocId) || null;

  const handleSelectDoc = (id) => {
    setSelectedDocId(id);
    const found = docs.find((d) => d.id === id);
    if (found) setCircuitType(found.circuitType);
    setProofResult(null);
    setBackendVerifyResult(null);
  };

  const handleGenerate = async (e) => {
    e.preventDefault();
    setApiError('');
    setProofResult(null);
    setLocalVerifyResult(null);
    setBackendVerifyResult(null);

    try {
      const secretsMap = getLocalCredentialSecretsMap();
      const saved = selectedDoc?.credentialCommitment
        ? secretsMap[selectedDoc.credentialCommitment]
        : null;

      let witnessInput;
      let commitment = selectedDoc?.credentialCommitment;

      const now = new Date();
      const currentYear = now.getFullYear();
      const currentMonth = now.getMonth() + 1;
      const currentDay = now.getDate();
      const currentDateNum = currentYear * 10000 + currentMonth * 100 + currentDay;

      if (circuitType === 'age_verification') {
        const y = saved?.birthYear ?? Number(dateOfBirth.split('-')[0]);
        const m = saved?.birthMonth ?? Number(dateOfBirth.split('-')[1]);
        const d = saved?.birthDay ?? Number(dateOfBirth.split('-')[2]);
        const salt = saved?.salt || generateRandomFieldSalt();
        const secret = saved?.secret || generateRandomFieldSalt();
        const birthDateNum = y * 10000 + m * 100 + d;

        if (!commitment) {
          const { data } = await api.post('/proofs/commitment', {
            inputs: [birthDateNum, salt, secret],
          });
          commitment = data.commitment;
        }

        witnessInput = {
          birthYear: y,
          birthMonth: m,
          birthDay: d,
          identitySalt: salt,
          credentialSecret: secret,
          currentYear,
          currentMonth,
          currentDay,
          minAge: Number(minAge),
          credentialCommitment: commitment,
        };
      } else if (circuitType === 'identity_verification') {
        const idHash = saved?.identityNumberHash || (await sha256StringToField(identifierNumber));
        const nameHash = saved?.fullNameHash || (await sha256StringToField(fullName));
        const docHashField =
          saved?.documentHashField || (await sha256StringToField(selectedDoc?.sha256Hash || 'doc'));
        const salt = saved?.salt || generateRandomFieldSalt();
        const secret = saved?.secret || generateRandomFieldSalt();

        if (!commitment) {
          const { data } = await api.post('/proofs/commitment', {
            inputs: [idHash, nameHash, docHashField, salt],
          });
          commitment = data.commitment;
        }

        witnessInput = {
          identityNumberHash: idHash,
          fullNameHash: nameHash,
          documentHashField: docHashField,
          identitySalt: salt,
          credentialSecret: secret,
          expectedOrgNonce: orgNonce,
          credentialCommitment: commitment,
        };
      } else if (circuitType === 'accreditation_verification') {
        const tier = saved?.accreditationTier ?? Number(accreditationTier);
        const licenseHash = saved?.licenseNumberHash || (await sha256StringToField(identifierNumber));
        const [ey, em, ed] = expiryDate.split('-').map(Number);
        const expNum = saved?.expiryDateNum ?? ey * 10000 + em * 100 + ed;
        const salt = saved?.salt || generateRandomFieldSalt();

        if (!commitment) {
          const { data } = await api.post('/proofs/commitment', {
            inputs: [tier, licenseHash, expNum, salt],
          });
          commitment = data.commitment;
        }

        witnessInput = {
          accreditationTier: tier,
          licenseNumberHash: licenseHash,
          expiryDateNum: expNum,
          accreditationSalt: salt,
          requiredTier: Number(requiredTier),
          currentDateNum,
          credentialCommitment: commitment,
        };
      } else {
        const score = saved?.creditScore ?? Number(creditScore);
        const income = saved?.annualIncome ?? Number(annualIncome);
        const dti = saved?.debtRatio ?? Number(debtRatio);
        const salt = saved?.salt || generateRandomFieldSalt();

        if (!commitment) {
          const { data } = await api.post('/proofs/commitment', {
            inputs: [score, income, dti, salt],
          });
          commitment = data.commitment;
        }

        witnessInput = {
          creditScore: score,
          annualIncome: income,
          debtRatio: dti,
          eligibilitySalt: salt,
          minCreditScore: Number(minCreditScore),
          minAnnualIncome: Number(minAnnualIncome),
          maxDebtRatio: Number(maxDebtRatio),
          credentialCommitment: commitment,
        };
      }

      // Run snarkjs.groth16.fullProve inside non-blocking browser Web Worker
      const res = await generateProof(circuitType, witnessInput);
      setProofResult(res);

      // Verify locally inside Web Worker first
      const localOk = await verifyProofLocally(circuitType, res.proof, res.publicSignals);
      setLocalVerifyResult(localOk);

      // Log non-PII generation telemetry to audit ledger
      await api.post('/proofs/generate', {
        circuitType,
        credentialCommitment: commitment,
        nullifierHash: res.publicSignals[0],
        generationMode: 'browser_web_worker',
      });
    } catch (err) {
      setApiError(extractApiError(err, 'Failed to generate ZK proof'));
    }
  };

  const handleSubmitToBackend = async () => {
    if (!proofResult) return;
    setApiError('');
    setBackendVerifyResult(null);
    try {
      const { data } = await api.post('/proofs/verify', {
        circuitType,
        proof: proofResult.proof,
        publicSignals: proofResult.publicSignals,
        generationMode: 'browser_web_worker',
      });
      setBackendVerifyResult(data);
    } catch (err) {
      const resp = err?.response?.data;
      if (resp && resp.verified === false) {
        setBackendVerifyResult(resp);
      } else {
        setApiError(extractApiError(err, 'Backend verification request failed'));
      }
    }
  };

  return (
    <div>
      <PageHeader
        title="Generate Zero-Knowledge Proof"
        description="Proofs are computed inside an isolated browser Web Worker using WebAssembly. Raw PII never leaves your device."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card-enterprise p-6 lg:col-span-6">
          <form onSubmit={handleGenerate} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Bound Vault Document (Recommended)
              </label>
              <select
                value={selectedDocId}
                onChange={(e) => handleSelectDoc(e.target.value)}
                className="input-field"
              >
                <option value="">-- Standalone Proof (Unregistered Commitment) --</option>
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.circuitType}) · [{d.status}]
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Circom Verification Circuit
              </label>
              <select
                value={circuitType}
                onChange={(e) => setCircuitType(e.target.value)}
                className="input-field"
                disabled={Boolean(selectedDoc)}
              >
                <option value="age_verification">Age Threshold (age &gt;= minAge)</option>
                <option value="identity_verification">Identity Commitment Assertion</option>
                <option value="accreditation_verification">Accreditation Tier & Expiry</option>
                <option value="eligibility_verification">Numeric Credit & Income Eligibility</option>
              </select>
            </div>

            {circuitType === 'age_verification' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Public Threshold (Min Age)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="120"
                    value={minAge}
                    onChange={(e) => setMinAge(e.target.value)}
                    className="input-field"
                  />
                </div>
                {!selectedDoc && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Private Date of Birth
                    </label>
                    <input
                      type="date"
                      value={dateOfBirth}
                      onChange={(e) => setDateOfBirth(e.target.value)}
                      className="input-field"
                    />
                  </div>
                )}
              </div>
            )}

            {circuitType === 'identity_verification' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Verifier Organization Nonce
                  </label>
                  <input
                    type="text"
                    value={orgNonce}
                    onChange={(e) => setOrgNonce(e.target.value)}
                    className="input-field"
                  />
                </div>
                {!selectedDoc && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Private Identifier
                    </label>
                    <input
                      type="text"
                      value={identifierNumber}
                      onChange={(e) => setIdentifierNumber(e.target.value)}
                      className="input-field"
                    />
                  </div>
                )}
              </div>
            )}

            {circuitType === 'accreditation_verification' && (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Required Tier (Public)
                  </label>
                  <input
                    type="number"
                    min="1"
                    value={requiredTier}
                    onChange={(e) => setRequiredTier(e.target.value)}
                    className="input-field"
                  />
                </div>
                {!selectedDoc && (
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                      Private License Tier
                    </label>
                    <input
                      type="number"
                      min="1"
                      value={accreditationTier}
                      onChange={(e) => setAccreditationTier(e.target.value)}
                      className="input-field"
                    />
                  </div>
                )}
              </div>
            )}

            {circuitType === 'eligibility_verification' && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Min Score
                  </label>
                  <input
                    type="number"
                    value={minCreditScore}
                    onChange={(e) => setMinCreditScore(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Min Income
                  </label>
                  <input
                    type="number"
                    value={minAnnualIncome}
                    onChange={(e) => setMinAnnualIncome(e.target.value)}
                    className="input-field"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Max DTI (%)
                  </label>
                  <input
                    type="number"
                    value={maxDebtRatio}
                    onChange={(e) => setMaxDebtRatio(e.target.value)}
                    className="input-field"
                  />
                </div>
              </div>
            )}

            {(apiError || workerError) && (
              <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{apiError || workerError}</span>
              </div>
            )}

            {stage && (
              <div className="rounded-xl bg-blue-50 px-4 py-2.5 text-xs font-medium text-blue-700">
                Web Worker Status: {stage}
              </div>
            )}

            <button type="submit" disabled={status === 'working'} className="btn-primary w-full py-3">
              <Cpu className="h-4 w-4" />
              {status === 'working' ? 'Proving in Web Worker...' : 'Generate Groth16 Proof (Web Worker)'}
            </button>
          </form>
        </div>

        <div className="card-enterprise p-6 lg:col-span-6">
          <h3 className="text-base font-bold text-slate-900">Cryptographic Proof Output</h3>
          {!proofResult ? (
            <p className="mt-4 text-sm text-slate-500">
              Generate a proof on the left to inspect the Groth16 pairing proof, public signals, and
              submit for backend verification & revocation registry check.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Worker Proof Generated ({proofResult.elapsedMs} ms)
                </span>
                {localVerifyResult !== null && (
                  <StatusBadge status={localVerifyResult ? 'Verified' : 'Rejected'} />
                )}
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Public Signals (No PII)
                </p>
                <pre className="max-h-32 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-emerald-300">
                  {JSON.stringify(proofResult.publicSignals, null, 2)}
                </pre>
              </div>

              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Groth16 Proof Object
                </p>
                <pre className="max-h-40 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-blue-200">
                  {JSON.stringify(proofResult.proof, null, 2)}
                </pre>
              </div>

              <button onClick={handleSubmitToBackend} className="btn-primary w-full">
                <Send className="h-4 w-4" /> Submit Proof to Backend Verification API
              </button>

              {backendVerifyResult && (
                <div
                  className={`rounded-xl border p-4 text-sm ${
                    backendVerifyResult.verified
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                      : 'border-rose-200 bg-rose-50 text-rose-900'
                  }`}
                >
                  <div className="flex items-center gap-2 font-bold">
                    <ShieldCheck className="h-4 w-4" />
                    <span>
                      {backendVerifyResult.verified
                        ? 'Backend Verification Passed'
                        : 'Backend Verification Rejected'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs">{backendVerifyResult.reason}</p>
                  <p className="mt-1 font-mono text-xs">
                    Revocation Registry: {backendVerifyResult.revocationStatus}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
