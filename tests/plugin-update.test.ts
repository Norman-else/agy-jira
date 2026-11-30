import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { applyPluginUpdate, checkPluginUpdate, parseGitHubRepo } from "../src/server/plugin-update";

test("parseGitHubRepo accepts valid GitHub HTTPS URLs and rejects invalid ones", () => {
  assert.deepEqual(parseGitHubRepo("https://github.com/Norman-else/agy-jira.git"), {
    owner: "Norman-else",
    repo: "agy-jira",
    url: "https://github.com/Norman-else/agy-jira",
  });
  assert.throws(() => parseGitHubRepo("http://github.com/Norman-else/agy-jira"));
  assert.throws(() => parseGitHubRepo("https://evil.example.com/a/b"));
});

test("archive update requires exact confirmation, preserves pinned node command, and marks current afterward", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agy-jira-upd-archive-"));
  const oldSha = "1111111111111111111111111111111111111111";
  const newSha = "2222222222222222222222222222222222222222";
  try {
    await writeFile(
      join(dir, "plugin.json"),
      JSON.stringify({ name: "agy-jira", version: "0.1.0", repository: "https://github.com/Norman-else/agy-jira" }),
    );
    await writeFile(
      join(dir, "mcp_config.json"),
      JSON.stringify({ mcpServers: { app: { command: "/opt/homebrew/bin/node", args: ["${PLUGIN_ROOT}/dist/server.mjs"] } } }),
    );
    await writeFile(join(dir, ".install-revision"), `${oldSha}\n`);

    const mockFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === "https://api.github.com/repos/Norman-else/agy-jira/commits/main") {
        return new Response(
          JSON.stringify({ sha: newSha, commit: { message: "feat: shiny update\ndetails" } }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.startsWith(`https://raw.githubusercontent.com/Norman-else/agy-jira/${newSha}/`)) {
        const rel = url.slice(`https://raw.githubusercontent.com/Norman-else/agy-jira/${newSha}/`.length);
        if (rel === "plugin.json") {
          return new Response(
            JSON.stringify({ name: "agy-jira", version: "0.2.0", repository: "https://github.com/Norman-else/agy-jira" }),
            { status: 200 },
          );
        }
        if (rel === "mcp_config.json") {
          return new Response(
            JSON.stringify({ mcpServers: { app: { command: "node", args: ["${PLUGIN_ROOT}/dist/server.mjs"] } } }),
            { status: 200 },
          );
        }
        return new Response(`updated:${rel}`, { status: 200 });
      }
      return new Response("not found", { status: 404 });
    };

    const preview = await checkPluginUpdate(dir, { fetchImpl: mockFetch });
    assert.equal(preview.status, "available");
    assert.equal(preview.mode, "archive");
    assert.equal(preview.targetRevision, newSha);
    assert.match(preview.summary, /feat: shiny update/);

    // Wrong confirmation must fail without touching files.
    await assert.rejects(() =>
      applyPluginUpdate(dir, "0".repeat(64), { fetchImpl: mockFetch }),
    );

    const applied = await applyPluginUpdate(dir, preview.confirmation, { fetchImpl: mockFetch });
    assert.equal(applied.status, "updated");

    // Local pinned node path is preserved across upgrade.
    const mcp = JSON.parse(await readFile(join(dir, "mcp_config.json"), "utf8"));
    assert.equal(mcp.mcpServers.app.command, "/opt/homebrew/bin/node");
    assert.equal(await readFile(join(dir, "dist", "server.mjs"), "utf8"), "updated:dist/server.mjs");

    // Re-checking now reports current.
    const after = await checkPluginUpdate(dir, { fetchImpl: mockFetch });
    assert.equal(after.status, "current");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("git mode checks origin, blocks dirty working tree, and fast-forwards pinned commit on confirm", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agy-jira-upd-git-"));
  const oldSha = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const newSha = "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  try {
    await mkdir(join(dir, ".git"));
    await writeFile(
      join(dir, "plugin.json"),
      JSON.stringify({ name: "agy-jira", version: "0.1.0", repository: "https://github.com/Norman-else/agy-jira" }),
    );

    let merged: string | null = null;
    let dirty = " M README.md";
    const mockGit = async (_cwd: string, args: string[]) => {
      if (args[0] === "rev-parse" && args[1] === "HEAD") return oldSha;
      if (args[0] === "fetch") return "";
      if (args[0] === "rev-parse" && args[1] === "--abbrev-ref") return "origin/main";
      if (args[0] === "rev-parse" && args[1] === "origin/main") return newSha;
      if (args[0] === "merge-base") throw new Error("not ancestor");
      if (args[0] === "log") return "bbbbbbb feat: git update";
      if (args[0] === "status") return dirty;
      if (args[0] === "merge") {
        merged = args[2];
        return "Fast-forward";
      }
      throw new Error(`Unexpected git call: ${args.join(" ")}`);
    };

    const preview = await checkPluginUpdate(dir, { gitImpl: mockGit });
    assert.equal(preview.status, "available");
    assert.equal(preview.mode, "git");

    // Dirty tree is rejected safely.
    await assert.rejects(
      () => applyPluginUpdate(dir, preview.confirmation, { gitImpl: mockGit }),
      /local uncommitted changes/,
    );

    dirty = "";
    const applied = await applyPluginUpdate(dir, preview.confirmation, { gitImpl: mockGit });
    assert.equal(applied.status, "updated");
    assert.equal(merged, newSha);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
