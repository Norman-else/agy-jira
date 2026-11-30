import assert from "node:assert/strict";
import test from "node:test";
import { parseAgyModelsOutput } from "../src/server/agy-cli";

test("parseAgyModelsOutput parses tab-separated agy models output and infers provider groups", () => {
  const sample = [
    "Fetching available models...",
    "gemini-4-neon-high\tGemini 4 Neon (High)",
    "claude-sonnet-5-5-high\tClaude Sonnet 5.5 (High)",
    "gpt-oss-120b-medium\tGPT-OSS 120B (Medium)",
    "gemini-4-neon-high\tGemini 4 Neon (High)",
  ].join("\n");

  const parsed = parseAgyModelsOutput(sample);
  assert.deepEqual(parsed, [
    { id: "gemini-4-neon-high", label: "Gemini 4 Neon (High)", group: "Gemini" },
    { id: "claude-sonnet-5-5-high", label: "Claude Sonnet 5.5 (High)", group: "Claude" },
    { id: "gpt-oss-120b-medium", label: "GPT-OSS 120B (Medium)", group: "OpenAI" },
  ]);
});
