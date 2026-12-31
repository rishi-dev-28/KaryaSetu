import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. User profiles linked to Firebase Authentication identity
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    fullName: text('full_name').notNull(),
    avatarUrl: text('avatar_url'),
    courseOrOrg: text('course_or_org'),
    designation: text('designation'),
    bio: text('bio'),
    reminderLeadHours: text('reminder_lead_hours').notNull().default('24,1'),
    emailNotificationsEnabled: boolean('email_notifications_enabled').notNull().default(true),
    isPlatformAdmin: boolean('is_platform_admin').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('profiles_email_idx').on(table.email)],
);

// 2. Teams
export const teams = pgTable('teams', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description'),
  imageUrl: text('image_url'),
  createdBy: integer('created_by')
    .references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// 3. Team members and roles ('admin' | 'member')
export const teamMembers = pgTable(
  'team_members',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .references(() => teams.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull().default('member'),
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('team_members_team_profile_uidx').on(table.teamId, table.profileId),
    index('team_members_profile_idx').on(table.profileId),
  ],
);

// 4. Team invitations
export const teamInvitations = pgTable(
  'team_invitations',
  {
    id: serial('id').primaryKey(),
    teamId: integer('team_id')
      .references(() => teams.id, { onDelete: 'cascade' })
      .notNull(),
    invitedEmail: text('invited_email').notNull(),
    role: text('role').notNull().default('member'),
    token: text('token').notNull().unique(),
    status: text('status').notNull().default('pending'), // pending | accepted | declined | expired
    invitedBy: integer('invited_by')
      .references(() => profiles.id, { onDelete: 'set null' }),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('team_invitations_email_idx').on(table.invitedEmail),
    index('team_invitations_team_idx').on(table.teamId),
  ],
);

// 5. Projects (personal when teamId is null, team project otherwise)
export const projects = pgTable(
  'projects',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    description: text('description'),
    category: text('category').notNull().default('Project'),
    status: text('status').notNull().default('Active'), // Planning | Active | On Hold | Completed | Archived
    startDate: text('start_date'), // YYYY-MM-DD
    targetEndDate: text('target_end_date'), // YYYY-MM-DD
    ownerId: integer('owner_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('projects_owner_idx').on(table.ownerId),
    index('projects_team_idx').on(table.teamId),
  ],
);

// 6. Tasks (overdue is always computed dynamically from deadline & status)
export const tasks = pgTable(
  'tasks',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description'),
    category: text('category').notNull().default('Personal'), // Personal | Academic | Hackathon | Project | Meeting | Other
    priority: text('priority').notNull().default('Medium'), // Low | Medium | High | Urgent
    status: text('status').notNull().default('To Do'), // To Do | In Progress | Under Review | Completed
    startDate: text('start_date'), // YYYY-MM-DD
    deadline: text('deadline'), // ISO timestamp or YYYY-MM-DDTHH:mm
    referenceUrl: text('reference_url'),
    createdBy: integer('created_by')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'cascade' }),
    projectId: integer('project_id').references(() => projects.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('tasks_creator_idx').on(table.createdBy),
    index('tasks_team_idx').on(table.teamId),
    index('tasks_project_idx').on(table.projectId),
    index('tasks_status_idx').on(table.status),
  ],
);

