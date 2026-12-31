import express, { type Request, type Response, type NextFunction } from 'express';
import crypto from 'crypto';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';
import { and, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  activityLogs,
  calendarEvents,
  emailLogs,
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
} from './src/db/schema.ts';
import {
  createNotification,
  generateDueRemindersForUser,
  getFeedbackForUser,
  getHydratedTasksForUser,
  getPendingInvitationsForEmail,
  getProjectsForUser,
  getRecentActivityForUser,
  getTaskAccess,
  getTeamsForUser,
  getUserMemberships,
  logActivity,
} from './src/db/queries.ts';
import { requireAuth, type AuthRequest } from './src/middleware/auth.ts';
import {
  claimFirstRunAdmin,
  getAdminSetupState,
  requireAdmin,
  verifyAdminLogin,
  type AdminRequest,
} from './src/lib/admin-auth.ts';
import { getEmailProviderConfig, sendEmailNotification } from './src/lib/email.ts';
import {
  EVENT_CATEGORIES,
  FEEDBACK_CATEGORIES,
  FEEDBACK_STATUSES,
  PROJECT_STATUSES,
  TASK_CATEGORIES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from './src/shared/types.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '1.5mb' }));

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function isSafeImageValue(value: string): boolean {
  if (isSafeHttpUrl(value)) return true;
  if (
    value.length <= 750_000 &&
    /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  ) {
    return true;
  }
  return false;
}

const optionalUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || isSafeHttpUrl(val), {
    message: 'Please provide a valid http:// or https:// URL.',
  });

const optionalImageSchema = z
  .string()
  .trim()
  .optional()
  .nullable()
  .transform((val) => (val && val.length > 0 ? val : null))
  .refine((val) => val === null || isSafeImageValue(val), {
    message: 'Image must be a valid URL or a PNG/JPG/WebP image under 500 KB.',
  });

function parseId(raw: string): number | null {
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function serializeProfile(p: typeof profiles.$inferSelect) {
  return {
    id: p.id,
    uid: p.uid,
    email: p.email,
    fullName: p.fullName,
    avatarUrl: p.avatarUrl,
    courseOrOrg: p.courseOrOrg,
    designation: p.designation,
    bio: p.bio,
    reminderLeadHours: p.reminderLeadHours,
    emailNotificationsEnabled: p.emailNotificationsEnabled,
    isPlatformAdmin: p.isPlatformAdmin,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

function handleError(res: Response, error: unknown, fallback = 'Something went wrong.') {
  console.error('API Error:', error);
  res.status(500).json({ error: fallback });
}

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok' });
});

// ---------------------------------------------------------------------------
// Profile
// ---------------------------------------------------------------------------
app.get('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  res.json({ profile: serializeProfile(req.profile!) });
});

const updateProfileSchema = z.object({
  fullName: z.string().trim().min(1, 'Full name is required.').max(120),
  courseOrOrg: z.string().trim().max(160).optional().nullable(),
  designation: z.string().trim().max(120).optional().nullable(),
  bio: z.string().trim().max(600).optional().nullable(),
  avatarUrl: optionalImageSchema,
  reminderLeadHours: z
    .string()
    .trim()
    .max(40)
    .refine(
      (v) =>
        v.length === 0 ||
        v
          .split(',')
          .every((part) => {
            const n = Number(part.trim());
            return Number.isInteger(n) && n >= 1 && n <= 168;
          }),
      { message: 'Reminder hours must be comma-separated whole numbers between 1 and 168.' },
    )
    .optional(),
  emailNotificationsEnabled: z.boolean().optional(),
});

app.patch('/api/profile', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const parsed = updateProfileSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid profile data.' });
      return;
    }

    const data = parsed.data;
    const [updated] = await db
      .update(profiles)
      .set({
        fullName: data.fullName,
        courseOrOrg: data.courseOrOrg ? data.courseOrOrg : null,
        designation: data.designation ? data.designation : null,
        bio: data.bio ? data.bio : null,
        avatarUrl: data.avatarUrl !== undefined ? data.avatarUrl : req.profile!.avatarUrl,
        reminderLeadHours: data.reminderLeadHours ?? req.profile!.reminderLeadHours,
        emailNotificationsEnabled:
          data.emailNotificationsEnabled ?? req.profile!.emailNotificationsEnabled,
        updatedAt: new Date(),
      })
      .where(eq(profiles.id, req.profile!.id))
      .returning();

    res.json({ profile: serializeProfile(updated) });
  } catch (error) {
    handleError(res, error, 'Could not save profile changes.');
  }
});

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
app.get('/api/dashboard', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    await generateDueRemindersForUser(profile);

    const [allTasks, allProjects, allTeams, recentActivity, unreadRows, invitations] =
      await Promise.all([
        getHydratedTasksForUser(profile),
        getProjectsForUser(profile),
        getTeamsForUser(profile.id),
        getRecentActivityForUser(profile.id),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(notifications)
          .where(and(eq(notifications.recipientId, profile.id), eq(notifications.isRead, false))),
        getPendingInvitationsForEmail(profile.email),
      ]);

    const myRelevantTasks = allTasks.filter(
      (t) =>
        t.createdBy === profile.id || t.assignees.some((a) => a.profileId === profile.id),
    );

    const pendingTasks = myRelevantTasks.filter((t) => t.status !== 'Completed');
    const completedTasks = myRelevantTasks.filter((t) => t.status === 'Completed');
    const overdueTasks = pendingTasks.filter((t) => t.isOverdue);

    const todayStr = new Date().toISOString().slice(0, 10);
    const todayTasks = pendingTasks
      .filter((t) => (t.deadline ? t.deadline.slice(0, 10) === todayStr : false))
      .slice(0, 8);

    const upcomingDeadlines = pendingTasks
      .filter((t) => Boolean(t.deadline))
      .sort((a, b) => new Date(a.deadline!).getTime() - new Date(b.deadline!).getTime())
      .slice(0, 8);

    const statusBreakdown = TASK_STATUSES.map((status) => ({
      status,
      count: myRelevantTasks.filter((t) => t.status === status).length,
    }));

    const activeProjects = allProjects.filter(
      (p) => p.status === 'Active' || p.status === 'Planning',
    );

    res.json({
      stats: {
        totalTasks: myRelevantTasks.length,
        pendingTasks: pendingTasks.length,
        completedTasks: completedTasks.length,
        overdueTasks: overdueTasks.length,
        activeProjects: activeProjects.length,
        teamCount: allTeams.length,
      },
      todayTasks,
      upcomingDeadlines,
      projectProgress: allProjects
        .filter((p) => p.status !== 'Archived')
        .slice(0, 6)
        .map((p) => ({
          id: p.id,
          name: p.name,
          teamName: p.teamName,
          totalTasks: p.totalTasks,
          completedTasks: p.completedTasks,
          progress: p.progress,
          status: p.status,
        })),
      statusBreakdown,
      recentActivity,
      unreadNotifications: unreadRows[0]?.count ?? 0,
      pendingInvitations: invitations.length,
    });
  } catch (error) {
    handleError(res, error, 'Could not load dashboard summary.');
  }
});

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------
app.get('/api/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const taskList = await getHydratedTasksForUser(req.profile!);
    res.json({ tasks: taskList });
  } catch (error) {
    handleError(res, error, 'Could not load tasks.');
  }
});

