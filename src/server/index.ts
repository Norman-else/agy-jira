import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from "@modelcontextprotocol/ext-apps/server";
import { z } from "zod";
import { launchAgySession, listAgyModels } from "./agy-cli";
import { createAntigravityConversation, hasConversationService } from "./conversations";
import { browseDirectory } from "./fs-browse";
import { createWorktree, remoteBranches } from "./git";
import { createJiraClient } from "./jira";
import { applyPluginUpdate, checkPluginUpdate } from "./plugin-update";
import { createSettingsStore } from "./settings";

const APP_URI = "ui://agy-jira/app.html";
const APP_ONLY_META = { ui: { visibility: ["app" as const] } };

function resolveDataDir(argv: string[]): string {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--data-dir" && argv[i + 1]) return argv[i + 1];
    if (arg.startsWith("--data-dir=")) return arg.slice("--data-dir=".length);
    if (arg === "--data_dir" && argv[i + 1]) return argv[i + 1];
    if (arg.startsWith("--data_dir=")) return arg.slice("--data_dir=".length);
  }
  return process.env.AGY_JIRA_DATA_DIR || join(homedir(), ".agy-jira");
}

function resolvePluginRoot(): string {
  return resolve(dirname(fileURLToPath(import.meta.url)), "..");
}

function resolveAppHtmlPath(): string {
  if (process.env.AGY_JIRA_APP_HTML) return process.env.AGY_JIRA_APP_HTML;
  return join(dirname(fileURLToPath(import.meta.url)), "app.html");
}

function okResult<T extends Record<string, unknown>>(data: T, text?: string) {
  return {
    content: [{ type: "text" as const, text: text ?? JSON.stringify(data) }],
    structuredContent: data,
  };
}

function errResult(error: unknown) {
  const message = error instanceof Error ? error.message : String(error);
  return {
    isError: true,
    content: [{ type: "text" as const, text: message }],
    structuredContent: { error: message },
  };
}

async function runTool<T extends Record<string, unknown>>(
  fn: () => Promise<{ data: T; text?: string }>,
) {
  try {
    const { data, text } = await fn();
    return okResult(data, text);
  } catch (error) {
    return errResult(error);
  }
}

