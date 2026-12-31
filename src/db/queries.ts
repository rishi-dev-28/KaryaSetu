import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  activityLogs,
  calendarEvents,
  feedback,
  notifications,
  profiles,
  projects,
  taskAssignments,
  taskComments,
  tasks,
  teamInvitations,
  teamMembers,
  teams,
} from './schema.ts';
import { sendEmailNotification } from '../lib/email.ts';

export type ProfileRecord = typeof profiles.$inferSelect;

const DEFAULT_ADMIN_EMAIL = 'rishirajtiwari404@gmail.com';

function isConfiguredAdminEmail(email: string): boolean {
  const configured = process.env['ADMIN_EMAIL'];
  const adminList = (configured ? `${configured},${DEFAULT_ADMIN_EMAIL}` : DEFAULT_ADMIN_EMAIL)
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return adminList.includes(email.trim().toLowerCase());
}

export function computeIsOverdue(deadline: string | null, status: string): boolean {
  if (!deadline || status === 'Completed') return false;
  const parsed = new Date(deadline);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getTime() < Date.now();
}

export function sanitizeDbError(context: string, error: unknown): Error {
  console.error(`Database error [${context}]:`, error);
  return new Error('A database error occurred. Please try again.', { cause: error });
}

export async function getOrCreateProfile(input: {
  uid: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
}): Promise<ProfileRecord> {
  try {
    const normalizedEmail = input.email.trim().toLowerCase();
    const shouldBeAdmin = isConfiguredAdminEmail(normalizedEmail);

    const existingByUid = await db
      .select()
      .from(profiles)
      .where(eq(profiles.uid, input.uid))
      .limit(1);

    if (existingByUid[0]) {
      if (shouldBeAdmin && !existingByUid[0].isPlatformAdmin) {
        const [updated] = await db
          .update(profiles)
          .set({ isPlatformAdmin: true, updatedAt: new Date() })
          .where(eq(profiles.id, existingByUid[0].id))
          .returning();
        return updated;
      }
      return existingByUid[0];
    }

    const [created] = await db
      .insert(profiles)
      .values({
        uid: input.uid,
        email: normalizedEmail,
        fullName: input.fullName.trim() || normalizedEmail.split('@')[0] || 'User',
        avatarUrl: input.avatarUrl,
        isPlatformAdmin: shouldBeAdmin,
      })
      .onConflictDoUpdate({
        target: profiles.uid,
        set: {
          email: normalizedEmail,
          updatedAt: new Date(),
        },
      })
      .returning();

    return created;
  } catch (error) {
    throw sanitizeDbError('getOrCreateProfile', error);
  }
}

export async function getUserMemberships(profileId: number) {
  try {
    return await db
      .select({
        teamId: teamMembers.teamId,
        role: teamMembers.role,
        teamName: teams.name,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teamMembers.teamId, teams.id))
      .where(eq(teamMembers.profileId, profileId));
  } catch (error) {
    throw sanitizeDbError('getUserMemberships', error);
  }
}

export async function logActivity(input: {
  actorId: number | null;
  teamId?: number | null;
  entityType: string;
  entityId?: number | null;
  action: string;
  summary: string;
}) {
  try {
    await db.insert(activityLogs).values({
      actorId: input.actorId,
      teamId: input.teamId ?? null,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      action: input.action,
      summary: input.summary,
    });
  } catch (error) {
    console.error('Failed to record activity log:', error);
  }
}

export async function createNotification(input: {
  recipientId: number;
  type: string;
  title: string;
  message: string;
  entityType?: string | null;
  entityId?: number | null;
  dedupeKey?: string | null;
  sendEmail?: boolean;
}) {
  try {
    let inserted = true;
    if (input.dedupeKey) {
      const rows = await db
        .insert(notifications)
        .values({
          recipientId: input.recipientId,
          type: input.type,
          title: input.title,
          message: input.message,
          entityType: input.entityType ?? null,
          entityId: input.entityId ?? null,
          dedupeKey: input.dedupeKey,
        })
        .onConflictDoNothing({ target: notifications.dedupeKey })
        .returning({ id: notifications.id });
      inserted = rows.length > 0;
    } else {
      await db.insert(notifications).values({
        recipientId: input.recipientId,
        type: input.type,
        title: input.title,
        message: input.message,
        entityType: input.entityType ?? null,
        entityId: input.entityId ?? null,
      });
    }

    if (inserted && input.sendEmail !== false) {
      const [recipient] = await db
        .select({
          email: profiles.email,
          emailNotificationsEnabled: profiles.emailNotificationsEnabled,
        })
        .from(profiles)
        .where(eq(profiles.id, input.recipientId))
        .limit(1);

      if (recipient && recipient.emailNotificationsEnabled) {
        void sendEmailNotification({
          recipientEmail: recipient.email,
          recipientProfileId: input.recipientId,
          subject: `[KaryaSetu] ${input.title}`,
          title: input.title,
          message: input.message,
          eventType: input.type,
          ctaLabel: 'Open KaryaSetu',
          dedupeKey: input.dedupeKey ? `email:${input.dedupeKey}` : null,
        });
      }
    }
  } catch (error) {
    console.error('Failed to create notification:', error);
  }
}

