import { access, readdir, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, parse, resolve } from "node:path";

export interface DirectoryEntry {
  name: string;
  path: string;
  isGitRepo: boolean;
}

export interface DirectoryListing {
  currentPath: string;
  parentPath: string | null;
  isGitRepo: boolean;
  roots: string[];
  entries: DirectoryEntry[];
}

async function exists(target: string): Promise<boolean> {
  try {
    await access(target);
    return true;
  } catch {
    return false;
  }
}

async function listRoots(): Promise<string[]> {
  if (process.platform !== "win32") {
    const home = homedir();
    return home && home !== "/" ? [home, "/"] : ["/"];
  }
  const letters = "CDEFGHIJKLMNOPQRSTUVWXYZAB".split("");
  const found: string[] = [];
  await Promise.all(
    letters.map(async (letter) => {
      const root = `${letter}:\\`;
      if (await exists(root)) found.push(root);
    }),
  );
  return found.sort();
}

export async function browseDirectory(requestedPath?: string): Promise<DirectoryListing> {
  const start = requestedPath?.trim() ? resolve(requestedPath.trim()) : homedir();
  const info = await stat(start).catch(() => null);
  const currentPath = info?.isDirectory() ? start : homedir();

  const parsed = parse(currentPath);
  const parent = dirname(currentPath);
  const parentPath = parent !== currentPath && currentPath !== parsed.root ? parent : null;

  const [roots, currentIsGit, dirents] = await Promise.all([
    listRoots(),
    exists(join(currentPath, ".git")),
    readdir(currentPath, { withFileTypes: true }).catch(() => []),
  ]);

  const dirs = dirents
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules")
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }))
    .slice(0, 200);

  const entries: DirectoryEntry[] = await Promise.all(
    dirs.map(async (entry) => {
      const fullPath = join(currentPath, entry.name);
      const isGitRepo = await exists(join(fullPath, ".git"));
      return { name: entry.name, path: fullPath, isGitRepo };
    }),
  );

  // Surface Git repositories first within the directory for faster project selection.
  entries.sort((a, b) => {
    if (a.isGitRepo !== b.isGitRepo) return a.isGitRepo ? -1 : 1;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });

  return {
    currentPath,
    parentPath,
    isGitRepo: currentIsGit,
    roots,
    entries,
  };
}
