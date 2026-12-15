import React, { useEffect, useState, useCallback } from 'react';
import { Ban, RefreshCw } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function CredentialRevocationPage() {
  const { user } = useAuth();
  const [credentials, setCredentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revokeTarget, setRevokeTarget] = useState(null);
  const [reason, setReason] = useState('');

  const loadCredentials = useCallback(async () => {
    try {
      const { data } = await api.get('/revocations');
      setCredentials(data.credentials || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load revocation registry'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCredentials();
  }, [loadCredentials]);

  const handleSweepExpired = async () => {
    try {
      await api.post('/revocations/sweep-expired');
      await loadCredentials();
    } catch (err) {
      setError(extractApiError(err, 'Failed to sweep expired credentials'));
    }
  };

  const handleConfirmRevoke = async (e) => {
    e.preventDefault();
    if (!revokeTarget) return;
    try {
      await api.post(`/revocations/${revokeTarget.id}/revoke`, { reason });
      setRevokeTarget(null);
      setReason('');
      await loadCredentials();
    } catch (err) {
      setError(extractApiError(err, 'Failed to revoke credential'));
    }
  };

  if (loading) return <LoadingSpinner label="Loading credential revocation registry..." />;

  return (
    <div>
      <PageHeader
        title="Credential Revocation Registry"
        description="Dynamically track expiration and revoke compromised credentials. Revoked commitments immediately fail ZK verification."
        actions={
          user?.role === 'Admin' && (
            <button onClick={handleSweepExpired} className="btn-secondary">
              <RefreshCw className="h-4 w-4" /> Sweep Expired Credentials
            </button>
          )
        }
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
                <th className="px-5 py-3.5">Credential Commitment</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">Expires</th>
                <th className="px-5 py-3.5">History Events</th>
                <th className="px-5 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {credentials.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-slate-500">
                    No registered credentials yet. Verify a pending vault document to register its commitment.
                  </td>
                </tr>
              ) : (
                credentials.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50/60">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-800">
                      {c.circuitType}
                    </td>
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                      {c.credentialCommitment.slice(0, 18)}...
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {new Date(c.expiresAt).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {c.history?.map((h) => h.action).join(' → ')}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      {c.status === 'active' && (
                        <button
                          onClick={() => setRevokeTarget(c)}
                          className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                        >
                          <Ban className="h-3.5 w-3.5" /> Revoke
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {revokeTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleConfirmRevoke} className="card-enterprise w-full max-w-md p-6">
            <h3 className="text-lg font-bold text-slate-900">Revoke Credential Commitment</h3>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {revokeTarget.credentialCommitment.slice(0, 28)}...
            </p>
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Revocation Reason
              </label>
              <input
                type="text"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                className="input-field"
                placeholder="e.g., Document reported lost or superseded"
              />
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setRevokeTarget(null)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary bg-rose-600">
                Confirm Revocation
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