export async function generateDueRemindersForUser(profile: ProfileRecord) {
  try {
    const memberships = await getUserMemberships(profile.id);
    const teamIds = memberships.map((m) => m.teamId);

    const leadHours = profile.reminderLeadHours
      .split(',')
      .map((v) => Number(v.trim()))
      .filter((n) => Number.isFinite(n) && n > 0 && n <= 168);
    if (leadHours.length === 0) return;

    const assignedRows = await db
      .select({ taskId: taskAssignments.taskId })
      .from(taskAssignments)
      .where(eq(taskAssignments.profileId, profile.id));
    const assignedTaskIds = assignedRows.map((r) => r.taskId);

    const conditions = [eq(tasks.createdBy, profile.id)];
    if (assignedTaskIds.length > 0) {
      conditions.push(inArray(tasks.id, assignedTaskIds));
    }

    const userTasks = await db
      .select()
      .from(tasks)
      .where(and(or(...conditions), sql`${tasks.status} <> 'Completed'`));

    const nowMs = Date.now();

    for (const task of userTasks) {
      if (!task.deadline) continue;
      const deadlineMs = new Date(task.deadline).getTime();
      if (Number.isNaN(deadlineMs)) continue;
      const hoursUntil = (deadlineMs - nowMs) / (1000 * 60 * 60);
      if (hoursUntil <= 0) continue;

      for (const lead of leadHours) {
        if (hoursUntil <= lead) {
          const label = lead === 1 ? '1 hour' : `${lead} hours`;
          const dedupeKey = `task-rem:${profile.id}:${task.id}:${lead}:${task.deadline}`;
          await createNotification({
            recipientId: profile.id,
            type: 'reminder',
            title: `Upcoming deadline: ${task.title}`,
            message: `This task is due within ${label} (${new Date(task.deadline).toLocaleString()}).`,
            entityType: 'task',
            entityId: task.id,
            dedupeKey,
          });
        }
      }
    }

    // Event reminders
    const eventConds = [eq(calendarEvents.createdBy, profile.id)];
    if (teamIds.length > 0) {
      eventConds.push(inArray(calendarEvents.teamId, teamIds));
    }

    const upcomingEvents = await db
      .select()
      .from(calendarEvents)
      .where(or(...eventConds));

    for (const ev of upcomingEvents) {
      const timePart = ev.startTime && /^\d{2}:\d{2}$/.test(ev.startTime) ? ev.startTime : '09:00';
      const evMs = new Date(`${ev.eventDate}T${timePart}:00`).getTime();
      if (Number.isNaN(evMs)) continue;
      const hoursUntil = (evMs - nowMs) / (1000 * 60 * 60);
      if (hoursUntil <= 0) continue;

      for (const lead of leadHours) {
        if (hoursUntil <= lead) {
          const label = lead === 1 ? '1 hour' : `${lead} hours`;
          const dedupeKey = `event-rem:${profile.id}:${ev.id}:${lead}:${ev.eventDate}:${timePart}`;
          await createNotification({
            recipientId: profile.id,
            type: 'reminder',
            title: `Upcoming event: ${ev.title}`,
            message: `Scheduled within ${label} (${ev.eventDate}${ev.startTime ? ` at ${ev.startTime}` : ''}).`,
            entityType: 'event',
            entityId: ev.id,
            dedupeKey,
          });
        }
      }
    }
  } catch (error) {
    console.error('Reminder generation failed:', error);
  }
}

