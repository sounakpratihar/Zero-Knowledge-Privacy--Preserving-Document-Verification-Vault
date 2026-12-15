import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, AlertCircle, KeyRound } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { extractApiError } from '../services/api';
import { generateClientKeyPair } from '../utils/clientCrypto';

export default function RegisterPage() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    fullName: '',
    email: '',
    password: '',
    role: 'User',
    nationalId: '',
    organizationName: '',
    organizationDomain: '',
  });
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      // Generate ECDSA P-256 client-side keypair in Web Crypto API before registration
      const { publicJwk } = await generateClientKeyPair();
      const payload = {
        fullName: form.fullName,
        email: form.email,
        password: form.password,
        role: form.role,
        clientPublicKeyJwk: publicJwk,
      };
      if (form.nationalId.trim()) payload.nationalId = form.nationalId.trim();
      if (form.role === 'Organization') {
        payload.organizationName = form.organizationName.trim();
        payload.organizationDomain = form.organizationDomain.trim();
      }
      const user = await register(payload);
      navigate(user.role === 'Admin' ? '/admin' : '/dashboard', { replace: true });
    } catch (err) {
      setError(extractApiError(err, 'Registration failed'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <Link to="/" className="inline-flex items-center gap-2.5">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-md">
              <ShieldCheck className="h-6 w-6" />
            </div>
          </Link>
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Create Vault Account</h1>
          <p className="mt-1 text-sm text-slate-500">
            Generates a local ECDSA P-256 keypair and encrypts PII with MongoDB CSFLE
          </p>
        </div>

        <div className="card-enterprise p-7">
          {error && (
            <div className="mb-5 flex items-center gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  className="input-field"
                  placeholder="Alice Johnson"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  Account Role
                </label>
                <select
                  value={form.role}
                  onChange={(e) => setForm({ ...form, role: e.target.value })}
                  className="input-field"
                >
                  <option value="User">User (Credential Holder)</option>
                  <option value="Organization">Organization (Verifier)</option>
                  <option value="Admin">Admin (First-Bootstrap Only)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Email Address
              </label>
              <input
                type="email"
                required
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="input-field"
                placeholder="alice@example.com"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                Password (min 8 characters)
              </label>
              <input
                type="password"
                required
                minLength={8}
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                className="input-field"
                placeholder="Create a strong passphrase"
              />
            </div>

            {form.role === 'Organization' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Organization Name
                  </label>
                  <input
                    type="text"
                    required
                    value={form.organizationName}
                    onChange={(e) => setForm({ ...form, organizationName: e.target.value })}
                    className="input-field"
                    placeholder="FinBank Compliance"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                    Organization Domain
                  </label>
                  <input
                    type="text"
                    required
                    value={form.organizationDomain}
                    onChange={(e) => setForm({ ...form, organizationDomain: e.target.value })}
                    className="input-field"
                    placeholder="finbank.com"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-600">
                  National ID / Reference (Optional, CSFLE Deterministic Encrypted)
                </label>
                <input
                  type="text"
                  value={form.nationalId}
                  onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                  className="input-field"
                  placeholder="Optional identifier"
                />
              </div>
            )}

            <div className="flex items-center gap-2 rounded-xl bg-blue-50/70 px-3.5 py-2.5 text-xs text-blue-800">
              <KeyRound className="h-4 w-4 shrink-0 text-blue-600" />
              <span>A local ECDSA P-256 keypair will be generated in your browser Web Crypto keystore.</span>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-3">
              {submitting ? 'Provisioning Encrypted Vault...' : 'Register & Generate Keys'}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-600">
            Already registered?{' '}
            <Link to="/login" className="font-semibold text-blue-600 hover:text-blue-700">
              Sign In
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
