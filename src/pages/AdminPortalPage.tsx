import React, { useCallback, useEffect, useState } from 'react';
import { ArrowLeft, Loader2, LogOut, Mail, Shield } from 'lucide-react';
import { auth, signInWithGoogle } from '../lib/firebase';
import type { AdminDashboardData, FeedbackItem } from '../shared/types';
import { FEEDBACK_STATUSES } from '../shared/types';
import type { ThemeMode } from '../lib/theme';
import { formatRelativeTime } from '../lib/format';
import {
  Button,
  ErrorBanner,
  FieldLabel,
  Footer,
  Input,
  LoadingState,
  Select,
  SuccessBanner,
  ThemeToggle,
  getStatusColorClass,
} from '../components/ui';

type AdminTab = 'overview' | 'feedback' | 'users' | 'emails';

export function AdminPortalPage({
  theme,
  onToggleTheme,
  onBackToApp,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onBackToApp: () => void;
}) {
  // Admin session token held strictly in JS memory (never localStorage)
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmailLabel, setAdminEmailLabel] = useState<string | null>(null);

  const [needsFirstRunSetup, setNeedsFirstRunSetup] = useState<boolean | null>(null);
  const [configuredViaEnv, setConfiguredViaEnv] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [testEmail, setTestEmail] = useState('');
  const [testingEmail, setTestingEmail] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/status');
      const json = await res.json();
      if (!res.ok) return;
      setNeedsFirstRunSetup(Boolean(json.needsFirstRunSetup));
      setConfiguredViaEnv(Boolean(json.configuredViaEnv));
      if (json.adminEmailHint && !email) setEmail(json.adminEmailHint);
    } catch {
      // ignore transient
    }
  }, [email]);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const loadDashboard = useCallback(async (token: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (res.status === 401 || res.status === 403) {
        setAdminToken(null);
        setAuthError(json.error ?? 'Admin access denied.');
        return;
      }
      if (!res.ok) throw new Error(json.error ?? 'Could not load admin console.');
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load admin console.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (adminToken) {
      loadDashboard(adminToken);
    }
  }, [adminToken, loadDashboard]);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (needsFirstRunSetup && password !== confirmPassword) {
      setAuthError('Passwords do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const endpoint = needsFirstRunSetup ? '/api/admin/setup' : '/api/admin/login';
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error ?? 'Authentication failed.');
        return;
      }
      setPassword('');
      setConfirmPassword('');
      setNeedsFirstRunSetup(false);
      setAdminToken(json.token);
      setAdminEmailLabel(json.email);
      setTestEmail(json.email);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleAdminSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
      const user = auth.currentUser;
      if (!user) throw new Error('Google sign-in did not complete.');
      const token = await user.getIdToken();
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) {
        setAuthError(json.error ?? 'This Google account is not an administrator.');
        return;
      }
      setAdminToken(token);
      setAdminEmailLabel(user.email ?? 'Admin');
      setTestEmail(user.email ?? '');
      setData(json);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Could not verify admin Google account.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleFeedbackUpdate = async (id: number, status: string, notes: string) => {
    if (!adminToken) return;
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/admin/feedback/${id}`, {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ status, resolutionNotes: notes.trim() || null }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not update feedback.');
      setNotice('Feedback updated. User notified in-app and via email.');
      await loadDashboard(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update feedback.');
    }
  };

  const handleSendTestEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminToken || !testEmail.trim()) return;
    setTestingEmail(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch('/api/admin/test-email', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email: testEmail.trim() }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not send test email.');
      setNotice(`Test email queued via ${String(json.provider).toUpperCase()}. Check the inbox and Email Log tab.`);
      await loadDashboard(adminToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send test email.');
    } finally {
      setTestingEmail(false);
    }
  };

  const handleSignOut = () => {
    setAdminToken(null);
    setData(null);
    setAdminEmailLabel(null);
    setPassword('');
    setNotice(null);
    setError(null);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F1F5F9]">
      <header className="border-b border-[#E2E8F0] dark:border-[#1E293B] bg-white dark:bg-[#0F172A]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onBackToApp}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[#475569] dark:text-[#CBD5E1] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
            >
              <ArrowLeft className="h-4 w-4" />
              Back to KaryaSetu
            </button>
          </div>
          <div className="flex items-center gap-2.5">
            <ThemeToggle theme={theme} onToggle={onToggleTheme} compact />
            {adminToken && (
              <Button size="sm" variant="secondary" onClick={handleSignOut}>
                <LogOut className="h-3.5 w-3.5" />
                Sign out
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-10">
        {!adminToken ? (
          <div className="max-w-md mx-auto mt-6 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-7 space-y-5">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-lg bg-[#F0FDFA] dark:bg-[#134E4A]/50 text-[#0F766E] dark:text-[#5EEAD4]">
                <Shield className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-[#0F172A] dark:text-[#F8FAFC]">
                  {needsFirstRunSetup ? 'Set up admin access' : 'Admin portal login'}
                </h1>
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-1 leading-relaxed">
                  {needsFirstRunSetup
                    ? 'Claim the one-time admin password for this workspace. You can override it anytime via ADMIN_PASSCODE in Settings → Secrets.'
                    : configuredViaEnv
                      ? 'Sign in with your configured admin email and ADMIN_PASSCODE.'
                      : 'Sign in with your administrator email and password to manage feedback, users, and email notifications.'}
                </p>
              </div>
            </div>

            <ErrorBanner message={authError} onDismiss={() => setAuthError(null)} />

            {needsFirstRunSetup === null ? (
              <LoadingState label="Checking admin configuration..." />
            ) : (
              <form onSubmit={handlePasswordSubmit} className="space-y-4">
                <div>
                  <FieldLabel htmlFor="admin-email" required>
                    Admin email
                  </FieldLabel>
                  <Input
                    id="admin-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@example.com"
                    required
                  />
                </div>
                <div>
                  <FieldLabel htmlFor="admin-password" required>
                    {needsFirstRunSetup ? 'Create admin password' : 'Password'}
                  </FieldLabel>
                  <Input
                    id="admin-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 8 characters"
                    minLength={8}
                    required
                  />
                </div>
                {needsFirstRunSetup && (
                  <div>
                    <FieldLabel htmlFor="admin-password-confirm" required>
                      Confirm password
                    </FieldLabel>
                    <Input
                      id="admin-password-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      minLength={8}
                      required
                    />
                  </div>
                )}
                <Button type="submit" className="w-full" disabled={authBusy}>
                  {authBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                  {needsFirstRunSetup ? 'Claim admin access' : 'Sign in to admin portal'}
                </Button>
              </form>
            )}

            <div className="relative pt-2">
              <div className="border-t border-[#E2E8F0] dark:border-[#1E293B]" />
              <p className="text-center text-xs text-[#64748B] dark:text-[#94A3B8] mt-4 mb-3">
                Or verify with an authorized Google account
              </p>
              <Button
                type="button"
                variant="secondary"
                className="w-full"
                onClick={handleGoogleAdminSignIn}
                disabled={authBusy}
              >
                Continue with Google
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">
                  Admin Console
                </h1>
                <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
                  Signed in as {adminEmailLabel}
                </p>
              </div>
              <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-[#1E293B] rounded-lg overflow-x-auto">
                {(
                  [
                    { id: 'overview', label: 'Overview' },
                    { id: 'feedback', label: 'Feedback' },
                    { id: 'users', label: 'Users & teams' },
                    { id: 'emails', label: 'Email log' },
                  ] as Array<{ id: AdminTab; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      tab === item.id
                        ? 'bg-white dark:bg-[#0F172A] text-[#0F172A] dark:text-[#F8FAFC] shadow-xs'
                        : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            <ErrorBanner message={error} onDismiss={() => setError(null)} />
            <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />

            {loading && !data ? (
              <LoadingState label="Loading admin console..." />
            ) : data ? (
              <>
                {tab === 'overview' && (
                  <div className="space-y-6">
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl divide-y sm:divide-y-0 divide-x divide-[#E2E8F0] dark:divide-[#1E293B] overflow-hidden">
                      {[
                        { label: 'Users', value: data.stats.totalUsers },
                        { label: 'Teams', value: data.stats.totalTeams },
                        { label: 'Projects', value: data.stats.totalProjects },
                        { label: 'Tasks', value: data.stats.totalTasks },
                        { label: 'Open feedback', value: data.stats.openFeedback },
                        { label: 'Emails sent', value: data.stats.emailsSent },
                      ].map((stat) => (
                        <div key={stat.label} className="px-5 py-4">
                          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{stat.label}</p>
                          <p className="text-2xl font-bold mt-1 tabular-nums text-[#0F172A] dark:text-[#F8FAFC]">
                            {stat.value}
                          </p>
                        </div>
                      ))}
                    </div>

                    <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-4">
                      <div className="flex items-start gap-3">
                        <Mail className="h-5 w-5 text-[#0F766E] dark:text-[#2DD4BF] mt-0.5 shrink-0" />
                        <div className="space-y-1">
                          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                            Email notification delivery
                          </h2>
                          {data.emailProvider.configured ? (
                            <p className="text-xs text-[#15803D] dark:text-[#4ADE80] leading-relaxed">
                              Active via {data.emailProvider.provider.toUpperCase()} (from{' '}
                              {data.emailProvider.from}).
                              {data.emailProvider.usingSandboxSender
                                ? ' Because no verified custom domain is set, Resend uses its sandbox sender (onboarding@resend.dev), which only delivers to your Resend account email. To email all team members, verify a domain in Resend and set RESEND_FROM, or configure SMTP.'
                                : ' Users and team members receive email alerts automatically.'}
                            </p>
                          ) : (
                            <p className="text-xs text-[#B45309] dark:text-[#FBBF24] leading-relaxed">
                              Not connected yet. To send real emails to users and team members, add{' '}
                              <span className="font-mono">RESEND_API_KEY</span> or{' '}
                              <span className="font-mono">
                                SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM
                              </span>{' '}
                              in Settings → Secrets. Until then, notifications still deliver in-app
                              and are recorded in the Email Log.
                            </p>
                          )}
                        </div>
                      </div>

                      <form
                        onSubmit={handleSendTestEmail}
                        className="flex flex-wrap items-center gap-2 max-w-md pt-2"
                      >
                        <Input
                          type="email"
                          value={testEmail}
                          onChange={(e) => setTestEmail(e.target.value)}
                          placeholder="recipient@example.com"
                          className="flex-1 min-w-[200px]"
                          required
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={testingEmail || !data.emailProvider.configured}
                        >
                          {testingEmail ? 'Sending...' : 'Send test email'}
                        </Button>
                      </form>
                    </div>
                  </div>
                )}

                {tab === 'feedback' && (
                  <div className="space-y-3">
                    {data.feedback.length === 0 ? (
                      <p className="text-sm text-[#64748B] dark:text-[#94A3B8]">
                        No feedback submissions yet.
                      </p>
                    ) : (
                      data.feedback.map((item) => (
                        <AdminFeedbackCard
                          key={item.id}
                          item={item}
                          onUpdate={handleFeedbackUpdate}
                        />
                      ))
                    )}
                  </div>
                )}

                {tab === 'users' && (
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <section className="lg:col-span-7 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl overflow-x-auto">
                      <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          Registered users ({data.users.length})
                        </h2>
                      </div>
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-[#64748B] dark:text-[#94A3B8]">
                            <th className="py-2.5 px-4">User</th>
                            <th className="py-2.5 px-4">Role / Course</th>
                            <th className="py-2.5 px-4">Email alerts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                          {data.users.map((u) => (
                            <tr key={u.id}>
                              <td className="py-2.5 px-4">
                                <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">
                                  {u.fullName}
                                  {u.isPlatformAdmin ? ' · Admin' : ''}
                                </p>
                                <p className="text-[#64748B] dark:text-[#94A3B8]">{u.email}</p>
                              </td>
                              <td className="py-2.5 px-4 text-[#475569] dark:text-[#CBD5E1]">
                                {[u.designation, u.courseOrOrg].filter(Boolean).join(' · ') || '—'}
                              </td>
                              <td className="py-2.5 px-4 text-[#475569] dark:text-[#CBD5E1]">
                                {u.emailNotificationsEnabled ? 'Enabled' : 'Muted'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </section>

                    <section className="lg:col-span-5 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                          Teams ({data.teams.length})
                        </h2>
                      </div>
                      <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
                        {data.teams.map((t) => (
                          <li key={t.id} className="px-5 py-3 flex items-center justify-between">
                            <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                              {t.name}
                            </span>
                            <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                              {t.memberCount} members · {t.projectCount} projects
                            </span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  </div>
                )}

                {tab === 'emails' && (
                  <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl overflow-x-auto">
                    {data.emailLogs.length === 0 ? (
                      <p className="p-6 text-sm text-[#64748B] dark:text-[#94A3B8]">
                        No email notification events recorded yet.
                      </p>
                    ) : (
                      <table className="w-full text-left text-xs border-collapse min-w-[680px]">
                        <thead>
                          <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-[#64748B] dark:text-[#94A3B8]">
                            <th className="py-3 px-4">Recipient</th>
                            <th className="py-3 px-4">Subject</th>
                            <th className="py-3 px-4">Status</th>
                            <th className="py-3 px-4 text-right">Time</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                          {data.emailLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="py-3 px-4 text-[#0F172A] dark:text-[#F8FAFC]">
                                {log.recipientEmail}
                              </td>
                              <td className="py-3 px-4 text-[#334155] dark:text-[#CBD5E1]">
                                <span className="block truncate max-w-[300px]">{log.subject}</span>
                                {log.errorMessage && (
                                  <span className="text-[11px] text-[#B45309] dark:text-[#FBBF24] block truncate max-w-[300px]">
                                    {log.errorMessage}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 capitalize text-[#475569] dark:text-[#CBD5E1]">
                                {log.status.replace('_', ' ')}
                              </td>
                              <td className="py-3 px-4 text-right text-[#64748B] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                                {formatRelativeTime(log.createdAt)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}
              </>
            ) : null}
          </div>
        )}
      </main>

      <Footer />
    </div>
  );
}

function AdminFeedbackCard({
  item,
  onUpdate,
}: {
  item: FeedbackItem;
  onUpdate: (id: number, status: string, notes: string) => void;
}) {
  const [status, setStatus] = useState(item.status);
  const [notes, setNotes] = useState(item.resolutionNotes ?? '');

  return (
    <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-5 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">{item.title}</h3>
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
            {item.category} · {item.authorName} ({item.authorEmail}) ·{' '}
            {formatRelativeTime(item.createdAt)}
          </p>
        </div>
        <span className={`text-xs font-medium shrink-0 ${getStatusColorClass(item.status)}`}>
          {item.status}
        </span>
      </div>
      <p className="text-sm text-[#334155] dark:text-[#CBD5E1] whitespace-pre-wrap">
        {item.description}
      </p>
      <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B]">
        <Select
          value={status}
          onChange={(e) => setStatus(e.target.value as FeedbackItem['status'])}
          className="text-xs py-1.5 w-auto min-w-[140px]"
        >
          {FEEDBACK_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        <Input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Resolution note (sent to user by email)"
          className="text-xs py-1.5 flex-1 min-w-[200px]"
        />
        <Button size="sm" onClick={() => onUpdate(item.id, status, notes)}>
          Save & notify
        </Button>
      </div>
    </div>
  );
}