const createTaskSchema = z.object({
  title: z.string().trim().min(1, 'Task title is required.').max(200),
  description: z.string().trim().max(3000).optional().nullable(),
  category: z.enum(TASK_CATEGORIES).default('Personal'),
  priority: z.enum(TASK_PRIORITIES).default('Medium'),
  status: z.enum(TASK_STATUSES).default('To Do'),
  startDate: z.string().trim().max(40).optional().nullable(),
  deadline: z.string().trim().max(60).optional().nullable(),
  referenceUrl: optionalUrlSchema,
  teamId: z.number().int().positive().optional().nullable(),
  projectId: z.number().int().positive().optional().nullable(),
  assigneeIds: z.array(z.number().int().positive()).optional(),
});

app.post('/api/tasks', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const parsed = createTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task data.' });
      return;
    }

    const data = parsed.data;
    const teamId = data.teamId ?? null;
    const projectId = data.projectId ?? null;

    if (teamId) {
      const [membership] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({
          error: 'Only team admins can create and assign tasks in this team.',
        });
        return;
      }
    }

    if (projectId) {
      const [proj] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
      if (!proj) {
        res.status(404).json({ error: 'Selected project does not exist.' });
        return;
      }
      if (proj.teamId && proj.teamId !== teamId) {
        res.status(400).json({ error: 'Task team must match the selected project team.' });
        return;
      }
      if (!proj.teamId && proj.ownerId !== profile.id) {
        res.status(403).json({ error: 'You cannot add tasks to another user’s personal project.' });
        return;
      }
    }

    const [created] = await db
      .insert(tasks)
      .values({
        title: data.title,
        description: data.description || null,
        category: data.category,
        priority: data.priority,
        status: data.status,
        startDate: data.startDate || null,
        deadline: data.deadline || null,
        referenceUrl: data.referenceUrl,
        createdBy: profile.id,
        teamId,
        projectId,
      })
      .returning();

    let validAssigneeIds: number[] = [];
    if (teamId && data.assigneeIds && data.assigneeIds.length > 0) {
      const uniqueIds = Array.from(new Set(data.assigneeIds));
      const members = await db
        .select({ profileId: teamMembers.profileId })
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), inArray(teamMembers.profileId, uniqueIds)));
      validAssigneeIds = members.map((m) => m.profileId);
    } else if (!teamId) {
      validAssigneeIds = [profile.id];
    }

    for (const assigneeId of validAssigneeIds) {
      await db
        .insert(taskAssignments)
        .values({ taskId: created.id, profileId: assigneeId, assignedBy: profile.id })
        .onConflictDoNothing();

      if (assigneeId !== profile.id) {
        await createNotification({
          recipientId: assigneeId,
          type: 'task_assigned',
          title: `New task assigned: ${created.title}`,
          message: `${profile.fullName} assigned you to "${created.title}".`,
          entityType: 'task',
          entityId: created.id,
        });
      }
    }

    await logActivity({
      actorId: profile.id,
      teamId,
      entityType: 'task',
      entityId: created.id,
      action: 'created',
      summary: `${profile.fullName} created task "${created.title}"`,
    });

    const allHydrated = await getHydratedTasksForUser(profile);
    const hydrated = allHydrated.find((t) => t.id === created.id);
    res.status(201).json({ task: hydrated });
  } catch (error) {
    handleError(res, error, 'Could not create task.');
  }
});

app.get('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const taskId = parseId(req.params.id);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const access = await getTaskAccess(req.profile!.id, taskId);
    if (!access) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (!access.canView) {
      res.status(403).json({ error: 'You do not have permission to view this task.' });
      return;
    }

    const [allHydrated, commentRows, logs] = await Promise.all([
      getHydratedTasksForUser(req.profile!),
      db
        .select({
          id: taskComments.id,
          taskId: taskComments.taskId,
          authorId: taskComments.authorId,
          authorName: profiles.fullName,
          authorAvatarUrl: profiles.avatarUrl,
          body: taskComments.body,
          createdAt: taskComments.createdAt,
        })
        .from(taskComments)
        .innerJoin(profiles, eq(taskComments.authorId, profiles.id))
        .where(eq(taskComments.taskId, taskId))
        .orderBy(taskComments.createdAt),
      db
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
        .where(and(eq(activityLogs.entityType, 'task'), eq(activityLogs.entityId, taskId)))
        .orderBy(desc(activityLogs.createdAt))
        .limit(25),
    ]);

    res.json({
      task: allHydrated.find((t) => t.id === taskId),
      comments: commentRows.map((c) => ({ ...c, createdAt: c.createdAt.toISOString() })),
      activity: logs.map((l) => ({ ...l, createdAt: l.createdAt.toISOString() })),
    });
  } catch (error) {
    handleError(res, error, 'Could not load task details.');
  }
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  description: z.string().trim().max(3000).optional().nullable(),
  category: z.enum(TASK_CATEGORIES).optional(),
  priority: z.enum(TASK_PRIORITIES).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  startDate: z.string().trim().max(40).optional().nullable(),
  deadline: z.string().trim().max(60).optional().nullable(),
  referenceUrl: optionalUrlSchema,
  projectId: z.number().int().positive().optional().nullable(),
  assigneeIds: z.array(z.number().int().positive()).optional(),
});

