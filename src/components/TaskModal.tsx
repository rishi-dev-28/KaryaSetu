import React, { useEffect, useState } from 'react';
import { ExternalLink, Loader2, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type ActivityLogItem,
  type ProjectSummary,
  type TaskCommentItem,
  type TaskItem,
  type TeamMemberInfo,
  type TeamSummary,
} from '../shared/types';
import {
  formatDateTime,
  formatRelativeTime,
  getSafeHref,
  toDatetimeLocalValue,
} from '../lib/format';
import {
  Avatar,
  Button,
  ConfirmDialog,
  ErrorBanner,
  FieldLabel,
  Input,
  Modal,
  Select,
  Textarea,
  getPriorityColorClass,
  getStatusColorClass,
} from './ui';

export function TaskFormModal({
  open,
  task,
  teams,
  projects,
  defaultTeamId,
  defaultProjectId,
  onClose,
  onSaved,
}: {
  open: boolean;
  task: TaskItem | null;
  teams: TeamSummary[];
  projects: ProjectSummary[];
  defaultTeamId?: number | null;
  defaultProjectId?: number | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const adminTeams = teams.filter((t) => t.role === 'admin');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<string>('Personal');
  const [priority, setPriority] = useState<string>('Medium');
  const [status, setStatus] = useState<string>('To Do');
  const [startDate, setStartDate] = useState('');
  const [deadline, setDeadline] = useState('');
  const [referenceUrl, setReferenceUrl] = useState('');
  const [teamId, setTeamId] = useState<number | ''>('');
  const [projectId, setProjectId] = useState<number | ''>('');
  const [assigneeIds, setAssigneeIds] = useState<number[]>([]);
  const [teamMembers, setTeamMembers] = useState<TeamMemberInfo[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (task) {
      setTitle(task.title);
      setDescription(task.description ?? '');
      setCategory(task.category);
      setPriority(task.priority);
      setStatus(task.status);
      setStartDate(task.startDate ?? '');
      setDeadline(toDatetimeLocalValue(task.deadline));
      setReferenceUrl(task.referenceUrl ?? '');
      setTeamId(task.teamId ?? '');
      setProjectId(task.projectId ?? '');
      setAssigneeIds(task.assignees.map((a) => a.profileId));
    } else {
      setTitle('');
      setDescription('');
      setCategory(defaultTeamId ? 'Project' : 'Personal');
      setPriority('Medium');
      setStatus('To Do');
      setStartDate('');
      setDeadline('');
      setReferenceUrl('');
      setTeamId(defaultTeamId ?? '');
      setProjectId(defaultProjectId ?? '');
      setAssigneeIds([]);
    }
  }, [open, task, defaultTeamId, defaultProjectId]);

  useEffect(() => {
    if (!open || !teamId) {
      setTeamMembers([]);
      return;
    }
    let active = true;
    authFetch(`/api/teams/${teamId}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && data?.members) setTeamMembers(data.members);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [open, teamId]);

  const matchingProjects = projects.filter((p) =>
    teamId ? p.teamId === Number(teamId) : p.teamId === null,
  );

  const toggleAssignee = (profileId: number) => {
    setAssigneeIds((prev) =>
      prev.includes(profileId) ? prev.filter((id) => id !== profileId) : [...prev, profileId],
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Task title is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim() || null,
        category,
        priority,
        status,
        startDate: startDate || null,
        deadline: deadline ? new Date(deadline).toISOString() : null,
        referenceUrl: referenceUrl.trim() || null,
        ...(task ? {} : { teamId: teamId ? Number(teamId) : null }),
        projectId: projectId ? Number(projectId) : null,
        ...(teamId ? { assigneeIds } : {}),
      };
      const res = await authFetch(task ? `/api/tasks/${task.id}` : '/api/tasks', {
        method: task ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not save task.');
        return;
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save task.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={task ? 'Edit task' : 'New task'}
      subtitle={task ? 'Update details, deadline, or assignment.' : 'Add a personal or team task.'}
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <div>
          <FieldLabel htmlFor="task-title" required>
            Title
          </FieldLabel>
          <Input
            id="task-title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g., Prepare sprint review slides"
            maxLength={200}
            required
          />
        </div>

        <div>
          <FieldLabel htmlFor="task-desc">Description</FieldLabel>
          <Textarea
            id="task-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Optional context, checklist notes, or submission instructions"
            rows={3}
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <FieldLabel htmlFor="task-category">Category</FieldLabel>
            <Select
              id="task-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              {TASK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="task-priority">Priority</FieldLabel>
            <Select
              id="task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value)}
            >
              {TASK_PRIORITIES.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="task-status">Status</FieldLabel>
            <Select
              id="task-status"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              {TASK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="task-start">Start date</FieldLabel>
            <Input
              id="task-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="task-deadline">Deadline</FieldLabel>
            <Input
              id="task-deadline"
              type="datetime-local"
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="task-team">Workspace</FieldLabel>
            <Select
              id="task-team"
              value={teamId}
              disabled={Boolean(task)}
              onChange={(e) => {
                setTeamId(e.target.value ? Number(e.target.value) : '');
                setProjectId('');
                setAssigneeIds([]);
              }}
            >
              <option value="">Personal</option>
              {(task ? teams : adminTeams).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="task-project">Project</FieldLabel>
            <Select
              id="task-project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value ? Number(e.target.value) : '')}
            >
              <option value="">No project</option>
              {matchingProjects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        {teamId !== '' && teamMembers.length > 0 && (
          <div>
            <FieldLabel>Assign members</FieldLabel>
            <div className="border border-[#E2E8F0] dark:border-[#1E293B] rounded-lg divide-y divide-[#E2E8F0] dark:divide-[#1E293B] max-h-40 overflow-y-auto">
              {teamMembers.map((m) => {
                const checked = assigneeIds.includes(m.profileId);
                return (
                  <label
                    key={m.profileId}
                    className="flex items-center gap-3 px-3 py-2 text-sm hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAssignee(m.profileId)}
                      className="rounded border-[#CBD5E1] dark:border-[#334155] text-[#0F766E] dark:text-[#2DD4BF] focus:ring-[#0F766E]"
                    />
                    <Avatar name={m.fullName} src={m.avatarUrl} size="xs" />
                    <span className="text-[#0F172A] dark:text-[#F8FAFC] truncate flex-1">{m.fullName}</span>
                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8] capitalize">{m.role}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div>
          <FieldLabel htmlFor="task-ref">Reference link</FieldLabel>
          <Input
            id="task-ref"
            type="url"
            value={referenceUrl}
            onChange={(e) => setReferenceUrl(e.target.value)}
            placeholder="https://docs.example.com/brief"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {task ? 'Save changes' : 'Create task'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

export function TaskDetailModal({
  taskId,
  onClose,
  onEdit,
  onChanged,
}: {
  taskId: number | null;
  onClose: () => void;
  onEdit: (task: TaskItem) => void;
  onChanged: () => void;
}) {
  const [task, setTask] = useState<TaskItem | null>(null);
  const [comments, setComments] = useState<TaskCommentItem[]>([]);
  const [activity, setActivity] = useState<ActivityLogItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [commentBody, setCommentBody] = useState('');
  const [posting, setPosting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const load = async (id: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch(`/api/tasks/${id}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not load task.');
        return;
      }
      setTask(data.task);
      setComments(data.comments ?? []);
      setActivity(data.activity ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load task.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (taskId) {
      load(taskId);
    } else {
      setTask(null);
    }
  }, [taskId]);

  const handleStatusChange = async (newStatus: string) => {
    if (!task) return;
    setError(null);
    try {
      const res = await authFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not update status.');
        return;
      }
      await load(task.id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!task || !commentBody.trim()) return;
    setPosting(true);
    setError(null);
    try {
      const res = await authFetch(`/api/tasks/${task.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({ body: commentBody.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not post comment.');
        return;
      }
      setCommentBody('');
      await load(task.id);
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setPosting(false);
    }
  };

  const handleDelete = async () => {
    if (!task) return;
    setDeleting(true);
    try {
      const res = await authFetch(`/api/tasks/${task.id}`, { method: 'DELETE' });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? 'Could not delete task.');
        return;
      }
      setConfirmDelete(false);
      onChanged();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete task.');
    } finally {
      setDeleting(false);
    }
  };

  const safeRef = getSafeHref(task?.referenceUrl);

  return (
    <>
      <Modal
        open={Boolean(taskId)}
        title={task?.title ?? 'Task details'}
        subtitle={
          task
            ? [task.teamName ?? 'Personal', task.projectName, task.category]
                .filter(Boolean)
                .join(' · ')
            : undefined
        }
        onClose={onClose}
        maxWidth="max-w-2xl"
      >
        {loading && !task ? (
          <div className="py-10 flex items-center justify-center text-sm text-[#64748B] dark:text-[#94A3B8] gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-[#0F766E] dark:text-[#2DD4BF]" />
            Loading task...
          </div>
        ) : (
          <div className="space-y-6">
            <ErrorBanner message={error} onDismiss={() => setError(null)} />

            {task && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                  <div className="flex flex-wrap items-center gap-3 text-sm">
                    <span className={getStatusColorClass(task.isOverdue ? 'Overdue' : task.status)}>
                      {task.isOverdue ? `Overdue (${task.status})` : task.status}
                    </span>
                    <span className="text-[#CBD5E1]" aria-hidden="true">
                      ·
                    </span>
                    <span className={getPriorityColorClass(task.priority)}>
                      {task.priority} priority
                    </span>
                    <span className="text-[#CBD5E1]" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      {formatDateTime(task.deadline)}
                    </span>
                  </div>

                  {task.canUpdateStatus && (
                    <Select
                      aria-label="Update task status"
                      value={task.status}
                      onChange={(e) => handleStatusChange(e.target.value)}
                      className="w-auto min-w-[140px] py-1.5 text-xs"
                    >
                      {TASK_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </Select>
                  )}
                </div>

                {task.description && (
                  <div>
                    <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] mb-1.5">Description</h3>
                    <p className="text-sm text-[#334155] dark:text-[#CBD5E1] whitespace-pre-wrap leading-relaxed">
                      {task.description}
                    </p>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] mb-1.5">Assigned to</h3>
                    {task.assignees.length === 0 ? (
                      <p className="text-[#64748B] dark:text-[#94A3B8]">Unassigned</p>
                    ) : (
                      <div className="flex flex-wrap gap-3">
                        {task.assignees.map((a) => (
                          <div key={a.profileId} className="flex items-center gap-2">
                            <Avatar name={a.fullName} src={a.avatarUrl} size="xs" />
                            <span className="text-[#0F172A] dark:text-[#F8FAFC]">{a.fullName}</span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {safeRef && (
                    <div>
                      <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] mb-1.5">Reference</h3>
                      <a
                        href={safeRef}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 text-[#0F766E] dark:text-[#2DD4BF] hover:underline break-all"
                      >
                        Open link
                        <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                      </a>
                    </div>
                  )}
                </div>

                {(task.canEdit || task.canDelete) && (
                  <div className="flex items-center justify-end gap-2 pt-2">
                    {task.canEdit && (
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          onClose();
                          onEdit(task);
                        }}
                      >
                        Edit task
                      </Button>
                    )}
                    {task.canDelete && (
                      <Button size="sm" variant="danger" onClick={() => setConfirmDelete(true)}>
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    )}
                  </div>
                )}

                <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] pt-5">
                  <h3 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">
                    Comments ({comments.length})
                  </h3>

                  <div className="space-y-3 mb-4 max-h-60 overflow-y-auto">
                    {comments.length === 0 ? (
                      <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">No comments yet.</p>
                    ) : (
                      comments.map((c) => (
                        <div key={c.id} className="flex items-start gap-2.5 text-sm">
                          <Avatar name={c.authorName} src={c.authorAvatarUrl} size="xs" />
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 text-xs">
                              <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC]">{c.authorName}</span>
                              <span className="text-[#64748B] dark:text-[#94A3B8]">
                                {formatRelativeTime(c.createdAt)}
                              </span>
                            </div>
                            <p className="text-[#334155] dark:text-[#CBD5E1] mt-0.5 whitespace-pre-wrap">{c.body}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <form onSubmit={handlePostComment} className="flex gap-2">
                    <Input
                      value={commentBody}
                      onChange={(e) => setCommentBody(e.target.value)}
                      placeholder="Write a comment or update..."
                      aria-label="Comment"
                    />
                    <Button type="submit" size="sm" disabled={posting || !commentBody.trim()}>
                      {posting ? 'Posting...' : 'Post'}
                    </Button>
                  </form>
                </div>

                {activity.length > 0 && (
                  <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] pt-5">
                    <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] mb-2">Activity history</h3>
                    <ul className="space-y-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                      {activity.slice(0, 6).map((item) => (
                        <li key={item.id} className="flex justify-between gap-4">
                          <span>{item.summary}</span>
                          <span className="whitespace-nowrap shrink-0 tabular-nums">
                            {formatRelativeTime(item.createdAt)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={confirmDelete}
        title="Delete task"
        message={`Are you sure you want to delete "${task?.title}"? This cannot be undone.`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </>
  );
}
