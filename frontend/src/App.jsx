import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import ProtectedRoute from './components/ProtectedRoute';
import DashboardLayout from './layouts/DashboardLayout';

import LandingPage from './pages/LandingPage';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import UserDashboardPage from './pages/UserDashboardPage';
import DocumentVaultPage from './pages/DocumentVaultPage';
import UploadDocumentPage from './pages/UploadDocumentPage';
import GenerateProofPage from './pages/GenerateProofPage';
import VerifyCredentialPage from './pages/VerifyCredentialPage';
import VerificationHistoryPage from './pages/VerificationHistoryPage';
import AuditLedgerPage from './pages/AuditLedgerPage';
import CredentialRevocationPage from './pages/CredentialRevocationPage';
import MultiPartyApprovalsPage from './pages/MultiPartyApprovalsPage';
import AdminDashboardPage from './pages/AdminDashboardPage';
import UserManagementPage from './pages/UserManagementPage';
import OrganizationManagementPage from './pages/OrganizationManagementPage';
import SecuritySettingsPage from './pages/SecuritySettingsPage';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/login" element={<LoginPage />} />
          <Route path="/register" element={<RegisterPage />} />

          <Route
            element={
              <ProtectedRoute>
                <DashboardLayout />
              </ProtectedRoute>
            }
          >
            <Route path="/dashboard" element={<UserDashboardPage />} />
            <Route path="/vault" element={<DocumentVaultPage />} />
            <Route path="/vault/upload" element={<UploadDocumentPage />} />
            <Route path="/proofs/generate" element={<GenerateProofPage />} />
            <Route path="/proofs/verify" element={<VerifyCredentialPage />} />
            <Route path="/proofs/history" element={<VerificationHistoryPage />} />
            <Route path="/audit" element={<AuditLedgerPage />} />
            <Route path="/revocation" element={<CredentialRevocationPage />} />
            <Route path="/approvals" element={<MultiPartyApprovalsPage />} />
            <Route path="/settings/security" element={<SecuritySettingsPage />} />

            <Route
              path="/admin"
              element={
                <ProtectedRoute roles={['Admin']}>
                  <AdminDashboardPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/users"
              element={
                <ProtectedRoute roles={['Admin']}>
                  <UserManagementPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/admin/organizations"
              element={
                <ProtectedRoute roles={['Admin']}>
                  <OrganizationManagementPage />
                </ProtectedRoute>
              }
            />
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
