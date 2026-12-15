import React, { useEffect, useState } from 'react';
import { KeyRound, ShieldCheck, RefreshCw } from 'lucide-react';
import api, { extractApiError } from '../services/api';
import { generateClientKeyPair, getStoredClientPublicKey } from '../utils/clientCrypto';
import PageHeader from '../components/PageHeader';

export default function SecuritySettingsPage() {
  const [csfleStatus, setCsfleStatus] = useState(null);
  const [clientPublicKey, setClientPublicKey] = useState(() => getStoredClientPublicKey());
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/admin/csfle-status')
      .then(({ data }) => setCsfleStatus(data))
      .catch(() => {});
  }, []);

  const handleRotateClientKeys = async () => {
    setError('');
    setMessage('');
    try {
      const { publicJwk } = await generateClientKeyPair();
      await api.patch('/auth/security', { clientPublicKeyJwk: publicJwk });
      setClientPublicKey(publicJwk);
      setMessage('New ECDSA P-256 client keypair generated locally and public JWK registered.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to rotate client keys'));
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.patch('/auth/security', { currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password updated securely.');
    } catch (err) {
      setError(extractApiError(err, 'Failed to update password'));
    }
  };

  return (
    <div>
      <PageHeader
        title="Security & Key Management Settings"
        description="Inspect MongoDB CSFLE encryption schemas, KMS custody status, and manage browser Web Crypto keys."
      />

      {message && (
        <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          {message}
        </div>
      )}
      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card-enterprise p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">Client-Side ECDSA P-256 Keystore</h3>
            <KeyRound className="h-5 w-5 text-blue-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Generated inside your browser via Web Crypto API. Private key never leaves local storage.
          </p>
          <pre className="mt-4 max-h-44 overflow-auto rounded-xl bg-slate-900 p-3 font-mono text-xs text-emerald-300">
            {clientPublicKey ? JSON.stringify(clientPublicKey, null, 2) : 'No client key generated yet'}
          </pre>
          <button onClick={handleRotateClientKeys} className="btn-secondary mt-4">
            <RefreshCw className="h-4 w-4" /> Generate / Rotate Client Keypair
          </button>

          <form onSubmit={handlePasswordChange} className="mt-6 space-y-3 border-t border-slate-100 pt-5">
            <h4 className="text-sm font-bold text-slate-900">Rotate Account Password</h4>
            <input
              type="password"
              required
              placeholder="Current Password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="input-field"
            />
            <input
              type="password"
              required
              minLength={8}
              placeholder="New Password (min 8 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="input-field"
            />
            <button type="submit" className="btn-primary">
              Update Password
            </button>
          </form>
        </div>

        <div className="card-enterprise p-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">MongoDB CSFLE Boundary Status</h3>
            <ShieldCheck className="h-5 w-5 text-emerald-600" />
          </div>
          <p className="mt-1 text-xs text-slate-500">{csfleStatus?.architectureNote}</p>
          <pre className="mt-4 max-h-96 overflow-auto rounded-xl bg-slate-900 p-4 font-mono text-xs text-blue-200">
            {csfleStatus ? JSON.stringify(csfleStatus, null, 2) : 'Loading CSFLE configuration...'}
          </pre>
        </div>
      </div>
    </div>
  );
}