export function createAgyJiraServer(dataDir: string) {
  const settingsStore = createSettingsStore(dataDir);

  async function jira(override?: { baseUrl?: string; email?: string; apiToken?: string }) {
    const stored = await settingsStore.read();
    const effective = {
      ...stored,
      ...(override?.baseUrl !== undefined ? { baseUrl: override.baseUrl.trim() } : {}),
      ...(override?.email !== undefined ? { email: override.email.trim() } : {}),
      ...(override?.apiToken !== undefined && override.apiToken.trim() !== ""
        ? { apiToken: override.apiToken.trim() }
        : {}),
    };
    return createJiraClient(effective, { dataDir });
  }

  const server = new McpServer(
    { name: "agy-jira", version: "0.1.0" },
    { capabilities: { resources: {}, tools: {} } },
  );

  // 1. UI HTML resource (re-read on each open so AGY_JIRA_APP_HTML hot-reloads cleanly).
  registerAppResource(
    server,
    "Jira Sprint Workspace",
    APP_URI,
    {
      description: "Interactive Jira sprint workspace and ticket launcher for Antigravity.",
      _meta: { ui: { prefersBorder: false } },
    },
    async () => {
      const html = await readFile(resolveAppHtmlPath(), "utf8");
      return {
        contents: [
          {
            uri: APP_URI,
            mimeType: RESOURCE_MIME_TYPE,
            text: html,
            _meta: { ui: { prefersBorder: false } },
          },
        ],
      };
    },
  );

  // 2. Main entrypoint tool (global sidebar, aux_pane "+", and inline).
  registerAppTool(
    server,
    "open_jira",
    {
      title: "Jira",
      description:
        "Open the interactive Jira sprint workspace UI to browse sprints, inspect tickets, edit status/assignee/story points, manage sprints, configure Jira settings, or launch agent conversations.",
      inputSchema: {
        tab: z.enum(["board", "settings"]).optional(),
        query: z.string().optional(),
        sprintId: z.number().int().positive().optional(),
        ticketKey: z.string().optional(),
      },
      _meta: {
        ui: { resourceUri: APP_URI },
        "com.google.antigravity/ui": {
          entrypoints: [
            { type: "aux_pane", title: "Jira" },
            { type: "global", title: "Jira" },
          ],
        },
      },
    },
    async (args) =>
      runTool(async () => {
        const settings = settingsStore.toPublic(await settingsStore.read());
        const tab = args?.tab ?? (settings.configured ? "board" : "settings");
        const initialView = {
          tab,
          query: args?.query ?? "",
          sprintId: args?.sprintId ?? null,
          ticketKey: args?.ticketKey ?? null,
        };
        const summary = settings.configured
          ? `Opened Jira workspace (${settings.baseUrl}${args?.ticketKey ? `, ticket ${args.ticketKey}` : ""}).`
          : "Opened Jira workspace. Please configure your Jira URL, email, and API token in the Settings tab.";
        return {
          data: {
            settings,
            initialView,
            hasConversationService: hasConversationService(),
          },
          text: summary,
        };
      }),
  );

  // 3. Lightweight model-accessible read tools.
  server.registerTool(
    "jira_search_tickets",
    {
      title: "Search Jira Tickets",
      description:
        "Search Jira tickets by full key (e.g. ABC-123), bare ticket number (e.g. 6404), free text, or leave empty to use the configured default JQL.",
      inputSchema: {
        query: z.string().default(""),
      },
    },
    async ({ query }) =>
      runTool(async () => {
        const result = await (await jira()).search(query);
        const lines = result.items.length
          ? result.items.map(
              (item) =>
                `- **${item.identifier}**: ${item.title}${item.subtitle ? ` (${item.subtitle})` : ""} — ${item.url}`,
            )
          : ["No Jira tickets matched the query."];
        return { data: result, text: lines.join("\n") };
      }),
  );

  server.registerTool(
    "jira_get_ticket",
    {
      title: "Get Jira Ticket Details",
      description:
        "Fetch full details for a Jira ticket key (e.g. ABC-123), including summary, Markdown description, status, assignee, reporter, labels, and components.",
      inputSchema: {
        key: z.string().min(1),
      },
    },
    async ({ key }) =>
      runTool(async () => {
        const ticket = await (await jira()).details(key.trim().toUpperCase());
        const lines = [
          `# ${ticket.key}: ${ticket.title}`,
          `- URL: ${ticket.url}`,
          `- Type: ${ticket.type || "—"} | Priority: ${ticket.priority || "—"} | Status: ${ticket.status || "—"}`,
          `- Assignee: ${ticket.assignee ?? "Unassigned"} | Reporter: ${ticket.reporter ?? "Unassigned"}`,
          ...(ticket.labels.length ? [`- Labels: ${ticket.labels.join(", ")}`] : []),
          ...(ticket.components.length ? [`- Components: ${ticket.components.join(", ")}`] : []),
          "",
          ticket.description || "_No description provided._",
        ];
        return { data: ticket, text: lines.join("\n") };
      }),
  );

  // 4. App-only tools (hidden from the model, called by the React UI via app.callServerTool).
  registerAppTool(
    server,
    "app_get_settings",
    {
      title: "Get Jira Settings",
      description: "Read saved Jira settings (without returning the raw API token).",
      _meta: APP_ONLY_META,
    },
    async () =>
      runTool(async () => {
        const settings = settingsStore.toPublic(await settingsStore.read());
        return {
          data: {
            settings,
            hasConversationService: hasConversationService(),
          },
        };
      }),
  );

  registerAppTool(
    server,
    "app_save_settings",
    {
      title: "Save Jira Settings",
      description: "Save Jira connection, boards, default JQL, and recent launch preferences.",
      inputSchema: {
        baseUrl: z.string().optional(),
        email: z.string().optional(),
        apiToken: z.string().optional(),
        clearApiToken: z.boolean().optional(),
        defaultJql: z.string().optional(),
        boardIds: z.array(z.number().int().positive()).optional(),
        recentProjects: z.array(z.string().trim().min(1)).optional(),
        lastModel: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => {
        const patch: Record<string, unknown> = {};
        if (args.baseUrl !== undefined) patch.baseUrl = args.baseUrl.trim();
        if (args.email !== undefined) patch.email = args.email.trim();
        if (args.clearApiToken) {
          patch.apiToken = "";
        } else if (args.apiToken !== undefined && args.apiToken.trim() !== "") {
          patch.apiToken = args.apiToken.trim();
        }
        if (args.defaultJql !== undefined) patch.defaultJql = args.defaultJql.trim();
        if (args.boardIds !== undefined) patch.boardIds = args.boardIds;
        if (args.recentProjects !== undefined) patch.recentProjects = args.recentProjects.slice(0, 12);
        if (args.lastModel !== undefined) patch.lastModel = args.lastModel.trim();
        const saved = await settingsStore.write(patch);
        return { data: { settings: settingsStore.toPublic(saved) } };
      }),
  );

  registerAppTool(
    server,
    "app_list_models",
    {
      title: "List Antigravity Models",
      description: "List available models from the local agy CLI.",
      inputSchema: {
        refresh: z.boolean().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => ({
        data: await listAgyModels(Boolean(args?.refresh)),
      })),
  );

  registerAppTool(
    server,
    "app_browse_directory",
    {
      title: "Browse Local Directories",
      description: "Browse local directories and detect git repositories.",
      inputSchema: {
        path: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => ({
        data: { ...(await browseDirectory(args?.path)) },
      })),
  );

  registerAppTool(
    server,
    "app_launch_agy",
    {
      title: "Launch Antigravity CLI Session",
      description: "Start a new Antigravity session in a local project or worktree directory via agy CLI.",
      inputSchema: {
        cwd: z.string().min(1),
        prompt: z.string().min(1),
        model: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => {
        const result = await launchAgySession(args);
        const current = await settingsStore.read();
        const nextRecent = [
          args.cwd.trim(),
          ...current.recentProjects.filter((p) => p.toLowerCase() !== args.cwd.trim().toLowerCase()),
        ].slice(0, 12);
        const saved = await settingsStore.write({
          recentProjects: nextRecent,
          ...(args.model?.trim() ? { lastModel: args.model.trim() } : {}),
        });
        return {
          data: {
            ...result,
            settings: settingsStore.toPublic(saved),
          },
        };
      }),
  );

  registerAppTool(
    server,
    "app_test_connection",
    {
      title: "Test Jira Connection",
      description: "Verify Jira credentials via /rest/api/3/myself.",
      inputSchema: {
        baseUrl: z.string().optional(),
        email: z.string().optional(),
        apiToken: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => {
        const client = await jira(args);
        const me = await client.myself();
        return { data: { displayName: me.displayName, accountId: me.accountId } };
      }),
  );

  registerAppTool(
    server,
    "app_list_boards",
    {
      title: "List Jira Scrum Boards",
      description: "List Jira Scrum boards accessible to the configured account.",
      _meta: APP_ONLY_META,
    },
    async () => runTool(async () => ({ data: await (await jira()).boards() })),
  );

  registerAppTool(
    server,
    "app_list_sprints",
    {
      title: "List Jira Sprints",
      description: "List active and upcoming sprints for the selected boards.",
      _meta: APP_ONLY_META,
    },
    async () => runTool(async () => ({ data: await (await jira()).sprints() })),
  );

  registerAppTool(
    server,
    "app_list_tickets",
    {
      title: "List Jira Tickets",
      description: "List sprint tickets with optional search query, sprint filter, mine, and showDone.",
      inputSchema: {
        query: z.string().default(""),
        sprintId: z.number().int().positive().nullable().default(null),
        mine: z.boolean().default(true),
        showDone: z.boolean().default(false),
      },
      _meta: APP_ONLY_META,
    },
    async (args) => runTool(async () => ({ data: await (await jira()).list(args) })),
  );

  registerAppTool(
    server,
    "app_get_ticket_details",
    {
      title: "Get Ticket Details",
      description: "Load detailed fields and Markdown description for a ticket.",
      inputSchema: { key: z.string().min(1) },
      _meta: APP_ONLY_META,
    },
    async ({ key }) => runTool(async () => ({ data: await (await jira()).details(key) })),
  );

  registerAppTool(
    server,
    "app_list_transitions",
    {
      title: "List Ticket Transitions",
      description: "List available workflow transitions for a ticket.",
      inputSchema: { key: z.string().min(1) },
      _meta: APP_ONLY_META,
    },
    async ({ key }) => runTool(async () => ({ data: await (await jira()).transitions(key) })),
  );

  registerAppTool(
    server,
    "app_transition_ticket",
    {
      title: "Transition Ticket",
      description: "Move a ticket to a new status using a transition ID.",
      inputSchema: { key: z.string().min(1), transitionId: z.string().min(1) },
      _meta: APP_ONLY_META,
    },
    async ({ key, transitionId }) =>
      runTool(async () => ({ data: await (await jira()).transition(key, transitionId) })),
  );

  registerAppTool(
    server,
    "app_search_assignees",
    {
      title: "Search Assignable Users",
      description: "Search users who can be assigned to a ticket.",
      inputSchema: { key: z.string().min(1), query: z.string().default("") },
      _meta: APP_ONLY_META,
    },
    async ({ key, query }) =>
      runTool(async () => ({ data: await (await jira()).assignees(key, query) })),
  );

  registerAppTool(
    server,
    "app_assign_ticket",
    {
      title: "Assign Ticket",
      description: "Assign a ticket to an accountId or unassign (null).",
      inputSchema: { key: z.string().min(1), accountId: z.string().nullable() },
      _meta: APP_ONLY_META,
    },
    async ({ key, accountId }) =>
      runTool(async () => ({ data: await (await jira()).assign(key, accountId) })),
  );

  registerAppTool(
    server,
    "app_get_story_points",
    {
      title: "Get Editable Story Points Fields",
      description: "Discover editable Story Points fields and current values for a ticket.",
      inputSchema: { key: z.string().min(1) },
      _meta: APP_ONLY_META,
    },
    async ({ key }) => runTool(async () => ({ data: await (await jira()).storyPoints(key) })),
  );

  registerAppTool(
    server,
    "app_set_story_points",
    {
      title: "Set Story Points",
      description: "Update Story Points estimate for a ticket.",
      inputSchema: {
        key: z.string().min(1),
        fieldId: z.string().min(1),
        value: z.number().nonnegative().nullable(),
      },
      _meta: APP_ONLY_META,
    },
    async ({ key, fieldId, value }) =>
      runTool(async () => ({ data: await (await jira()).setStoryPoints(key, fieldId, value) })),
  );

  registerAppTool(
    server,
    "app_start_sprint",
    {
      title: "Start Sprint",
      description: "Start a future sprint with startDate and endDate ISO timestamps.",
      inputSchema: {
        sprintId: z.number().int().positive(),
        startDate: z.string().min(1),
        endDate: z.string().min(1),
      },
      _meta: APP_ONLY_META,
    },
    async ({ sprintId, startDate, endDate }) =>
      runTool(async () => ({
        data: await (await jira()).startSprint(sprintId, startDate, endDate),
      })),
  );

  registerAppTool(
    server,
    "app_preview_complete_sprint",
    {
      title: "Preview Complete Sprint",
      description: "Build a completion preview plan for an active sprint.",
      inputSchema: { sprintId: z.number().int().positive() },
      _meta: APP_ONLY_META,
    },
    async ({ sprintId }) =>
      runTool(async () => ({ data: await (await jira()).previewCompleteSprint(sprintId) })),
  );

  registerAppTool(
    server,
    "app_complete_sprint",
    {
      title: "Complete Sprint",
      description: "Complete an active sprint using a confirmed preview hash.",
      inputSchema: { sprintId: z.number().int().positive(), confirmation: z.string().min(1) },
      _meta: APP_ONLY_META,
    },
    async ({ sprintId, confirmation }) =>
      runTool(async () => ({
        data: await (await jira()).completeSprint(sprintId, confirmation),
      })),
  );

  registerAppTool(
    server,
    "app_remote_branches",
    {
      title: "List Git Remote Branches",
      description: "Fetch origin and list remote branches and default branch for a local git repo.",
      inputSchema: { cwd: z.string().min(1) },
      _meta: APP_ONLY_META,
    },
    async ({ cwd }) => runTool(async () => ({ data: await remoteBranches(cwd) })),
  );

  registerAppTool(
    server,
    "app_create_worktree",
    {
      title: "Create Git Worktree",
      description: "Create (or reuse) a git worktree for a Jira ticket branch.",
      inputSchema: {
        cwd: z.string().min(1),
        branch: z.string().min(1),
        baseBranch: z.string().optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => {
        const result = await createWorktree(args);
        return { data: { ...result } };
      }),
  );

  registerAppTool(
    server,
    "app_check_plugin_update",
    {
      title: "Check Plugin Update",
      description: "Check GitHub or the local git remote for a newer version of agy-jira.",
      _meta: APP_ONLY_META,
    },
    async () =>
      runTool(async () => ({
        data: { ...(await checkPluginUpdate(resolvePluginRoot())) },
      })),
  );

  registerAppTool(
    server,
    "app_apply_plugin_update",
    {
      title: "Apply Plugin Update",
      description: "Download and install a previously reviewed agy-jira update after confirmation.",
      inputSchema: {
        confirmation: z.string().regex(/^[a-f0-9]{64}$/),
      },
      _meta: APP_ONLY_META,
    },
    async ({ confirmation }) =>
      runTool(async () => ({
        data: { ...(await applyPluginUpdate(resolvePluginRoot(), confirmation)) },
      })),
  );

  registerAppTool(
    server,
    "app_start_conversation",
    {
      title: "Start Antigravity Conversation",
      description: "Launch a new Antigravity conversation via local ConversationService when available.",
      inputSchema: {
        title: z.string().optional(),
        prompt: z.string().min(1),
        model: z.string().optional(),
        tags: z.array(z.string()).optional(),
      },
      _meta: APP_ONLY_META,
    },
    async (args) =>
      runTool(async () => {
        const result = await createAntigravityConversation(args);
        return { data: result };
      }),
  );

  return server;
}

async function main() {
  const dataDir = resolveDataDir(process.argv.slice(2));
  const server = createAgyJiraServer(dataDir);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

// Only start stdio transport when invoked as entrypoint (not when imported in tests).
const isMain =
  process.argv[1] &&
  (fileURLToPath(import.meta.url) === process.argv[1] ||
    process.argv[1].endsWith("server.mjs") ||
    process.argv[1].endsWith("index.ts"));

if (isMain) {
  main().catch((error) => {
    console.error("[agy-jira] fatal error:", error);
    process.exit(1);
  });
}
