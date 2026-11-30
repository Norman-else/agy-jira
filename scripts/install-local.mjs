import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(homedir(), ".gemini", "config", "plugins", "agy-jira");

const filesToCopy = [
  "plugin.json",
  "README.md",
  "assets",
  "skills",
  "dist",
];

// Overwrite in place so Windows does not throw EBUSY while the running MCP server uses `target` as cwd.
await mkdir(target, { recursive: true });

for (const entry of filesToCopy) {
  await cp(join(root, entry), join(target, entry), { recursive: true, force: true });
}

// Pin the resolved Node binary path in the installed mcp_config.json so macOS/Linux GUI apps
// (whose default PATH often omits nvm/fnm/Homebrew) can always spawn the MCP server reliably.
const rawMcpConfig = JSON.parse(await readFile(join(root, "mcp_config.json"), "utf8"));
for (const serverConfig of Object.values(rawMcpConfig.mcpServers ?? {})) {
  if (serverConfig && typeof serverConfig === "object" && "command" in serverConfig) {
    serverConfig.command = process.execPath;
  }
}
await writeFile(
  join(target, "mcp_config.json"),
  `${JSON.stringify(rawMcpConfig, null, 2)}\n`,
  "utf8",
);

console.log(`Installed agy-jira plugin bundle to ${target} (node: ${process.execPath})`);
