import React, { useEffect, useState, useCallback } from 'react';
import { Building2, Plus } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function OrganizationManagementPage() {
  const [orgs, setOrgs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState({ name: '', domain: '', trustLevel: 'standard' });

  const loadOrgs = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/organizations');
      setOrgs(data.organizations || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load organizations'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOrgs();
  }, [loadOrgs]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/admin/organizations', form);
      setShowAdd(false);
      setForm({ name: '', domain: '', trustLevel: 'standard' });
      await loadOrgs();
    } catch (err) {
      setError(extractApiError(err, 'Failed to create organization'));
    }
  };

  const handleUpdate = async (orgId, updates) => {
    try {
      await api.patch(`/admin/organizations/${orgId}`, updates);
      await loadOrgs();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update organization'));
    }
  };

  if (loading) return <LoadingSpinner label="Loading verifying organizations..." />;

  return (
    <div>
      <PageHeader
        title="Organization Management"
        description="Authorize verifier organizations, assign trust levels, and control allowed ZK circuits."
        actions={
          <button onClick={() => setShowAdd(true)} className="btn-primary">
            <Plus className="h-4 w-4" /> Register Organization
          </button>
        }
      />

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {orgs.map((o) => (
          <div key={o.id} className="card-enterprise p-5">
            <div className="flex items-start justify-between">
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
                  <Building2 className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-900">{o.name}</h3>
                  <p className="text-xs text-slate-500">
                    {o.domain} · {o.registrationCode}
                  </p>
                </div>
              </div>
              <StatusBadge status={o.status} />
            </div>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs">
              <span className="font-semibold text-slate-600">
                Trust: <span className="uppercase text-violet-700">{o.trustLevel}</span>
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() =>
                    handleUpdate(o.id, {
                      status: o.status === 'approved' ? 'suspended' : 'approved',
                    })
                  }
                  className="btn-secondary px-2.5 py-1 text-xs"
                >
                  {o.status === 'approved' ? 'Suspend' : 'Approve'}
                </button>
                <button
                  onClick={() =>
                    handleUpdate(o.id, {
                      trustLevel: o.trustLevel === 'high_assurance' ? 'standard' : 'high_assurance',
                    })
                  }
                  className="btn-secondary px-2.5 py-1 text-xs"
                >
                  Toggle Assurance
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>

      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <form onSubmit={handleCreate} className="card-enterprise w-full max-w-md p-6 space-y-4">
            <h3 className="text-lg font-bold text-slate-900">Register Verifying Organization</h3>
            <input
              type="text"
              required
              placeholder="Organization Name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className="input-field"
            />
            <input
              type="text"
              required
              placeholder="Domain (e.g., trustbank.io)"
              value={form.domain}
              onChange={(e) => setForm({ ...form, domain: e.target.value })}
              className="input-field"
            />
            <select
              value={form.trustLevel}
              onChange={(e) => setForm({ ...form, trustLevel: e.target.value })}
              className="input-field"
            >
              <option value="standard">Standard Trust</option>
              <option value="high_assurance">High Assurance</option>
            </select>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowAdd(false)} className="btn-secondary">
                Cancel
              </button>
              <button type="submit" className="btn-primary">
                Create Organization
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