export async function getHydratedTasksForUser(profile: ProfileRecord) {
  try {
    const memberships = await getUserMemberships(profile.id);
    const teamRoleMap = new Map<number, 'admin' | 'member'>();
    for (const m of memberships) {
      teamRoleMap.set(m.teamId, m.role as 'admin' | 'member');
    }
    const teamIds = memberships.map((m) => m.teamId);

    const assignedRows = await db
      .select({ taskId: taskAssignments.taskId })
      .from(taskAssignments)
      .where(eq(taskAssignments.profileId, profile.id));
    const myAssignedTaskIds = new Set(assignedRows.map((r) => r.taskId));

    const visibilityConditions = [eq(tasks.createdBy, profile.id)];
    if (teamIds.length > 0) {
      visibilityConditions.push(inArray(tasks.teamId, teamIds));
    }
    if (myAssignedTaskIds.size > 0) {
      visibilityConditions.push(inArray(tasks.id, Array.from(myAssignedTaskIds)));
    }

    const rawTasks = await db
      .select()
      .from(tasks)
      .where(or(...visibilityConditions))
      .orderBy(desc(tasks.updatedAt));

    if (rawTasks.length === 0) return [];

    const taskIds = rawTasks.map((t) => t.id);

    const [allAssignments, allCommentCounts, allProfiles, allTeams, allProjects] =
      await Promise.all([
        db
          .select({
            taskId: taskAssignments.taskId,
            profileId: profiles.id,
            fullName: profiles.fullName,
            email: profiles.email,
            avatarUrl: profiles.avatarUrl,
          })
          .from(taskAssignments)
          .innerJoin(profiles, eq(taskAssignments.profileId, profiles.id))
          .where(inArray(taskAssignments.taskId, taskIds)),
        db
          .select({
            taskId: taskComments.taskId,
            count: sql<number>`count(*)::int`,
          })
          .from(taskComments)
          .where(inArray(taskComments.taskId, taskIds))
          .groupBy(taskComments.taskId),
        db
          .select({ id: profiles.id, fullName: profiles.fullName })
          .from(profiles),
        db.select({ id: teams.id, name: teams.name }).from(teams),
        db.select({ id: projects.id, name: projects.name }).from(projects),
      ]);

    const assigneeMap = new Map<
      number,
      Array<{ profileId: number; fullName: string; email: string; avatarUrl: string | null }>
    >();
    for (const a of allAssignments) {
      const list = assigneeMap.get(a.taskId) ?? [];
      list.push({
        profileId: a.profileId,
        fullName: a.fullName,
        email: a.email,
        avatarUrl: a.avatarUrl,
      });
      assigneeMap.set(a.taskId, list);
    }

    const commentCountMap = new Map<number, number>();
    for (const c of allCommentCounts) {
      commentCountMap.set(c.taskId, c.count);
    }

    const profileNameMap = new Map<number, string>();
    for (const p of allProfiles) {
      profileNameMap.set(p.id, p.fullName);
    }

    const teamNameMap = new Map<number, string>();
    for (const t of allTeams) {
      teamNameMap.set(t.id, t.name);
    }

    const projectNameMap = new Map<number, string>();
    for (const p of allProjects) {
      projectNameMap.set(p.id, p.name);
    }

    return rawTasks.map((t) => {
      const isCreator = t.createdBy === profile.id;
      const isTeamAdmin = t.teamId ? teamRoleMap.get(t.teamId) === 'admin' : false;
      const isAssignedToMe = myAssignedTaskIds.has(t.id);
      const canEdit = t.teamId ? isTeamAdmin || isCreator : isCreator;
      const canDelete = t.teamId ? isTeamAdmin || isCreator : isCreator;
      const canUpdateStatus = canEdit || isAssignedToMe;

      return {
        id: t.id,
        title: t.title,
        description: t.description,
        category: t.category,
        priority: t.priority as 'Low' | 'Medium' | 'High' | 'Urgent',
        status: t.status as 'To Do' | 'In Progress' | 'Under Review' | 'Completed',
        startDate: t.startDate,
        deadline: t.deadline,
        referenceUrl: t.referenceUrl,
        createdBy: t.createdBy,
        creatorName: profileNameMap.get(t.createdBy) ?? 'Unknown',
        teamId: t.teamId,
        teamName: t.teamId ? (teamNameMap.get(t.teamId) ?? null) : null,
        projectId: t.projectId,
        projectName: t.projectId ? (projectNameMap.get(t.projectId) ?? null) : null,
        assignees: assigneeMap.get(t.id) ?? [],
        commentCount: commentCountMap.get(t.id) ?? 0,
        isOverdue: computeIsOverdue(t.deadline, t.status),
        canEdit,
        canUpdateStatus,
        canDelete,
        createdAt: t.createdAt.toISOString(),
        updatedAt: t.updatedAt.toISOString(),
      };
    });
  } catch (error) {
    throw sanitizeDbError('getHydratedTasksForUser', error);
  }
}

