import React, { useEffect, useState } from 'react';
import { Eye } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function VerificationHistoryPage() {
  const [history, setHistory] = useState([]);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/proofs/history')
      .then(({ data }) => setHistory(data.history || []))
      .catch((err) => setError(extractApiError(err, 'Failed to load proof history')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner label="Loading verification history..." />;

  return (
    <div>
      <PageHeader
        title="Proof Verification History"
        description="Complete cryptographic audit log of submitted Groth16 proofs and revocation checks."
      />

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="card-enterprise overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Circuit</th>
                <th className="px-5 py-3.5">Commitment</th>
                <th className="px-5 py-3.5">Mode</th>
                <th className="px-5 py-3.5">Revocation Check</th>
                <th className="px-5 py-3.5">Outcome</th>
                <th className="px-5 py-3.5">Latency</th>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5 text-right">Inspect</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-slate-500">
                    No proof verification records yet.
                  </td>
                </tr>
              ) : (
                history.map((item) => (
                  <tr key={item.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">
                      {item.circuitType}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                      {item.credentialCommitment.slice(0, 14)}...
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">{item.generationMode}</td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={item.revocationStatusChecked} />
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={item.verified ? 'Verified' : 'Rejected'} />
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                      {item.verificationLatencyMs} ms
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-500">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        onClick={() => setSelected(item)}
                        className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                      >
                        <Eye className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card-enterprise w-full max-w-2xl p-6">
            <h3 className="text-lg font-bold text-slate-900">Proof Verification Record</h3>
            <p className="mt-1 text-xs text-slate-500">
              ID: <span className="font-mono">{selected.id}</span> ·{' '}
              {selected.rejectionReason || 'Proof cryptographically accepted'}
            </p>
            <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-blue-200">
              {JSON.stringify(
                {
                  circuitType: selected.circuitType,
                  verified: selected.verified,
                  revocationStatusChecked: selected.revocationStatusChecked,
                  parsedClaims: selected.parsedClaims,
                  publicSignals: selected.publicSignals,
                },
                null,
                2
              )}
            </pre>
            <div className="mt-5 flex justify-end">
              <button onClick={() => setSelected(null)} className="btn-secondary">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
