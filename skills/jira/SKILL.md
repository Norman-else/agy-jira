---
name: jira
description: Open the interactive Jira sprint board in Antigravity, search Jira tickets by key, number, or text, and fetch ticket details. Use when the user asks to open Jira, check their sprint tickets, browse a board, or start implementing a Jira issue from the Jira UI.
---

# Jira Sprint Workspace (`agy-jira`)

The `agy-jira` plugin provides an interactive Jira MCP App (available in the left sidebar, the side pane `+` menu, and inline via `open_jira`) plus lightweight read tools for searching and inspecting Jira tickets.

## Tools

- `open_jira`: Opens the interactive Jira sprint workspace UI. Accepts optional `tab` (`"board"` or `"settings"`), `query` (ticket key, bare ticket number, or search text), `sprintId`, or `ticketKey` to pre-expand a ticket.
- `jira_search_tickets`: Searches Jira tickets by exact key (`ABC-123`), bare number (`6404`), free text, or the user's configured default JQL.
- `jira_get_ticket`: Fetches a Jira ticket's full details (title, Markdown description, type, priority, status, assignee, reporter, labels, components, and URL).

## Guidance

1. When the user wants to browse sprints, manage status/assignee/story points, start or complete a sprint, configure Jira credentials, or launch a task from a board, call `open_jira`.
2. If Jira credentials are not configured yet, call `open_jira` with `{"tab": "settings"}` so the user can enter their Jira URL, email, and API token securely inside the app (credentials stay on the local MCP server and are never exposed to the model).
3. When the user mentions a specific ticket key or bare ticket number and asks to inspect or work on it, use `jira_get_ticket` (or `jira_search_tickets` for bare numbers/text) to fetch the details directly.