app.patch('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const taskId = parseId(req.params.id);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const access = await getTaskAccess(profile.id, taskId);
    if (!access) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (!access.canUpdateStatus) {
      res.status(403).json({ error: 'You do not have permission to update this task.' });
      return;
    }

    const parsed = updateTaskSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid task update.' });
      return;
    }

    const data = parsed.data;
    const prev = access.task;

    // Assignees who are team members (not admins/creator) may only update status
    const updatePayload: Partial<typeof tasks.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (data.status !== undefined) updatePayload.status = data.status;

    if (access.canEdit) {
      if (data.title !== undefined) updatePayload.title = data.title;
      if (data.description !== undefined) updatePayload.description = data.description || null;
      if (data.category !== undefined) updatePayload.category = data.category;
      if (data.priority !== undefined) updatePayload.priority = data.priority;
      if (data.startDate !== undefined) updatePayload.startDate = data.startDate || null;
      if (data.deadline !== undefined) updatePayload.deadline = data.deadline || null;
      if (data.referenceUrl !== undefined) updatePayload.referenceUrl = data.referenceUrl;
      if (data.projectId !== undefined) {
        if (data.projectId !== null) {
          const [proj] = await db
            .select()
            .from(projects)
            .where(eq(projects.id, data.projectId))
            .limit(1);
          if (
            !proj ||
            proj.teamId !== prev.teamId ||
            (!proj.teamId && proj.ownerId !== profile.id)
          ) {
            res.status(400).json({ error: 'Selected project does not belong to this workspace.' });
            return;
          }
        }
        updatePayload.projectId = data.projectId;
      }
    } else if (
      data.title !== undefined ||
      data.description !== undefined ||
      data.assigneeIds !== undefined ||
      data.priority !== undefined ||
      data.deadline !== undefined
    ) {
      res.status(403).json({
        error: 'Assigned team members can update task status. Ask a team admin to edit other fields.',
      });
      return;
    }

    await db.update(tasks).set(updatePayload).where(eq(tasks.id, taskId));

    // Update assignees if authorized & provided
    if (access.canEdit && prev.teamId && data.assigneeIds !== undefined) {
      const existingAssignees = await db
        .select({ profileId: taskAssignments.profileId })
        .from(taskAssignments)
        .where(eq(taskAssignments.taskId, taskId));
      const prevSet = new Set(existingAssignees.map((a) => a.profileId));

      const uniqueNew = Array.from(new Set(data.assigneeIds));
      let validNew: number[] = [];
      if (uniqueNew.length > 0) {
        const members = await db
          .select({ profileId: teamMembers.profileId })
          .from(teamMembers)
          .where(and(eq(teamMembers.teamId, prev.teamId), inArray(teamMembers.profileId, uniqueNew)));
        validNew = members.map((m) => m.profileId);
      }

      await db.delete(taskAssignments).where(eq(taskAssignments.taskId, taskId));
      for (const pid of validNew) {
        await db.insert(taskAssignments).values({
          taskId,
          profileId: pid,
          assignedBy: profile.id,
        });
        if (!prevSet.has(pid) && pid !== profile.id) {
          await createNotification({
            recipientId: pid,
            type: 'task_assigned',
            title: `Assigned to task: ${updatePayload.title ?? prev.title}`,
            message: `${profile.fullName} assigned you to "${updatePayload.title ?? prev.title}".`,
            entityType: 'task',
            entityId: taskId,
          });
        }
      }
    }

    // Notify creator/assignees on status change
    if (data.status && data.status !== prev.status) {
      const assignees = await db
        .select({ profileId: taskAssignments.profileId })
        .from(taskAssignments)
        .where(eq(taskAssignments.taskId, taskId));
      const recipients = new Set<number>([prev.createdBy, ...assignees.map((a) => a.profileId)]);
      recipients.delete(profile.id);
      for (const rid of recipients) {
        await createNotification({
          recipientId: rid,
          type: 'task_updated',
          title: `Task updated: ${prev.title}`,
          message: `${profile.fullName} changed status from ${prev.status} to ${data.status}.`,
          entityType: 'task',
          entityId: taskId,
        });
      }
      await logActivity({
        actorId: profile.id,
        teamId: prev.teamId,
        entityType: 'task',
        entityId: taskId,
        action: 'status_changed',
        summary: `${profile.fullName} moved "${prev.title}" to ${data.status}`,
      });
    } else {
      await logActivity({
        actorId: profile.id,
        teamId: prev.teamId,
        entityType: 'task',
        entityId: taskId,
        action: 'updated',
        summary: `${profile.fullName} updated "${updatePayload.title ?? prev.title}"`,
      });
    }

    const allHydrated = await getHydratedTasksForUser(profile);
    res.json({ task: allHydrated.find((t) => t.id === taskId) });
  } catch (error) {
    handleError(res, error, 'Could not update task.');
  }
});

app.delete('/api/tasks/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const taskId = parseId(req.params.id);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const access = await getTaskAccess(profile.id, taskId);
    if (!access) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (!access.canDelete) {
      res.status(403).json({ error: 'You do not have permission to delete this task.' });
      return;
    }

    await db.delete(tasks).where(eq(tasks.id, taskId));
    await logActivity({
      actorId: profile.id,
      teamId: access.task.teamId,
      entityType: 'task',
      entityId: taskId,
      action: 'deleted',
      summary: `${profile.fullName} deleted task "${access.task.title}"`,
    });

    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not delete task.');
  }
});

const commentSchema = z.object({
  body: z.string().trim().min(1, 'Comment cannot be empty.').max(2000),
});

app.post('/api/tasks/:id/comments', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const taskId = parseId(req.params.id);
    if (!taskId) {
      res.status(400).json({ error: 'Invalid task ID.' });
      return;
    }

    const access = await getTaskAccess(profile.id, taskId);
    if (!access) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (!access.canView) {
      res.status(403).json({ error: 'You do not have permission to comment on this task.' });
      return;
    }

    const parsed = commentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid comment.' });
      return;
    }

    const [created] = await db
      .insert(taskComments)
      .values({
        taskId,
        authorId: profile.id,
        body: parsed.data.body,
      })
      .returning();

    const assignees = await db
      .select({ profileId: taskAssignments.profileId })
      .from(taskAssignments)
      .where(eq(taskAssignments.taskId, taskId));
    const recipients = new Set<number>([access.task.createdBy, ...assignees.map((a) => a.profileId)]);
    recipients.delete(profile.id);

    for (const rid of recipients) {
      await createNotification({
        recipientId: rid,
        type: 'task_updated',
        title: `New comment on: ${access.task.title}`,
        message: `${profile.fullName}: ${parsed.data.body.slice(0, 120)}`,
        entityType: 'task',
        entityId: taskId,
      });
    }

    await logActivity({
      actorId: profile.id,
      teamId: access.task.teamId,
      entityType: 'task',
      entityId: taskId,
      action: 'commented',
      summary: `${profile.fullName} commented on "${access.task.title}"`,
    });

    res.status(201).json({
      comment: {
        id: created.id,
        taskId: created.taskId,
        authorId: profile.id,
        authorName: profile.fullName,
        authorAvatarUrl: profile.avatarUrl,
        body: created.body,
        createdAt: created.createdAt.toISOString(),
      },
    });
  } catch (error) {
    handleError(res, error, 'Could not post comment.');
  }
});

// ---------------------------------------------------------------------------
// Teams & Invitations
// ---------------------------------------------------------------------------
app.get('/api/teams', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const [teamList, invitations] = await Promise.all([
      getTeamsForUser(req.profile!.id),
      getPendingInvitationsForEmail(req.profile!.email),
    ]);
    res.json({ teams: teamList, invitations });
  } catch (error) {
    handleError(res, error, 'Could not load teams.');
  }
});

const createTeamSchema = z.object({
  name: z.string().trim().min(1, 'Team name is required.').max(120),
  description: z.string().trim().max(1000).optional().nullable(),
  imageUrl: optionalImageSchema,
});

