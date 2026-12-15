import React from 'react';
import { Link } from 'react-router-dom';
import {
  ShieldCheck,
  Cpu,
  LockKeyhole,
  GitCommitHorizontal,
  Ban,
  UserCheck,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function LandingPage() {
  const { user } = useAuth();

  const features = [
    {
      icon: Cpu,
      title: 'Real Circom + Groth16 ZK-SNARKs',
      desc: 'Prove age >= 18, identity assertions, professional accreditation, and credit eligibility inside browser Web Workers without revealing raw PII.',
    },
    {
      icon: LockKeyhole,
      title: 'MongoDB CSFLE & KMS Custody',
      desc: 'Sensitive PII fields and uploaded document payloads are encrypted with AEAD-AES-256 before persistence via AWS KMS, HashiCorp Vault, or local CMK.',
    },
    {
      icon: GitCommitHorizontal,
      title: 'Immutable SHA-256 Merkle Ledger',
      desc: 'Every upload, verification, revocation, and approval is hash-chained and anchored in a verifiable Merkle Tree with instant tamper detection.',
    },
    {
      icon: Ban,
      title: 'Dynamic Revocation Registry',
      desc: 'Revoked or expired credential commitments are blocked in real time before any zero-knowledge proof is accepted.',
    },
    {
      icon: UserCheck,
      title: 'Multi-Party Authorization',
      desc: 'Sensitive encrypted record modifications require M-of-N distinct reviewer approvals with zero self-approval tolerance.',
    },
    {
      icon: ShieldCheck,
      title: 'Zero-PII Organization Verification',
      desc: 'Organizations verify cryptographic proofs and commitments without ever accessing original user documents or raw personal data.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <span className="text-base font-bold tracking-tight text-slate-900">
              Knowledge ZK Document Vault
            </span>
          </div>
          <div className="flex items-center gap-3">
            {user ? (
              <Link to="/dashboard" className="btn-primary">
                Open Dashboard <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link to="/login" className="btn-secondary">
                  Sign In
                </Link>
                <Link to="/register" className="btn-primary">
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-3xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-semibold text-blue-700">
              <CheckCircle2 className="h-3.5 w-3.5" /> Enterprise Zero-Knowledge Compliance Platform
            </span>
            <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Prove Identity & Eligibility{' '}
              <span className="bg-gradient-to-r from-blue-600 to-violet-600 bg-clip-text text-transparent">
                Without Exposing PII
              </span>
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-slate-600">
              Knowledge Privacy-Preserving Document Verification Vault combines browser-side
              Circom/snarkjs Groth16 proofs, MongoDB Client-Side Field Level Encryption, SHA-256
              Merkle audit trails, and Multi-Party Authorization.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
              <Link to={user ? '/dashboard' : '/register'} className="btn-primary px-6 py-3 text-base">
                Launch Verification Vault <ArrowRight className="h-4 w-4" />
              </Link>
              <Link to="/login" className="btn-secondary px-6 py-3 text-base">
                Organization / Admin Sign In
              </Link>
            </div>
          </div>

          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {features.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="card-enterprise p-6">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-violet-50 text-blue-600">
                    <Icon className="h-5 w-5" />
                  </div>
                  <h3 className="mt-4 text-base font-bold text-slate-900">{f.title}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-600">{f.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
