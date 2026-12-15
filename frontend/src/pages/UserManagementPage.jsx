import React, { useEffect, useState, useCallback } from 'react';
import api, { extractApiError } from '../services/api';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function UserManagementPage() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadUsers = useCallback(async () => {
    try {
      const { data } = await api.get('/admin/users');
      setUsers(data.users || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load users'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleUpdate = async (userId, updates) => {
    setError('');
    try {
      await api.patch(`/admin/users/${userId}`, updates);
      await loadUsers();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update user'));
    }
  };

  if (loading) return <LoadingSpinner label="Loading user directory..." />;

  return (
    <div>
      <PageHeader
        title="User Management"
        description="Manage RBAC roles and account statuses. PII fields remain CSFLE-encrypted and hidden from admin listings."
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
                <th className="px-5 py-3.5">Email</th>
                <th className="px-5 py-3.5">Role</th>
                <th className="px-5 py-3.5">Status</th>
                <th className="px-5 py-3.5">CSFLE PII</th>
                <th className="px-5 py-3.5 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((u) => (
                <tr key={u.id} className="hover:bg-slate-50/60">
                  <td className="px-5 py-3.5 font-medium text-slate-900">{u.email}</td>
                  <td className="px-5 py-3.5">
                    <select
                      value={u.role}
                      onChange={(e) => handleUpdate(u.id, { role: e.target.value })}
                      className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold"
                    >
                      <option value="User">User</option>
                      <option value="Organization">Organization</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </td>
                  <td className="px-5 py-3.5">
                    <StatusBadge status={u.status} />
                  </td>
                  <td className="px-5 py-3.5 text-xs text-emerald-700 font-semibold">
                    {u.csfleEncryptedNamePresent ? 'AEAD Encrypted' : 'None'}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <button
                      onClick={() =>
                        handleUpdate(u.id, {
                          status: u.status === 'active' ? 'suspended' : 'active',
                        })
                      }
                      className="btn-secondary px-3 py-1.5 text-xs"
                    >
                      {u.status === 'active' ? 'Suspend' : 'Reactivate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
