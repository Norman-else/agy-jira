import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { JiraSettingsSchema, type JiraSettings, type PublicSettings } from "../shared/types";

export interface SettingsStore {
  read(): Promise<JiraSettings>;
  write(next: Partial<JiraSettings>): Promise<JiraSettings>;
  toPublic(settings: JiraSettings): PublicSettings;
}

export function createSettingsStore(dataDir: string): SettingsStore {
  const filePath = join(dataDir, "settings.json");

  async function read(): Promise<JiraSettings> {
    try {
      const raw = await readFile(filePath, "utf8");
      const parsed = JSON.parse(raw);
      return JiraSettingsSchema.parse(parsed);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return JiraSettingsSchema.parse({});
      }
      throw error;
    }
  }

  async function write(patch: Partial<JiraSettings>): Promise<JiraSettings> {
    const current = await read();
    const merged: JiraSettings = JiraSettingsSchema.parse({
      ...current,
      ...patch,
      // Keep existing API token when the client omits or leaves apiToken blank on non-token updates.
      apiToken:
        patch.apiToken === undefined
          ? current.apiToken
          : patch.apiToken,
    });
    await mkdir(dataDir, { recursive: true, mode: 0o700 });
    const tmp = join(dataDir, `settings.${randomUUID()}.tmp`);
    await writeFile(tmp, JSON.stringify(merged, null, 2), { mode: 0o600 });
    await rename(tmp, filePath);
    return merged;
  }

  function toPublic(settings: JiraSettings): PublicSettings {
    const { apiToken, ...rest } = settings;
    const hasApiToken = apiToken.trim().length > 0;
    const configured = Boolean(rest.baseUrl.trim() && rest.email.trim() && hasApiToken);
    return {
      ...rest,
      hasApiToken,
      configured,
    };
  }

  return { read, write, toPublic };
}
