import { SlotsAdmin } from './SlotsAdmin';
import {
  Activity,
  CheckCircle2,
  ClipboardList,
  Download,
  Flag,
  KeyRound,
  Lock,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { formatDividerTimestamp } from '../shared/chatLogic';
import type {
  AdminOverview,
  AuditLogEntry,
  FeedPost,
  Message,
  ModerationReport,
  UserProfile,
} from '../shared/types';
import { Avatar } from './Avatar';

type AdminSubTab = 'accounts' | 'moderation' | 'audit' | 'operations';

interface AdminDashboardProps {
  authToken: string | null;
  adminToken: string | null;
  onAdminAuthenticated: (token: string) => void;
  onLockAdmin: () => void;
  users: UserProfile[];
  usersById: Record<string, UserProfile>;
  onlineUserIds: Set<string>;
  messages: Message[];
  feedPosts: FeedPost[];
  currentUser: UserProfile;
  onUserUpdated: (user: UserProfile) => void;
  onPostDeleted: (postId: string) => void;
}

export function AdminDashboard({
  authToken,
  adminToken,
  onAdminAuthenticated,
  onLockAdmin,
  users,
  usersById,
  onlineUserIds,
  messages,
  feedPosts,
  currentUser,
  onUserUpdated,
  onPostDeleted,
}: AdminDashboardProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [configured, setConfigured] = useState(true);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [isSubmittingAuth, setIsSubmittingAuth] = useState(false);

  const [subTab, setSubTab] = useState<AdminSubTab>(/^\/admin\/?$/.test(location.pathname)?'operations':'accounts');
  const [userSearch, setUserSearch] = useState('');
  const [auditSearch, setAuditSearch] = useState('');
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [resetResult, setResetResult] = useState<{
    email: string;
    code: string;
  } | null>(null);

  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [reports, setReports] = useState<ModerationReport[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [isLoadingOverview, setIsLoadingOverview] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    let active = true;
    const loadStatus = async () => {
      try {
        const res = await fetch('/api/admin/status', {
          headers: authToken
            ? { Authorization: `Bearer ${authToken}` }
            : undefined,
        });
        if (res.ok && active) {
          const data = (await res.json()) as { configured: boolean };
          setConfigured(data.configured);
        }
      } finally {
        if (active) setStatusLoading(false);
      }
    };
    void loadStatus();
    return () => {
      active = false;
    };
  }, [authToken]);

  const fetchOverview = useCallback(async () => {
    if (!adminToken) return;
    setIsLoadingOverview(true);
    try {
      const response = await fetch('/api/admin/overview', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (response.ok) {
        const data = (await response.json()) as {
          overview: AdminOverview;
          reports: ModerationReport[];
          auditLogs: AuditLogEntry[];
        };
        setOverview(data.overview);
        setReports(data.reports);
        setAuditLogs(data.auditLogs);
      }
      else setOverview(null);
    } catch { setOverview(null); } finally {
      setIsLoadingOverview(false);
    }
  }, [adminToken]);

  useEffect(() => {
    if (adminToken) {
      void fetchOverview();
    } else {
      setOverview(null);
      setReports([]);
      setAuditLogs([]);
    }
  }, [adminToken, fetchOverview]);

  useEffect(()=>{
    if(!adminToken||subTab!=='operations')return;
    const refresh=()=>{if(!document.hidden)void fetchOverview();};
    const timer=setInterval(refresh,60000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);};
  },[adminToken,subTab,fetchOverview]);

  const handleClaimOrUnlock = async (e: FormEvent) => {
    e.preventDefault();
    if (!authToken) {
      setAuthError('Please wait for your session to initialize.');
      return;
    }
    setAuthError(null);
    setIsSubmittingAuth(true);
    try {
      const endpoint = configured
        ? '/api/admin/unlock'
        : '/api/admin/claim-passcode';
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ passcode: passcodeInput.trim() }),
      });
      const payload = (await response.json()) as {
        adminToken?: string;
        error?: string;
      };
      if (!response.ok || !payload.adminToken) {
        throw new Error(payload.error ?? 'Unable to verify admin passcode.');
      }
      setConfigured(true);
      setPasscodeInput('');
      onAdminAuthenticated(payload.adminToken);
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Admin authentication failed.'
      );
    } finally {
      setIsSubmittingAuth(false);
    }
  };

  const handleUpdateUser = async (
    targetUserId: string,
    updates: { appRole?: 'admin' | 'member'; isSuspended?: boolean }
  ) => {
    if (!adminToken) return;
    setActionNotice(null);
    const response = await fetch(`/api/admin/users/${targetUserId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(updates),
    });
    const payload = (await response.json()) as {
      user?: UserProfile;
      error?: string;
    };
    if (response.ok && payload.user) {
      onUserUpdated(payload.user);
      setActionNotice(`Updated account settings for ${payload.user.name}.`);
      void fetchOverview();
    } else {
      setActionNotice(payload.error ?? 'Could not update user.');
    }
  };

  const handleGenerateResetCode = async (targetUserId: string) => {
    if (!adminToken) return;
    setActionNotice(null);
    setResetResult(null);
    const response = await fetch(`/api/admin/users/${targetUserId}/reset-code`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const payload = (await response.json()) as {
      email?: string;
      code?: string;
      error?: string;
    };
    if (response.ok && payload.email && payload.code) {
      setResetResult({ email: payload.email, code: payload.code });
      void fetchOverview();
    } else {
      setActionNotice(payload.error ?? 'Could not generate reset code.');
    }
  };

  const handleRemovePost = async (postId: string) => {
    if (!adminToken) return;
    setActionNotice(null);
    const response = await fetch(`/api/admin/posts/${postId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (response.ok) {
      onPostDeleted(postId);
      setActionNotice('Removed post from News Feed.');
      void fetchOverview();
    }
  };

  const handleResolveReport = async (
    reportId: string,
    action: 'dismiss' | 'remove_content' | 'suspend_user'
  ) => {
    if (!adminToken) return;
    setActionNotice(null);
    const response = await fetch(`/api/admin/reports/${reportId}`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ action }),
    });
    const payload = (await response.json()) as {
      report?: ModerationReport;
      error?: string;
    };
    if (response.ok && payload.report) {
      setActionNotice(payload.report.resolutionNote ?? 'Report updated.');
      if (action === 'remove_content' && payload.report.targetType === 'post') {
        onPostDeleted(payload.report.targetId);
      }
      await fetchOverview();
    } else {
      setActionNotice(payload.error ?? 'Could not process report.');
    }
  };

  const handleDownloadBackup = async () => {
    if (!adminToken || isExporting) return;
    setIsExporting(true);
    setActionNotice(null);
    try {
      const response = await fetch('/api/admin/export', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      if (!response.ok) {
        throw new Error('Could not export workspace backup.');
      }
      const data = await response.json();
      const blob = new Blob([JSON.stringify(data, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `chatter-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      setActionNotice('Downloaded sanitized workspace JSON backup.');
      void fetchOverview();
    } catch (err) {
      setActionNotice(
        err instanceof Error ? err.message : 'Backup export failed.'
      );
    } finally {
      setIsExporting(false);
    }
  };

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(
      (u) =>
        u.name.toLowerCase().includes(q) ||
        u.username.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
    );
  }, [users, userSearch]);

  const filteredAuditLogs = useMemo(() => {
    const q = auditSearch.trim().toLowerCase();
    if (!q) return auditLogs;
    return auditLogs.filter((entry) => {
      const actor = usersById[entry.actorId]?.name ?? entry.actorId;
      return (
        actor.toLowerCase().includes(q) ||
        entry.action.toLowerCase().includes(q) ||
        entry.targetLabel.toLowerCase().includes(q) ||
        entry.details.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, auditSearch, usersById]);

  const sortedPosts = useMemo(
    () => [...feedPosts].sort((a, b) => b.createdAt - a.createdAt),
    [feedPosts]
  );

  const pendingReportCount = useMemo(
    () => reports.filter((r) => r.status === 'pending').length,
    [reports]
  );

  if (!adminToken) {
    return (
      <main
        aria-label="Admin authentication"
        className="flex flex-1 items-center justify-center bg-[#F0F2F5] p-6 dark:bg-[#18191A]"
      >
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xs dark:border-[#3A3B3C] dark:bg-[#242526]">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-display text-lg font-bold text-[#050505] dark:text-[#E4E6EB]">
                {statusLoading
                  ? 'Checking Admin Console...'
                  : configured
                    ? 'Unlock Chatter Admin'
                    : 'Set Up Admin Console'}
              </h1>
              <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                {configured
                  ? 'Enter the server admin passcode to manage users, reports, and backups.'
                  : 'First-run setup: claim an admin passcode (6+ characters) to protect this console.'}
              </p>
            </div>
          </div>

          {!statusLoading && (
            <form onSubmit={handleClaimOrUnlock} className="mt-5 space-y-4">
              {authError && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
                >
                  {authError}
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-passcode"
                  className="mb-1.5 block text-xs font-semibold text-[#050505] dark:text-[#E4E6EB]"
                >
                  {configured ? 'Admin passcode' : 'Create admin passcode'}
                </label>
                <input
                  id="admin-passcode"
                  type="password"
                  required
                  minLength={configured ? 1 : 6}
                  value={passcodeInput}
                  onChange={(e) => setPasscodeInput(e.target.value)}
                  placeholder={
                    configured
                      ? 'Enter admin passcode'
                      : 'Choose a passcode (min 6 chars)'
                  }
                  className="w-full rounded-xl border border-slate-200 bg-[#F7F8FA] px-3.5 py-2.5 text-sm text-[#050505] focus:border-[#0084FF] focus:bg-white focus:outline-none dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#E4E6EB]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmittingAuth}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
              >
                <Lock className="h-4 w-4" />
                <span>
                  {isSubmittingAuth
                    ? 'Verifying...'
                    : configured
                      ? 'Unlock Admin Console'
                      : 'Claim & Unlock Admin'}
                </span>
              </button>
            </form>
          )}
        </div>
      </main>
    );
  }

  if (/^\/admin\/slots\/?$/.test(location.pathname)) return <SlotsAdmin users={users} token={adminToken} lock={onLockAdmin}/>;

  return (
    <main
      aria-label="Chatter Admin Console"
      className="chat-scroll flex-1 overflow-y-auto bg-[#F0F2F5] px-4 py-6 sm:px-8 dark:bg-[#18191A]"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-2xl font-bold tracking-tight text-[#050505] dark:text-[#E4E6EB]">
              Chatter Admin Console
            </h1>
            <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
              Signed in as {currentUser.name} · Manage accounts, moderation reports, audit logs, and backups
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void fetchOverview()}
              disabled={isLoadingOverview}
              aria-label="Refresh admin overview"
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#050505] transition-colors hover:bg-slate-50 disabled:opacity-50 dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingOverview ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={onLockAdmin}
              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-[#050505] transition-colors hover:bg-slate-50 dark:border-[#3A3B3C] dark:bg-[#242526] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
            >
              <Lock className="h-3.5 w-3.5" />
              <span>Lock admin</span>
            </button>
          </div>
        </div>

        {/* 4-Column Live Metrics Strip */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#3A3B3C] dark:bg-[#242526]">
            <p className="text-xs font-medium text-[#65676B] dark:text-[#B0B3B8]">
              Total Accounts
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
              {users.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#3A3B3C] dark:bg-[#242526]">
            <p className="text-xs font-medium text-[#65676B] dark:text-[#B0B3B8]">
              Active Online
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#16A34A] tabular-nums">
              {onlineUserIds.size}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#3A3B3C] dark:bg-[#242526]">
            <p className="text-xs font-medium text-[#65676B] dark:text-[#B0B3B8]">
              Messages Sent
            </p>
            <p className="mt-1 font-display text-2xl font-bold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
              {messages.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-[#3A3B3C] dark:bg-[#242526]">
            <p className="text-xs font-medium text-[#65676B] dark:text-[#B0B3B8]">
              Pending Reports
            </p>
            <p
              className={`mt-1 font-display text-2xl font-bold tabular-nums ${
                pendingReportCount > 0
                  ? 'text-[#DC2626]'
                  : 'text-[#050505] dark:text-[#E4E6EB]'
              }`}
            >
              {pendingReportCount}
            </p>
          </div>
        </div>

        {/* Sub-Tab Navigation */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 dark:border-[#3A3B3C] dark:bg-[#242526]"
        >
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'accounts'}
            onClick={() => setSubTab('accounts')}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'accounts'
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Accounts</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'moderation'}
            onClick={() => setSubTab('moderation')}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors tabular-nums ${
              subTab === 'moderation'
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            <Flag className="h-3.5 w-3.5" />
            <span>
              Moderation Queue{pendingReportCount > 0 ? ` (${pendingReportCount})` : ''}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'audit'}
            onClick={() => setSubTab('audit')}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors tabular-nums ${
              subTab === 'audit'
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            <ClipboardList className="h-3.5 w-3.5" />
            <span>Audit Logs ({auditLogs.length})</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'operations'}
            onClick={() => setSubTab('operations')}
            className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold transition-colors ${
              subTab === 'operations'
                ? 'bg-[#E7F3FF] text-[#0084FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                : 'text-[#65676B] hover:bg-[#F0F2F5] dark:text-[#B0B3B8] dark:hover:bg-[#3A3B3C]'
            }`}
          >
            <Activity className="h-3.5 w-3.5" />
            <span>Operations</span>
          </button>
        </div>

        {/* Notices */}
        {actionNotice && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            <span>{actionNotice}</span>
          </div>
        )}

        {resetResult && (
          <div
            role="status"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
          >
            Generated 15-minute password reset code for{' '}
            <span className="font-semibold">{resetResult.email}</span>:{' '}
            <span className="font-mono font-bold tracking-wider">
              {resetResult.code}
            </span>
          </div>
        )}

        {/* TAB 1: Accounts */}
        {subTab === 'accounts' && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#3A3B3C] dark:bg-[#242526]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
              <div>
                <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                  User Accounts
                </h2>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Manage member roles, email verification status, suspensions, and password reset codes
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#65676B] dark:text-[#B0B3B8]" />
                <input
                  type="search"
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  placeholder="Filter users..."
                  aria-label="Filter user accounts"
                  className="w-full rounded-xl bg-[#F0F2F5] py-2 pr-3 pl-9 text-xs text-[#050505] placeholder-[#65676B] focus:bg-white focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-[#F7F8FA] text-[#65676B] dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#B0B3B8]">
                  <tr>
                    <th className="px-5 py-3 font-semibold">User</th>
                    <th className="px-4 py-3 font-semibold">Email</th>
                    <th className="px-4 py-3 font-semibold">Role</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-5 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#3A3B3C]">
                  {filteredUsers.map((user) => {
                    const isSelf = user.id === currentUser.id;
                    return (
                      <tr
                        key={user.id}
                        className="hover:bg-[#F7F8FA]/70 dark:hover:bg-[#3A3B3C]/30"
                      >
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <Avatar
                              name={user.name}
                              src={user.avatarUrl}
                              accentColor={user.accentColor}
                              size="sm"
                              isOnline={
                                user.showActiveStatus && onlineUserIds.has(user.id)
                              }
                            />
                            <div>
                              <p className="font-semibold text-[#050505] dark:text-[#E4E6EB]">
                                {user.name}
                                {isSelf ? ' (You)' : ''}
                              </p>
                              <p className="text-[11px] text-[#65676B] dark:text-[#B0B3B8]">
                                @{user.username}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3">
                          <p className="text-[#050505] dark:text-[#E4E6EB]">
                            {user.email}
                          </p>
                          <p
                            className={`text-[11px] font-medium ${
                              user.emailVerified
                                ? 'text-[#16A34A]'
                                : 'text-[#65676B] dark:text-[#B0B3B8]'
                            }`}
                          >
                            {user.emailVerified ? 'Verified' : 'Unverified'}
                          </p>
                        </td>
                        <td className="px-4 py-3 font-medium text-[#050505] capitalize dark:text-[#E4E6EB]">
                          {user.appRole}
                        </td>
                        <td className="px-4 py-3">
                          {user.isSuspended ? (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#DC2626]">
                              <ShieldAlert className="h-3.5 w-3.5" />
                              <span>Suspended</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-semibold text-[#16A34A]">
                              <UserCheck className="h-3.5 w-3.5" />
                              <span>Active</span>
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                void handleUpdateUser(user.id, {
                                  appRole:
                                    user.appRole === 'admin' ? 'member' : 'admin',
                                })
                              }
                              className="whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#050505] hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                            >
                              {user.appRole === 'admin'
                                ? 'Make Member'
                                : 'Make Admin'}
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleGenerateResetCode(user.id)}
                              aria-label={`Generate reset code for ${user.name}`}
                              className="flex items-center gap-1 whitespace-nowrap rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#050505] hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                            >
                              <KeyRound className="h-3 w-3" />
                              <span>Reset code</span>
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleUpdateUser(user.id, {
                                    isSuspended: !user.isSuspended,
                                  })
                                }
                                className={`flex items-center gap-1 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                                  user.isSuspended
                                    ? 'bg-[#E7F3FF] text-[#0084FF] hover:bg-[#D5E9FF] dark:bg-[#0084FF]/20 dark:text-[#4599FF]'
                                    : 'bg-red-50 text-[#DC2626] hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300'
                                }`}
                              >
                                <UserX className="h-3 w-3" />
                                <span>
                                  {user.isSuspended ? 'Restore' : 'Suspend'}
                                </span>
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
          </section>
        )}

        {/* TAB 2: Moderation Queue + News Feed Moderation */}
        {subTab === 'moderation' && (
          <div className="space-y-6">
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#3A3B3C] dark:bg-[#242526]">
              <div className="border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
                <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                  Reported Content &amp; Users
                </h2>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Review member reports and take action to remove content, suspend accounts, or dismiss
                </p>
              </div>

              {reports.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  No reports submitted yet.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-[#3A3B3C]">
                  {reports.map((report) => {
                    const reporter = usersById[report.reporterId];
                    const owner = report.targetOwnerId
                      ? usersById[report.targetOwnerId]
                      : undefined;
                    const isPending = report.status === 'pending';

                    return (
                      <li
                        key={report.id}
                        className="flex flex-wrap items-start justify-between gap-4 px-5 py-4"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span
                              className={`font-bold uppercase tracking-wide ${
                                isPending
                                  ? 'text-[#DC2626]'
                                  : report.status === 'resolved'
                                    ? 'text-[#16A34A]'
                                    : 'text-[#65676B] dark:text-[#B0B3B8]'
                              }`}
                            >
                              {report.status}
                            </span>
                            <span className="text-[#65676B] dark:text-[#B0B3B8]">·</span>
                            <span className="font-semibold text-[#050505] capitalize dark:text-[#E4E6EB]">
                              {report.targetType} ({report.reason})
                            </span>
                            <span className="text-[#65676B] dark:text-[#B0B3B8]">·</span>
                            <span className="text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                              {formatDividerTimestamp(report.createdAt)}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-[#050505] dark:text-[#E4E6EB]">
                            &ldquo;{report.targetPreview}&rdquo;
                          </p>
                          <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                            Reported by {reporter?.name ?? 'Member'}
                            {owner ? ` · Author: ${owner.name}` : ''}
                            {report.details ? ` · Note: ${report.details}` : ''}
                          </p>
                          {!isPending && report.resolutionNote && (
                            <p className="text-[11px] font-medium text-[#16A34A]">
                              Resolution: {report.resolutionNote}
                            </p>
                          )}
                        </div>

                        {isPending && (
                          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                            {(report.targetType === 'post' ||
                              report.targetType === 'message') && (
                              <button
                                type="button"
                                onClick={() =>
                                  void handleResolveReport(report.id, 'remove_content')
                                }
                                className="rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626] hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300"
                              >
                                Remove content
                              </button>
                            )}
                            {report.targetOwnerId &&
                              report.targetOwnerId !== currentUser.id && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    void handleResolveReport(report.id, 'suspend_user')
                                  }
                                  className="rounded-lg border border-red-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#DC2626] hover:bg-red-50 dark:border-red-900/60 dark:text-red-300"
                                >
                                  Suspend user
                                </button>
                              )}
                            <button
                              type="button"
                              onClick={() =>
                                void handleResolveReport(report.id, 'dismiss')
                              }
                              className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-[#050505] hover:bg-[#F0F2F5] dark:border-[#3A3B3C] dark:text-[#E4E6EB] dark:hover:bg-[#3A3B3C]"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* News Feed Posts Moderation */}
            <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#3A3B3C] dark:bg-[#242526]">
              <div className="border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
                <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                  News Feed Moderation
                </h2>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Review all community posts and remove policy violations directly
                </p>
              </div>

              {sortedPosts.length === 0 ? (
                <p className="px-5 py-8 text-center text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  No News Feed posts to moderate.
                </p>
              ) : (
                <ul className="divide-y divide-slate-200 dark:divide-[#3A3B3C]">
                  {sortedPosts.map((post) => {
                    const author = usersById[post.authorId];
                    return (
                      <li
                        key={post.id}
                        className="flex items-center justify-between gap-4 px-5 py-3.5"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          {post.imageUrl ? (
                            <img
                              src={post.imageUrl}
                              alt="Post thumbnail"
                              referrerPolicy="no-referrer"
                              className="h-12 w-12 shrink-0 rounded-lg object-cover bg-slate-100 dark:bg-[#3A3B3C]"
                            />
                          ) : (
                            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[#F0F2F5] text-[10px] font-semibold text-[#65676B] dark:bg-[#3A3B3C] dark:text-[#B0B3B8]">
                              Text
                            </div>
                          )}
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#050505] dark:text-[#E4E6EB]">
                              {post.text || 'Photo post'}
                            </p>
                            <p className="truncate text-xs text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                              {author?.name ?? 'Member'} ·{' '}
                              {formatDividerTimestamp(post.createdAt)} ·{' '}
                              {post.likes.length}{' '}
                              {post.likes.length === 1 ? 'like' : 'likes'} ·{' '}
                              {post.comments.length}{' '}
                              {post.comments.length === 1 ? 'comment' : 'comments'}
                            </p>
                          </div>
                        </div>

                        <button
                          type="button"
                          onClick={() => void handleRemovePost(post.id)}
                          aria-label={`Remove post by ${author?.name ?? 'member'}`}
                          className="flex shrink-0 items-center gap-1.5 rounded-lg bg-red-50 px-3 py-1.5 text-xs font-semibold text-[#DC2626] transition-colors hover:bg-red-100 dark:bg-red-950/40 dark:text-red-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Remove</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>
        )}

        {/* TAB 3: Audit Logs */}
        {subTab === 'audit' && (
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white dark:border-[#3A3B3C] dark:bg-[#242526]">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-[#3A3B3C]">
              <div>
                <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                  Immutable Audit Logs
                </h2>
                <p className="text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Timestamped trail of admin privilege changes, suspensions, moderation actions, and exports
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-[#65676B] dark:text-[#B0B3B8]" />
                <input
                  type="search"
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  placeholder="Filter audit logs..."
                  aria-label="Filter audit logs"
                  className="w-full rounded-xl bg-[#F0F2F5] py-2 pr-3 pl-9 text-xs text-[#050505] placeholder-[#65676B] focus:bg-white focus:ring-2 focus:ring-[#0084FF] focus:outline-none dark:bg-[#3A3B3C] dark:text-[#E4E6EB] dark:placeholder-[#B0B3B8]"
                />
              </div>
            </div>

            {filteredAuditLogs.length === 0 ? (
              <p className="px-5 py-8 text-center text-xs text-[#65676B] dark:text-[#B0B3B8]">
                No audit log entries recorded yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-[#F7F8FA] text-[#65676B] dark:border-[#3A3B3C] dark:bg-[#18191A] dark:text-[#B0B3B8]">
                    <tr>
                      <th className="px-5 py-3 font-semibold">Timestamp</th>
                      <th className="px-4 py-3 font-semibold">Actor</th>
                      <th className="px-4 py-3 font-semibold">Action</th>
                      <th className="px-4 py-3 font-semibold">Target</th>
                      <th className="px-5 py-3 font-semibold">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 dark:divide-[#3A3B3C]">
                    {filteredAuditLogs.map((entry) => {
                      const actor = usersById[entry.actorId];
                      return (
                        <tr
                          key={entry.id}
                          className="hover:bg-[#F7F8FA]/70 dark:hover:bg-[#3A3B3C]/30"
                        >
                          <td className="px-5 py-3 whitespace-nowrap text-[#65676B] tabular-nums dark:text-[#B0B3B8]">
                            {formatDividerTimestamp(entry.createdAt)}
                          </td>
                          <td className="px-4 py-3 font-semibold text-[#050505] dark:text-[#E4E6EB]">
                            {actor?.name ?? entry.actorId}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] font-semibold text-[#0084FF] dark:text-[#4599FF]">
                            {entry.action}
                          </td>
                          <td className="px-4 py-3 text-[#050505] dark:text-[#E4E6EB]">
                            {entry.targetLabel}
                          </td>
                          <td className="px-5 py-3 text-[#65676B] dark:text-[#B0B3B8]">
                            {entry.details}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* TAB 4: Operations & Backup */}
        {subTab === 'operations' && (
          <div className="space-y-4">
            <section className="rounded-2xl bg-slate-900 p-5 text-white">
              <a href="/admin/slots" className="float-right rounded-lg bg-sky-200 px-3 py-2 text-sm font-semibold text-slate-900">Slots admin →</a><h2 className="text-lg font-bold">Service health</h2>
              <p className="mb-4 text-xs text-slate-300">Current hour and previous 23 hours · Refreshes every minute</p>
              {overview?.health ? <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {[
                  ['Call devices',['connected','Connected'],['recovered','Recovered after retry']],
                  ['Call issues',['failed','Connection failed'],['media','Camera or mic failed']],
                  ['Push requests',['fc_ok','Firebase accepted'],['fc_failed','Firebase failed'],['push_ok','Web accepted'],['push_failed','Web failed']],
                  ['App errors',['runtime','Script errors'],['rejection','Unhandled promises']]
                ].map(([name,...rows])=><div key={String(name)} className="rounded-xl bg-white/10 p-4">
                  <h3 className="mb-2 font-semibold text-sky-200">{name}</h3>
                  {(rows as string[][]).map(([key,label])=><div key={key} className="flex justify-between gap-2 py-1 text-sm"><span>{label}</span><strong>{overview.health?.[key]??0}</strong></div>)}
                </div>)}
              </div> : <p>{isLoadingOverview?'Loading…':'Health data unavailable'}</p>}
              <p className="mt-3 text-xs text-slate-300">Calls and errors count device reports. Push counts show provider responses. Delivery is unconfirmed.</p>
            </section>
            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#3A3B3C] dark:bg-[#242526]">
              <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                Server Operations &amp; Storage
              </h2>
              <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                Live WebSocket connections, verified user accounts, and persisted upload disk usage
              </p>

              <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Active Sockets
                  </p>
                  <p className="mt-1 font-display text-xl font-bold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
                    {overview?.activeSocketCount ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Verified Accounts
                  </p>
                  <p className="mt-1 font-display text-xl font-bold text-[#16A34A] tabular-nums">
                    {overview?.verifiedUserCount ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Push Devices
                  </p>
                  <p className="mt-1 font-display text-xl font-bold text-[#0084FF] tabular-nums dark:text-[#4599FF]">
                    {overview?.pushSubscriptionCount ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Uploaded Photos
                  </p>
                  <p className="mt-1 font-display text-xl font-bold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
                    {overview?.uploadCount ?? 0}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Upload Storage
                  </p>
                  <p className="mt-1 font-display text-xl font-bold text-[#050505] tabular-nums dark:text-[#E4E6EB]">
                    {overview
                      ? `${(overview.uploadBytes / (1024 * 1024)).toFixed(2)} MB`
                      : '0.00 MB'}
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#3A3B3C] dark:bg-[#242526]">
              <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                Production Infrastructure Status
              </h2>
              <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                Active runtime drivers and environment secret status across database, object storage, push, and email
              </p>

              <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Database Engine
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#16A34A]">
                    {overview?.productionStatus?.dbEngine === 'neon-postgres'
                      ? 'Neon PostgreSQL'
                      : 'Neon PostgreSQL'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Media Object Storage
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                    {overview?.productionStatus?.objectStorageDriver === 's3'
                      ? 'Cloud S3 / R2 Bucket'
                      : 'Local Persistent Disk'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Email Verification &amp; Resets
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                    {overview?.productionStatus?.emailProvider === 'resend'
                      ? 'Resend SMTP API'
                      : 'Preview Inline Codes'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Web Push (VAPID)
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                    {overview?.productionStatus?.vapidConfigured
                      ? 'Static Env VAPID Keys'
                      : 'Runtime Ephemeral Keys'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Admin Passcode
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#050505] dark:text-[#E4E6EB]">
                    {overview?.productionStatus?.adminPasscodeSource === 'env'
                      ? 'Configured via Secret Env'
                      : overview?.productionStatus?.adminPasscodeSource === 'claimed'
                        ? 'Claimed in Database'
                        : 'Unclaimed'}
                  </p>
                </div>
                <div className="rounded-xl border border-slate-200 bg-[#F7F8FA] p-3.5 dark:border-[#3A3B3C] dark:bg-[#18191A]">
                  <p className="text-[11px] font-medium text-[#65676B] dark:text-[#B0B3B8]">
                    Mobile Native Wrapper
                  </p>
                  <p className="mt-1 text-sm font-bold text-[#16A34A]">
                    PWA + Capacitor Ready
                  </p>
                </div>
              </div>
            </section>

            <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 dark:border-[#3A3B3C] dark:bg-[#242526]">
              <div>
                <h2 className="font-display text-base font-bold text-[#050505] dark:text-[#E4E6EB]">
                  Workspace JSON Backup
                </h2>
                <p className="mt-0.5 text-xs text-[#65676B] dark:text-[#B0B3B8]">
                  Export a sanitized snapshot of users, conversations, messages, News Feed posts, reports, and audit logs. Password hashes and reset codes are stripped.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleDownloadBackup()}
                disabled={isExporting}
                className="flex shrink-0 items-center gap-2 rounded-xl bg-[#0084FF] px-4 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-[#0073E6] disabled:opacity-50"
              >
                <Download className="h-4 w-4" />
                <span>
                  {isExporting ? 'Preparing backup...' : 'Download JSON Backup'}
                </span>
              </button>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}

