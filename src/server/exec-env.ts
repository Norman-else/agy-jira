import { homedir } from "node:os";
import { delimiter, posix } from "node:path";

const MACOS_EXTRA_PATHS = (home: string) => [
  posix.join(home, ".local", "bin"),
  posix.join(home, ".agy", "bin"),
  posix.join(home, ".antigravity", "bin"),
  posix.join(home, "bin"),
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
  "/usr/local/sbin",
  "/Applications/Antigravity.app/Contents/Resources/app/bin",
];

const LINUX_EXTRA_PATHS = (home: string) => [
  posix.join(home, ".local", "bin"),
  posix.join(home, ".agy", "bin"),
  posix.join(home, ".antigravity", "bin"),
  posix.join(home, "bin"),
  "/usr/local/bin",
];

/**
 * Augments PATH for child processes on macOS/Linux where GUI apps launched from
 * Finder/Dock often inherit a minimal PATH missing Homebrew or ~/.local/bin.
 * Preserves existing PATH entries first so user overrides always take precedence.
 */
export function buildProcessEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
): NodeJS.ProcessEnv {
  if (platform === "win32") return baseEnv;

  const extras = platform === "darwin" ? MACOS_EXTRA_PATHS(home) : LINUX_EXTRA_PATHS(home);
  const sep = platform === "darwin" || platform === "linux" ? ":" : delimiter;
  const currentEntries = (baseEnv.PATH ?? "")
    .split(sep)
    .map((entry) => entry.trim())
    .filter(Boolean);

  const seen = new Set(currentEntries);
  const merged = [...currentEntries];
  for (const candidate of extras) {
    if (!seen.has(candidate)) {
      seen.add(candidate);
      merged.push(candidate);
    }
  }

  return {
    ...baseEnv,
    PATH: merged.join(sep),
  };
}
