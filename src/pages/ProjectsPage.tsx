import React, { useEffect, useState } from 'react';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import {
  PROJECT_CATEGORIES,
  PROJECT_STATUSES,
  type ProjectSummary,
  type TaskItem,
  type TeamSummary,
} from '../shared/types';
import { formatShortDate } from '../lib/format';
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorBanner,
  FieldLabel,
  Input,
  LoadingState,
  Modal,
  Select,
  Textarea,
  getStatusColorClass,
} from '../components/ui';

export function ProjectsPage({
  teams,
  refreshKey,
  onNewTaskForProject,
  onSelectTask,
  onChanged,
}: {
  teams: TeamSummary[];
  refreshKey: number;
  onNewTaskForProject: (teamId: number | null, projectId: number) => void;
  onSelectTask: (id: number) => void;
  onChanged: () => void;
}) {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState('active');
  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ProjectSummary | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectSummary | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const [pRes, tRes] = await Promise.all([authFetch('/api/projects'), authFetch('/api/tasks')]);
      const pJson = await pRes.json();
      const tJson = await tRes.json();
      if (!pRes.ok) throw new Error(pJson.error ?? 'Could not load projects.');
      setProjects(pJson.projects ?? []);
      setTasks(tJson.tasks ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load projects.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, [refreshKey]);

  const visibleProjects = projects.filter((p) => {
    if (statusFilter === 'active') return p.status !== 'Archived';
    if (statusFilter === 'archived') return p.status === 'Archived';
    return p.status === statusFilter;
  });

  const selectedProject = projects.find((p) => p.id === selectedProjectId) ?? null;
  const linkedTasks = selectedProject
    ? tasks.filter((t) => t.projectId === selectedProject.id)
    : [];

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await authFetch(`/api/projects/${deleteTarget.id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not delete project.');
      if (selectedProjectId === deleteTarget.id) setSelectedProjectId(null);
      setDeleteTarget(null);
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete project.');
    } finally {
      setDeleting(false);
    }
  };

  const handleArchiveToggle = async (project: ProjectSummary) => {
    const nextStatus = project.status === 'Archived' ? 'Active' : 'Archived';
    try {
      const res = await authFetch(`/api/projects/${project.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: nextStatus }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error ?? 'Could not update project.');
      await load();
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update project.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC]">Projects</h1>
          <p className="text-sm text-[#64748B] dark:text-[#94A3B8] mt-1">
            Group related tasks together with automatic completion tracking.
          </p>
        </div>
        <Button
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
        >
          <Plus className="h-4 w-4" />
          New project
        </Button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError(null)} />

      <div className="flex items-center gap-1 p-1 bg-[#F1F5F9] dark:bg-[#1E293B] rounded-lg overflow-x-auto w-fit max-w-full">
        {[
          { id: 'active', label: 'All open' },
          { id: 'Planning', label: 'Planning' },
          { id: 'Active', label: 'Active' },
          { id: 'On Hold', label: 'On Hold' },
          { id: 'Completed', label: 'Completed' },
          { id: 'archived', label: 'Archived' },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setStatusFilter(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
              statusFilter === tab.id
                ? 'bg-white dark:bg-[#111827] text-[#0F172A] dark:text-[#F8FAFC] shadow-xs'
                : 'text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading && projects.length === 0 ? (
        <LoadingState label="Loading projects..." />
      ) : visibleProjects.length === 0 ? (
        <EmptyState
          title="No projects here"
          description="Create a personal or team project to organise tasks and measure progress."
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditing(null);
                setModalOpen(true);
              }}
            >
              Create project
            </Button>
          }
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className={`${selectedProject ? 'lg:col-span-6' : 'lg:col-span-12'} grid grid-cols-1 ${selectedProject ? '' : 'md:grid-cols-2 xl:grid-cols-3'} gap-4`}>
            {visibleProjects.map((project) => (
              <div
                key={project.id}
                onClick={() => setSelectedProjectId(project.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedProjectId(project.id);
                  }
                }}
                className={`text-left bg-white dark:bg-[#111827] rounded-xl border p-5 transition-colors cursor-pointer ${
                  selectedProjectId === project.id
                    ? 'border-[#0F766E] ring-1 ring-[#0F766E]/20'
                    : 'border-[#E2E8F0] dark:border-[#1E293B] hover:border-[#CBD5E1] dark:hover:border-[#334155]'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="text-sm font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
                      {project.name}
                    </h2>
                    <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5 truncate">
                      {[project.teamName ?? 'Personal', project.category].join(' · ')}
                    </p>
                  </div>
                  <span className={`text-xs shrink-0 ${getStatusColorClass(project.status)}`}>
                    {project.status}
                  </span>
                </div>

                {project.description && (
                  <p className="text-xs text-[#475569] dark:text-[#CBD5E1] mt-3 line-clamp-2 leading-relaxed">
                    {project.description}
                  </p>
                )}

                <div className="mt-4">
                  <div className="flex items-baseline justify-between text-xs mb-1.5">
                    <span className="text-[#64748B] dark:text-[#94A3B8] tabular-nums">
                      {project.completedTasks} of {project.totalTasks} tasks complete
                    </span>
                    <span className="font-semibold text-[#0F172A] dark:text-[#F8FAFC] tabular-nums">
                      {project.progress}%
                    </span>
                  </div>
                  <div className="h-2 w-full bg-[#F1F5F9] dark:bg-[#1E293B] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#0F766E] dark:bg-[#14B8A6] rounded-full transition-all duration-300"
                      style={{ width: `${project.progress}%` }}
                    />
                  </div>
                </div>

                {project.targetEndDate && (
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-3 tabular-nums">
                    Target: {formatShortDate(project.targetEndDate)}
                  </p>
                )}
              </div>
            ))}
          </div>

          {selectedProject && (
            <div className="lg:col-span-6 bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 space-y-5">
              <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#E2E8F0] dark:border-[#1E293B]">
                <div className="min-w-0">
                  <h2 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
                    {selectedProject.name}
                  </h2>
                  <p className="text-xs text-[#64748B] dark:text-[#94A3B8] mt-0.5">
                    {[
                      selectedProject.teamName ?? 'Personal',
                      selectedProject.category,
                      selectedProject.status,
                    ].join(' · ')}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedProjectId(null)}
                  className="text-xs text-[#64748B] dark:text-[#94A3B8] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]"
                >
                  Close
                </button>
              </div>

              {selectedProject.description && (
                <p className="text-sm text-[#334155] dark:text-[#CBD5E1] leading-relaxed">
                  {selectedProject.description}
                </p>
              )}

              {selectedProject.canManage && (
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() =>
                      onNewTaskForProject(selectedProject.teamId, selectedProject.id)
                    }
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add task
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setEditing(selectedProject);
                      setModalOpen(true);
                    }}
                  >
                    Edit
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    onClick={() => handleArchiveToggle(selectedProject)}
                  >
                    {selectedProject.status === 'Archived' ? 'Restore' : 'Archive'}
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => setDeleteTarget(selectedProject)}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </Button>
                </div>
              )}

              <div className="pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
                <h3 className="text-xs font-semibold text-[#64748B] dark:text-[#94A3B8] mb-2">
                  Tasks in this project ({linkedTasks.length})
                </h3>
                {linkedTasks.length === 0 ? (
                  <p className="text-sm text-[#64748B] dark:text-[#94A3B8] py-3">
                    No tasks linked yet. Progress is currently 0%.
                  </p>
                ) : (
                  <ul className="divide-y divide-[#E2E8F0] dark:divide-[#1E293B]">
                    {linkedTasks.map((t) => (
                      <li key={t.id}>
                        <button
                          type="button"
                          onClick={() => onSelectTask(t.id)}
                          className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-[#F8FAFC] dark:hover:bg-[#1E293B]/60 -mx-2 px-2 rounded-lg"
                        >
                          <span className="text-sm text-[#0F172A] dark:text-[#F8FAFC] truncate">{t.title}</span>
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
              </div>
            </div>
          )}
        </div>
      )}

      <ProjectFormModal
        open={modalOpen}
        project={editing}
        teams={teams}
        onClose={() => setModalOpen(false)}
        onSaved={() => {
          load();
          onChanged();
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete project"
        message={`Delete "${deleteTarget?.name}"? Tasks in this project will remain available without a project association.`}
        busy={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

function ProjectFormModal({
  open,
  project,
  teams,
  onClose,
  onSaved,
}: {
  open: boolean;
  project: ProjectSummary | null;
  teams: TeamSummary[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const adminTeams = teams.filter((t) => t.role === 'admin');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Project');
  const [status, setStatus] = useState('Active');
  const [startDate, setStartDate] = useState('');
  const [targetEndDate, setTargetEndDate] = useState('');
  const [teamId, setTeamId] = useState<number | ''>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    if (project) {
      setName(project.name);
      setDescription(project.description ?? '');
      setCategory(project.category);
      setStatus(project.status);
      setStartDate(project.startDate ?? '');
      setTargetEndDate(project.targetEndDate ?? '');
      setTeamId(project.teamId ?? '');
    } else {
      setName('');
      setDescription('');
      setCategory('Project');
      setStatus('Active');
      setStartDate('');
      setTargetEndDate('');
      setTeamId('');
    }
  }, [open, project]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Project name is required.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name: name.trim(),
        description: description.trim() || null,
        category,
        status,
        startDate: startDate || null,
        targetEndDate: targetEndDate || null,
        ...(project ? {} : { teamId: teamId ? Number(teamId) : null }),
      };
      const res = await authFetch(project ? `/api/projects/${project.id}` : '/api/projects', {
        method: project ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? 'Could not save project.');
        return;
      }
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save project.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title={project ? 'Edit project' : 'New project'}
      onClose={onClose}
      maxWidth="max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <ErrorBanner message={error} onDismiss={() => setError(null)} />

        <div>
          <FieldLabel htmlFor="proj-name" required>
            Project name
          </FieldLabel>
          <Input
            id="proj-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Campus Hackathon Submission"
            required
          />
        </div>

        <div>
          <FieldLabel htmlFor="proj-desc">Description</FieldLabel>
          <Textarea
            id="proj-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            placeholder="Short summary of goals and scope"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="proj-cat">Category</FieldLabel>
            <Select id="proj-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {PROJECT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <FieldLabel htmlFor="proj-status">Status</FieldLabel>
            <Select id="proj-status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {PROJECT_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <FieldLabel htmlFor="proj-start">Start date</FieldLabel>
            <Input
              id="proj-start"
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel htmlFor="proj-end">Target end date</FieldLabel>
            <Input
              id="proj-end"
              type="date"
              value={targetEndDate}
              onChange={(e) => setTargetEndDate(e.target.value)}
            />
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="proj-team">Workspace</FieldLabel>
          <Select
            id="proj-team"
            value={teamId}
            disabled={Boolean(project)}
            onChange={(e) => setTeamId(e.target.value ? Number(e.target.value) : '')}
          >
            <option value="">Personal</option>
            {(project ? teams : adminTeams).map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#E2E8F0] dark:border-[#1E293B]">
          <Button type="button" variant="secondary" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            {project ? 'Save changes' : 'Create project'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
