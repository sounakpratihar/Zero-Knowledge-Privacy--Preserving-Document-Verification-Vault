import React, { useEffect, useState, useCallback } from 'react';
import { UserCheck, Plus, Check, X } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function MultiPartyApprovalsPage() {
  const { user } = useAuth();
  const [requests, setRequests] = useState([]);
  const [docs, setDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showCreate, setShowCreate] = useState(false);

  const [form, setForm] = useState({
    targetResourceId: '',
    reason: '',
    newFullName: '',
    proposedStatusUpdate: 'Verified',
    requiredApprovals: 2,
  });

  const loadData = useCallback(async () => {
    try {
      const [aRes, dRes] = await Promise.all([api.get('/approvals'), api.get('/vault')]);
      setRequests(aRes.data.requests || []);
      const docList = dRes.data.documents || [];
      setDocs(docList);
      if (docList.length > 0 && !form.targetResourceId) {
        setForm((prev) => ({ ...prev, targetResourceId: docList[0].id }));
      }
    } catch (err) {
      setError(extractApiError(err, 'Failed to load approval requests'));
    } finally {
      setLoading(false);
    }
  }, [form.targetResourceId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/approvals', {
        requestType: 'ENCRYPTED_RECORD_UPDATE',
        targetResourceType: 'VaultDocument',
        targetResourceId: form.targetResourceId,
        reason: form.reason,
        proposedSensitiveUpdate: form.newFullName.trim()
          ? { fullName: form.newFullName.trim() }
          : null,
        proposedStatusUpdate: form.proposedStatusUpdate || null,
        requiredApprovals: Number(form.requiredApprovals),
      });
      setShowCreate(false);
      setForm((p) => ({ ...p, reason: '', newFullName: '' }));
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Failed to submit approval request'));
    }
  };

  const handleVote = async (id, decision) => {
    setError('');
    try {
      await api.post(`/approvals/${id}/vote`, {
        decision,
        comment: `${user.role} voted ${decision}`,
      });
      await loadData();
    } catch (err) {
      setError(extractApiError(err, 'Failed to record approval vote'));
    }
  };

  if (loading) return <LoadingSpinner label="Loading multi-party approval workflows..." />;

  const canVote = ['Admin', 'Organization'].includes(user?.role);

  return (
    <div>
      <PageHeader
        title="Multi-Party Authorization"
        description="Sensitive CSFLE record updates require M-of-N distinct Admin/Organization approvals before execution."
        actions={
          <button onClick={() => setShowCreate(true)} className="btn-primary">
            <Plus className="h-4 w-4" /> Request Encrypted Record Update
          </button>
        }
      />

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="space-y-4">
        {requests.length === 0 ? (
          <div className="card-enterprise p-10 text-center text-sm text-slate-500">
            No multi-party authorization requests yet.
          </div>
        ) : (
          requests.map((r) => {
            const approvedCount = (r.approvals || []).filter((v) => v.decision === 'approved').length;
            return (
              <div key={r.id} className="card-enterprise p-5">
                <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <div className="flex items-center gap-2.5">
                      <UserCheck className="h-4 w-4 text-blue-600" />
                      <span className="font-bold text-slate-900">{r.requestType}</span>
                      <StatusBadge status={r.status} />
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{r.reason}</p>
                    <p className="mt-1 font-mono text-xs text-slate-400">
                      Target: {r.targetResourceType} ({r.targetResourceId}) · Approvals:{' '}
                      {approvedCount} / {r.requiredApprovals}
                    </p>
                  </div>

                  {canVote && r.status === 'pending' && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleVote(r.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                      >
                        <Check className="h-3.5 w-3.5" /> Approve
                      </button>
                      <button
                        onClick={() => handleVote(r.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        <X className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>

      {showCreate && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleCreate} className="card-enterprise w-full max-w-lg p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">New Multi-Party Approval Request</h3>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Target Vault Document
              </label>
              <select
                required
                value={form.targetResourceId}
                onChange={(e) => setForm({ ...form, targetResourceId: e.target.value })}
                className="input-field"
              >
                {docs.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.title} ({d.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Reason / Justification
              </label>
              <input
                type="text"
                required
                minLength={5}
                value={form.reason}
                onChange={(e) => setForm({ ...form, reason: e.target.value })}
                className="input-field"
                placeholder="e.g., Legal name amendment verified via supporting dossier"
              />
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Updated Full Name (CSFLE)
                </label>
                <input
                  type="text"
                  value={form.newFullName}
                  onChange={(e) => setForm({ ...form, newFullName: e.target.value })}
                  className="input-field"
                  placeholder="Optional encrypted update"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Required Approvers
                </label>
                <input
                  type="number"
                  min={2}
                  max={5}
                  value={form.requiredApprovals}
                  onChange={(e) => setForm({ ...form, requiredApprovals: e.target.value })}
                  className="input-field"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCreate(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Submit Request
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
