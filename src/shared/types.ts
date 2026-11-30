import { z } from "zod";

export const DEFAULT_JQL =
  "sprint in openSprints() AND assignee = currentUser() ORDER BY status ASC, updated DESC";

export const JiraSettingsSchema = z.object({
  baseUrl: z.string().trim().default(""),
  email: z.string().trim().default(""),
  apiToken: z.string().trim().default(""),
  defaultJql: z.string().trim().default(DEFAULT_JQL),
  boardIds: z.array(z.number().int().positive()).default([]),
  recentProjects: z.array(z.string().trim().min(1)).default([]),
  lastModel: z.string().trim().default(""),
});
export type JiraSettings = z.infer<typeof JiraSettingsSchema>;

export const AgyModelSchema = z.object({
  id: z.string(),
  label: z.string(),
  group: z.string(),
});
export type AgyModel = z.infer<typeof AgyModelSchema>;

export const DirectoryEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  isGitRepo: z.boolean(),
});
export type DirectoryEntry = z.infer<typeof DirectoryEntrySchema>;

export const DirectoryListingSchema = z.object({
  currentPath: z.string(),
  parentPath: z.string().nullable(),
  isGitRepo: z.boolean(),
  roots: z.array(z.string()),
  entries: z.array(DirectoryEntrySchema),
});
export type DirectoryListing = z.infer<typeof DirectoryListingSchema>;

export const PublicSettingsSchema = JiraSettingsSchema.omit({ apiToken: true }).extend({
  hasApiToken: z.boolean(),
  configured: z.boolean(),
});
export type PublicSettings = z.infer<typeof PublicSettingsSchema>;

export const SprintSchema = z.object({
  id: z.number(),
  name: z.string(),
  state: z.string(),
  boardName: z.string().optional(),
  startDate: z.string().nullable().optional(),
  endDate: z.string().nullable().optional(),
});
export type Sprint = z.infer<typeof SprintSchema>;

export const TicketListItemSchema = z.object({
  id: z.string(),
  key: z.string(),
  title: z.string(),
  url: z.string(),
  status: z.string(),
  statusCategory: z.string(),
  assignee: z.string().nullable(),
  storyPoints: z.number().nullable(),
  sprint: SprintSchema.nullable(),
});
export type TicketListItem = z.infer<typeof TicketListItemSchema>;

export const TicketSearchItemSchema = z.object({
  id: z.string(),
  identifier: z.string(),
  title: z.string(),
  subtitle: z.string().optional(),
  url: z.string(),
  text: z.string(),
  resourceType: z.string(),
});
export type TicketSearchItem = z.infer<typeof TicketSearchItemSchema>;

export const TicketDetailsSchema = z.object({
  key: z.string(),
  title: z.string(),
  url: z.string(),
  description: z.string(),
  type: z.string(),
  priority: z.string(),
  status: z.string(),
  statusCategory: z.string(),
  assignee: z.string().nullable(),
  reporter: z.string().nullable(),
  created: z.string().nullable(),
  updated: z.string().nullable(),
  labels: z.array(z.string()),
  components: z.array(z.string()),
});
export type TicketDetails = z.infer<typeof TicketDetailsSchema>;

export const BoardSchema = z.object({
  id: z.number(),
  name: z.string(),
  project: z.string().nullable(),
});
export type Board = z.infer<typeof BoardSchema>;

export const TransitionSchema = z.object({
  id: z.string(),
  name: z.string(),
  to: z.string(),
  toCategory: z.string(),
});
export type Transition = z.infer<typeof TransitionSchema>;

export const AssignableUserSchema = z.object({
  accountId: z.string(),
  displayName: z.string(),
  email: z.string().nullable(),
});
export type AssignableUser = z.infer<typeof AssignableUserSchema>;

export const StoryPointFieldSchema = z.object({
  id: z.string(),
  name: z.string(),
  value: z.number().nullable(),
});
export type StoryPointField = z.infer<typeof StoryPointFieldSchema>;

export const SprintCompletionPlanSchema = z.object({
  sprintId: z.number(),
  sprintName: z.string(),
  boardId: z.number(),
  boardName: z.string(),
  totalCount: z.number(),
  doneCount: z.number(),
  incomplete: z.array(
    z.object({
      id: z.string(),
      key: z.string(),
      title: z.string(),
      status: z.string(),
      statusId: z.string(),
      parentKey: z.string().nullable(),
    }),
  ),
  destination: z.object({ id: z.number(), name: z.string() }).nullable(),
  confirmation: z.string(),
  blockedReason: z.string().nullable(),
  recovering: z.boolean(),
  finished: z.boolean(),
});
export type SprintCompletionPlan = z.infer<typeof SprintCompletionPlanSchema>;

export function defaultPrompt(key: string, url: string, worktreePath?: string): string {
  const base = `Implement Jira ticket ${url}. Use branch name ${key}.`;
  return worktreePath ? `${base}\nWork in git worktree: ${worktreePath}` : base;
}

/** Active sprints; if none, each board's next upcoming sprint (boards list future sprints in start order). */
export function defaultSprints<T extends { state: string; boardName?: string }>(sprints: T[]): T[] {
  const active = sprints.filter((sp) => sp.state === "active");
  if (active.length > 0) return active;
  const next = new Map<string | undefined, T>();
  for (const sp of sprints) {
    if (sp.state === "future" && !next.has(sp.boardName)) {
      next.set(sp.boardName, sp);
    }
  }
  return [...next.values()];
}

export function parseStoryPoints(value: string): number | null {
  const text = value.trim();
  if (!text) return null;
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) || !Number.isFinite(Number(text))) {
    throw new Error("Enter a non-negative number, or leave blank to clear the estimate.");
  }
  return Number(text);
}

export function formatSprintDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function parseSprintDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error("Use YYYY-MM-DD HH:mm for both dates.");
  const [, year, month, day, hour, minute] = match.map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day ||
    date.getHours() !== hour ||
    date.getMinutes() !== minute
  ) {
    throw new Error("Enter a valid local date and time.");
  }
  return date.toISOString();
}
