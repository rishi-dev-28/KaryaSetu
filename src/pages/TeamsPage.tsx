import React, { useEffect, useState } from 'react';
import { ArrowLeft, Copy, Link2, Loader2, Mail, Plus, UserMinus } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  Profile,
  ProjectSummary,
  TaskItem,
  TeamInvitationInfo,
  TeamMemberInfo,
  TeamSummary,
} from '../shared/types';
import { formatShortDate } from '../lib/format';
import {
  Avatar,
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  Modal,
  Select,
  SuccessBanner,
  Textarea,
  getStatusColorClass,
} from '../components/ui';

export function TeamsPage({
  profile,
  refreshKey,
  initialInviteToken,
  onInviteTokenConsumed,
  onSelectTask,
  onNewTeamTask,
  onTeamsUpdated,
}: {
  profile: Profile;
  refreshKey: number;
  initialInviteToken?: string | null;
  onInviteTokenConsumed?: () => void;
  onSelectTask: (id: number) => void;
  onNewTeamTask: (teamId: number) => void;
  onTeamsUpdated: () => void;
}) {
  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitationInfo[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [joinToken, setJoinToken] = useState('');
  const [selectedTeamId, setSelectedTeamId] = useState<number | null>(null);

  useEffect(() => {
    if (!initialInviteToken) return;
    setSelectedTeamId(null);
    setJoinToken(initialInviteToken);
    setError(null);
    setNotice('Invitation link loaded below. Click "Join team" to accept your invite.');
    onInviteTokenConsumed?.();
  }, [initialInviteToken, onInviteTokenConsumed]);

  const loadTeams = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/teams');
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not load teams.');
      setTeams(json.teams ?? []);
      setInvitations(json.invitations ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load teams.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadTeams();
  }, [refreshKey]);

  const handleRespondInvite = async (token: string, action: 'accept' | 'decline') => {
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch('/api/invitations/respond', {
        method: 'POST',
        body: JSON.stringify({ token, action }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not process invitation.');
      setNotice(action === 'accept' ? 'You joined the team.' : 'Invitation declined.');
      setJoinToken('');
      await loadTeams();
      onTeamsUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not process invitation.');
    }
  };

  if (selectedTeamId !== null) {
    return (
      <TeamWorkspaceView
        profile={profile}
        teamId={selectedTeamId}
        refreshKey={refreshKey}
        onBack={() => {
          setSelectedTeamId(null);
          loadTeams();
        }}
        onSelectTask={onSelectTask}
        onNewTeamTask={onNewTeamTask}
        onUpdated={onTeamsUpdated}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">My Teams</h1>
          <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
            Collaborate in role-based team workspaces with shared projects and assigned tasks.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          Create team
        </Button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />

      {/* Pending invitations */}
      {invitations.length > 0 && (
        <section className="bg-white dark:bg-[#111827] border border-[#CCFBF1] dark:border-[#115E59] rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Pending invitations</h2>
          <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
            {invitations.map((inv) => (
              <li
                key={inv.id}
                className="py-3 flex flex-wrap items-center justify-between gap-3 text-sm"
              >
                <div>
                  <p className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{inv.teamName}</p>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    Role: {inv.role} · Expires {formatShortDate(inv.expiresAt)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleRespondInvite(inv.token, 'accept')}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleRespondInvite(inv.token, 'decline')}
                  >
                    Decline
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {loading && teams.length === 0 ? (
        <LoadingState label="Loading teams..." />
      ) : teams.length === 0 ? (
        <EmptyState
          title="No teams yet"
          description="Create a team to collaborate on projects, or accept an invitation from a teammate."
          action={
            <Button size="sm" onClick={() => setCreateOpen(true)}>
              Create your first team
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {teams.map((team) => (
            <button
              key={team.id}
              type="button"
              onClick={() => setSelectedTeamId(team.id)}
              className="text-left bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#0F766E] dark:hover:border-[#2DD4BF] rounded-xl p-5 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">{team.name}</h2>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 capitalize">{team.role}</p>
                </div>
                <Avatar name={team.name} src={team.imageUrl} size="sm" />
              </div>
              {team.description && (
                <p className="text-xs text-[#475569] dark:text-[#CBD5E1] mt-3 line-clamp-2 leading-relaxed">
                  {team.description}
                </p>
              )}
              <div className="mt-4 pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums flex items-center gap-2">
                <span>
                  {team.memberCount} {team.memberCount === 1 ? 'member' : 'members'}
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  {team.projectCount} {team.projectCount === 1 ? 'project' : 'projects'}
                </span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Join by invite token */}
      <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-5">
        <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Have an invitation code?</h2>
        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
          Paste the secure code shared with your email address ({profile.email}).
        </p>
        <form
          className="flex flex-wrap gap-2 mt-3 max-w-md"
          onSubmit={(e) => {
            e.preventDefault();
            if (joinToken.trim()) handleRespondInvite(joinToken.trim(), 'accept');
          }}
        >
          <Input
            value={joinToken}
            onChange={(e) => setJoinToken(e.target.value)}
            placeholder="Paste invitation token"
            className="flex-1 min-w-[200px] font-mono text-xs"
          />
          <Button type="submit" size="sm" variant="secondary" disabled={!joinToken.trim()}>
            Join team
          </Button>
        </form>
      </section>

      <CreateTeamModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(teamId) => {
          loadTeams();
          onTeamsUpdated();
          setSelectedTeamId(teamId);
        }}
      />
    </div>
  );
}

function CreateTeamModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (id: number) => void;
}) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setDescription('');
    setError(null);
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Team name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch('/api/teams', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          description: description.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Could not create team.');
        return;
      }
      onCreated(json.team.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create team.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} title="Create team" onClose={onClose} maxWidth="max-w-md">
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner message={error} onDismiss={() => setError(null)} />
        <div>
          <FieldLabel htmlFor="team-name" required>
            Team name
          </FieldLabel>
          <Input
            id="team-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Robotics Club Core"
            required
          />
        </div>
        <div>
          <FieldLabel htmlFor="team-desc">Description</FieldLabel>
          <Textarea
            id="team-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="What is this team working on?"
          />
        </div>
        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Create team
          </Button>
        </div>
      </form>
    </Modal>
  );
}

function TeamWorkspaceView({
  profile,
  teamId,
  refreshKey,
  onBack,
  onSelectTask,
  onNewTeamTask,
  onUpdated,
}: {
  profile: Profile;
  teamId: number;
  refreshKey: number;
  onBack: () => void;
  onSelectTask: (id: number) => void;
  onNewTeamTask: (teamId: number) => void;
  onUpdated: () => void;
}) {
  const [team, setTeam] = useState<{
    id: number;
    name: string;
    description: string | null;
    role: 'admin' | 'member';
  } | null>(null);
  const [members, setMembers] = useState<TeamMemberInfo[]>([]);
  const [invitations, setInvitations] = useState<TeamInvitationInfo[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'member' | 'admin'>('member');
  const [inviting, setInviting] = useState(false);
  const [resendingId, setResendingId] = useState<number | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TeamMemberInfo | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/teams/${teamId}`);
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not load team.');
      setTeam(json.team);
      setMembers(json.members ?? []);
      setInvitations(json.invitations ?? []);
      setProjects(json.projects ?? []);
      setTasks(json.tasks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load team.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [teamId, refreshKey]);

  const isAdmin = team?.role === 'admin';

  const copyText = async (text: string, successLabel: string) => {
    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error('Clipboard access unavailable');
      }
      await navigator.clipboard.writeText(text);
      setError(null);
      setNotice(successLabel);
    } catch {
      setError(`Could not copy automatically. Please copy manually: ${text}`);
    }
  };

  const buildInviteUrl = (token: string) =>
    `${window.location.origin}/?invite=${encodeURIComponent(token)}`;

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetEmail = inviteEmail.trim();
    if (!targetEmail) return;
    setInviting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/teams/${teamId}/invitations`, {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail, role: inviteRole }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not send invitation.');
      setInviteEmail('');
      const emailResult = json.emailResult as
        | { ok?: boolean; provider?: string; status?: string; error?: string }
        | undefined;
      if (emailResult?.ok) {
        setNotice(`Invitation emailed to ${targetEmail}. You can also share the invite link below.`);
      } else if (emailResult) {
        setError(
          `Pending invitation saved for ${targetEmail}, but the email could not be delivered: ${
            emailResult.error ?? 'Email delivery failed.'
          } Use "Copy link" below to share the invitation directly.`,
        );
      } else {
        setNotice(`Invitation saved for ${targetEmail}. Share the invite link below.`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send invitation.');
    } finally {
      setInviting(false);
    }
  };

  const handleResendInvite = async (inviteId: number, invitedEmail: string) => {
    setResendingId(inviteId);
    setError(null);
    setNotice(null);
    try {
      const res = await authFetch(`/api/teams/${teamId}/invitations/${inviteId}/resend`, {
        method: 'POST',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not resend invitation.');
      const emailResult = json.emailResult as
        | { ok?: boolean; provider?: string; status?: string; error?: string }
        | undefined;
      if (emailResult?.ok) {
        setNotice(`Invitation email resent to ${invitedEmail}.`);
      } else {
        setError(
          `Could not email ${invitedEmail}: ${
            emailResult?.error ?? 'Email delivery failed.'
          } Use "Copy link" to share the invite directly.`,
        );
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend invitation.');
    } finally {
      setResendingId(null);
    }
  };

  const handleRoleChange = async (member: TeamMemberInfo, role: 'admin' | 'member') => {
    setError(null);
    try {
      const res = await authFetch(`/api/teams/${teamId}/members/${member.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not update role.');
      await load();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update role.');
    }
  };

  const handleRemoveMember = async () => {
    if (!removeTarget) return;
    setError(null);
    try {
      const res = await authFetch(`/api/teams/${teamId}/members/${removeTarget.id}`, {
        method: 'DELETE',
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not remove member.');
      setRemoveTarget(null);
      if (removeTarget.profileId === profile.id) {
        onUpdated();
        onBack();
        return;
      }
      await load();
      onUpdated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not remove member.');
    }
  };

  const handleRevokeInvite = async (inviteId: number) => {
    setError(null);
    try {
      const res = await authFetch(`/api/teams/${teamId}/invitations/${inviteId}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('Could not revoke invitation.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not revoke invitation.');
    }
  };

  if (loading && !team) return <LoadingState label="Loading team workspace..." />;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] mb-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            All teams
          </button>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">{team?.name}</h1>
          {team?.description && (
            <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">{team.description}</p>
          )}
        </div>
        {isAdmin && (
          <Button onClick={() => onNewTeamTask(teamId)}>
            <Plus className="h-4 w-4" />
            Assign team task
          </Button>
        )}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />
      <SuccessBanner message={notice} onDismiss={() => setNotice(null)} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-6">
          <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">
              Team tasks ({tasks.length})
            </h2>
            {tasks.length === 0 ? (
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-3">
                No tasks assigned in this team yet.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {tasks.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => onSelectTask(t.id)}
                      className="w-full py-3 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 -mx-2 px-2 rounded-lg"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">{t.title}</p>
                        <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                          {t.assignees.length > 0
                            ? t.assignees.map((a) => a.fullName).join(', ')
                            : 'Unassigned'}
                          {t.projectName ? ` · ${t.projectName}` : ''}
                        </p>
                      </div>
                      <span
                        className={`text-xs shrink-0 ${getStatusColorClass(
                          t.isOverdue ? 'Overdue' : t.status,
                        )}`}
                      >
                        {t.isOverdue ? 'Overdue' : t.status}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">
              Team projects ({projects.length})
            </h2>
            {projects.length === 0 ? (
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-3">No projects in this team yet.</p>
            ) : (
              <div className="space-y-4">
                {projects.map((p) => (
                  <div key={p.id}>
                    <div className="flex items-baseline justify-between text-sm mb-1.5">
                      <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{p.name}</span>
                      <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                        {p.progress}% ({p.completedTasks}/{p.totalTasks})
                      </span>
                    </div>
                    <div className="h-2 w-full bg-[#F1F5F9] dark:bg-[#1E293B] rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#0F766E] dark:bg-[#14B8A6] rounded-full"
                        style={{ width: `${p.progress}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        <div className="lg:col-span-5 space-y-6">
          <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-4">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Members ({members.length})
            </h2>
            <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
              {members.map((m) => (
                <li key={m.id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Avatar name={m.fullName} src={m.avatarUrl} size="sm" />
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                        {m.fullName}
                        {m.profileId === profile.id ? ' (You)' : ''}
                      </p>
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8] truncate">{m.email}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {isAdmin ? (
                      <Select
                        aria-label={`Role for ${m.fullName}`}
                        value={m.role}
                        onChange={(e) =>
                          handleRoleChange(m, e.target.value as 'admin' | 'member')
                        }
                        className="text-xs py-1 px-2 w-auto"
                      >
                        <option value="member">Member</option>
                        <option value="admin">Admin</option>
                      </Select>
                    ) : (
                      <span className="text-xs text-[#64748B] dark:text-[#94A3B8] capitalize">{m.role}</span>
                    )}
                    {(isAdmin || m.profileId === profile.id) && (
                      <button
                        type="button"
                        onClick={() => setRemoveTarget(m)}
                        aria-label={`Remove ${m.fullName}`}
                        className="p-1.5 text-[#64748B] dark:text-[#94A3B8] hover:text-[#B91C1C] rounded-lg hover:bg-[#FEF2F2] dark:hover:bg-[#450A0A]/50"
                      >
                        <UserMinus className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>

          {isAdmin && (
            <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-4">
              <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Invite member</h2>
              <form onSubmit={handleInvite} className="space-y-3">
                <Input
                  type="email"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="teammate@example.com"
                  required
                />
                <div className="flex gap-2">
                  <Select
                    aria-label="Invited member role"
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as 'admin' | 'member')}
                    className="w-32 text-xs"
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </Select>
                  <Button type="submit" size="sm" className="flex-1" disabled={inviting}>
                    {inviting ? 'Sending...' : 'Send invite'}
                  </Button>
                </div>
              </form>

              {invitations.length > 0 && (
                <div className="pt-3 border-t border-[#E2E8F0] dark:border-[#1E293B] space-y-2">
                  <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8]">Pending invitations</h3>
                  <ul className="space-y-2 text-xs">
                    {invitations.map((inv) => (
                      <li
                        key={inv.id}
                        className="rounded-lg border border-[#E2E8F0] dark:border-[#1E293B] p-2.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                            {inv.invitedEmail}
                          </span>
                          <span className="text-[#64748B] dark:text-[#94A3B8] capitalize">{inv.role}</span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() =>
                                copyText(
                                  buildInviteUrl(inv.token),
                                  `Invite link copied for ${inv.invitedEmail}.`,
                                )
                              }
                              className="inline-flex items-center gap-1 font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                            >
                              <Link2 className="h-3 w-3" />
                              Copy link
                            </button>
                            <button
                              type="button"
                              disabled={resendingId === inv.id}
                              onClick={() => handleResendInvite(inv.id, inv.invitedEmail)}
                              className="inline-flex items-center gap-1 text-[#334155] dark:text-[#CBD5E1] hover:text-[#0F766E] dark:hover:text-[#2DD4BF] hover:underline disabled:opacity-50"
                            >
                              {resendingId === inv.id ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Mail className="h-3 w-3" />
                              )}
                              {resendingId === inv.id ? 'Sending...' : 'Resend email'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                copyText(inv.token, 'Invitation token copied to clipboard.')
                              }
                              className="inline-flex items-center gap-1 text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] hover:underline font-mono"
                            >
                              <Copy className="h-3 w-3" />
                              Token
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRevokeInvite(inv.id)}
                            className="text-[#B91C1C] dark:text-[#F87171] hover:underline"
                          >
                            Revoke
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(removeTarget)}
        title={removeTarget?.profileId === profile.id ? 'Leave team' : 'Remove member'}
        message={
          removeTarget?.profileId === profile.id
            ? `Are you sure you want to leave "${team?.name}"?`
            : `Remove ${removeTarget?.fullName} from "${team?.name}"?`
        }
        confirmLabel={removeTarget?.profileId === profile.id ? 'Leave team' : 'Remove'}
        onConfirm={handleRemoveMember}
        onCancel={() => setRemoveTarget(null)}
      />
    </div>
  );
}