// 7. Task assignments (many-to-many between tasks and profiles)
export const taskAssignments = pgTable(
  'task_assignments',
  {
    id: serial('id').primaryKey(),
    taskId: integer('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    profileId: integer('profile_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    assignedBy: integer('assigned_by').references(() => profiles.id, { onDelete: 'set null' }),
    assignedAt: timestamp('assigned_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('task_assignments_task_profile_uidx').on(table.taskId, table.profileId),
    index('task_assignments_profile_idx').on(table.profileId),
  ],
);

// 8. Task comments
export const taskComments = pgTable(
  'task_comments',
  {
    id: serial('id').primaryKey(),
    taskId: integer('task_id')
      .references(() => tasks.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    body: text('body').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('task_comments_task_idx').on(table.taskId)],
);

// 9. Calendar events
export const calendarEvents = pgTable(
  'calendar_events',
  {
    id: serial('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description'),
    eventDate: text('event_date').notNull(), // YYYY-MM-DD
    startTime: text('start_time'), // HH:mm
    endTime: text('end_time'), // HH:mm
    category: text('category').notNull().default('Meeting'), // Meeting | Submission | Event | Deadline | Personal | Other
    referenceUrl: text('reference_url'),
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'cascade' }),
    createdBy: integer('created_by')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('calendar_events_date_idx').on(table.eventDate),
    index('calendar_events_team_idx').on(table.teamId),
    index('calendar_events_creator_idx').on(table.createdBy),
  ],
);

// 10. Notifications (with unique dedupeKey to prevent duplicate reminders)
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    recipientId: integer('recipient_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(), // task_assigned | task_updated | invitation | team_update | reminder | feedback_update
    title: text('title').notNull(),
    message: text('message').notNull(),
    entityType: text('entity_type'),
    entityId: integer('entity_id'),
    dedupeKey: text('dedupe_key').unique(),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('notifications_recipient_idx').on(table.recipientId),
    index('notifications_unread_idx').on(table.recipientId, table.isRead),
  ],
);

// 11. Feedback and suggestions
export const feedback = pgTable(
  'feedback',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    category: text('category').notNull().default('General Feedback'), // Bug Report | Feature Request | General Feedback | Improvement
    attachmentUrl: text('attachment_url'),
    status: text('status').notNull().default('Submitted'), // Submitted | Under Review | In Progress | Resolved
    resolutionNotes: text('resolution_notes'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('feedback_author_idx').on(table.authorId)],
);

// 12. Activity logs
export const activityLogs = pgTable(
  'activity_logs',
  {
    id: serial('id').primaryKey(),
    actorId: integer('actor_id').references(() => profiles.id, { onDelete: 'set null' }),
    teamId: integer('team_id').references(() => teams.id, { onDelete: 'cascade' }),
    entityType: text('entity_type').notNull(),
    entityId: integer('entity_id'),
    action: text('action').notNull(),
    summary: text('summary').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('activity_logs_team_idx').on(table.teamId),
    index('activity_logs_entity_idx').on(table.entityType, table.entityId),
  ],
);

// 13. Email notification delivery log (prevents duplicate emails and provides admin traceability)
export const emailLogs = pgTable(
  'email_logs',
  {
    id: serial('id').primaryKey(),
    recipientEmail: text('recipient_email').notNull(),
    recipientProfileId: integer('recipient_profile_id').references(() => profiles.id, {
      onDelete: 'set null',
    }),
    subject: text('subject').notNull(),
    eventType: text('event_type').notNull(),
    status: text('status').notNull(), // sent | skipped_unconfigured | failed
    provider: text('provider').notNull().default('none'), // smtp | resend | none
    errorMessage: text('error_message'),
    dedupeKey: text('dedupe_key').unique(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('email_logs_recipient_idx').on(table.recipientEmail)],
);

// 14. Server-side application settings (e.g., hashed admin password fallback)
export const appSettings = pgTable('app_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const profilesRelations = relations(profiles, ({ many }) => ({
  teamMemberships: many(teamMembers),
  ownedProjects: many(projects),
  createdTasks: many(tasks),
  assignments: many(taskAssignments),
  comments: many(taskComments),
  notifications: many(notifications),
  feedbackItems: many(feedback),
}));

export const teamsRelations = relations(teams, ({ many }) => ({
  members: many(teamMembers),
  invitations: many(teamInvitations),
  projects: many(projects),
  tasks: many(tasks),
  events: many(calendarEvents),
}));

export const projectsRelations = relations(projects, ({ one, many }) => ({
  owner: one(profiles, { fields: [projects.ownerId], references: [profiles.id] }),
  team: one(teams, { fields: [projects.teamId], references: [teams.id] }),
  tasks: many(tasks),
}));

export const tasksRelations = relations(tasks, ({ one, many }) => ({
  creator: one(profiles, { fields: [tasks.createdBy], references: [profiles.id] }),
  team: one(teams, { fields: [tasks.teamId], references: [teams.id] }),
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
  assignments: many(taskAssignments),
  comments: many(taskComments),
}));
