import {
  pgTable,
  serial,
  text,
  integer,
  boolean,
  timestamp,
  date,
  jsonb,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/* ---------- Org ---------- */
export const sections = pgTable("sections", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  active: boolean("active").notNull().default(true),
});

/* ---------- Better Auth tables (role + section live on the user) ---------- */
export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: text("role").notNull().default("executive"),
  sectionId: integer("section_id").references(() => sections.id),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const session = pgTable("session", {
  id: text("id").primaryKey(),
  expiresAt: timestamp("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
});

export const account = pgTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: timestamp("access_token_expires_at"),
  refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export const verification = pgTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

/* ---------- Flows (admin editable, drawn in the flow builder) ---------- */
export const flows = pgTable("flows", {
  id: serial("id").primaryKey(),
  name: text("name").notNull().unique(),
  description: text("description").notNull().default(""),
  isDefault: boolean("is_default").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const templateStages = pgTable(
  "template_stages",
  {
    id: serial("id").primaryKey(),
    flowId: integer("flow_id").notNull().references(() => flows.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    name: text("name").notNull(),
    track: text("track").notNull(), // common | text | design
    position: integer("position").notNull(),
    dependsOn: jsonb("depends_on").$type<string[]>().notNull().default([]),
    stdDays: integer("std_days").notNull().default(1),
    isGate: boolean("is_gate").notNull().default(false),
    gateRoles: jsonb("gate_roles").$type<string[]>().notNull().default([]),
    repeatable: boolean("repeatable").notNull().default(false),
    maxRounds: integer("max_rounds"),
    skippable: boolean("skippable").notNull().default(false),
    isAcceptance: boolean("is_acceptance").notNull().default(false),
    posX: integer("pos_x"),
    posY: integer("pos_y"),
  },
  (t) => [uniqueIndex("template_stages_flow_key_idx").on(t.flowId, t.key)],
);

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/* ---------- Projects ---------- */
export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  type: text("type").notNull().default("New book"),
  edition: text("edition").notNull().default(""),
  priority: text("priority").notNull().default("normal"), // low | normal | high
  description: text("description").notNull().default(""),
  sectionId: integer("section_id").references(() => sections.id),
  flowId: integer("flow_id").notNull().references(() => flows.id),
  ownerId: text("owner_id").references(() => user.id),
  deadline: date("deadline", { mode: "string" }),
  status: text("status").notNull().default("active"), // active | awaiting_acceptance | completed
  handedOverAt: timestamp("handed_over_at"),
  acceptedAt: timestamp("accepted_at"),
  acceptedBy: text("accepted_by").references(() => user.id),
  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const projectStages = pgTable("project_stages", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  stageKey: text("stage_key").notNull(),
  name: text("name").notNull(),
  track: text("track").notNull(),
  position: integer("position").notNull(),
  dependsOn: jsonb("depends_on").$type<string[]>().notNull().default([]),
  stdDays: integer("std_days").notNull().default(1),
  isGate: boolean("is_gate").notNull().default(false),
  gateRoles: jsonb("gate_roles").$type<string[]>().notNull().default([]),
  repeatable: boolean("repeatable").notNull().default(false),
  maxRounds: integer("max_rounds"),
  skippable: boolean("skippable").notNull().default(false),
  isAcceptance: boolean("is_acceptance").notNull().default(false),
  posX: integer("pos_x"),
  posY: integer("pos_y"),
  round: integer("round").notNull().default(1),
  status: text("status").notNull().default("not_started"),
  assigneeId: text("assignee_id").references(() => user.id),
  deadline: date("deadline", { mode: "string" }),
  note: text("note").notNull().default(""),
  blockedReason: text("blocked_reason"),
  blockedOn: text("blocked_on"),
  skipReason: text("skip_reason"),
  skippedBy: text("skipped_by").references(() => user.id),
  enteredStageAt: timestamp("entered_stage_at"),
  startedAt: timestamp("started_at"),
  completedAt: timestamp("completed_at"),
});

export const comments = pgTable("comments", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  stageId: integer("stage_id").references(() => projectStages.id, { onDelete: "cascade" }),
  authorId: text("author_id").notNull().references(() => user.id),
  body: text("body").notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const activityLog = pgTable("activity_log", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  actorId: text("actor_id").references(() => user.id),
  action: text("action").notNull(),
  detail: text("detail").notNull().default(""),
  reason: text("reason"),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});

export const notifications = pgTable("notifications", {
  id: serial("id").primaryKey(),
  userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  message: text("message").notNull(),
  read: boolean("read").notNull().default(false),
  createdAt: timestamp("created_at").notNull().defaultNow(),
});
