import { execFile } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { access, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import { buildProcessEnv } from "./exec-env";

const execFileAsync = promisify(execFile);

const DEFAULT_REPO_URL = "https://github.com/Norman-else/agy-jira";
const REVIEW_AGAIN =
  "The update or installed plugin changed. Check for updates again before installing.";
const INSTALLED_MESSAGE =
  "Update downloaded and installed. Reopen Jira (or restart Antigravity) to load the new version.";

const RUNTIME_FILES = [
  "plugin.json",
  "mcp_config.json",
  "README.md",
  "assets/logo.svg",
  "skills/jira/SKILL.md",
  "dist/app.html",
  "dist/server.mjs",
] as const;

const GitHubCommitSchema = z.object({
  sha: z.string().regex(/^[a-f0-9]{40}$/i),
  commit: z
    .object({
      message: z.string().optional(),
      committer: z.object({ date: z.string().optional() }).optional(),
    })
    .optional(),
});

export type PluginUpdateCheckResult =
  | { status: "current"; message: string; currentRevision?: string }
  | {
      status: "available";
      source: string;
      mode: "git" | "archive";
      currentRevision: string;
      targetRevision: string;
      summary: string;
      confirmation: string;
    };

export type PluginUpdateApplyResult = {
  status: "updated";
  message: string;
  targetRevision: string;
};

export interface PluginUpdateDeps {
  fetchImpl?: typeof fetch;
  gitImpl?: (cwd: string, args: string[]) => Promise<string>;
}

async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

async function defaultGit(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, {
    cwd,
    timeout: 60_000,
    windowsHide: true,
    env: buildProcessEnv(),
  });
  return stdout.trim();
}

export function parseGitHubRepo(rawUrl: string): { owner: string; repo: string; url: string } {
  const cleaned = rawUrl.trim().replace(/\.git$/i, "").replace(/\/+$/, "");
  const match = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/i.exec(cleaned);
  if (!match) {
    throw new Error(`Unsupported update repository URL: ${rawUrl}`);
  }
  return {
    owner: match[1],
    repo: match[2],
    url: `https://github.com/${match[1]}/${match[2]}`,
  };
}

function shortSha(rev: string): string {
  return /^[a-f0-9]{12,}$/i.test(rev) ? rev.slice(0, 7) : rev;
}

function makeConfirmation(payload: {
  mode: "git" | "archive";
  source: string;
  currentRevision: string;
  targetRevision: string;
}): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

async function readManifestRepoAndVersion(
  pluginRoot: string,
): Promise<{ repoUrl: string; version: string }> {
  try {
    const raw = JSON.parse(await readFile(join(pluginRoot, "plugin.json"), "utf8")) as {
      repository?: string | { url?: string };
      version?: string;
    };
    const repoUrl =
      typeof raw.repository === "string"
        ? raw.repository
        : typeof raw.repository?.url === "string"
          ? raw.repository.url
          : DEFAULT_REPO_URL;
    return { repoUrl, version: raw.version ?? "0.1.0" };
  } catch {
    return { repoUrl: DEFAULT_REPO_URL, version: "0.1.0" };
  }
}

async function readInstalledRevision(pluginRoot: string, fallbackVersion: string): Promise<string> {
  try {
    const rev = (await readFile(join(pluginRoot, ".install-revision"), "utf8")).trim();
    if (rev) return rev;
  } catch {
    // Fall back to manifest version when no revision marker exists.
  }
  return `v${fallbackVersion}`;
}

async function atomicWriteFile(filePath: string, content: string): Promise<void> {
  await mkdir(dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(tmp, content, "utf8");
  await rename(tmp, filePath);
}

async function previewInternal(
  pluginRoot: string,
  deps: PluginUpdateDeps,
): Promise<
  | { status: "current"; message: string; currentRevision?: string }
  | {
      status: "available";
      mode: "git" | "archive";
      source: string;
      owner: string;
      repo: string;
      currentRevision: string;
      targetRevision: string;
      summary: string;
      confirmation: string;
    }
> {
  const fetchImpl = deps.fetchImpl ?? fetch;
  const git = deps.gitImpl ?? defaultGit;
  const { repoUrl, version } = await readManifestRepoAndVersion(pluginRoot);
  const repoInfo = parseGitHubRepo(repoUrl);
  const isGitClone = await pathExists(join(pluginRoot, ".git"));

  if (isGitClone) {
    const currentCommit = await git(pluginRoot, ["rev-parse", "HEAD"]);
    await git(pluginRoot, ["fetch", "--prune", "origin"]);
    const upstream = await git(pluginRoot, [
      "rev-parse",
      "--abbrev-ref",
      "--symbolic-full-name",
      "@{u}",
    ]).catch(() => "origin/main");
    const targetCommit = await git(pluginRoot, ["rev-parse", upstream]);
    if (currentCommit === targetCommit) {
      return {
        status: "current",
        message: `You are already on the latest version (${shortSha(currentCommit)}).`,
        currentRevision: shortSha(currentCommit),
      };
    }
    const alreadyMerged = await git(pluginRoot, [
      "merge-base",
      "--is-ancestor",
      targetCommit,
      currentCommit,
    ])
      .then(() => true)
      .catch(() => false);
    if (alreadyMerged) {
      return {
        status: "current",
        message: `Your installed commit (${shortSha(currentCommit)}) is ahead of ${upstream}.`,
        currentRevision: shortSha(currentCommit),
      };
    }
    const summary = await git(pluginRoot, [
      "log",
      "--oneline",
      "-n",
      "5",
      `${currentCommit}..${targetCommit}`,
    ]).catch(() => "");
    const confirmation = makeConfirmation({
      mode: "git",
      source: repoInfo.url,
      currentRevision: currentCommit,
      targetRevision: targetCommit,
    });
    return {
      status: "available",
      mode: "git",
      source: repoInfo.url,
      owner: repoInfo.owner,
      repo: repoInfo.repo,
      currentRevision: currentCommit,
      targetRevision: targetCommit,
      summary,
      confirmation,
    };
  }

  // Archive / copied plugin install: check GitHub main branch latest commit.
  const currentRevision = await readInstalledRevision(pluginRoot, version);
  const apiUrl = `https://api.github.com/repos/${repoInfo.owner}/${repoInfo.repo}/commits/main`;
  const response = await fetchImpl(apiUrl, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "agy-jira-updater",
    },
  });
  if (!response.ok) {
    throw new Error(`Could not check GitHub for updates (HTTP ${response.status}).`);
  }
  const latest = GitHubCommitSchema.parse(await response.json());
  const targetCommit = latest.sha.toLowerCase();

  if (currentRevision.toLowerCase() === targetCommit) {
    return {
      status: "current",
      message: `You are already on the latest version (${shortSha(targetCommit)}).`,
      currentRevision: shortSha(targetCommit),
    };
  }

  const firstLine = (latest.commit?.message ?? "").split(/\r?\n/)[0]?.trim() ?? "";
  const summary = firstLine ? `${shortSha(targetCommit)} ${firstLine}` : shortSha(targetCommit);
  const confirmation = makeConfirmation({
    mode: "archive",
    source: repoInfo.url,
    currentRevision,
    targetRevision: targetCommit,
  });

  return {
    status: "available",
    mode: "archive",
    source: repoInfo.url,
    owner: repoInfo.owner,
    repo: repoInfo.repo,
    currentRevision,
    targetRevision: targetCommit,
    summary,
    confirmation,
  };
}