export async function getTaskAccess(profileId: number, taskId: number) {
  const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId)).limit(1);
  if (!task) return null;

  const [assignment] = await db
    .select()
    .from(taskAssignments)
    .where(and(eq(taskAssignments.taskId, taskId), eq(taskAssignments.profileId, profileId)))
    .limit(1);

  let teamRole: 'admin' | 'member' | null = null;
  if (task.teamId) {
    const [m] = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, task.teamId), eq(teamMembers.profileId, profileId)))
      .limit(1);
    teamRole = (m?.role as 'admin' | 'member') ?? null;
  }

  const isCreator = task.createdBy === profileId;
  const isAssignee = Boolean(assignment);
  const canView = isCreator || isAssignee || teamRole !== null;
  const canEdit = task.teamId ? teamRole === 'admin' || isCreator : isCreator;
  const canDelete = task.teamId ? teamRole === 'admin' || isCreator : isCreator;
  const canUpdateStatus = canEdit || isAssignee;

  return {
    task,
    teamRole,
    isCreator,
    isAssignee,
    canView,
    canEdit,
    canDelete,
    canUpdateStatus,
  };
}

export async function getProjectsForUser(profile: ProfileRecord) {
  try {
    const memberships = await getUserMemberships(profile.id);
    const teamRoleMap = new Map<number, 'admin' | 'member'>();
    for (const m of memberships) {
      teamRoleMap.set(m.teamId, m.role as 'admin' | 'member');
    }
    const teamIds = memberships.map((m) => m.teamId);

    const conds = [and(sql`${projects.teamId} IS NULL`, eq(projects.ownerId, profile.id))];
    if (teamIds.length > 0) {
      conds.push(inArray(projects.teamId, teamIds));
    }

    const rows = await db
      .select()
      .from(projects)
      .where(or(...conds))
      .orderBy(desc(projects.updatedAt));

    if (rows.length === 0) return [];

    const projectIds = rows.map((r) => r.id);
    const [taskStats, allTeams] = await Promise.all([
      db
        .select({
          projectId: tasks.projectId,
          total: sql<number>`count(*)::int`,
          completed: sql<number>`sum(case when ${tasks.status} = 'Completed' then 1 else 0 end)::int`,
        })
        .from(tasks)
        .where(inArray(tasks.projectId, projectIds))
        .groupBy(tasks.projectId),
      db.select({ id: teams.id, name: teams.name }).from(teams),
    ]);

    const statMap = new Map<number, { total: number; completed: number }>();
    for (const s of taskStats) {
      if (s.projectId) {
        statMap.set(s.projectId, { total: s.total, completed: s.completed ?? 0 });
      }
    }

    const teamNameMap = new Map<number, string>();
    for (const t of allTeams) {
      teamNameMap.set(t.id, t.name);
    }

    return rows.map((p) => {
      const st = statMap.get(p.id) ?? { total: 0, completed: 0 };
      const progress = st.total > 0 ? Math.round((st.completed / st.total) * 100) : 0;
      const canManage = p.teamId
        ? teamRoleMap.get(p.teamId) === 'admin'
        : p.ownerId === profile.id;

      return {
        id: p.id,
        name: p.name,
        description: p.description,
        category: p.category,
        status: p.status as 'Planning' | 'Active' | 'On Hold' | 'Completed' | 'Archived',
        startDate: p.startDate,
        targetEndDate: p.targetEndDate,
        ownerId: p.ownerId,
        teamId: p.teamId,
        teamName: p.teamId ? (teamNameMap.get(p.teamId) ?? null) : null,
        totalTasks: st.total,
        completedTasks: st.completed,
        progress,
        canManage,
        createdAt: p.createdAt.toISOString(),
      };
    });
  } catch (error) {
    throw sanitizeDbError('getProjectsForUser', error);
  }
}

export async function getTeamsForUser(profileId: number) {
  try {
    const memberships = await db
      .select({
        teamId: teams.id,
        name: teams.name,
        description: teams.description,
        imageUrl: teams.imageUrl,
        createdAt: teams.createdAt,
        role: teamMembers.role,
      })
      .from(teamMembers)
      .innerJoin(teams, eq(teamMembers.teamId, teams.id))
      .where(eq(teamMembers.profileId, profileId))
      .orderBy(desc(teams.createdAt));

    if (memberships.length === 0) return [];

    const teamIds = memberships.map((m) => m.teamId);

    const [memberCounts, projectCounts] = await Promise.all([
      db
        .select({
          teamId: teamMembers.teamId,
          count: sql<number>`count(*)::int`,
        })
        .from(teamMembers)
        .where(inArray(teamMembers.teamId, teamIds))
        .groupBy(teamMembers.teamId),
      db
        .select({
          teamId: projects.teamId,
          count: sql<number>`count(*)::int`,
        })
        .from(projects)
        .where(inArray(projects.teamId, teamIds))
        .groupBy(projects.teamId),
    ]);

    const mMap = new Map(memberCounts.map((c) => [c.teamId, c.count]));
    const pMap = new Map(projectCounts.map((c) => [c.teamId ?? -1, c.count]));

    return memberships.map((m) => ({
      id: m.teamId,
      name: m.name,
      description: m.description,
      imageUrl: m.imageUrl,
      role: m.role as 'admin' | 'member',
      memberCount: mMap.get(m.teamId) ?? 0,
      projectCount: pMap.get(m.teamId) ?? 0,
      createdAt: m.createdAt.toISOString(),
    }));
  } catch (error) {
    throw sanitizeDbError('getTeamsForUser', error);
  }
}