app.post('/api/teams', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid team data.' });
      return;
    }

    const [team] = await db
      .insert(teams)
      .values({
        name: parsed.data.name,
        description: parsed.data.description || null,
        imageUrl: parsed.data.imageUrl,
        createdBy: profile.id,
      })
      .returning();

    await db.insert(teamMembers).values({
      teamId: team.id,
      profileId: profile.id,
      role: 'admin',
    });

    await logActivity({
      actorId: profile.id,
      teamId: team.id,
      entityType: 'team',
      entityId: team.id,
      action: 'created',
      summary: `${profile.fullName} created team "${team.name}"`,
    });

    res.status(201).json({
      team: {
        id: team.id,
        name: team.name,
        description: team.description,
        imageUrl: team.imageUrl,
        role: 'admin' as const,
        memberCount: 1,
        projectCount: 0,
        createdAt: team.createdAt.toISOString(),
      },
    });
  } catch (error) {
    handleError(res, error, 'Could not create team.');
  }
});

app.get('/api/teams/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const teamId = parseId(req.params.id);
    if (!teamId) {
      res.status(400).json({ error: 'Invalid team ID.' });
      return;
    }

    const [membership] = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
      .limit(1);

    if (!membership) {
      res.status(403).json({ error: 'You do not have access to this team.' });
      return;
    }

    const [teamRows, memberRows, inviteRows, allProjects, allTasks] = await Promise.all([
      db.select().from(teams).where(eq(teams.id, teamId)).limit(1),
      db
        .select({
          id: teamMembers.id,
          profileId: profiles.id,
          fullName: profiles.fullName,
          email: profiles.email,
          avatarUrl: profiles.avatarUrl,
          designation: profiles.designation,
          role: teamMembers.role,
          joinedAt: teamMembers.joinedAt,
        })
        .from(teamMembers)
        .innerJoin(profiles, eq(teamMembers.profileId, profiles.id))
        .where(eq(teamMembers.teamId, teamId))
        .orderBy(teamMembers.joinedAt),
      membership.role === 'admin'
        ? db
            .select()
            .from(teamInvitations)
            .where(and(eq(teamInvitations.teamId, teamId), eq(teamInvitations.status, 'pending')))
            .orderBy(desc(teamInvitations.createdAt))
        : Promise.resolve([]),
      getProjectsForUser(profile),
      getHydratedTasksForUser(profile),
    ]);

    const team = teamRows[0];
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }

    res.json({
      team: {
        id: team.id,
        name: team.name,
        description: team.description,
        imageUrl: team.imageUrl,
        role: membership.role,
        createdAt: team.createdAt.toISOString(),
      },
      members: memberRows.map((m) => ({
        ...m,
        role: m.role as 'admin' | 'member',
        joinedAt: m.joinedAt.toISOString(),
      })),
      invitations: inviteRows.map((inv) => ({
        id: inv.id,
        teamId: inv.teamId,
        invitedEmail: inv.invitedEmail,
        role: inv.role as 'admin' | 'member',
        token: inv.token,
        status: inv.expiresAt.getTime() < Date.now() ? 'expired' : inv.status,
        expiresAt: inv.expiresAt.toISOString(),
        createdAt: inv.createdAt.toISOString(),
      })),
      projects: allProjects.filter((p) => p.teamId === teamId),
      tasks: allTasks.filter((t) => t.teamId === teamId),
    });
  } catch (error) {
    handleError(res, error, 'Could not load team workspace.');
  }
});

app.patch('/api/teams/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const teamId = parseId(req.params.id);
    if (!teamId) {
      res.status(400).json({ error: 'Invalid team ID.' });
      return;
    }

    const [membership] = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
      .limit(1);
    if (!membership || membership.role !== 'admin') {
      res.status(403).json({ error: 'Only team admins can update team details.' });
      return;
    }

    const parsed = createTeamSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid team data.' });
      return;
    }

    const [updated] = await db
      .update(teams)
      .set({
        name: parsed.data.name,
        description: parsed.data.description || null,
        imageUrl: parsed.data.imageUrl !== undefined ? parsed.data.imageUrl : undefined,
        updatedAt: new Date(),
      })
      .where(eq(teams.id, teamId))
      .returning();

    res.json({ team: updated });
  } catch (error) {
    handleError(res, error, 'Could not update team details.');
  }
});

const inviteSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address.').max(200),
  role: z.enum(['admin', 'member']).default('member'),
});

app.post('/api/teams/:id/invitations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const teamId = parseId(req.params.id);
    if (!teamId) {
      res.status(400).json({ error: 'Invalid team ID.' });
      return;
    }

    const [membership] = await db
      .select()
      .from(teamMembers)
      .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
      .limit(1);
    if (!membership || membership.role !== 'admin') {
      res.status(403).json({ error: 'Only team admins can invite members.' });
      return;
    }

    const parsed = inviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid invitation data.' });
      return;
    }

    const invitedEmail = parsed.data.email.toLowerCase();
    const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
    if (!team) {
      res.status(404).json({ error: 'Team not found.' });
      return;
    }

    // Check if already a member
    const [existingProfile] = await db
      .select()
      .from(profiles)
      .where(eq(profiles.email, invitedEmail))
      .limit(1);

    if (existingProfile) {
      const [already] = await db
        .select()
        .from(teamMembers)
        .where(
          and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, existingProfile.id)),
        )
        .limit(1);
      if (already) {
        res.status(409).json({ error: 'This user is already a member of the team.' });
        return;
      }
    }

    const [existingPending] = await db
      .select()
      .from(teamInvitations)
      .where(
        and(
          eq(teamInvitations.teamId, teamId),
          eq(teamInvitations.invitedEmail, invitedEmail),
          eq(teamInvitations.status, 'pending'),
        ),
      )
      .limit(1);

    const token = existingPending?.token ?? crypto.randomBytes(20).toString('hex');
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

    const [invite] = existingPending
      ? await db
          .update(teamInvitations)
          .set({ role: parsed.data.role, expiresAt, invitedBy: profile.id })
          .where(eq(teamInvitations.id, existingPending.id))
          .returning()
      : await db
          .insert(teamInvitations)
          .values({
            teamId,
            invitedEmail,
            role: parsed.data.role,
            token,
            status: 'pending',
            invitedBy: profile.id,
            expiresAt,
          })
          .returning();

    const originHeader =
      (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('http')
        ? req.headers.origin
        : null) ||
      process.env['APP_URL']?.trim() ||
      '';
    const inviteUrl = originHeader
      ? `${originHeader.replace(/\/$/, '')}/?invite=${encodeURIComponent(token)}`
      : undefined;

    if (existingProfile) {
      await createNotification({
        recipientId: existingProfile.id,
        type: 'invitation',
        title: `Team invitation: ${team.name}`,
        message: `${profile.fullName} invited you to join "${team.name}" as a ${parsed.data.role}.\nInvitation token: ${token}`,
        entityType: 'team',
        entityId: teamId,
        sendEmail: false,
      });
    }

    const emailResult = await sendEmailNotification({
      recipientEmail: invitedEmail,
      recipientProfileId: existingProfile?.id ?? null,
      subject: `[KaryaSetu] You are invited to join ${team.name}`,
      title: `Team invitation: ${team.name}`,
      message: `${profile.fullName} invited you to join "${team.name}" on KaryaSetu as a ${parsed.data.role}.\n\nSign in with this email address (${invitedEmail}) to accept, or paste this invitation token in My Teams:\n${token}`,
      eventType: 'invitation',
      ctaLabel: inviteUrl ? 'Accept invitation' : 'Open KaryaSetu',
      ctaUrl: inviteUrl,
      respectUserPreference: false,
    });

    await logActivity({
      actorId: profile.id,
      teamId,
      entityType: 'team',
      entityId: teamId,
      action: existingPending ? 'reinvited' : 'invited',
      summary: `${profile.fullName} invited ${invitedEmail} to "${team.name}"`,
    });

    res.status(existingPending ? 200 : 201).json({
      invitation: {
        id: invite.id,
        teamId: invite.teamId,
        invitedEmail: invite.invitedEmail,
        role: invite.role,
        token: invite.token,
        status: invite.status,
        expiresAt: invite.expiresAt.toISOString(),
        createdAt: invite.createdAt.toISOString(),
      },
      emailResult,
    });
  } catch (error) {
    handleError(res, error, 'Could not send invitation.');
  }
});

