import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  Bell,
  Calendar,
  CheckSquare,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  User,
  Users,
  X,
} from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase';
import { useTheme } from './lib/theme';
import type { Profile, ProjectSummary, TaskItem, TeamSummary } from './shared/types';
import { AuthGate } from './components/AuthGate';
import { Avatar, Footer, LoadingState, ThemeToggle } from './components/ui';
import { TaskDetailModal, TaskFormModal } from './components/TaskModal';
import { DashboardPage } from './pages/DashboardPage';
import { TasksPage } from './pages/TasksPage';
import { ProjectsPage } from './pages/ProjectsPage';
import { TeamsPage } from './pages/TeamsPage';
import { CalendarPage } from './pages/CalendarPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { FeedbackPage } from './pages/FeedbackPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminPortalPage } from './pages/AdminPortalPage';

type PageId =
  | 'dashboard'
  | 'tasks'
  | 'projects'
  | 'teams'
  | 'calendar'
  | 'notifications'
  | 'feedback'
  | 'profile';

const NAV_ITEMS: Array<{ id: PageId; label: string; icon: typeof LayoutDashboard }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'tasks', label: 'My Tasks', icon: CheckSquare },
  { id: 'projects', label: 'Projects', icon: FolderKanban },
  { id: 'teams', label: 'My Teams', icon: Users },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'feedback', label: 'Feedback', icon: MessageSquare },
  { id: 'profile', label: 'Profile', icon: User },
];

function isAdminPath(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.pathname === '/admin' || window.location.hash === '#/admin';
}

function getInviteTokenFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const token = new URLSearchParams(window.location.search).get('invite')?.trim();
  return token ? token : null;
}

