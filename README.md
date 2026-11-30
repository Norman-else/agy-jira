# agy-jira

An [Antigravity](https://antigravity.google) plugin (MCP App) that brings a full Jira sprint workspace directly into Antigravity — inspired by [`paseo-jira`](https://github.com/Norman-else/paseo-jira).

## Features

- **Native Antigravity UI (MCP App)** — Opens in the **left sidebar** (`global`), the **side pane `+` menu** (`aux_pane`), or **inline** in conversation via `open_jira`. Automatically matches Antigravity's light/dark theme with custom-themed dropdowns and modals.
- **Sprint Workspace** — Browse tickets grouped by sprint across selected Scrum boards, switch between active and upcoming sprints, toggle **Only mine** and **Show done**, and search by exact key (`ABC-123`), bare ticket number (`6404`), or text.
- **Ticket Details & Actions** — Expand any ticket inline to read its Jira ADF description rendered as Markdown, metadata, labels, and components. Update **Status** (workflow transitions), **Assignee** (search / Assign to me / Unassign), and **Story Points** (dynamic field discovery + board estimation fallback).
- **Sprint Planning** — **Start** upcoming sprints with local timezone date/time validation, and **Complete** active sprints with a preflight preview (destination sprint/backlog, unfinished work list, orphan subtask / conflict guards, confirmation hash, and crash-safe recovery receipts).
- **Start Modal + Git Worktrees** — Click **Start** on any **To Do** ticket to configure and launch a coding session:
  - **Prompt**: Prefilled with the ticket link and branch name (`<KEY>`), editable.
  - **Project**: Built-in themed directory browser (highlights Git repos and supports Windows drives / macOS `~` & `/`), automatically remembering recently used project directories — no Settings setup required.
  - **Model**: Populated automatically from local `agy models`, grouped and searchable, remembering your last choice.
  - **Use worktree**: Toggle switch that automatically fetches `origin/*` branches and lets you pick a **Base branch** to create (or reuse) a worktree on branch `<KEY>`.
  - **Launch**: Opens a new Antigravity conversation natively from the side pane (`aux_pane`), or launches via local `agy` CLI in the chosen project/worktree directory from the global sidebar (`global`). In the side pane, you can also attach any ticket as context to your next message.
- **Built-in Settings & Confirmed Updates** — Configure Jira Cloud URL, Email, API token (with **Test connection**), Scrum boards, and Default JQL inside the app. Includes **Plugin updates → Check updates** to inspect available updates (source, current vs new revision, commit summary) and require explicit confirmation before downloading and installing (works for both `git clone` and copied/`agy plugin install` installations). Credentials stay on the local MCP server (`${PLUGIN_DATA}/settings.json`, mode `0600`) and are never exposed to the model.

## Requirements

- Node.js `>= 20`
- Jira Cloud (`*.atlassian.net`) with an [Atlassian API token](https://id.atlassian.com/manage-profile/security/api-tokens)
- `git` on `PATH` (for worktree mode)
- `agy` CLI (optional, used to list Antigravity models and launch sessions directly from the left sidebar)

## Install (macOS, Windows, Linux)

Prebuilt, zero-dependency runtime bundles (`dist/server.mjs` and `dist/app.html`) are committed in this repository, so you can install directly from Git without running `npm install` or building locally.

### Option 1: Install via `agy` CLI

```bash
agy plugin install https://github.com/Norman-else/agy-jira
```

### Option 2: Direct `git clone` (easy updates via `git pull`)

**macOS / Linux:**

```bash
git clone https://github.com/Norman-else/agy-jira.git ~/.gemini/config/plugins/agy-jira
# Later, to update:
git -C ~/.gemini/config/plugins/agy-jira pull
```

**Windows (PowerShell):**

```powershell
git clone https://github.com/Norman-else/agy-jira.git "$HOME\.gemini\config\plugins\agy-jira"
# Later, to update:
git -C "$HOME\.gemini\config\plugins\agy-jira" pull
```

### Option 3: Local development / custom Node path (nvm, fnm, Homebrew)

If you are developing locally or your macOS GUI `PATH` does not include `node`, clone anywhere and run `npm run install:local` (rebuilds `dist/`, copies the runtime bundle to `~/.gemini/config/plugins/agy-jira`, and pins your active Node binary path):

```bash
git clone https://github.com/Norman-else/agy-jira.git
cd agy-jira
npm install
npm run install:local
```

Antigravity discovers the plugin automatically without a restart. Open **Jira** from the left sidebar or from the side pane **`+`** menu, then enter your Jira Cloud URL, email, and API token in the **Settings** tab.

> **macOS note**: The server automatically augments child-process `PATH` with `/opt/homebrew/bin`, `/usr/local/bin`, `~/.local/bin`, and `~/.agy/bin` so `agy` and `git` work cleanly even when Antigravity is launched from Dock or Spotlight.

## Development

```bash
npm run typecheck     # TypeScript type checking
npm test              # Run unit tests
npm run build         # Build single-file UI (dist/app.html) and Node MCP server (dist/server.mjs)
npm run install:local # Build and update ~/.gemini/config/plugins/agy-jira
```

For fast UI iteration without rebuilding the server, point `AGY_JIRA_APP_HTML` at a freshly built `app.html` and reopen the Jira pane.

## Project Structure

```text
plugin.json              Antigravity plugin manifest
mcp_config.json          MCP server config (namespaced as agy-jira_app)
assets/logo.svg          Plugin icon
skills/jira/SKILL.md     Agent skill guide for open_jira / search / get_ticket
scripts/install-local.mjs Cross-platform local installer for Antigravity plugins dir
src/shared/              Shared Zod schemas, types, and planning helpers
src/server/              MCP App server, Jira REST/Agile client, JQL, Git worktree, agy CLI, dir browser
src/app/                 React single-file MCP App UI (@modelcontextprotocol/ext-apps)
tests/                   Node test runner unit tests
```
