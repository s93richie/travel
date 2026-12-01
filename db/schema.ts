import { index, integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const trips = sqliteTable("trips", {
  userId: text("user_id").primaryKey(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
});

export const projects = sqliteTable("projects", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  startDate: text("start_date").notNull(),
  endDate: text("end_date").notNull(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
  updatedAt: integer("updated_at").notNull(),
  viewToken: text("view_token").unique(),
  editToken: text("edit_token").unique(),
});

export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

export const siteAccounts = sqliteTable("site_accounts", {
  userId: text("user_id").primaryKey(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
},table=>[index("site_accounts_last_seen").on(table.lastSeenAt)]);

export const projectMembers = sqliteTable("project_members", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(()=>projects.id,{onDelete:"cascade"}),
  email: text("email").notNull(),
  userId: text("user_id"),
  nickname: text("nickname").notNull().default(""),
  role: text("role",{enum:["admin","edit","view"]}).notNull(),
},table=>[
  uniqueIndex("project_members_project_email").on(table.projectId,table.email),
  uniqueIndex("project_members_project_user").on(table.projectId,table.userId),
  index("project_members_user").on(table.userId),
  index("project_members_email").on(table.email),
]);

export const splitMembers = sqliteTable("split_members", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull(),
  name: text("name").notNull(),
  nameKey: text("name_key").notNull(),
  active: integer("active").notNull().default(1),
  createdAt: integer("created_at").notNull(),
},table=>[uniqueIndex("split_members_scope_name").on(table.scope,table.nameKey)]);

export const projectAiKeys = sqliteTable("project_ai_keys", {
  projectId: text("project_id").notNull().references(()=>projects.id,{onDelete:"cascade"}),
  userId: text("user_id").notNull(),
  memberId: text("member_id").references(()=>projectMembers.id,{onDelete:"cascade"}),
  ownerEmail: text("owner_email"),
  tokenHash: text("token_hash").notNull(),
  expiresAt: integer("expires_at").notNull(),
},table=>[
  uniqueIndex("project_ai_keys_project_user").on(table.projectId,table.userId),
  uniqueIndex("project_ai_keys_hash").on(table.tokenHash),
]);

export const projectAiDrafts = sqliteTable("project_ai_drafts", {
  id: text("id").primaryKey(),
  projectId: text("project_id").notNull().references(()=>projects.id,{onDelete:"cascade"}),
  userId: text("user_id").notNull(),
  revision: integer("revision").notNull(),
  data: text("data").notNull(),
  createdAt: integer("created_at").notNull(),
  appliedAt: integer("applied_at"),
},table=>[index("project_ai_drafts_project_user").on(table.projectId,table.userId)]);

export const expenseEntries = sqliteTable("expense_entries", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull().default("其他"),
  spentOn: text("spent_on").notNull(),
  currency: text("currency").notNull(),
  amountMinor: integer("amount_minor").notNull(),
  amountTwd: integer("amount_twd").notNull(),
  rate: text("rate").notNull(),
  rateDate: text("rate_date").notNull(),
  rateSource: text("rate_source").notNull(),
  payerId: text("payer_id"),
  shares: text("shares").notNull(),
  createdAt: integer("created_at").notNull(),
  deletedAt: integer("deleted_at"),
},table=>[index("expense_entries_scope_date").on(table.scope,table.spentOn)]);

export const expenseExports = sqliteTable("expense_exports", {
  id: text("id").primaryKey(),
  scope: text("scope").notNull(),
  projectId: text("project_id").references(()=>projects.id,{onDelete:"cascade"}),
  actorId: text("actor_id").notNull(),
  actorName: text("actor_name").notNull(),
  createdAt: integer("created_at").notNull(),
  expenseCount: integer("expense_count").notNull(),
  totalTwd: integer("total_twd").notNull(),
},table=>[index("expense_exports_scope_created").on(table.scope,table.createdAt)]);