export default function App() {
  const { theme, toggleTheme } = useTheme();
  const [adminView, setAdminView] = useState<boolean>(() => isAdminPath());
  const [pendingInviteToken, setPendingInviteToken] = useState<string | null>(() =>
    getInviteTokenFromUrl(),
  );

  const [authReady, setAuthReady] = useState(false);
  const [signedIn, setSignedIn] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [page, setPage] = useState<PageId>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const [teams, setTeams] = useState<TeamSummary[]>([]);
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editingTask, setEditingTask] = useState<TaskItem | null>(null);
  const [defaultTeamId, setDefaultTeamId] = useState<number | null>(null);
  const [defaultProjectId, setDefaultProjectId] = useState<number | null>(null);
  const [detailTaskId, setDetailTaskId] = useState<number | null>(null);

  const handleInviteTokenConsumed = useCallback(() => {
    setPendingInviteToken(null);
    if (typeof window !== 'undefined' && window.location.search.includes('invite=')) {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`);
    }
  }, []);

  const openAdmin = useCallback(() => {
    window.history.pushState({}, '', '/admin');
    setAdminView(true);
  }, []);

  const closeAdmin = useCallback(() => {
    window.history.pushState({}, '', '/');
    setAdminView(false);
  }, []);

  useEffect(() => {
    const onPop = () => setAdminView(isAdminPath());
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const bumpRefresh = useCallback(() => {
    setRefreshKey((k) => k + 1);
  }, []);

  const loadWorkspaceMeta = useCallback(async () => {
    try {
      const [pRes, tRes, prRes, nRes] = await Promise.all([
        authFetch('/api/profile'),
        authFetch('/api/teams'),
        authFetch('/api/projects'),
        authFetch('/api/notifications'),
      ]);

      if (!pRes.ok) {
        const json = await pRes.json().catch(() => ({}));
        throw new Error(json.error ?? 'Could not load your account.');
      }

      const pData = await pRes.json();
      setProfile(pData.profile);
      setProfileError(null);

      if (tRes.ok) {
        const tData = await tRes.json();
        setTeams(tData.teams ?? []);
      }
      if (prRes.ok) {
        const prData = await prRes.json();
        setProjects(prData.projects ?? []);
      }
      if (nRes.ok) {
        const nData = await nRes.json();
        const unread = (nData.notifications ?? []).filter(
          (n: { isRead: boolean }) => !n.isRead,
        ).length;
        setUnreadCount(unread);
      }
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Could not load workspace.');
    }
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setSignedIn(Boolean(user));
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setTeams([]);
        setProjects([]);
        setUnreadCount(0);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (signedIn && !adminView) {
      loadWorkspaceMeta();
    }
  }, [signedIn, adminView, refreshKey, loadWorkspaceMeta]);

  useEffect(() => {
    if (signedIn && profile && !adminView && pendingInviteToken) {
      setPage('teams');
    }
  }, [signedIn, profile, adminView, pendingInviteToken]);

  if (adminView) {
    return (
      <AdminPortalPage
        theme={theme}
        onToggleTheme={toggleTheme}
        onBackToApp={closeAdmin}
      />
    );
  }

  const openNewTask = (teamId?: number | null, projectId?: number | null) => {
    setEditingTask(null);
    setDefaultTeamId(teamId ?? null);
    setDefaultProjectId(projectId ?? null);
    setTaskModalOpen(true);
  };

  const navigate = (target: string) => {
    setPage(target as PageId);
    setMobileNavOpen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120]">
        <LoadingState label="Starting KaryaSetu..." />
      </div>
    );
  }

  if (!signedIn) {
    return (
      <AuthGate
        theme={theme}
        onToggleTheme={toggleTheme}
        onOpenAdmin={openAdmin}
      />
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] p-6">
        {profileError ? (
          <div className="bg-white dark:bg-[#111827] border border-[#E2E8F0] dark:border-[#1E293B] rounded-xl p-6 max-w-md w-full space-y-4 text-center">
            <h1 className="text-base font-semibold text-[#0F172A] dark:text-[#F8FAFC]">
              Unable to load workspace
            </h1>
            <p className="text-sm text-[#B91C1C] dark:text-[#F87171]">{profileError}</p>
            <div className="flex justify-center gap-2">
              <button
                type="button"
                onClick={() => loadWorkspaceMeta()}
                className="px-4 py-2 text-sm font-medium bg-[#0F766E] text-white rounded-lg"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => logOut()}
                className="px-4 py-2 text-sm font-medium bg-white dark:bg-[#1E293B] border border-[#CBD5E1] dark:border-[#334155] text-[#0F172A] dark:text-[#F1F5F9] rounded-lg"
              >
                Sign out
              </button>
            </div>
          </div>
        ) : (
          <LoadingState label="Loading your workspace..." />
        )}
      </div>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full">
      <div className="h-16 px-5 flex items-center justify-between border-b border-[#E2E8F0] dark:border-[#1E293B] shrink-0">
        <span className="font-display text-lg font-bold tracking-tight text-[#0F172A] dark:text-[#F8FAFC] whitespace-nowrap">
          KaryaSetu
        </span>
        <button
          type="button"
          onClick={() => setMobileNavOpen(false)}
          aria-label="Close navigation"
          className="lg:hidden p-1.5 rounded-lg text-[#64748B] dark:text-[#94A3B8] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = page === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigate(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                active
                  ? 'bg-[#F0FDFA] dark:bg-[#134E4A]/45 text-[#0F766E] dark:text-[#5EEAD4]'
                  : 'text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#0F172A] dark:hover:text-[#F8FAFC]'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              {item.id === 'notifications' && unreadCount > 0 && (
                <span className="text-xs font-semibold tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                  {unreadCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="border-t border-[#E2E8F0] dark:border-[#1E293B] p-3 shrink-0 space-y-2">
        <div className="px-1">
          <ThemeToggle theme={theme} onToggle={toggleTheme} />
        </div>
        <button
          type="button"
          onClick={() => navigate('profile')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] text-left transition-colors"
        >
          <Avatar name={profile.fullName} src={profile.avatarUrl} size="sm" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-[#0F172A] dark:text-[#F8FAFC] truncate">
              {profile.fullName}
            </p>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8] truncate">
              {profile.email}
            </p>
          </div>
        </button>
        <button
          type="button"
          onClick={() => logOut()}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] hover:text-[#0F172A] dark:hover:text-[#F8FAFC] transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] dark:bg-[#0B1120] text-[#0F172A] dark:text-[#F1F5F9] transition-colors">
      <aside className="hidden lg:block w-60 bg-white dark:bg-[#0F172A] border-r border-[#E2E8F0] dark:border-[#1E293B] fixed inset-y-0 left-0 z-30">
        {sidebarContent}
      </aside>

      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 lg:hidden flex bg-[#0F172A]/40 dark:bg-black/60"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setMobileNavOpen(false);
          }}
        >
          <aside className="w-64 max-w-[80vw] bg-white dark:bg-[#0F172A] h-full border-r border-[#E2E8F0] dark:border-[#1E293B]">
            {sidebarContent}
          </aside>
        </div>
      )}

      <div className="flex-1 lg:pl-60 flex flex-col min-h-screen min-w-0">
        <header className="lg:hidden sticky top-0 z-20 h-14 bg-white dark:bg-[#0F172A] border-b border-[#E2E8F0] dark:border-[#1E293B] px-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation"
              className="p-1.5 rounded-lg text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-display text-base font-bold text-[#0F172A] dark:text-[#F8FAFC]">
              KaryaSetu
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <ThemeToggle theme={theme} onToggle={toggleTheme} compact />
            <button
              type="button"
              onClick={() => navigate('notifications')}
              aria-label="Notifications"
              className="relative p-1.5 rounded-lg text-[#475569] dark:text-[#CBD5E1] hover:bg-[#F1F5F9] dark:hover:bg-[#1E293B] flex items-center gap-1"
            >
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="text-xs font-semibold tabular-nums text-[#0F766E] dark:text-[#2DD4BF]">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1240px] mx-auto px-4 sm:px-6 lg:px-8 py-7">
          {page === 'dashboard' && (
            <DashboardPage
              refreshKey={refreshKey}
              onNewTask={() => openNewTask()}
              onSelectTask={(id) => setDetailTaskId(id)}
              onNavigate={navigate}
            />
          )}

          {page === 'tasks' && (
            <TasksPage
              profile={profile}
              teams={teams}
              refreshKey={refreshKey}
              onNewTask={() => openNewTask()}
              onSelectTask={(id) => setDetailTaskId(id)}
              onChanged={bumpRefresh}
            />
          )}

          {page === 'projects' && (
            <ProjectsPage
              teams={teams}
              refreshKey={refreshKey}
              onNewTaskForProject={(teamId, projectId) => openNewTask(teamId, projectId)}
              onSelectTask={(id) => setDetailTaskId(id)}
              onChanged={bumpRefresh}
            />
          )}

          {page === 'teams' && (
            <TeamsPage
              profile={profile}
              refreshKey={refreshKey}
              initialInviteToken={pendingInviteToken}
              onInviteTokenConsumed={handleInviteTokenConsumed}
              onSelectTask={(id) => setDetailTaskId(id)}
              onNewTeamTask={(teamId) => openNewTask(teamId, null)}
              onTeamsUpdated={bumpRefresh}
            />
          )}

          {page === 'calendar' && (
            <CalendarPage
              teams={teams}
              refreshKey={refreshKey}
              onSelectTask={(id) => setDetailTaskId(id)}
            />
          )}

          {page === 'notifications' && (
            <NotificationsPage
              refreshKey={refreshKey}
              onSelectTask={(id) => setDetailTaskId(id)}
              onNavigate={navigate}
              onChanged={bumpRefresh}
            />
          )}

          {page === 'feedback' && <FeedbackPage profile={profile} />}

          {page === 'profile' && (
            <ProfilePage
              profile={profile}
              onProfileUpdated={(next) => {
                setProfile(next);
                bumpRefresh();
              }}
            />
          )}
        </main>

        <Footer onOpenAdmin={openAdmin} />
      </div>

      <TaskFormModal
        open={taskModalOpen}
        task={editingTask}
        teams={teams}
        projects={projects}
        defaultTeamId={defaultTeamId}
        defaultProjectId={defaultProjectId}
        onClose={() => setTaskModalOpen(false)}
        onSaved={bumpRefresh}
      />

      <TaskDetailModal
        taskId={detailTaskId}
        onClose={() => setDetailTaskId(null)}
        onEdit={(task) => {
          setEditingTask(task);
          setDefaultTeamId(task.teamId);
          setDefaultProjectId(task.projectId);
          setTaskModalOpen(true);
        }}
        onChanged={bumpRefresh}
      />
    </div>
  );
}
