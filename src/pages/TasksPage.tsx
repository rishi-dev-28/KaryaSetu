import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  type Profile,
  type TaskItem,
  type TeamSummary,
} from '../shared/types';
import { formatShortDate } from '../lib/format';
import {
  Avatar,
  Button,
  EmptyState,
  ErrorBanner,
  Input,
  LoadingState,
  Select,
  getPriorityColorClass,
  getStatusColorClass,
} from '../components/ui';

type TaskView =
  | 'my'
  | 'assigned'
  | 'all'
  | 'pending'
  | 'completed'
  | 'overdue';

const VIEW_TABS: Array<{ id: TaskView; label: string }> = [
  { id: 'my', label: 'My tasks' },
  { id: 'assigned', label: 'Assigned' },
  { id: 'all', label: 'All tasks' },
  { id: 'pending', label: 'Pending' },
  { id: 'completed', label: 'Completed' },
  { id: 'overdue', label: 'Overdue' },
];

export function TasksPage({
  profile,
  teams,
  refreshKey,
  onNewTask,
  onSelectTask,
  onChanged,
}: {
  profile: Profile;
  teams: TeamSummary[];
  refreshKey: number;
  onNewTask: () => void;
  onSelectTask: (id: number) => void;
  onChanged: () => void;
}) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<TaskView>('my');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [teamFilter, setTeamFilter] = useState('all');
  const [assigneeFilter, setAssigneeFilter] = useState('all');
  const [deadlineFilter, setDeadlineFilter] = useState('all');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    authFetch('/api/tasks')
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Could not load tasks.');
        if (active) setTasks(json.tasks ?? []);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load tasks.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  const uniqueAssignees = useMemo(() => {
    const map = new Map<number, string>();
    for (const t of tasks) {
      for (const a of t.assignees) map.set(a.profileId, a.fullName);
    }
    return Array.from(map.entries()).map(([id, name]) => ({ id, name }));
  }, [tasks]);

  const filtered = useMemo(() => {
    const now = Date.now();
    const todayStr = new Date().toISOString().slice(0, 10);
    const weekAhead = now + 7 * 24 * 60 * 60 * 1000;
    const q = search.trim().toLowerCase();

    return tasks.filter((t) => {
      const isMine =
        t.createdBy === profile.id || t.assignees.some((a) => a.profileId === profile.id);
      const isAssignedToMe = t.assignees.some((a) => a.profileId === profile.id);

      if (view === 'my' && !isMine) return false;
      if (view === 'assigned' && !isAssignedToMe) return false;
      if (view === 'pending' && t.status === 'Completed') return false;
      if (view === 'completed' && t.status !== 'Completed') return false;
      if (view === 'overdue' && !t.isOverdue) return false;

      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (priorityFilter !== 'all' && t.priority !== priorityFilter) return false;
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (teamFilter === 'personal' && t.teamId !== null) return false;
      if (teamFilter !== 'all' && teamFilter !== 'personal' && t.teamId !== Number(teamFilter)) {
        return false;
      }
      if (
        assigneeFilter !== 'all' &&
        !t.assignees.some((a) => a.profileId === Number(assigneeFilter))
      ) {
        return false;
      }
      if (deadlineFilter === 'today') {
        if (!t.deadline || t.deadline.slice(0, 10) !== todayStr) return false;
      } else if (deadlineFilter === 'week') {
        if (!t.deadline) return false;
        const ms = new Date(t.deadline).getTime();
        if (Number.isNaN(ms) || ms < now || ms > weekAhead) return false;
      } else if (deadlineFilter === 'none' && t.deadline) {
        return false;
      }

      if (q) {
        const hay = `${t.title} ${t.description ?? ''} ${t.projectName ?? ''} ${t.teamName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    tasks,
    profile.id,
    view,
    search,
    statusFilter,
    priorityFilter,
    categoryFilter,
    teamFilter,
    assigneeFilter,
    deadlineFilter,
  ]);

  const handleQuickStatus = async (task: TaskItem, nextStatus: string) => {
    setError(null);
    try {
      const res = await authFetch(`/api/tasks/${task.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Could not update status.');
        return;
      }
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update status.');
    }
  };

  const hasFilters =
    search.trim() !== '' ||
    statusFilter !== 'all' ||
    priorityFilter !== 'all' ||
    categoryFilter !== 'all' ||
    teamFilter !== 'all' ||
    assigneeFilter !== 'all' ||
    deadlineFilter !== 'all';

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">Tasks</h1>
          <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
            Organise personal and team work across views, deadlines, and priorities.
          </p>
        </div>
        <Button onClick={onNewTask}>
          <Plus className="h-4 w-4" />
          New task
        </Button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {/* Segmented views */}
      <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-[#1E293B] rounded-lg overflow-x-auto w-fit max-w-full">
        {VIEW_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setView(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              view === tab.id
                ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Filters bar */}
      <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-4 space-y-3">
        <div className="relative">
          <Search className="h-4 w-4 text-[#94A3B8] dark:text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, description, project, or team..."
            className="pl-9"
            aria-label="Search tasks"
          />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          <Select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="all">All statuses</option>
            {TASK_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="all">All priorities</option>
            {TASK_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="all">All categories</option>
            {TASK_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by team"
            value={teamFilter}
            onChange={(e) => setTeamFilter(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="all">All workspaces</option>
            <option value="personal">Personal only</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by assignee"
            value={assigneeFilter}
            onChange={(e) => setAssigneeFilter(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="all">All assignees</option>
            {uniqueAssignees.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label="Filter by deadline"
            value={deadlineFilter}
            onChange={(e) => setDeadlineFilter(e.target.value)}
            className="text-xs py-1.5"
          >
            <option value="all">Any deadline</option>
            <option value="today">Due today</option>
            <option value="week">Next 7 days</option>
            <option value="none">No deadline</option>
          </Select>
        </div>

        {hasFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setPriorityFilter('all');
                setCategoryFilter('all');
                setTeamFilter('all');
                setAssigneeFilter('all');
                setDeadlineFilter('all');
              }}
              className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {loading && tasks.length === 0 ? (
        <LoadingState label="Loading tasks..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching tasks"
          description={
            tasks.length === 0
              ? 'Create your first task to start planning your work.'
              : 'Try adjusting the current view or filter selections.'
          }
          action={
            tasks.length === 0 ? (
              <Button size="sm" onClick={onNewTask}>
                Create task
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[720px]">
            <thead>
              <tr className="border-b border-[#E2E8F0] dark:border-[#1E293B] text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                <th className="py-3 px-4">Task</th>
                <th className="py-3 px-4">Workspace</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Assignees</th>
                <th className="py-3 px-4 text-right">Deadline</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B] text-sm">
              {filtered.map((task) => (
                <tr key={task.id} className="hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 transition-colors">
                  <td className="py-3 px-4 max-w-[300px]">
                    <button
                      type="button"
                      onClick={() => onSelectTask(task.id)}
                      className="text-left group block w-full"
                    >
                      <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC] group-hover:text-[#0F766E] dark:hover:text-[#2DD4BF] transition-colors block truncate">
                        {task.title}
                      </span>
                      <span className="text-xs text-[#64748B] dark:text-[#94A3B8] block truncate mt-0.5">
                        {[task.category, task.commentCount > 0 ? `${task.commentCount} notes` : null]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </button>
                  </td>
                  <td className="py-3 px-4 text-xs text-[#475569] dark:text-[#CBD5E1]">
                    <span className="block truncate max-w-[160px]">
                      {task.teamName ?? 'Personal'}
                    </span>
                    {task.projectName && (
                      <span className="text-[#64748B] dark:text-[#94A3B8] block truncate max-w-[160px]">
                        {task.projectName}
                      </span>
                    )}
                  </td>
                  <td className={`py-3 px-4 text-xs ${getPriorityColorClass(task.priority)}`}>
                    {task.priority}
                  </td>
                  <td className="py-3 px-4">
                    {task.canUpdateStatus ? (
                      <Select
                        aria-label={`Status for ${task.title}`}
                        value={task.status}
                        onChange={(e) => handleQuickStatus(task, e.target.value)}
                        className={`text-xs py-1 px-2 w-auto min-w-[122px] ${getStatusColorClass(
                          task.isOverdue ? 'Overdue' : task.status,
                        )}`}
                      >
                        {TASK_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </Select>
                    ) : (
                      <span className={`text-xs ${getStatusColorClass(task.status)}`}>
                        {task.status}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4">
                    {task.assignees.length === 0 ? (
                      <span className="text-xs text-[#94A3B8] dark:text-[#64748B]">Unassigned</span>
                    ) : (
                      <div className="flex items-center -space-x-1.5">
                        {task.assignees.slice(0, 3).map((a) => (
                          <Avatar key={a.profileId} name={a.fullName} src={a.avatarUrl} size="xs" />
                        ))}
                        {task.assignees.length > 3 && (
                          <span className="pl-2.5 text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                            +{task.assignees.length - 3}
                          </span>
                        )}
                      </div>
                    )}
                  </td>
                  <td
                    className={`py-3 px-4 text-right text-xs tabular-nums whitespace-nowrap ${
                      task.isOverdue ? 'text-[#B91C1C] dark:text-[#F87171] font-medium' : 'text-[#475569] dark:text-[#CBD5E1]'
                    }`}
                  >
                    {task.isOverdue
                      ? `Overdue · ${formatShortDate(task.deadline)}`
                      : formatShortDate(task.deadline)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
