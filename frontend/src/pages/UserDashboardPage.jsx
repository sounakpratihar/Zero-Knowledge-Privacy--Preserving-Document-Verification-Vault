import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FolderLock,
  CheckCircle2,
  Cpu,
  Ban,
  UploadCloud,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import api, { extractApiError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/PageHeader';
import MetricCard from '../components/MetricCard';
import MiniBarChart from '../components/MiniBarChart';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function UserDashboardPage() {
  const { user } = useAuth();
  const [docs, setDocs] = useState([]);
  const [proofs, setProofs] = useState([]);
  const [credentials, setCredentials] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const [dRes, pRes, cRes] = await Promise.all([
          api.get('/vault'),
          api.get('/proofs/history'),
          api.get('/revocations'),
        ]);
        if (!active) return;
        setDocs(dRes.data.documents || []);
        setProofs(pRes.data.history || []);
        setCredentials(cRes.data.credentials || []);
      } catch (err) {
        if (active) setError(extractApiError(err, 'Failed to load dashboard telemetry'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  if (loading) return <LoadingSpinner label="Loading vault overview..." />;

  const verifiedDocs = docs.filter((d) => d.status === 'Verified').length;
  const pendingDocs = docs.filter((d) => d.status === 'Pending').length;
  const activeCreds = credentials.filter((c) => c.status === 'active').length;
  const revokedCreds = credentials.filter((c) => c.status === 'revoked').length;
  const passedProofs = proofs.filter((p) => p.verified).length;
  const failedProofs = proofs.filter((p) => !p.verified).length;

  return (
    <div>
      <PageHeader
        title={`Welcome back, ${user?.fullName || user?.email}`}
        description="Manage encrypted credentials, generate zero-knowledge proofs in Web Workers, and monitor verification status."
        actions={
          <>
            <Link to="/vault/upload" className="btn-secondary">
              <UploadCloud className="h-4 w-4" /> Upload Document
            </Link>
            <Link to="/proofs/generate" className="btn-primary">
              <Cpu className="h-4 w-4" /> Generate ZK Proof
            </Link>
          </>
        }
      />

      {error && (
        <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          title="Vault Documents"
          value={docs.length}
          subtitle={`${verifiedDocs} Verified · ${pendingDocs} Pending`}
          icon={FolderLock}
          accent="blue"
        />
        <MetricCard
          title="Active Credentials"
          value={activeCreds}
          subtitle="Registered in Revocation Registry"
          icon={ShieldCheck}
          accent="emerald"
        />
        <MetricCard
          title="ZK Proofs Submitted"
          value={proofs.length}
          subtitle={`${passedProofs} Passed · ${failedProofs} Rejected`}
          icon={CheckCircle2}
          accent="purple"
        />
        <MetricCard
          title="Revoked Credentials"
          value={revokedCreds}
          subtitle="Blocked from proof acceptance"
          icon={Ban}
          accent="rose"
        />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <MiniBarChart
          title="Document & Credential Compliance Breakdown"
          items={[
            { label: 'Verified Documents', value: verifiedDocs, color: 'bg-emerald-500' },
            { label: 'Pending Review', value: pendingDocs, color: 'bg-amber-500' },
            { label: 'ZK Proofs Accepted', value: passedProofs, color: 'bg-blue-600' },
            { label: 'ZK Proofs Rejected', value: failedProofs, color: 'bg-rose-500' },
          ]}
        />

        <div className="card-enterprise p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">Recent Verification Activity</h3>
            <Link to="/proofs/history" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-700">
              View All <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {proofs.length === 0 ? (
            <p className="mt-6 text-sm text-slate-500">
              No proofs verified yet. Upload a document and generate a ZK proof in your browser Web Worker.
            </p>
          ) : (
            <div className="mt-4 divide-y divide-slate-100">
              {proofs.slice(0, 5).map((p) => (
                <div key={p.id} className="flex items-center justify-between py-2.5 text-sm">
                  <div>
                    <p className="font-medium text-slate-800">{p.circuitType.replace(/_/g, ' ')}</p>
                    <p className="font-mono text-[11px] text-slate-400">
                      Commit: {p.credentialCommitment.slice(0, 14)}...
                    </p>
                  </div>
                  <StatusBadge status={p.verified ? 'Verified' : 'Rejected'} />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
