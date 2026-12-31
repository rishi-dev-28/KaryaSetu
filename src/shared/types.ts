export const TASK_CATEGORIES = [
  'Personal',
  'Academic',
  'Hackathon',
  'Project',
  'Meeting',
  'Other',
] as const;

export type TaskCategory = (typeof TASK_CATEGORIES)[number];

export const TASK_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;
export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const TASK_STATUSES = [
  'To Do',
  'In Progress',
  'Under Review',
  'Completed',
] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PROJECT_STATUSES = [
  'Planning',
  'Active',
  'On Hold',
  'Completed',
  'Archived',
] as const;
export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export const PROJECT_CATEGORIES = [
  'Personal',
  'Academic',
  'Hackathon',
  'Club',
  'Development',
  'Other',
] as const;

export const EVENT_CATEGORIES = [
  'Meeting',
  'Submission',
  'Event',
  'Deadline',
  'Personal',
  'Other',
] as const;
export type EventCategory = (typeof EVENT_CATEGORIES)[number];

export const FEEDBACK_CATEGORIES = [
  'Bug Report',
  'Feature Request',
  'General Feedback',
  'Improvement',
] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_STATUSES = [
  'Submitted',
  'Under Review',
  'In Progress',
  'Resolved',
] as const;
export type FeedbackStatus = (typeof FEEDBACK_STATUSES)[number];

export interface Profile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  courseOrOrg: string | null;
  designation: string | null;
  bio: string | null;
  reminderLeadHours: string;
  emailNotificationsEnabled: boolean;
  isPlatformAdmin: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EmailLogItem {
  id: number;
  recipientEmail: string;
  subject: string;
  eventType: string;
  status: string;
  provider: string;
  errorMessage: string | null;
  createdAt: string;
}

export interface AdminUserSummary {
  id: number;
  fullName: string;
  email: string;
  courseOrOrg: string | null;
  designation: string | null;
  isPlatformAdmin: boolean;
  emailNotificationsEnabled: boolean;
  createdAt: string;
}

export interface AdminTeamSummary {
  id: number;
  name: string;
  memberCount: number;
  projectCount: number;
  createdAt: string;
}

export interface AdminDashboardData {
  stats: {
    totalUsers: number;
    totalTeams: number;
    totalProjects: number;
    totalTasks: number;
    openFeedback: number;
    emailsSent: number;
  };
  emailProvider: {
    configured: boolean;
    provider: 'smtp' | 'resend' | 'none';
    from: string | null;
    usingSandboxSender?: boolean;
  };
  users: AdminUserSummary[];
  teams: AdminTeamSummary[];
  feedback: FeedbackItem[];
  emailLogs: EmailLogItem[];
}

export interface TeamSummary {
  id: number;
  name: string;
  description: string | null;
  imageUrl: string | null;
  role: 'admin' | 'member';
  memberCount: number;
  projectCount: number;
  createdAt: string;
}

export interface TeamMemberInfo {
  id: number;
  profileId: number;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  designation: string | null;
  role: 'admin' | 'member';
  joinedAt: string;
}

export interface TeamInvitationInfo {
  id: number;
  teamId: number;
  teamName?: string;
  invitedEmail: string;
  role: 'admin' | 'member';
  token: string;
  status: string;
  expiresAt: string;
  createdAt: string;
  invitedByName?: string | null;
}

export interface ProjectSummary {
  id: number;
  name: string;
  description: string | null;
  category: string;
  status: ProjectStatus;
  startDate: string | null;
  targetEndDate: string | null;
  ownerId: number;
  teamId: number | null;
  teamName: string | null;
  totalTasks: number;
  completedTasks: number;
  progress: number;
  canManage: boolean;
  createdAt: string;
}

export interface AssigneeInfo {
  profileId: number;
  fullName: string;
  email: string;
  avatarUrl: string | null;
}

export interface TaskItem {
  id: number;
  title: string;
  description: string | null;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  startDate: string | null;
  deadline: string | null;
  referenceUrl: string | null;
  createdBy: number;
  creatorName: string;
  teamId: number | null;
  teamName: string | null;
  projectId: number | null;
  projectName: string | null;
  assignees: AssigneeInfo[];
  commentCount: number;
  isOverdue: boolean;
  canEdit: boolean;
  canUpdateStatus: boolean;
  canDelete: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TaskCommentItem {
  id: number;
  taskId: number;
  authorId: number;
  authorName: string;
  authorAvatarUrl: string | null;
  body: string;
  createdAt: string;
}

export interface ActivityLogItem {
  id: number;
  actorName: string | null;
  teamId: number | null;
  entityType: string;
  entityId: number | null;
  action: string;
  summary: string;
  createdAt: string;
}

export interface CalendarEventItem {
  id: number;
  title: string;
  description: string | null;
  eventDate: string; // YYYY-MM-DD
  startTime: string | null;
  endTime: string | null;
  category: string;
  referenceUrl: string | null;
  teamId: number | null;
  teamName: string | null;
  createdBy: number;
  canManage: boolean;
  createdAt: string;
}

export interface NotificationItem {
  id: number;
  type: string;
  title: string;
  message: string;
  entityType: string | null;
  entityId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface FeedbackItem {
  id: number;
  authorId: number;
  authorName: string;
  authorEmail: string;
  title: string;
  description: string;
  category: string;
  attachmentUrl: string | null;
  status: FeedbackStatus;
  resolutionNotes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardSummary {
  stats: {
    totalTasks: number;
    pendingTasks: number;
    completedTasks: number;
    overdueTasks: number;
    activeProjects: number;
    teamCount: number;
  };
  todayTasks: TaskItem[];
  upcomingDeadlines: TaskItem[];
  projectProgress: Array<{
    id: number;
    name: string;
    teamName: string | null;
    totalTasks: number;
    completedTasks: number;
    progress: number;
    status: string;
  }>;
  statusBreakdown: Array<{
    status: string;
    count: number;
  }>;
  recentActivity: ActivityLogItem[];
  unreadNotifications: number;
  pendingInvitations: number;
}
