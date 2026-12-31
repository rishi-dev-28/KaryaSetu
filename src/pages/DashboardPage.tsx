import { useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { DashboardSummary } from '../shared/types';
import { formatRelativeTime, formatShortDate } from '../lib/format';
import {
  Button,
  EmptyState,
  ErrorBanner,
  LoadingState,
  getPriorityColorClass,
  getStatusColorClass,
} from '../components/ui';

const STATUS_COLORS: Record<string, string> = {
  'To Do': '#94A3B8',
  'In Progress': '#0369A1',
  'Under Review': '#B45309',
  Completed: '#0F766E',
};

export function DashboardPage({
  refreshKey,
  onNewTask,
  onSelectTask,
  onNavigate,
}: {
  refreshKey: number;
  onNewTask: () => void;
  onSelectTask: (id: number) => void;
  onNavigate: (page: string) => void;
}) {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    authFetch('/api/dashboard')
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok) throw new Error(json.error ?? 'Could not load dashboard.');
        if (active) setData(json);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load dashboard.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refreshKey]);

  if (loading && !data) return <LoadingState label="Loading overview..." />;

  const stats = data?.stats;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">Dashboard</h1>
          <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
            Summary of your tasks, deadlines, projects, and recent workspace activity.
          </p>
        </div>
        <Button onClick={onNewTask}>
          <Plus className="h-4 w-4" />
          New task
        </Button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      {data && stats && (
        <>
          {data.pendingInvitations > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#CCFBF1] dark:border-[#115E59] bg-[#F0FDFA] dark:bg-[#134E4A]/40 px-5 py-3.5 text-sm">
              <span className="text-[#0F172A] dark:text-[#F8FAFC]">
                You have{' '}
                <strong className="font-semibold tabular-nums">{data.pendingInvitations}</strong>{' '}
                pending team {data.pendingInvitations === 1 ? 'invitation' : 'invitations'}.
              </span>
              <Button size="sm" variant="secondary" onClick={() => onNavigate('teams')}>
                Review invitations
              </Button>
            </div>
          )}

          {/* Key metrics strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl divide-y sm:divide-y-0 divide-x divide-[#E2E8F0] dark:divide-[#1E293B] overflow-hidden">
            {[
              { label: 'Total tasks', value: stats.totalTasks, tone: 'text-[#0F172A] dark:text-[#F8FAFC]' },
              { label: 'Pending', value: stats.pendingTasks, tone: 'text-[#0369A1] dark:text-[#38BDF8]' },
              { label: 'Completed', value: stats.completedTasks, tone: 'text-[#15803D] dark:text-[#4ADE80]' },
              {
                label: 'Overdue',
                value: stats.overdueTasks,
                tone: stats.overdueTasks > 0 ? 'text-[#B91C1C] dark:text-[#F87171]' : 'text-[#0F172A] dark:text-[#F8FAFC]',
              },
              { label: 'Active projects', value: stats.activeProjects, tone: 'text-[#0F172A] dark:text-[#F8FAFC]' },
              { label: 'Teams', value: stats.teamCount, tone: 'text-[#0F172A] dark:text-[#F8FAFC]' },
            ].map((item) => (
              <div key={item.label} className="px-5 py-4">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">{item.label}</p>
                <p className={`text-2xl font-bold mt-1 tabular-nums ${item.tone}`}>{item.value}</p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Today's tasks & Upcoming deadlines */}
            <div className="lg:col-span-7 space-y-6">
              <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Today’s tasks</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('tasks')}
                    className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                  >
                    View all tasks
                  </button>
                </div>

                {data.todayTasks.length === 0 ? (
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-4">
                    No incomplete tasks are due today.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {data.todayTasks.map((task) => (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className="w-full text-left py-3 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                              {task.title}
                            </p>
                            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                              {[task.teamName ?? 'Personal', task.projectName, task.category]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                          <div className="text-right shrink-0 text-xs">
                            <span className={getPriorityColorClass(task.priority)}>
                              {task.priority}
                            </span>
                            <span className="text-[#CBD5E1] mx-1.5">·</span>
                            <span className={getStatusColorClass(task.isOverdue ? 'Overdue' : task.status)}>
                              {task.isOverdue ? 'Overdue' : task.status}
                            </span>
                          </div>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Upcoming deadlines</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('calendar')}
                    className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                  >
                    Open calendar
                  </button>
                </div>

                {data.upcomingDeadlines.length === 0 ? (
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-4">
                    No upcoming task deadlines scheduled.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {data.upcomingDeadlines.map((task) => (
                      <li key={task.id}>
                        <button
                          type="button"
                          onClick={() => onSelectTask(task.id)}
                          className="w-full text-left py-3 flex items-center justify-between gap-4 hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 -mx-2 px-2 rounded-lg transition-colors"
                        >
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">
                              {task.title}
                            </p>
                            <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                              {task.projectName ?? task.teamName ?? 'Personal'}
                            </p>
                          </div>
                          <span
                            className={`text-xs tabular-nums whitespace-nowrap shrink-0 ${
                              task.isOverdue ? 'text-[#B91C1C] dark:text-[#F87171] font-medium' : 'text-[#475569] dark:text-[#CBD5E1]'
                            }`}
                          >
                            {task.isOverdue
                              ? `Overdue · ${formatShortDate(task.deadline)}`
                              : formatShortDate(task.deadline)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Chart & Project progress */}
            <div className="lg:col-span-5 space-y-6">
              <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
                <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-4">Tasks by status</h2>
                {stats.totalTasks === 0 ? (
                  <EmptyState
                    title="No tasks yet"
                    description="Create your first task to see live status breakdowns here."
                    action={
                      <Button size="sm" onClick={onNewTask}>
                        Create task
                      </Button>
                    }
                  />
                ) : (
                  <div className="h-52 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={data.statusBreakdown}
                        margin={{ top: 8, right: 8, left: -24, bottom: 0 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke="#94A3B8"
                          strokeOpacity={0.25}
                          vertical={false}
                        />
                        <XAxis
                          dataKey="status"
                          tick={{ fontSize: 11, fill: '#94A3B8' }}
                          axisLine={{ stroke: '#94A3B8', strokeOpacity: 0.3 }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fontSize: 11, fill: '#94A3B8' }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: 'rgba(148,163,184,0.12)' }}
                          contentStyle={{
                            borderRadius: 8,
                            border: '1px solid #E2E8F0',
                            backgroundColor: '#FFFFFF',
                            fontSize: 12,
                            color: '#0F172A',
                          }}
                        />
                        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={42}>
                          {data.statusBreakdown.map((entry) => (
                            <Cell
                              key={entry.status}
                              fill={STATUS_COLORS[entry.status] ?? '#0F766E'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
                <div className="flex items-center justify-between gap-2 mb-4">
                  <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC]">Project progress</h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('projects')}
                    className="text-xs font-medium text-[#0F766E] dark:text-[#2DD4BF] hover:underline"
                  >
                    Manage
                  </button>
                </div>

                {data.projectProgress.length === 0 ? (
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-3">
                    No active projects yet. Create a project to track completion automatically.
                  </p>
                ) : (
                  <div className="space-y-4">
                    {data.projectProgress.map((p) => (
                      <div key={p.id}>
                        <div className="flex items-baseline justify-between gap-2 text-sm mb-1.5">
                          <span className="font-medium text-[#0F172A] dark:text-[#F8FAFC] truncate">{p.name}</span>
                          <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums shrink-0">
                            {p.progress}% ({p.completedTasks}/{p.totalTasks})
                          </span>
                        </div>
                        <div className="h-2 w-full bg-[#F1F5F9] dark:bg-[#1E293B] rounded-full overflow-hidden">
                          <div
                            className="h-full bg-[#0F766E] dark:bg-[#14B8A6] rounded-full transition-all duration-300"
                            style={{ width: `${p.progress}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>
          </div>

          {/* Recent activity */}
          <section className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6">
            <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] mb-3">Recent activity</h2>
            {data.recentActivity.length === 0 ? (
              <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-2">
                Updates on your tasks, projects, and teams will appear here.
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                {data.recentActivity.slice(0, 8).map((item) => (
                  <li
                    key={item.id}
                    className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm"
                  >
                    <span className="text-[#334155] dark:text-[#CBD5E1]">{item.summary}</span>
                    <span className="text-xs text-[#64748B] dark:text-[#94A3B8] tabular-nums whitespace-nowrap">
                      {formatRelativeTime(item.createdAt)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