export async function getRecentActivityForUser(profileId: number) {
  try {
    const memberships = await getUserMemberships(profileId);
    const teamIds = memberships.map((m) => m.teamId);

    const conds = [eq(activityLogs.actorId, profileId)];
    if (teamIds.length > 0) {
      conds.push(inArray(activityLogs.teamId, teamIds));
    }

    const rows = await db
      .select({
        id: activityLogs.id,
        actorName: profiles.fullName,
        teamId: activityLogs.teamId,
        entityType: activityLogs.entityType,
        entityId: activityLogs.entityId,
        action: activityLogs.action,
        summary: activityLogs.summary,
        createdAt: activityLogs.createdAt,
      })
      .from(activityLogs)
      .leftJoin(profiles, eq(activityLogs.actorId, profiles.id))
      .where(or(...conds))
      .orderBy(desc(activityLogs.createdAt))
      .limit(12);

    return rows.map((r) => ({
      id: r.id,
      actorName: r.actorName ?? 'System',
      teamId: r.teamId,
      entityType: r.entityType,
      entityId: r.entityId,
      action: r.action,
      summary: r.summary,
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    throw sanitizeDbError('getRecentActivityForUser', error);
  }
}

export async function getPendingInvitationsForEmail(email: string) {
  try {
    const normalized = email.trim().toLowerCase();
    const rows = await db
      .select({
        id: teamInvitations.id,
        teamId: teamInvitations.teamId,
        teamName: teams.name,
        invitedEmail: teamInvitations.invitedEmail,
        role: teamInvitations.role,
        token: teamInvitations.token,
        status: teamInvitations.status,
        expiresAt: teamInvitations.expiresAt,
        createdAt: teamInvitations.createdAt,
        invitedByName: profiles.fullName,
      })
      .from(teamInvitations)
      .innerJoin(teams, eq(teamInvitations.teamId, teams.id))
      .leftJoin(profiles, eq(teamInvitations.invitedBy, profiles.id))
      .where(
        and(
          eq(teamInvitations.invitedEmail, normalized),
          eq(teamInvitations.status, 'pending'),
          sql`${teamInvitations.expiresAt} > NOW()`,
        ),
      )
      .orderBy(desc(teamInvitations.createdAt));

    return rows.map((r) => ({
      ...r,
      role: r.role as 'admin' | 'member',
      expiresAt: r.expiresAt.toISOString(),
      createdAt: r.createdAt.toISOString(),
    }));
  } catch (error) {
    throw sanitizeDbError('getPendingInvitationsForEmail', error);
  }
}

export async function getFeedbackForUser(profile: ProfileRecord) {
  try {
    const query = db
      .select({
        id: feedback.id,
        authorId: feedback.authorId,
        authorName: profiles.fullName,
        authorEmail: profiles.email,
        title: feedback.title,
        description: feedback.description,
        category: feedback.category,
        attachmentUrl: feedback.attachmentUrl,
        status: feedback.status,
        resolutionNotes: feedback.resolutionNotes,
        createdAt: feedback.createdAt,
        updatedAt: feedback.updatedAt,
      })
      .from(feedback)
      .innerJoin(profiles, eq(feedback.authorId, profiles.id));

    const rows = profile.isPlatformAdmin
      ? await query.orderBy(desc(feedback.createdAt))
      : await query.where(eq(feedback.authorId, profile.id)).orderBy(desc(feedback.createdAt));

    return rows.map((r) => ({
      ...r,
      status: r.status as 'Submitted' | 'Under Review' | 'In Progress' | 'Resolved',
      createdAt: r.createdAt.toISOString(),
      updatedAt: r.updatedAt.toISOString(),
    }));
  } catch (error) {
    throw sanitizeDbError('getFeedbackForUser', error);
  }
}
