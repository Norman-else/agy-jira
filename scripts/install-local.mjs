import { execFile } from "node:child_process";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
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

// Record installed git revision so "Check updates" in Settings knows the exact commit installed.
try {
  const { stdout } = await execFileAsync("git", ["rev-parse", "HEAD"], { cwd: root });
  const head = stdout.trim();
  if (/^[a-f0-9]{40}$/i.test(head)) {
    await writeFile(join(target, ".install-revision"), `${head}\n`, "utf8");
  }
} catch {
  // Ignore when installing outside a git checkout.
}

console.log(`Installed agy-jira plugin bundle to ${target} (node: ${process.execPath})`);