app.post(
  '/api/teams/:id/invitations/:inviteId/resend',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const profile = req.profile!;
      const teamId = parseId(req.params.id);
      const inviteId = parseId(req.params.inviteId);
      if (!teamId || !inviteId) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const [membership] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can resend invitations.' });
        return;
      }

      const [invite] = await db
        .select()
        .from(teamInvitations)
        .where(
          and(
            eq(teamInvitations.id, inviteId),
            eq(teamInvitations.teamId, teamId),
            eq(teamInvitations.status, 'pending'),
          ),
        )
        .limit(1);
      if (!invite) {
        res.status(404).json({ error: 'Pending invitation not found.' });
        return;
      }

      const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
      if (!team) {
        res.status(404).json({ error: 'Team not found.' });
        return;
      }

      const [existingProfile] = await db
        .select({ id: profiles.id })
        .from(profiles)
        .where(eq(profiles.email, invite.invitedEmail.toLowerCase()))
        .limit(1);

      const newExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      await db
        .update(teamInvitations)
        .set({ expiresAt: newExpiry })
        .where(eq(teamInvitations.id, invite.id));

      const originHeader =
        (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('http')
          ? req.headers.origin
          : null) ||
        process.env['APP_URL']?.trim() ||
        '';
      const inviteUrl = originHeader
        ? `${originHeader.replace(/\/$/, '')}/?invite=${encodeURIComponent(invite.token)}`
        : undefined;

      const emailResult = await sendEmailNotification({
        recipientEmail: invite.invitedEmail,
        recipientProfileId: existingProfile?.id ?? null,
        subject: `[KaryaSetu] Reminder: You are invited to join ${team.name}`,
        title: `Team invitation: ${team.name}`,
        message: `${profile.fullName} reminded you about your invitation to join "${team.name}" on KaryaSetu as a ${invite.role}.\n\nSign in with this email address (${invite.invitedEmail}) to accept, or paste this invitation token in My Teams:\n${invite.token}`,
        eventType: 'invitation',
        ctaLabel: inviteUrl ? 'Accept invitation' : 'Open KaryaSetu',
        ctaUrl: inviteUrl,
        respectUserPreference: false,
      });

      res.json({ emailResult });
    } catch (error) {
      handleError(res, error, 'Could not resend invitation email.');
    }
  },
);

app.delete(
  '/api/teams/:id/invitations/:inviteId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const teamId = parseId(req.params.id);
      const inviteId = parseId(req.params.inviteId);
      if (!teamId || !inviteId) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const [membership] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, req.profile!.id)))
        .limit(1);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can revoke invitations.' });
        return;
      }

      await db
        .delete(teamInvitations)
        .where(and(eq(teamInvitations.id, inviteId), eq(teamInvitations.teamId, teamId)));

      res.json({ success: true });
    } catch (error) {
      handleError(res, error, 'Could not revoke invitation.');
    }
  },
);

const updateRoleSchema = z.object({
  role: z.enum(['admin', 'member']),
});

app.patch(
  '/api/teams/:id/members/:memberId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const teamId = parseId(req.params.id);
      const memberId = parseId(req.params.memberId);
      if (!teamId || !memberId) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const [actorMembership] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, req.profile!.id)))
        .limit(1);
      if (!actorMembership || actorMembership.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can change member roles.' });
        return;
      }

      const parsed = updateRoleSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Role must be admin or member.' });
        return;
      }

      const [target] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.id, memberId), eq(teamMembers.teamId, teamId)))
        .limit(1);
      if (!target) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }

      if (target.role === 'admin' && parsed.data.role === 'member') {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(teamMembers)
          .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, 'admin')));
        if (count <= 1) {
          res.status(400).json({ error: 'Every team must have at least one admin.' });
          return;
        }
      }

      await db
        .update(teamMembers)
        .set({ role: parsed.data.role })
        .where(eq(teamMembers.id, memberId));

      await createNotification({
        recipientId: target.profileId,
        type: 'team_update',
        title: 'Team role updated',
        message: `Your role was updated to ${parsed.data.role}.`,
        entityType: 'team',
        entityId: teamId,
      });

      res.json({ success: true });
    } catch (error) {
      handleError(res, error, 'Could not update member role.');
    }
  },
);

app.delete(
  '/api/teams/:id/members/:memberId',
  requireAuth,
  async (req: AuthRequest, res: Response) => {
    try {
      const teamId = parseId(req.params.id);
      const memberId = parseId(req.params.memberId);
      if (!teamId || !memberId) {
        res.status(400).json({ error: 'Invalid ID.' });
        return;
      }

      const [actorMembership] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, req.profile!.id)))
        .limit(1);
      if (!actorMembership) {
        res.status(403).json({ error: 'You are not a member of this team.' });
        return;
      }

      const [target] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.id, memberId), eq(teamMembers.teamId, teamId)))
        .limit(1);
      if (!target) {
        res.status(404).json({ error: 'Team member not found.' });
        return;
      }

      const isSelf = target.profileId === req.profile!.id;
      if (!isSelf && actorMembership.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can remove other members.' });
        return;
      }

      if (target.role === 'admin') {
        const [{ count }] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(teamMembers)
          .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.role, 'admin')));
        if (count <= 1) {
          res.status(400).json({
            error: 'Cannot remove the last admin. Promote another member to admin first.',
          });
          return;
        }
      }

      await db.delete(teamMembers).where(eq(teamMembers.id, memberId));
      res.json({ success: true });
    } catch (error) {
      handleError(res, error, 'Could not remove team member.');
    }
  },
);

const respondInviteSchema = z.object({
  token: z.string().trim().min(8),
  action: z.enum(['accept', 'decline']),
});

app.get('/api/invitations', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const invitations = await getPendingInvitationsForEmail(req.profile!.email);
    res.json({ invitations });
  } catch (error) {
    handleError(res, error, 'Could not load invitations.');
  }
});

