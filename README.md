# agy-jira

An [Antigravity](https://antigravity.google) plugin (MCP App) that brings a full Jira sprint workspace directly into Antigravity — inspired by [`paseo-jira`](https://github.com/Norman-else/paseo-jira).

## Features

- **Native Antigravity UI (MCP App)** — Opens in the **left sidebar** (`global`), the **side pane `+` menu** (`aux_pane`), or **inline** in conversation via `open_jira`, automatically matching Antigravity's light/dark theme.
- **Sprint Workspace** — Browse tickets grouped by sprint across selected Scrum boards, switch between active and upcoming sprints, toggle **Only mine** and **Show done**, and search by exact key (`ABC-123`), bare ticket number (`6404`), or text.
- **Ticket Details & Actions** — Expand any ticket inline to read its Jira ADF description rendered as Markdown, metadata, labels, and components. Update **Status** (workflow transitions), **Assignee** (search / Assign to me / Unassign), and **Story Points** (supports multiple custom fields & board estimation fallback).
- **Sprint Planning** — **Start** upcoming sprints with local timezone date/time validation, and **Complete** active sprints with a full preflight preview (destination sprint/backlog, unfinished work list, orphan subtask / conflict guards, confirmation hash, and crash-safe recovery receipts).
- **Launch Antigravity Conversations + Git Worktrees** — Click **Start** on any ticket to edit the prompt and:
  - Start a **new conversation** (in the side pane via MCP App messaging, or from the global sidebar via local `ConversationService` when available)
  - Send to the **current conversation**
  - **Attach** the ticket as context to your next message
  - Optionally create (or reuse) a local **git worktree** branched off any `origin/*` remote branch
- **Built-in Settings** — Configure Jira Cloud URL, Email, API token, Scrum boards, Default JQL, and saved local git projects inside the app. Credentials stay on the local MCP server (`${PLUGIN_DATA}/settings.json`, mode `0600`) and are never exposed to the model.

## Requirements

- Node.js `>= 20`
- Jira Cloud (`*.atlassian.net`) with an [Atlassian API token](https://id.atlassian.com/manage-profile/security/api-tokens)
- `git` on `PATH` (for worktree mode)

## Install

Clone, install dependencies, build, and link (or copy) into `~/.gemini/config/plugins/agy-jira`:

```bash
git clone https://github.com/Norman-else/agy-jira.git
cd agy-jira
npm install
npm run build
```

### Install into Antigravity plugins directory (macOS, Windows, Linux)

Run the cross-platform install script (builds and copies the runtime bundle to `~/.gemini/config/plugins/agy-jira` and pins your active Node binary path for GUI app compatibility on macOS/nvm/Homebrew):

```bash
npm run install:local
```

Antigravity discovers the plugin automatically without a restart. Open **Jira** from the left sidebar or from the side pane **`+`** menu, then enter your Jira Cloud URL, email, and API token in the **Settings** tab.

> **macOS note**: The server automatically augments child-process `PATH` with `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, and `~/.agy/bin` so `agy` and `git` work cleanly even when Antigravity is launched from Dock or Spotlight.

## Development

```bash
npm run typecheck   # TypeScript type checking
npm test            # Run unit tests
npm run build       # Build single-file UI (dist/app.html) and Node MCP server (dist/server.mjs)
```

For fast UI iteration without rebuilding the server, point `AGY_JIRA_APP_HTML` at a freshly built `app.html` and reopen the Jira pane.

## Project Structure

```text
plugin.json             Antigravity plugin manifest
mcp_config.json         MCP server command (${PLUGIN_ROOT}/dist/server.mjs)
assets/logo.svg         Plugin icon
skills/jira/SKILL.md    Agent skill guide for open_jira / search / get_ticket
src/shared/             Shared Zod schemas, types, and planning helpers
src/server/             MCP App server, Jira REST/Agile API client, JQL, Git worktree, Settings
src/app/                React single-file MCP App UI (@modelcontextprotocol/ext-apps)
tests/                  Node test runner unit tests
```
