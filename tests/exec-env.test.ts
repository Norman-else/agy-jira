import assert from "node:assert/strict";
import test from "node:test";
import { buildProcessEnv } from "../src/server/exec-env";

test("buildProcessEnv augments macOS PATH with Homebrew and user bin directories without duplicates", () => {
  const env = buildProcessEnv(
    { PATH: "/usr/bin:/bin:/opt/homebrew/bin" },
    "darwin",
    "/Users/alice",
  );
  const parts = (env.PATH ?? "").split(":");
  assert.equal(parts[0], "/usr/bin");
  assert.equal(parts[1], "/bin");
  assert.equal(parts[2], "/opt/homebrew/bin");
  assert.ok(parts.includes("/Users/alice/.local/bin"));
  assert.ok(parts.includes("/Users/alice/.agy/bin"));
  assert.ok(parts.includes("/usr/local/bin"));
  assert.equal(parts.filter((p) => p === "/opt/homebrew/bin").length, 1);
});

test("buildProcessEnv leaves Windows environment untouched", () => {
  const base = { PATH: "C:\\Windows\\System32" };
  const env = buildProcessEnv(base, "win32", "C:\\Users\\Administrator");
  assert.equal(env, base);
});
