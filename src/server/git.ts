import { execFile } from "node:child_process";
import { mkdir, stat } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { promisify } from "node:util";
import { buildProcessEnv } from "./exec-env";

const run = promisify(execFile);

async function git(cwd: string, args: string[]): Promise<string> {
  const { stdout } = await run("git", args, {
    cwd,
    timeout: 120_000,
    env: buildProcessEnv(),
  });
  return stdout.trim();
}

export async function validateGitRepo(cwd: string): Promise<string> {
  const normalized = resolve(cwd.trim());
  const info = await stat(normalized).catch(() => null);
  if (!info?.isDirectory()) {
    throw new Error(`Directory does not exist: ${normalized}`);
  }
  const topLevel = await git(normalized, ["rev-parse", "--show-toplevel"]).catch(() => {
    throw new Error(`Not a git repository: ${normalized}`);
  });
  return resolve(topLevel);
}

/** Fetches origin and lists its branches (e.g. `origin/main`), plus origin's default branch. */
export async function remoteBranches(
  cwd: string,
): Promise<{ defaultBranch: string | null; branches: string[] }> {
  const repoRoot = await validateGitRepo(cwd);
  await git(repoRoot, ["fetch", "--prune", "origin"]);
  const branches = (
    await git(repoRoot, ["for-each-ref", "--format=%(refname:short)", "refs/remotes/origin"])
  )
    .split("\n")
    .map((line) => line.trim())
    .filter((b) => b && b !== "origin/HEAD" && b !== "origin");
  const head = await git(repoRoot, ["symbolic-ref", "--short", "refs/remotes/origin/HEAD"]).catch(
    () => "",
  );
  const defaultBranch =
    [head, "origin/main", "origin/master"].find((b) => b && branches.includes(b)) ?? null;
  return { defaultBranch, branches };
}

function sanitizeBranchSegment(branch: string): string {
  return branch.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "") || "worktree";
}

export interface CreateWorktreeResult {
  worktreePath: string;
  branch: string;
  reused: boolean;
}

/**
 * Creates a fresh git worktree in `<parent>/<repo>-worktrees/<branch>` branched off `baseBranch`.
 * If a worktree for that branch already exists, returns its path cleanly with `reused: true`.
 */
export async function createWorktree(input: {
  cwd: string;
  branch: string;
  baseBranch?: string;
}): Promise<CreateWorktreeResult> {
  const repoRoot = await validateGitRepo(input.cwd);
  const branch = input.branch.trim();
  if (!branch || /[\s~^:?*[\]\\]/.test(branch) || branch.includes("..")) {
    throw new Error(`Invalid git branch name: ${branch}`);
  }

  // Check if a worktree already exists for this branch.
  const porcelain = await git(repoRoot, ["worktree", "list", "--porcelain"]);
  let currentPath = "";
  for (const rawLine of porcelain.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("worktree ")) {
      currentPath = line.slice("worktree ".length).trim();
    } else if (line === `branch refs/heads/${branch}` && currentPath) {
      return { worktreePath: resolve(currentPath), branch, reused: true };
    }
  }

  const worktreesBase = join(dirname(repoRoot), `${basename(repoRoot)}-worktrees`);
  await mkdir(worktreesBase, { recursive: true });
  const targetPath = join(worktreesBase, sanitizeBranchSegment(branch));

  const exists = await stat(targetPath).catch(() => null);
  if (exists) {
    throw new Error(`Target worktree path already exists: ${targetPath}`);
  }

  const localBranchExists = await git(repoRoot, [
    "show-ref",
    "--verify",
    "--quiet",
    `refs/heads/${branch}`,
  ])
    .then(() => true)
    .catch(() => false);

  if (localBranchExists) {
    await git(repoRoot, ["worktree", "add", targetPath, branch]);
  } else {
    const base = input.baseBranch?.trim() || "HEAD";
    if (base.startsWith("origin/")) {
      await git(repoRoot, ["fetch", "--prune", "origin"]);
    }
    await git(repoRoot, ["worktree", "add", "-b", branch, targetPath, base]);
  }

  return { worktreePath: resolve(targetPath), branch, reused: false };
}
