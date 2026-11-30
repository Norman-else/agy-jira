import assert from "node:assert/strict";
import test from "node:test";
import { descriptionToMarkdown } from "../src/server/description-markdown";
import {
  defaultSprints,
  formatSprintDate,
  parseSprintDate,
  parseStoryPoints,
} from "../src/shared/types";

test("parseStoryPoints accepts empty, zero, integers, and decimals", () => {
  assert.equal(parseStoryPoints(""), null);
  assert.equal(parseStoryPoints("  "), null);
  assert.equal(parseStoryPoints("0"), 0);
  assert.equal(parseStoryPoints("3.5"), 3.5);
  assert.throws(() => parseStoryPoints("-1"));
  assert.throws(() => parseStoryPoints("abc"));
});

test("sprint date formatting and parsing round-trips valid local dates", () => {
  const date = new Date(2026, 4, 10, 9, 30);
  const formatted = formatSprintDate(date);
  assert.equal(formatted, "2026-05-10 09:30");
  assert.equal(Date.parse(parseSprintDate(formatted)), date.getTime());
  assert.throws(() => parseSprintDate("2026-02-31 10:00"));
  assert.throws(() => parseSprintDate("not a date"));
});

test("defaultSprints returns active sprints or next future sprint per board", () => {
  const mixed = [
    { id: 1, state: "active", boardName: "A" },
    { id: 2, state: "future", boardName: "A" },
  ];
  assert.deepEqual(
    defaultSprints(mixed).map((s) => s.id),
    [1],
  );

  const upcomingOnly = [
    { id: 10, state: "future", boardName: "A" },
    { id: 11, state: "future", boardName: "A" },
    { id: 20, state: "future", boardName: "B" },
  ];
  assert.deepEqual(
    defaultSprints(upcomingOnly).map((s) => s.id),
    [10, 20],
  );
});

test("descriptionToMarkdown renders Jira ADF paragraphs, lists, code, links, and tables", () => {
  const adf = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Overview" }] },
      {
        type: "paragraph",
        content: [
          { type: "text", text: "See ", marks: [] },
          {
            type: "text",
            text: "spec",
            marks: [{ type: "link", attrs: { href: "https://example.com/a(1)" } }],
          },
        ],
      },
      {
        type: "codeBlock",
        attrs: { language: "ts" },
        content: [{ type: "text", text: "const x = 1;" }],
      },
    ],
  };
  const md = descriptionToMarkdown(adf);
  assert.match(md, /## Overview/);
  assert.match(md, /\[spec\]\(<https:\/\/example\.com\/a%281%29>\)/);
  assert.match(md, /```ts\nconst x = 1;\n```/);
});
