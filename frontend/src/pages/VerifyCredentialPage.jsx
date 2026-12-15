import React, { useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';

export default function VerifyCredentialPage() {
  const [circuitType, setCircuitType] = useState('age_verification');
  const [proofJson, setProofJson] = useState('');
  const [signalsJson, setSignalsJson] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleVerify = async (e) => {
    e.preventDefault();
    setError('');
    setResult(null);
    setSubmitting(true);
    try {
      const proof = JSON.parse(proofJson);
      const publicSignals = JSON.parse(signalsJson);
      const { data } = await api.post('/proofs/verify', {
        circuitType,
        proof,
        publicSignals,
      });
      setResult(data);
    } catch (err) {
      if (err instanceof SyntaxError) {
        setError('Invalid JSON format in Proof or Public Signals field');
      } else if (err?.response?.data && err.response.data.verified === false) {
        setResult(err.response.data);
      } else {
        setError(extractApiError(err, 'Verification failed'));
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Verify Zero-Knowledge Credential"
        description="Independently validate Groth16 proofs, public signals, and live revocation status without decrypting PII."
      />

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="card-enterprise p-6 lg:col-span-7">
          <form onSubmit={handleVerify} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Circuit Type
              </label>
              <select
                value={circuitType}
                onChange={(e) => setCircuitType(e.target.value)}
                className="input-field"
              >
                <option value="age_verification">age_verification</option>
                <option value="identity_verification">identity_verification</option>
                <option value="accreditation_verification">accreditation_verification</option>
                <option value="eligibility_verification">eligibility_verification</option>
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Public Signals JSON Array
              </label>
              <textarea
                rows={4}
                required
                value={signalsJson}
                onChange={(e) => setSignalsJson(e.target.value)}
                className="input-field font-mono text-xs"
                placeholder='["...", "1", "2026", "12", "15", "18", "..."]'
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Groth16 Proof JSON
              </label>
              <textarea
                rows={7}
                required
                value={proofJson}
                onChange={(e) => setProofJson(e.target.value)}
                className="input-field font-mono text-xs"
                placeholder='{ "pi_a": [...], "pi_b": [...], "pi_c": [...], "protocol": "groth16", "curve": "bn128" }'
              />
            </div>

            {error && (
              <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {error}
              </div>
            )}

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              <CheckCircle2 className="h-4 w-4" />
              {submitting ? 'Verifying Pairing & Revocation...' : 'Verify Proof & Check Revocation'}
            </button>
          </form>
        </div>

        <div className="card-enterprise p-6 lg:col-span-5">
          <h3 className="text-base font-bold text-slate-900">Verification Verdict</h3>
          {!result ? (
            <p className="mt-4 text-sm text-slate-500">
              Submit a Groth16 proof and public signals payload to verify pairing correctness and
              revocation status.
            </p>
          ) : (
            <div className="mt-4 space-y-4">
              <div
                className={`flex items-center gap-3 rounded-2xl border p-4 ${
                  result.verified
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                    : 'border-rose-200 bg-rose-50 text-rose-900'
                }`}
              >
                {result.verified ? (
                  <ShieldCheck className="h-6 w-6 shrink-0 text-emerald-600" />
                ) : (
                  <ShieldAlert className="h-6 w-6 shrink-0 text-rose-600" />
                )}
                <div>
                  <p className="font-bold">
                    {result.verified ? 'Cryptographic Proof Accepted' : 'Verification Rejected'}
                  </p>
                  <p className="text-xs">{result.reason}</p>
                </div>
              </div>

              <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Revocation Status</span>
                  <StatusBadge status={result.revocationStatus} />
                </div>
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-500">Verification Latency</span>
                  <span className="font-mono text-slate-900">{result.verificationLatencyMs} ms</span>
                </div>
                {result.parsedClaims && (
                  <div className="pt-2">
                    <span className="font-semibold text-slate-500">Parsed Public Claims:</span>
                    <pre className="mt-1 overflow-auto rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-blue-200">
                      {JSON.stringify(result.parsedClaims, null, 2)}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