export async function checkPluginUpdate(
  pluginRoot: string,
  deps: PluginUpdateDeps = {},
): Promise<PluginUpdateCheckResult> {
  const preview = await previewInternal(pluginRoot, deps);
  if (preview.status !== "available") return preview;
  return {
    status: "available",
    source: preview.source,
    mode: preview.mode,
    currentRevision: preview.currentRevision,
    targetRevision: preview.targetRevision,
    summary: preview.summary,
    confirmation: preview.confirmation,
  };
}

export async function applyPluginUpdate(
  pluginRoot: string,
  confirmation: string,
  deps: PluginUpdateDeps = {},
): Promise<PluginUpdateApplyResult> {
  if (!/^[a-f0-9]{64}$/.test(confirmation)) {
    throw new Error(REVIEW_AGAIN);
  }
  const preview = await previewInternal(pluginRoot, deps);
  if (preview.status !== "available" || preview.confirmation !== confirmation) {
    throw new Error(REVIEW_AGAIN);
  }

  const fetchImpl = deps.fetchImpl ?? fetch;
  const git = deps.gitImpl ?? defaultGit;

  if (preview.mode === "git") {
    const dirty = await git(pluginRoot, ["status", "--porcelain"]);
    if (dirty) {
      throw new Error(
        "The plugin git directory has local uncommitted changes. Commit or stash them before updating.",
      );
    }
    await git(pluginRoot, ["merge", "--ff-only", preview.targetRevision]);
    return {
      status: "updated",
      message: INSTALLED_MESSAGE,
      targetRevision: preview.targetRevision,
    };
  }

  // Download every runtime file pinned to the exact reviewed commit SHA before writing anything.
  const downloaded = new Map<string, string>();
  for (const relPath of RUNTIME_FILES) {
    const rawUrl = `https://raw.githubusercontent.com/${preview.owner}/${preview.repo}/${preview.targetRevision}/${relPath}`;
    const res = await fetchImpl(rawUrl, {
      headers: { "User-Agent": "agy-jira-updater" },
    });
    if (!res.ok) {
      throw new Error(`Failed to download ${relPath} (HTTP ${res.status}). Update aborted.`);
    }
    const text = await res.text();
    if (!text.trim()) {
      throw new Error(`Downloaded ${relPath} was empty. Update aborted.`);
    }
    downloaded.set(relPath, text);
  }

  // Validate downloaded plugin.json and mcp_config.json before replacing local files.
  JSON.parse(downloaded.get("plugin.json")!);
  const nextMcpConfig = JSON.parse(downloaded.get("mcp_config.json")!) as {
    mcpServers?: Record<string, { command?: string; args?: string[]; env?: Record<string, string> }>;
  };

  // Preserve locally pinned Node binary command (e.g., from install:local on macOS/Windows).
  try {
    const currentMcp = JSON.parse(await readFile(join(pluginRoot, "mcp_config.json"), "utf8")) as {
      mcpServers?: Record<string, { command?: string }>;
    };
    const existingCommand = Object.values(currentMcp.mcpServers ?? {}).find(
      (s) => s?.command && s.command !== "node",
    )?.command;
    if (existingCommand) {
      for (const srv of Object.values(nextMcpConfig.mcpServers ?? {})) {
        if (srv && typeof srv === "object" && "command" in srv) {
          srv.command = existingCommand;
        }
      }
      downloaded.set("mcp_config.json", `${JSON.stringify(nextMcpConfig, null, 2)}\n`);
    }
  } catch {
    // Keep downloaded mcp_config.json as-is if current file can't be parsed.
  }

  for (const [relPath, text] of downloaded.entries()) {
    await atomicWriteFile(join(pluginRoot, relPath), text);
  }
  await atomicWriteFile(join(pluginRoot, ".install-revision"), `${preview.targetRevision}\n`);

  return {
    status: "updated",
    message: INSTALLED_MESSAGE,
    targetRevision: preview.targetRevision,
  };
}
