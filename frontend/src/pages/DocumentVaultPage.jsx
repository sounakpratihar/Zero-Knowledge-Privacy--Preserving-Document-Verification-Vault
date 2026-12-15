import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  UploadCloud,
  Download,
  Eye,
  Trash2,
  CheckCircle,
  XCircle,
  Lock,
  FileText,
} from 'lucide-react';
import api, { extractApiError } from '../services/api';
import { useAuth } from '../context/AuthContext';
import PageHeader from '../components/PageHeader';
import StatusBadge from '../components/StatusBadge';
import LoadingSpinner from '../components/LoadingSpinner';

export default function DocumentVaultPage() {
  const { user } = useAuth();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [decryptedModal, setDecryptedModal] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const loadDocuments = useCallback(async () => {
    try {
      setError('');
      const { data } = await api.get('/vault');
      setDocuments(data.documents || []);
    } catch (err) {
      setError(extractApiError(err, 'Failed to load vault documents'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleDecryptMetadata = async (docId) => {
    try {
      setBusyId(docId);
      const { data } = await api.get(`/vault/${docId}?decrypt=true`);
      setDecryptedModal(data.document);
    } catch (err) {
      setError(extractApiError(err, 'Failed to decrypt CSFLE metadata'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadOriginal = async (doc) => {
    try {
      setBusyId(doc.id);
      const resp = await api.get(`/vault/${doc.id}/download`, { responseType: 'blob' });
      const url = URL.createObjectURL(resp.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = doc.fileName;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(extractApiError(err, 'Unable to download original document'));
    } finally {
      setBusyId(null);
    }
  };

  const handleVerifyStatus = async (docId, status) => {
    try {
      setBusyId(docId);
      await api.patch(`/vault/${docId}/verify`, {
        status,
        rejectionReason: status === 'Rejected' ? 'Rejected during compliance review' : undefined,
      });
      await loadDocuments();
    } catch (err) {
      setError(extractApiError(err, 'Failed to update verification status'));
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (docId) => {
    try {
      setBusyId(docId);
      await api.delete(`/vault/${docId}`);
      await loadDocuments();
    } catch (err) {
      setError(extractApiError(err, 'Failed to delete document'));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) return <LoadingSpinner label="Loading encrypted document vault..." />;

  return (
    <div>
      <PageHeader
        title="Document Vault"
        description={
          user?.role === 'Organization'
            ? 'Review credential commitments and compliance status without accessing original user files.'
            : 'All sensitive document fields and payloads are encrypted with MongoDB CSFLE.'
        }
        actions={
          <Link to="/vault/upload" className="btn-primary">
            <UploadCloud className="h-4 w-4" /> Upload Document
          </Link>
        }
      />

      {error && (
        <div className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {documents.length === 0 ? (
        <div className="card-enterprise p-12 text-center">
          <FileText className="mx-auto h-10 w-10 text-slate-300" />
          <h3 className="mt-3 text-base font-semibold text-slate-900">No documents in vault</h3>
          <p className="mt-1 text-sm text-slate-500">
            Upload a PDF, PNG, or JPG document to compute its SHA-256 digest and Poseidon commitment.
          </p>
          <Link to="/vault/upload" className="btn-primary mt-5">
            Upload First Document
          </Link>
        </div>
      ) : (
        <div className="card-enterprise overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3.5">Document</th>
                  <th className="px-5 py-3.5">Circuit</th>
                  <th className="px-5 py-3.5">SHA-256 Digest</th>
                  <th className="px-5 py-3.5">Status</th>
                  <th className="px-5 py-3.5">Expires</th>
                  <th className="px-5 py-3.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {documents.map((doc) => {
                  const isOwner = String(doc.ownerId) === String(user?.id);
                  const canVerify = ['Admin', 'Organization'].includes(user?.role);
                  return (
                    <tr key={doc.id} className="hover:bg-slate-50/60">
                      <td className="px-5 py-4">
                        <div className="flex items-center gap-2.5">
                          <Lock className="h-4 w-4 shrink-0 text-blue-600" />
                          <div>
                            <p className="font-semibold text-slate-900">{doc.title}</p>
                            <p className="text-xs text-slate-500">
                              {doc.fileName} · {(doc.fileSizeBytes / 1024).toFixed(1)} KB
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-700">{doc.circuitType}</td>
                      <td className="px-5 py-4 font-mono text-xs text-slate-500">
                        {doc.sha256Hash.slice(0, 16)}...
                      </td>
                      <td className="px-5 py-4">
                        <StatusBadge status={doc.status} />
                      </td>
                      <td className="px-5 py-4 text-xs text-slate-600">
                        {new Date(doc.expiresAt).toLocaleDateString()}
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-2">
                          {isOwner && (
                            <>
                              <button
                                onClick={() => handleDecryptMetadata(doc.id)}
                                disabled={busyId === doc.id}
                                title="Decrypt my CSFLE metadata"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Eye className="h-4 w-4" />
                              </button>
                              <button
                                onClick={() => handleDownloadOriginal(doc)}
                                disabled={busyId === doc.id}
                                title="Download decrypted original file"
                                className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100"
                              >
                                <Download className="h-4 w-4" />
                              </button>
                            </>
                          )}
                          {canVerify && doc.status === 'Pending' && (
                            <>
                              <button
                                onClick={() => handleVerifyStatus(doc.id, 'Verified')}
                                disabled={busyId === doc.id}
                                className="inline-flex items-center gap-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100"
                              >
                                <CheckCircle className="h-3.5 w-3.5" /> Verify
                              </button>
                              <button
                                onClick={() => handleVerifyStatus(doc.id, 'Rejected')}
                                disabled={busyId === doc.id}
                                className="inline-flex items-center gap-1 rounded-lg bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                              >
                                <XCircle className="h-3.5 w-3.5" /> Reject
                              </button>
                            </>
                          )}
                          {(isOwner || user?.role === 'Admin') && (
                            <button
                              onClick={() => handleDelete(doc.id)}
                              disabled={busyId === doc.id}
                              title="Delete document"
                              className="rounded-lg border border-slate-200 p-1.5 text-rose-600 hover:bg-rose-50"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {decryptedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="card-enterprise w-full max-w-lg p-6">
            <h3 className="text-lg font-bold text-slate-900">Owner-Only CSFLE Decrypted View</h3>
            <p className="mt-1 text-xs text-slate-500">
              Decrypted dynamically via MongoDB Client-Side Field Level Encryption for owner session only.
            </p>
            <div className="mt-4 space-y-2.5 rounded-xl bg-slate-50 p-4 text-sm">
              <div>
                <span className="font-semibold text-slate-600">Title:</span>{' '}
                <span className="text-slate-900">{decryptedModal.title}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">Full Name:</span>{' '}
                <span className="text-slate-900">{decryptedModal.decryptedMetadata?.fullName || '—'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">Date of Birth:</span>{' '}
                <span className="text-slate-900">{decryptedModal.decryptedMetadata?.dateOfBirth || '—'}</span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">Identifier Number:</span>{' '}
                <span className="text-slate-900">
                  {decryptedModal.decryptedMetadata?.identifierNumber || '—'}
                </span>
              </div>
              <div>
                <span className="font-semibold text-slate-600">Poseidon Commitment:</span>{' '}
                <span className="block break-all font-mono text-xs text-blue-700">
                  {decryptedModal.credentialCommitment}
                </span>
              </div>
            </div>
            <div className="mt-5 flex justify-end">
              <button onClick={() => setDecryptedModal(null)} className="btn-secondary">
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
