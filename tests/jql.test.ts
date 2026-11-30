import assert from "node:assert/strict";
import test from "node:test";
import { buildJql, buildListJql, buildListSearchJql, buildSearchJql } from "../src/server/jql";

test("buildJql handles empty, exact key, and text queries", () => {
  assert.equal(buildJql("", "DEFAULT"), "DEFAULT");
  assert.equal(buildJql("abc-123", "DEFAULT"), 'key = "ABC-123"');
  assert.equal(buildJql('hello "world"', "DEFAULT"), 'text ~ "hello \\"world\\"" ORDER BY updated DESC');
});

test("buildSearchJql resolves bare ticket numbers via picker suggestions", async () => {
  const jql = await buildSearchJql("6404", "DEFAULT", async () => [
    "PSOS-6404",
    "OPS-6404",
    "PSOS-64040",
    "psos-6404",
  ]);
  assert.equal(jql, 'key in ("PSOS-6404", "OPS-6404") ORDER BY updated DESC');
});

test("buildListSearchJql falls back to sprint list JQL when bare number has no exact match", async () => {
  const jql = await buildListSearchJql(
    { query: "9999", sprintIds: [10, 11], mine: true, showDone: false },
    async () => ["ABC-99991"],
  );
  assert.equal(
    jql,
    'sprint in (10, 11) AND assignee = currentUser() AND statusCategory != Done AND text ~ "9999" ORDER BY status ASC, updated DESC',
  );
});

test("buildListJql ignores sprint filters when given an exact key", () => {
  assert.equal(
    buildListJql({ query: "PROJ-42", sprintIds: [5], mine: true, showDone: false }),
    'key = "PROJ-42"',
  );
});
