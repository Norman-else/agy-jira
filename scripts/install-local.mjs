import { cp, mkdir, rm } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(homedir(), ".gemini", "config", "plugins", "agy-jira");

const filesToCopy = [
  "plugin.json",
  "mcp_config.json",
  "README.md",
  "assets",
  "skills",
  "dist",
];

await rm(target, { recursive: true, force: true });
await mkdir(target, { recursive: true });

for (const entry of filesToCopy) {
  await cp(join(root, entry), join(target, entry), { recursive: true });
}

console.log(`Installed agy-jira plugin bundle to ${target}`);
