import React, { useEffect, useState, useCallback } from 'react';
import { ShieldCheck, ShieldAlert, GitCommitHorizontal, Search } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import PageHeader from '../components/PageHeader';
import LoadingSpinner from '../components/LoadingSpinner';

export default function AuditLedgerPage() {
  const [logs, setLogs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [integrityReport, setIntegrityReport] = useState(null);
  const [inclusionProof, setInclusionProof] = useState(null);
  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  const loadLogs = useCallback(async () => {
    try {
      const { data } = await api.get('/audit');
      setLogs(data.logs || []);
      setSummary(data.merkleSummary || null);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load audit ledger'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleVerifyIntegrity = async () => {
    setVerifying(true);
    setError('');
    try {
      const { data } = await api.get('/audit/verify-integrity');
      setIntegrityReport(data);
    } catch (err) {
      setError(extractApiError(err, 'Integrity check failed'));
    } finally {
      setVerifying(false);
    }
  };

  const handleInspectProof = async (auditId) => {
    try {
      const { data } = await api.get(`/audit/${auditId}/proof`);
      setInclusionProof(data);
    } catch (err) {
      setError(extractApiError(err, 'Failed to compute Merkle inclusion proof'));
    }
  };

  if (loading) return <LoadingSpinner label="Loading SHA-256 Merkle audit ledger..." />;

  return (
    <div>
      <PageHeader
        title="Immutable Merkle Tree Audit Ledger"
        description="Every vault action is SHA-256 hash-chained and anchored in a verifiable Merkle Tree without raw PII."
        actions={
          <button onClick={handleVerifyIntegrity} disabled={verifying} className="btn-primary">
            <ShieldCheck className="h-4 w-4" />
            {verifying ? 'Recomputing Hashes & Merkle Root...' : 'Verify Full Ledger Integrity'}
          </button>
        }
      />

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {summary && (
        <div className="mb-6 grid gap-4 sm:grid-cols-3">
          <div className="card-enterprise p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Audit Leaves</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{summary.totalRecords}</p>
          </div>
          <div className="card-enterprise p-4 sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Current SHA-256 Merkle Root</p>
            <p className="mt-1 break-all font-mono text-xs font-semibold text-blue-700">
              {summary.currentMerkleRoot}
            </p>
          </div>
        </div>
      )}

      {integrityReport && (
        <div
          className={`mb-6 rounded-2xl border p-4 ${
            integrityReport.intact
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-rose-200 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex items-center gap-2.5 font-bold">
            {integrityReport.intact ? (
              <ShieldCheck className="h-5 w-5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-rose-600" />
            )}
            <span>
              {integrityReport.intact
                ? `Ledger Integrity Verified (${integrityReport.totalRecordsChecked} records intact)`
                : `TAMPERING DETECTED (${integrityReport.tamperedCount} compromised records)`}
            </span>
          </div>
          <p className="mt-1 font-mono text-xs">
            Computed Root: {integrityReport.computedMerkleRoot}
          </p>
        </div>
      )}

      <div className="card-enterprise overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3.5">Seq</th>
                <th className="px-5 py-3.5">Event Type</th>
                <th className="px-5 py-3.5">Action</th>
                <th className="px-5 py-3.5">Actor Role</th>
                <th className="px-5 py-3.5">Record SHA-256</th>
                <th className="px-5 py-3.5">Timestamp</th>
                <th className="px-5 py-3.5 text-right">Merkle Proof</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3.5 font-mono text-xs font-bold text-slate-700">#{log.sequence}</td>
                  <td className="px-5 py-3.5 text-xs font-semibold text-blue-700">{log.eventType}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-800">{log.action}</td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">{log.actorRole}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                    {log.recordHash.slice(0, 16)}...
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {new Date(log.timestamp).toLocaleString()}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      onClick={() => handleInspectProof(log.id)}
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                    >
                      <Search className="h-3.5 w-3.5" /> Inclusion Proof
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {inclusionProof && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card-enterprise w-full max-w-2xl p-6">
            <div className="flex items-center gap-2">
              <GitCommitHorizontal className="h-5 w-5 text-blue-600" />
              <h3 className="text-lg font-bold text-slate-900">
                Merkle Inclusion Proof (Sequence #{inclusionProof.sequence})
              </h3>
            </div>
            <p className="mt-1 text-xs text-emerald-700 font-semibold">
              Path Verified Against Root: {inclusionProof.verified ? 'TRUE' : 'FALSE'} (Leaf{' '}
              {inclusionProof.leafIndex + 1} of {inclusionProof.totalLeaves})
            </p>
            <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-emerald-300">
              {JSON.stringify(inclusionProof, null, 2)}
            </pre>
            <div className="mt-5 flex justify-end">
              <button onClick={() => setInclusionProof(null)} className="btn-secondary">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