app.post('/api/invitations/respond', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const parsed = respondInviteSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid invitation response.' });
      return;
    }

    const [invite] = await db
      .select()
      .from(teamInvitations)
      .where(eq(teamInvitations.token, parsed.data.token))
      .limit(1);

    if (!invite) {
      res.status(404).json({ error: 'Invitation not found or invalid link.' });
      return;
    }
    if (invite.invitedEmail.toLowerCase() !== profile.email.toLowerCase()) {
      res.status(403).json({ error: 'This invitation was issued for a different email address.' });
      return;
    }
    if (invite.status !== 'pending') {
      res.status(400).json({ error: `This invitation has already been ${invite.status}.` });
      return;
    }
    if (invite.expiresAt.getTime() < Date.now()) {
      await db
        .update(teamInvitations)
        .set({ status: 'expired' })
        .where(eq(teamInvitations.id, invite.id));
      res.status(400).json({ error: 'This invitation has expired.' });
      return;
    }

    if (parsed.data.action === 'accept') {
      await db
        .insert(teamMembers)
        .values({
          teamId: invite.teamId,
          profileId: profile.id,
          role: invite.role,
        })
        .onConflictDoNothing();

      await db
        .update(teamInvitations)
        .set({ status: 'accepted' })
        .where(eq(teamInvitations.id, invite.id));

      const [team] = await db.select().from(teams).where(eq(teams.id, invite.teamId)).limit(1);
      await logActivity({
        actorId: profile.id,
        teamId: invite.teamId,
        entityType: 'team',
        entityId: invite.teamId,
        action: 'joined',
        summary: `${profile.fullName} joined "${team?.name ?? 'the team'}"`,
      });
      if (invite.invitedBy) {
        await createNotification({
          recipientId: invite.invitedBy,
          type: 'team_update',
          title: `Invitation accepted`,
          message: `${profile.fullName} joined "${team?.name ?? 'your team'}".`,
          entityType: 'team',
          entityId: invite.teamId,
        });
      }
      res.json({ success: true, status: 'accepted', teamId: invite.teamId });
    } else {
      await db
        .update(teamInvitations)
        .set({ status: 'declined' })
        .where(eq(teamInvitations.id, invite.id));
      res.json({ success: true, status: 'declined' });
    }
  } catch (error) {
    handleError(res, error, 'Could not process invitation.');
  }
});

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
app.get('/api/projects', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const projectList = await getProjectsForUser(req.profile!);
    res.json({ projects: projectList });
  } catch (error) {
    handleError(res, error, 'Could not load projects.');
  }
});

const projectSchema = z.object({
  name: z.string().trim().min(1, 'Project name is required.').max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  category: z.string().trim().min(1).max(60).default('Project'),
  status: z.enum(PROJECT_STATUSES).default('Active'),
  startDate: z.string().trim().max(30).optional().nullable(),
  targetEndDate: z.string().trim().max(30).optional().nullable(),
  teamId: z.number().int().positive().optional().nullable(),
});

app.post('/api/projects', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const parsed = projectSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project data.' });
      return;
    }

    const data = parsed.data;
    const teamId = data.teamId ?? null;

    if (teamId) {
      const [membership] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      if (!membership || membership.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can create team projects.' });
        return;
      }
    }

    const [created] = await db
      .insert(projects)
      .values({
        name: data.name,
        description: data.description || null,
        category: data.category,
        status: data.status,
        startDate: data.startDate || null,
        targetEndDate: data.targetEndDate || null,
        ownerId: profile.id,
        teamId,
      })
      .returning();

    await logActivity({
      actorId: profile.id,
      teamId,
      entityType: 'project',
      entityId: created.id,
      action: 'created',
      summary: `${profile.fullName} created project "${created.name}"`,
    });

    const all = await getProjectsForUser(profile);
    res.status(201).json({ project: all.find((p) => p.id === created.id) });
  } catch (error) {
    handleError(res, error, 'Could not create project.');
  }
});

app.patch('/api/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const projectId = parseId(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const [existing] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    if (existing.teamId) {
      const [m] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, existing.teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      if (!m || m.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can update team projects.' });
        return;
      }
    } else if (existing.ownerId !== profile.id) {
      res.status(403).json({ error: 'You do not have permission to edit this project.' });
      return;
    }

    const parsed = projectSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid project update.' });
      return;
    }

    const d = parsed.data;
    await db
      .update(projects)
      .set({
        name: d.name ?? existing.name,
        description: d.description !== undefined ? d.description || null : existing.description,
        category: d.category ?? existing.category,
        status: d.status ?? existing.status,
        startDate: d.startDate !== undefined ? d.startDate || null : existing.startDate,
        targetEndDate:
          d.targetEndDate !== undefined ? d.targetEndDate || null : existing.targetEndDate,
        updatedAt: new Date(),
      })
      .where(eq(projects.id, projectId));

    const all = await getProjectsForUser(profile);
    res.json({ project: all.find((p) => p.id === projectId) });
  } catch (error) {
    handleError(res, error, 'Could not update project.');
  }
});

app.delete('/api/projects/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const projectId = parseId(req.params.id);
    if (!projectId) {
      res.status(400).json({ error: 'Invalid project ID.' });
      return;
    }

    const [existing] = await db.select().from(projects).where(eq(projects.id, projectId)).limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Project not found.' });
      return;
    }

    if (existing.teamId) {
      const [m] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, existing.teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      if (!m || m.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can delete team projects.' });
        return;
      }
    } else if (existing.ownerId !== profile.id) {
      res.status(403).json({ error: 'You do not have permission to delete this project.' });
      return;
    }

    await db.delete(projects).where(eq(projects.id, projectId));
    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not delete project.');
  }
});

// ---------------------------------------------------------------------------
// Calendar Events
// ---------------------------------------------------------------------------
app.get('/api/calendar', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const memberships = await getUserMemberships(profile.id);
    const teamRoleMap = new Map<number, 'admin' | 'member'>(
      memberships.map((m) => [m.teamId, m.role as 'admin' | 'member']),
    );
    const teamNameMap = new Map<number, string>(memberships.map((m) => [m.teamId, m.teamName]));
    const teamIds = memberships.map((m) => m.teamId);

    const conds = [and(sql`${calendarEvents.teamId} IS NULL`, eq(calendarEvents.createdBy, profile.id))];
    if (teamIds.length > 0) {
      conds.push(inArray(calendarEvents.teamId, teamIds));
    }

    const [eventRows, taskList] = await Promise.all([
      db
        .select()
        .from(calendarEvents)
        .where(or(...conds))
        .orderBy(calendarEvents.eventDate),
      getHydratedTasksForUser(profile),
    ]);

    const events = eventRows.map((ev) => ({
      id: ev.id,
      title: ev.title,
      description: ev.description,
      eventDate: ev.eventDate,
      startTime: ev.startTime,
      endTime: ev.endTime,
      category: ev.category,
      referenceUrl: ev.referenceUrl,
      teamId: ev.teamId,
      teamName: ev.teamId ? (teamNameMap.get(ev.teamId) ?? null) : null,
      createdBy: ev.createdBy,
      canManage: ev.teamId
        ? teamRoleMap.get(ev.teamId) === 'admin' || ev.createdBy === profile.id
        : ev.createdBy === profile.id,
      createdAt: ev.createdAt.toISOString(),
    }));

    const taskDeadlines = taskList.filter((t) => Boolean(t.deadline));
    res.json({ events, taskDeadlines });
  } catch (error) {
    handleError(res, error, 'Could not load calendar.');
  }
});

