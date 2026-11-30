import { execFile, spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { buildProcessEnv } from "./exec-env";

const execFileAsync = promisify(execFile);

export interface AgyModel {
  id: string;
  label: string;
  group: string;
}

function inferModelGroup(id: string, label: string): string {
  const lower = `${id} ${label}`.toLowerCase();
  if (lower.includes("claude")) return "Claude";
  if (lower.includes("gemini") || lower.includes("orchestrator")) return "Gemini";
  if (lower.includes("gpt")) return "OpenAI";
  return "Models";
}

export function parseAgyModelsOutput(stdout: string): AgyModel[] {
  const models: AgyModel[] = [];
  const seen = new Set<string>();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.toLowerCase().startsWith("fetching ")) continue;
    const parts = line.split("\t");
    if (parts.length < 2) continue;
    const id = parts[0].trim();
    const label = parts.slice(1).join(" ").trim();
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    models.push({ id, label, group: inferModelGroup(id, label) });
  }
  return models;
}

let cachedModels: { at: number; models: AgyModel[]; available: boolean } | null = null;
const MODELS_TTL_MS = 5 * 60_000;

export async function listAgyModels(
  forceRefresh = false,
): Promise<{ available: boolean; models: AgyModel[] }> {
  if (!forceRefresh && cachedModels && Date.now() - cachedModels.at < MODELS_TTL_MS) {
    return { available: cachedModels.available, models: cachedModels.models };
  }
  try {
    const { stdout } = await execFileAsync("agy", ["models"], {
      timeout: 15_000,
      windowsHide: true,
      env: buildProcessEnv(),
    });
    const models = parseAgyModelsOutput(stdout);
    cachedModels = { at: Date.now(), models, available: true };
    return { available: true, models };
  } catch {
    cachedModels = { at: Date.now(), models: [], available: false };
    return { available: false, models: [] };
  }
}

export async function launchAgySession(input: {
  cwd: string;
  prompt: string;
  model?: string;
}): Promise<{ pid: number | null; cwd: string }> {
  const targetDir = resolve(input.cwd.trim());
  const info = await stat(targetDir).catch(() => null);
  if (!info?.isDirectory()) {
    throw new Error(`Project directory does not exist: ${targetDir}`);
  }

  const args: string[] = [];
  if (input.model?.trim()) {
    args.push("--model", input.model.trim());
  }
  args.push("-p", input.prompt);

  const child = spawn("agy", args, {
    cwd: targetDir,
    detached: true,
    stdio: "ignore",
    windowsHide: true,
    env: buildProcessEnv(),
  });

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const onError = (err: Error) => {
      cleanup();
      rejectPromise(new Error(`Failed to launch agy CLI: ${err.message}`));
    };
    const onSpawn = () => {
      cleanup();
      resolvePromise();
    };
    const cleanup = () => {
      child.off("error", onError);
      child.off("spawn", onSpawn);
    };
    child.on("error", onError);
    child.on("spawn", onSpawn);
  });

  child.unref();
  return { pid: child.pid ?? null, cwd: targetDir };
}
