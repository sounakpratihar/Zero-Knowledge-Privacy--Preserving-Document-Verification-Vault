import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  ShieldCheck,
  LayoutDashboard,
  FolderLock,
  UploadCloud,
  Cpu,
  CheckCircle2,
  History,
  GitCommitHorizontal,
  Ban,
  Users,
  Building2,
  KeyRound,
  UserCheck,
  ShieldAlert,
  LogOut,
  Menu,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const navGroups = [
    {
      label: 'Workspace',
      items: [
        { to: '/dashboard', label: 'User Dashboard', icon: LayoutDashboard, roles: ['User', 'Organization', 'Admin'] },
        { to: '/vault', label: 'Document Vault', icon: FolderLock, roles: ['User', 'Organization', 'Admin'] },
        { to: '/vault/upload', label: 'Upload Document', icon: UploadCloud, roles: ['User', 'Organization', 'Admin'] },
      ],
    },
    {
      label: 'Zero-Knowledge Proofs',
      items: [
        { to: '/proofs/generate', label: 'Generate ZK Proof', icon: Cpu, roles: ['User', 'Organization', 'Admin'] },
        { to: '/proofs/verify', label: 'Verify Credential', icon: CheckCircle2, roles: ['User', 'Organization', 'Admin'] },
        { to: '/proofs/history', label: 'Verification History', icon: History, roles: ['User', 'Organization', 'Admin'] },
      ],
    },
    {
      label: 'Governance & Ledger',
      items: [
        { to: '/audit', label: 'Audit Ledger', icon: GitCommitHorizontal, roles: ['User', 'Organization', 'Admin'] },
        { to: '/revocation', label: 'Credential Revocation', icon: Ban, roles: ['User', 'Organization', 'Admin'] },
        { to: '/approvals', label: 'Multi-Party Approvals', icon: UserCheck, roles: ['User', 'Organization', 'Admin'] },
      ],
    },
    {
      label: 'Administration & Security',
      items: [
        { to: '/admin', label: 'Admin Dashboard', icon: ShieldAlert, roles: ['Admin'] },
        { to: '/admin/users', label: 'User Management', icon: Users, roles: ['Admin'] },
        { to: '/admin/organizations', label: 'Organization Management', icon: Building2, roles: ['Admin'] },
        { to: '/settings/security', label: 'Security Settings', icon: KeyRound, roles: ['User', 'Organization', 'Admin'] },
      ],
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/40 backdrop-blur-xs lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-transform duration-200 lg:static lg:translate-x-0 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-slate-100 px-5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-600 to-violet-600 text-white shadow-sm">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-bold leading-tight text-slate-900">Knowledge Vault</p>
              <p className="text-[11px] font-medium text-slate-500">ZK-SNARK & CSFLE</p>
            </div>
          </div>
          <button
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5">
          {navGroups.map((group) => {
            const visibleItems = group.items.filter((i) => i.roles.includes(user?.role));
            if (visibleItems.length === 0) return null;
            return (
              <div key={group.label}>
                <p className="mb-2 px-3 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {group.label}
                </p>
                <div className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    return (
                      <NavLink
                        key={item.to}
                        to={item.to}
                        end={item.to === '/admin' || item.to === '/vault'}
                        onClick={() => setSidebarOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                            isActive
                              ? 'bg-gradient-to-r from-blue-50 to-violet-50 text-blue-700 font-semibold'
                              : 'text-slate-600 hover:bg-slate-100/70 hover:text-slate-900'
                          }`
                        }
                      >
                        <Icon className="h-4 w-4 shrink-0" />
                        <span>{item.label}</span>
                      </NavLink>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="border-t border-slate-100 p-4">
          <div className="mb-3 rounded-xl bg-slate-50 p-3">
            <div className="flex items-center justify-between">
              <span className="truncate text-xs font-semibold text-slate-900">{user?.fullName || user?.email}</span>
              <span className="rounded-md bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700">
                {user?.role}
              </span>
            </div>
            <p className="mt-0.5 truncate text-[11px] text-slate-500">{user?.email}</p>
          </div>
          <button
            onClick={handleLogout}
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-700 transition-colors"
          >
            <LogOut className="h-4 w-4" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              onClick={() => setSidebarOpen(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="hidden items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-500" />
              CSFLE Field Encryption & Groth16 ZK Engine Active
            </div>
          </div>
          <div className="flex items-center gap-3 text-xs text-slate-500">
            <span className="hidden sm:inline">Zero-PII Audit Mode</span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