const eventSchema = z.object({
  title: z.string().trim().min(1, 'Event title is required.').max(160),
  description: z.string().trim().max(2000).optional().nullable(),
  eventDate: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD.'),
  startTime: z.string().trim().max(10).optional().nullable(),
  endTime: z.string().trim().max(10).optional().nullable(),
  category: z.enum(EVENT_CATEGORIES).default('Meeting'),
  referenceUrl: optionalUrlSchema,
  teamId: z.number().int().positive().optional().nullable(),
});

app.post('/api/calendar/events', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const parsed = eventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid event data.' });
      return;
    }

    const d = parsed.data;
    const teamId = d.teamId ?? null;
    if (teamId) {
      const [m] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      if (!m || m.role !== 'admin') {
        res.status(403).json({ error: 'Only team admins can create team calendar events.' });
        return;
      }
    }

    const [created] = await db
      .insert(calendarEvents)
      .values({
        title: d.title,
        description: d.description || null,
        eventDate: d.eventDate,
        startTime: d.startTime || null,
        endTime: d.endTime || null,
        category: d.category,
        referenceUrl: d.referenceUrl,
        teamId,
        createdBy: profile.id,
      })
      .returning();

    res.status(201).json({ event: created });
  } catch (error) {
    handleError(res, error, 'Could not create calendar event.');
  }
});

app.patch('/api/calendar/events/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const eventId = parseId(req.params.id);
    if (!eventId) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(calendarEvents)
      .where(eq(calendarEvents.id, eventId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    let allowed = existing.createdBy === profile.id;
    if (!allowed && existing.teamId) {
      const [m] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, existing.teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      allowed = m?.role === 'admin';
    }
    if (!allowed) {
      res.status(403).json({ error: 'You do not have permission to edit this event.' });
      return;
    }

    const parsed = eventSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid event update.' });
      return;
    }

    const d = parsed.data;
    const [updated] = await db
      .update(calendarEvents)
      .set({
        title: d.title ?? existing.title,
        description: d.description !== undefined ? d.description || null : existing.description,
        eventDate: d.eventDate ?? existing.eventDate,
        startTime: d.startTime !== undefined ? d.startTime || null : existing.startTime,
        endTime: d.endTime !== undefined ? d.endTime || null : existing.endTime,
        category: d.category ?? existing.category,
        referenceUrl: d.referenceUrl !== undefined ? d.referenceUrl : existing.referenceUrl,
        updatedAt: new Date(),
      })
      .where(eq(calendarEvents.id, eventId))
      .returning();

    res.json({ event: updated });
  } catch (error) {
    handleError(res, error, 'Could not update event.');
  }
});

app.delete('/api/calendar/events/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const eventId = parseId(req.params.id);
    if (!eventId) {
      res.status(400).json({ error: 'Invalid event ID.' });
      return;
    }

    const [existing] = await db
      .select()
      .from(calendarEvents)
      .where(eq(calendarEvents.id, eventId))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    let allowed = existing.createdBy === profile.id;
    if (!allowed && existing.teamId) {
      const [m] = await db
        .select()
        .from(teamMembers)
        .where(and(eq(teamMembers.teamId, existing.teamId), eq(teamMembers.profileId, profile.id)))
        .limit(1);
      allowed = m?.role === 'admin';
    }
    if (!allowed) {
      res.status(403).json({ error: 'You do not have permission to delete this event.' });
      return;
    }

    await db.delete(calendarEvents).where(eq(calendarEvents.id, eventId));
    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not delete event.');
  }
});

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
app.get('/api/notifications', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await generateDueRemindersForUser(req.profile!);
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.recipientId, req.profile!.id))
      .orderBy(desc(notifications.createdAt))
      .limit(60);

    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        message: n.message,
        entityType: n.entityType,
        entityId: n.entityId,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    handleError(res, error, 'Could not load notifications.');
  }
});

app.patch('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid notification ID.' });
      return;
    }
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(and(eq(notifications.id, id), eq(notifications.recipientId, req.profile!.id)));
    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not mark notification as read.');
  }
});

app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.recipientId, req.profile!.id));
    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not mark notifications as read.');
  }
});

// ---------------------------------------------------------------------------
// Feedback
// ---------------------------------------------------------------------------
app.get('/api/feedback', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const items = await getFeedbackForUser(req.profile!);
    res.json({ feedback: items });
  } catch (error) {
    handleError(res, error, 'Could not load feedback.');
  }
});

const createFeedbackSchema = z.object({
  title: z.string().trim().min(1, 'Title is required.').max(180),
  description: z.string().trim().min(5, 'Please provide a brief description.').max(3000),
  category: z.enum(FEEDBACK_CATEGORIES).default('General Feedback'),
  attachmentUrl: optionalImageSchema,
});

app.post('/api/feedback', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    const parsed = createFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid feedback data.' });
      return;
    }

    const [created] = await db
      .insert(feedback)
      .values({
        authorId: profile.id,
        title: parsed.data.title,
        description: parsed.data.description,
        category: parsed.data.category,
        attachmentUrl: parsed.data.attachmentUrl,
        status: 'Submitted',
      })
      .returning();

    res.status(201).json({
      item: {
        ...created,
        authorName: profile.fullName,
        authorEmail: profile.email,
        createdAt: created.createdAt.toISOString(),
        updatedAt: created.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    handleError(res, error, 'Could not submit feedback.');
  }
});

const updateFeedbackSchema = z.object({
  status: z.enum(FEEDBACK_STATUSES),
  resolutionNotes: z.string().trim().max(2000).optional().nullable(),
});

app.patch('/api/feedback/:id', requireAuth, async (req: AuthRequest, res: Response) => {
  try {
    const profile = req.profile!;
    if (!profile.isPlatformAdmin) {
      res.status(403).json({ error: 'Only authorized administrators can review feedback status.' });
      return;
    }

    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const parsed = updateFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid status update.' });
      return;
    }

    const [updated] = await db
      .update(feedback)
      .set({
        status: parsed.data.status,
        resolutionNotes: parsed.data.resolutionNotes || null,
        updatedAt: new Date(),
      })
      .where(eq(feedback.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }

    await createNotification({
      recipientId: updated.authorId,
      type: 'feedback_update',
      title: `Feedback updated: ${updated.title}`,
      message: `Status changed to ${updated.status}${updated.resolutionNotes ? ` — ${updated.resolutionNotes}` : ''}.`,
      entityType: 'feedback',
      entityId: updated.id,
    });

    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not update feedback status.');
  }
});

