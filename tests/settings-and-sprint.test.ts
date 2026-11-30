import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createSettingsStore } from "../src/server/settings";
import { completionStore, createSprintCompletion } from "../src/server/sprint-completion";

test("settings store persists atomically, preserves token on partial writes, and hides token in public view", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agy-jira-settings-"));
  try {
    const store = createSettingsStore(dir);
    const initial = store.toPublic(await store.read());
    assert.equal(initial.configured, false);
    assert.equal(initial.hasApiToken, false);

    await store.write({
      baseUrl: "https://acme.atlassian.net",
      email: "dev@acme.com",
      apiToken: "secret-token",
      boardIds: [12],
    });

    const updated = await store.write({ boardIds: [12, 34] });
    assert.equal(updated.apiToken, "secret-token");
    assert.deepEqual(updated.boardIds, [12, 34]);

    const pub = store.toPublic(updated);
    assert.equal(pub.configured, true);
    assert.equal(pub.hasApiToken, true);
    assert.equal("apiToken" in pub, false);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("sprint completion previews unfinished issues and blocks orphan subtasks", async () => {
  const dir = await mkdtemp(join(tmpdir(), "agy-jira-sprint-"));
  try {
    const store = completionStore(dir, "https://acme.atlassian.net", "dev@acme.com");
    const mockRequest = async (path: string) => {
      if (path === "/rest/agile/1.0/sprint/5") {
        return { id: 5, name: "Sprint 5", state: "active", originBoardId: 1 };
      }
      if (path === "/rest/agile/1.0/board/1") {
        return { name: "Core Board" };
      }
      if (path.startsWith("/rest/agile/1.0/board/1/sprint?state=future")) {
        return { values: [{ id: 6, name: "Sprint 6", state: "future", originBoardId: 1 }], isLast: true };
      }
      if (path.startsWith("/rest/software/1.0/sprint/5/issue")) {
        return {
          isLast: true,
          issues: [
            {
              id: "100",
              key: "APP-1",
              fields: {
                summary: "Parent done",
                status: { id: "3", name: "Done", statusCategory: { key: "done" } },
                issuetype: { subtask: false },
                sprint: { id: 5, state: "active" },
              },
            },
            {
              id: "101",
              key: "APP-2",
              fields: {
                summary: "Orphan subtask",
                status: { id: "2", name: "In Progress", statusCategory: { key: "indeterminate" } },
                issuetype: { subtask: true },
                parent: { id: "100", key: "APP-1" },
                sprint: { id: 5, state: "active" },
              },
            },
          ],
        };
      }
      throw new Error(`Unexpected request: ${path}`);
    };

    const completion = createSprintCompletion(mockRequest, store);
    const plan = await completion.preview(5);
    assert.equal(plan.doneCount, 1);
    assert.equal(plan.incomplete.length, 1);
    assert.equal(plan.destination?.name, "Sprint 6");
    assert.match(plan.blockedReason ?? "", /APP-2 is an unfinished subtask/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
