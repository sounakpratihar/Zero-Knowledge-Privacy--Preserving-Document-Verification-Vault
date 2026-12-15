import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Users,
  FolderLock,
  CheckCircle2,
  Clock,
  Ban,
  Cpu,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import api, { extractApiError } from '../services/api';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import MiniBarChart from '../components/MiniBarChart';
import LoadingSpinner from '../components/LoadingSpinner';

export default function AdminDashboardPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/metrics')
      .then((res) => setData(res.data))
      .catch((err) => setError(extractApiError(err, 'Failed to load admin metrics')))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <LoadingSpinner label="Loading administrative telemetry..." />;

  const m = data?.metrics || {};
  const activities = data?.recentAuditActivities || [];

  return (
    <div>
      <PageHeader
        title="Administrative Security Portal"
        description="System-wide compliance telemetry, RBAC controls, CSFLE key custody, and Merkle audit status."
        actions={
          <>
            <Link to="/admin/users" className="btn-secondary">
              User Management
            </Link>
            <Link to="/admin/organizations" className="btn-primary">
              Organizations
            </Link>
          </>
        }
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard title="Total Users" value={m.totalUsers ?? 0} icon={Users} accent="blue" />
        <MetricCard
          title="Uploaded Documents"
          value={m.totalDocuments ?? 0}
          subtitle={`${m.verifiedDocuments ?? 0} Verified · ${m.pendingVerifications ?? 0} Pending`}
          icon={FolderLock}
          accent="purple"
        />
        <MetricCard
          title="Total ZK Proofs"
          value={m.totalProofs ?? 0}
          subtitle={`${m.successfulProofs ?? 0} Passed · ${m.failedProofs ?? 0} Failed`}
          icon={Cpu}
          accent="emerald"
        />
        <MetricCard
          title="Revoked Credentials"
          value={m.revokedCredentials ?? 0}
          subtitle={`${m.pendingApprovals ?? 0} Pending MPA Approvals`}
          icon={Ban}
          accent="rose"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <MiniBarChart
          title="Vault Document & Proof Verification Metrics"
          items={[
            { label: 'Verified Documents', value: m.verifiedDocuments ?? 0, color: 'bg-emerald-500' },
            { label: 'Pending Verifications', value: m.pendingVerifications ?? 0, color: 'bg-amber-500' },
            { label: 'Successful ZK Proofs', value: m.successfulProofs ?? 0, color: 'bg-blue-600' },
            { label: 'Failed / Rejected Proofs', value: m.failedProofs ?? 0, color: 'bg-rose-500' },
            { label: 'Revoked Credentials', value: m.revokedCredentials ?? 0, color: 'bg-slate-600' },
          ]}
        />

        <div className="card-enterprise p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">CSFLE & Merkle Root Status</h3>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Enforced
            </span>
          </div>
          <div className="mt-4 space-y-2.5 text-xs">
            <div className="rounded-xl bg-slate-50 p-3">
              <span className="font-semibold text-slate-500">KMS Provider:</span>{' '}
              <span className="font-mono font-bold uppercase text-slate-900">
                {data?.csfleStatus?.kmsProvider}
              </span>{' '}
              · Key: <span className="font-mono">{data?.csfleStatus?.dataKeyAltName}</span>
            </div>
            <div className="rounded-xl bg-slate-50 p-3">
              <span className="font-semibold text-slate-500">Current Merkle Root:</span>
              <p className="mt-1 break-all font-mono text-blue-700">
                {data?.merkleSummary?.currentMerkleRoot}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="card-enterprise mt-6 p-5">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-slate-900">Recent Audit Activities (Sanitized, Zero-PII)</h3>
          <Link to="/audit" className="text-xs font-semibold text-blue-600 hover:text-blue-700">
            Open Full Merkle Ledger →
          </Link>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 uppercase">
              <tr>
                <th className="py-2 pr-4">Seq</th>
                <th className="py-2 pr-4">Event</th>
                <th className="py-2 pr-4">Action</th>
                <th className="py-2 pr-4">Actor Role</th>
                <th className="py-2 pr-4">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {activities.map((a) => (
                <tr key={a.id}>
                  <td className="py-2.5 pr-4 font-mono font-bold">#{a.sequence}</td>
                  <td className="py-2.5 pr-4 font-semibold text-blue-700">{a.eventType}</td>
                  <td className="py-2.5 pr-4 font-mono">{a.action}</td>
                  <td className="py-2.5 pr-4">{a.actorRole}</td>
                  <td className="py-2.5 pr-4 text-slate-500">
                    {new Date(a.timestamp).toLocaleString()}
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