// ---------------------------------------------------------------------------
// Separate Admin Portal Routes
// ---------------------------------------------------------------------------
app.get('/api/admin/status', async (_req: Request, res: Response) => {
  try {
    const state = await getAdminSetupState();
    res.json(state);
  } catch (error) {
    handleError(res, error, 'Could not load admin configuration.');
  }
});

const adminCredentialsSchema = z.object({
  email: z.string().trim().email('Enter a valid admin email address.').max(200),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(200),
});

app.post('/api/admin/setup', async (req: Request, res: Response) => {
  try {
    const parsed = adminCredentialsSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid credentials.' });
      return;
    }
    const token = await claimFirstRunAdmin(parsed.data.email, parsed.data.password);
    res.status(201).json({ token, email: parsed.data.email.trim().toLowerCase() });
  } catch (error) {
    const msg = error instanceof Error ? error.message : 'Could not set up admin account.';
    res.status(409).json({ error: msg });
  }
});

app.post('/api/admin/login', async (req: Request, res: Response) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!email || !password) {
      res.status(400).json({ error: 'Email and password are required.' });
      return;
    }
    const token = await verifyAdminLogin(email, password);
    if (!token) {
      res.status(401).json({ error: 'Invalid admin email or password.' });
      return;
    }
    res.json({ token, email: email.toLowerCase() });
  } catch (error) {
    handleError(res, error, 'Could not verify admin credentials.');
  }
});

app.get('/api/admin/dashboard', requireAdmin, async (_req: AdminRequest, res: Response) => {
  try {
    const [
      userRows,
      teamRows,
      memberCounts,
      projectCounts,
      taskCountRows,
      projectTotalRows,
      feedbackRows,
      emailRows,
    ] = await Promise.all([
      db.select().from(profiles).orderBy(desc(profiles.createdAt)).limit(200),
      db.select().from(teams).orderBy(desc(teams.createdAt)).limit(100),
      db
        .select({
          teamId: teamMembers.teamId,
          count: sql<number>`count(*)::int`,
        })
        .from(teamMembers)
        .groupBy(teamMembers.teamId),
      db
        .select({
          teamId: projects.teamId,
          count: sql<number>`count(*)::int`,
        })
        .from(projects)
        .groupBy(projects.teamId),
      db.select({ count: sql<number>`count(*)::int` }).from(tasks),
      db.select({ count: sql<number>`count(*)::int` }).from(projects),
      db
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
        .innerJoin(profiles, eq(feedback.authorId, profiles.id))
        .orderBy(desc(feedback.createdAt))
        .limit(100),
      db.select().from(emailLogs).orderBy(desc(emailLogs.createdAt)).limit(60),
    ]);

    const mMap = new Map(memberCounts.map((r) => [r.teamId, r.count]));
    const pMap = new Map(projectCounts.map((r) => [r.teamId ?? -1, r.count]));
    const openFeedback = feedbackRows.filter((f) => f.status !== 'Resolved').length;
    const emailsSent = emailRows.filter((e) => e.status === 'sent').length;

    res.json({
      stats: {
        totalUsers: userRows.length,
        totalTeams: teamRows.length,
        totalProjects: projectTotalRows[0]?.count ?? 0,
        totalTasks: taskCountRows[0]?.count ?? 0,
        openFeedback,
        emailsSent,
      },
      emailProvider: getEmailProviderConfig(),
      users: userRows.map((u) => ({
        id: u.id,
        fullName: u.fullName,
        email: u.email,
        courseOrOrg: u.courseOrOrg,
        designation: u.designation,
        isPlatformAdmin: u.isPlatformAdmin,
        emailNotificationsEnabled: u.emailNotificationsEnabled,
        createdAt: u.createdAt.toISOString(),
      })),
      teams: teamRows.map((t) => ({
        id: t.id,
        name: t.name,
        memberCount: mMap.get(t.id) ?? 0,
        projectCount: pMap.get(t.id) ?? 0,
        createdAt: t.createdAt.toISOString(),
      })),
      feedback: feedbackRows.map((f) => ({
        ...f,
        status: f.status as 'Submitted' | 'Under Review' | 'In Progress' | 'Resolved',
        createdAt: f.createdAt.toISOString(),
        updatedAt: f.updatedAt.toISOString(),
      })),
      emailLogs: emailRows.map((e) => ({
        id: e.id,
        recipientEmail: e.recipientEmail,
        subject: e.subject,
        eventType: e.eventType,
        status: e.status,
        provider: e.provider,
        errorMessage: e.errorMessage,
        createdAt: e.createdAt.toISOString(),
      })),
    });
  } catch (error) {
    handleError(res, error, 'Could not load admin dashboard.');
  }
});

app.patch('/api/admin/feedback/:id', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const id = parseId(req.params.id);
    if (!id) {
      res.status(400).json({ error: 'Invalid feedback ID.' });
      return;
    }

    const parsed = updateFeedbackSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid status update.' });
      return;
    }

    const [updated] = await db
      .update(feedback)
      .set({
        status: parsed.data.status,
        resolutionNotes: parsed.data.resolutionNotes || null,
        updatedAt: new Date(),
      })
      .where(eq(feedback.id, id))
      .returning();

    if (!updated) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }

    await createNotification({
      recipientId: updated.authorId,
      type: 'feedback_update',
      title: `Feedback updated: ${updated.title}`,
      message: `Status changed to ${updated.status}${updated.resolutionNotes ? ` — ${updated.resolutionNotes}` : ''}.`,
      entityType: 'feedback',
      entityId: updated.id,
    });

    res.json({ success: true });
  } catch (error) {
    handleError(res, error, 'Could not update feedback status.');
  }
});

app.post('/api/admin/test-email', requireAdmin, async (req: AdminRequest, res: Response) => {
  try {
    const parsed = z
      .object({ email: z.string().trim().email('Provide a valid email address.') })
      .safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? 'Invalid email address.' });
      return;
    }

    const cfg = getEmailProviderConfig();
    if (!cfg.configured) {
      res.status(400).json({
        error:
          'No email provider is configured yet. Set RESEND_API_KEY or SMTP_HOST/SMTP_USER/SMTP_PASS in Settings → Secrets.',
      });
      return;
    }

    const result = await sendEmailNotification({
      recipientEmail: parsed.data.email,
      subject: '[KaryaSetu] Email notifications are active',
      title: 'Test email from KaryaSetu',
      message: `Email delivery via ${cfg.provider.toUpperCase()} is working properly. Users and team members will now receive email alerts for task assignments, updates, team invitations, and deadline reminders.`,
      eventType: 'admin_test',
      respectUserPreference: false,
    });

    if (!result.ok) {
      res.status(502).json({
        error: result.error || 'Email delivery failed. Please check the Email Log tab.',
        provider: result.provider,
      });
      return;
    }

    res.json({ success: true, provider: result.provider });
  } catch (error) {
    handleError(res, error, 'Could not send test email.');
  }
});

// Unknown API routes return clean JSON 404
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
});

const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KaryaSetu server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
