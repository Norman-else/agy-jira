import { useEffect, useState } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import {
  Copy,
  GitBranch,
  Loader2,
  MessageSquarePlus,
  Paperclip,
  Play,
  RefreshCw,
} from "lucide-react";
import {
  defaultPrompt,
  type LocalProject,
  type TicketListItem,
} from "../../shared/types";
import {
  attachTicketToNextMessage,
  callTool,
  copyToClipboard,
  readCapabilities,
  sendMessageToConversation,
} from "../api";
import { CustomSelect } from "./CustomSelect";
import { Modal } from "./Modal";

type LaunchMode = "new_chat" | "current_chat" | "attach" | "copy";

export function StartModal({
  app,
  ticket,
  projects,
  hasConversationService,
  onClose,
  onToast,
}: {
  app: App;
  ticket: TicketListItem;
  projects: LocalProject[];
  hasConversationService: boolean;
  onClose: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const caps = readCapabilities(app);
  const canLaunchNew = caps.canSendMessage || hasConversationService;

  const [mode, setMode] = useState<LaunchMode>(() => {
    if (canLaunchNew) return "new_chat";
    if (caps.canSendMessage) return "current_chat";
    if (caps.canUpdateContext) return "attach";
    return "copy";
  });

  const [prompt, setPrompt] = useState(() => defaultPrompt(ticket.key, ticket.url));
  const [useWorktree, setUseWorktree] = useState(false);
  const [selectedProjectId, setSelectedProjectId] = useState(() => projects[0]?.id ?? "__custom__");
  const [customPath, setCustomPath] = useState("");
  const [branches, setBranches] = useState<string[]>([]);
  const [baseBranch, setBaseBranch] = useState("");
  const [loadingBranches, setLoadingBranches] = useState(false);
  const [branchError, setBranchError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedProject = projects.find((p) => p.id === selectedProjectId);
  const effectiveCwd = selectedProject ? selectedProject.path : customPath.trim();

  async function fetchBranches(cwd: string, preferred?: string) {
    if (!cwd) {
      setBranches([]);
      setBaseBranch("");
      return;
    }
    setLoadingBranches(true);
    setBranchError(null);
    try {
      const res = await callTool<{ defaultBranch: string | null; branches: string[] }>(
        app,
        "app_remote_branches",
        { cwd },
      );
      setBranches(res.branches);
      const chosen =
        (preferred && res.branches.includes(preferred) ? preferred : null) ??
        res.defaultBranch ??
        res.branches[0] ??
        "";
      setBaseBranch(chosen);
    } catch (err) {
      setBranches([]);
      setBranchError((err as Error).message);
    } finally {
      setLoadingBranches(false);
    }
  }

  useEffect(() => {
    if (!useWorktree || !selectedProject) return;
    void fetchBranches(selectedProject.path, selectedProject.defaultBaseBranch || undefined);
  }, [useWorktree, selectedProjectId]);

  async function handleLaunch() {
    setSubmitting(true);
    setError(null);
    try {
      let finalPrompt = prompt.trim();
      if (!finalPrompt) {
        throw new Error("Prompt cannot be empty.");
      }

      if (useWorktree) {
        if (!effectiveCwd) {
          throw new Error("Enter or select a local git repository path for worktree mode.");
        }
        const wt = await callTool<{ worktreePath: string; branch: string; reused: boolean }>(
          app,
          "app_create_worktree",
          {
            cwd: effectiveCwd,
            branch: ticket.key,
            baseBranch: baseBranch || undefined,
          },
        );
        if (!finalPrompt.includes(wt.worktreePath)) {
          finalPrompt = `${finalPrompt}\nWork in git worktree: ${wt.worktreePath}`;
        }
        onToast(
          wt.reused
            ? `Reusing worktree at ${wt.worktreePath}`
            : `Created worktree on branch ${wt.branch}`,
          "success",
        );
      }

      if (mode === "new_chat") {
        if (caps.canSendMessage) {
          await sendMessageToConversation(app, finalPrompt, "new");
          onToast(`Started new conversation for ${ticket.key}`, "success");
        } else if (hasConversationService) {
          await callTool(app, "app_start_conversation", {
            title: `${ticket.key}: ${ticket.title}`,
            prompt: finalPrompt,
            tags: ["jira", ticket.key],
          });
          onToast(`Started new Antigravity conversation for ${ticket.key}`, "success");
        }
      } else if (mode === "current_chat" && caps.canSendMessage) {
        await sendMessageToConversation(app, finalPrompt, "current");
        onToast(`Sent ${ticket.key} to current conversation`, "success");
      } else if (mode === "attach" && caps.canUpdateContext) {
        await attachTicketToNextMessage(app, ticket);
        onToast(`Attached ${ticket.key} to your next message`, "success");
      } else {
        await copyToClipboard(finalPrompt);
        onToast(`Copied prompt for ${ticket.key}`, "success");
      }

      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={`Start · ${ticket.key}`}
      onClose={onClose}
      closeDisabled={submitting}
      footer={
        <>
          <button type="button" className="btn" disabled={submitting} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={submitting || !prompt.trim()}
            onClick={() => void handleLaunch()}
          >
            {submitting ? (
              <>
                <Loader2 size={13} className="spin" />
                Starting…
              </>
            ) : mode === "copy" ? (
              <>
                <Copy size={13} />
                Copy prompt
              </>
            ) : mode === "attach" ? (
              <>
                <Paperclip size={13} />
                Attach ticket
              </>
            ) : (
              <>
                <Play size={13} />
                {mode === "new_chat" ? "Start new conversation" : "Send to conversation"}
              </>
            )}
          </button>
        </>
      }
    >
      <div>
        <div style={{ fontWeight: 600 }}>{ticket.title}</div>
        <div className="field-hint">
          {ticket.status} · Branch: <code>{ticket.key}</code>
        </div>
      </div>

      {ticket.statusCategory !== "new" ? (
        <div className="banner warning">
          Note: {ticket.key} is currently “{ticket.status}” (not To Do). You can still launch or
          resume work below.
        </div>
      ) : null}

      <div className="field">
        <label className="field-label" htmlFor="start-prompt">
          Prompt
        </label>
        <textarea
          id="start-prompt"
          className="textarea"
          value={prompt}
          disabled={submitting}
          onChange={(e) => setPrompt(e.target.value)}
        />
      </div>

      <div className="field">
        <div className="field-label">Launch target</div>
        <div className="row-inline">
          {canLaunchNew ? (
            <button
              type="button"
              className={`chip-btn ${mode === "new_chat" ? "active" : ""}`}
              onClick={() => setMode("new_chat")}
            >
              <MessageSquarePlus size={13} />
              New conversation
            </button>
          ) : null}
          {caps.canSendMessage ? (
            <button
              type="button"
              className={`chip-btn ${mode === "current_chat" ? "active" : ""}`}
              onClick={() => setMode("current_chat")}
            >
              <Play size={13} />
              Current conversation
            </button>
          ) : null}
          {caps.canUpdateContext ? (
            <button
              type="button"
              className={`chip-btn ${mode === "attach" ? "active" : ""}`}
              onClick={() => setMode("attach")}
            >
              <Paperclip size={13} />
              Attach to next message
            </button>
          ) : null}
          <button
            type="button"
            className={`chip-btn ${mode === "copy" ? "active" : ""}`}
            onClick={() => setMode("copy")}
          >
            <Copy size={13} />
            Copy prompt
          </button>
        </div>
        {!caps.canSendMessage && !hasConversationService ? (
          <div className="field-hint">
            Tip: Open Jira in the side pane (<code>+</code> → Jira) inside a conversation to send or
            launch chats directly.
          </div>
        ) : null}
      </div>

      <div className="settings-card" style={{ padding: 12 }}>
        <label className="toggle-row">
          <input
            type="checkbox"
            checked={useWorktree}
            disabled={submitting}
            onChange={(e) => setUseWorktree(e.target.checked)}
          />
          <GitBranch size={14} />
          <span style={{ fontWeight: 500 }}>Create git worktree on branch {ticket.key}</span>
        </label>

        {useWorktree ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div className="field">
              <label className="field-label" htmlFor="wt-project">
                Git project
              </label>
              <CustomSelect
                id="wt-project"
                value={selectedProjectId}
                disabled={submitting}
                searchable={projects.length > 5}
                searchPlaceholder="Filter projects…"
                options={[
                  ...projects.map((p) => ({
                    value: p.id,
                    label: p.name,
                    sublabel: p.path,
                  })),
                  {
                    value: "__custom__",
                    label: "Custom local repository path…",
                  },
                ]}
                onChange={(nextValue) => setSelectedProjectId(nextValue)}
              />
            </div>

            {selectedProjectId === "__custom__" ? (
              <div className="field">
                <label className="field-label" htmlFor="wt-custom-path">
                  Local repository path
                </label>
                <div className="row-inline">
                  <input
                    id="wt-custom-path"
                    className="input"
                    style={{ flex: 1 }}
                    placeholder="K:\PersonalWorkspace\my-repo"
                    value={customPath}
                    disabled={submitting}
                    onChange={(e) => setCustomPath(e.target.value)}
                  />
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!customPath.trim() || loadingBranches}
                    onClick={() => void fetchBranches(customPath.trim())}
                  >
                    Fetch branches
                  </button>
                </div>
              </div>
            ) : null}

            <div className="field">
              <div className="row-between">
                <label className="field-label" htmlFor="wt-base-branch">
                  Base branch
                </label>
                {effectiveCwd ? (
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={loadingBranches}
                    onClick={() => void fetchBranches(effectiveCwd, baseBranch)}
                  >
                    <RefreshCw size={12} className={loadingBranches ? "spin" : ""} />
                    Fetch origin
                  </button>
                ) : null}
              </div>
              {loadingBranches ? (
                <div className="row-inline field-hint">
                  <Loader2 size={13} className="spin" />
                  <span>Fetching remote branches…</span>
                </div>
              ) : branches.length > 0 ? (
                <CustomSelect
                  id="wt-base-branch"
                  value={baseBranch}
                  disabled={submitting}
                  searchable={branches.length > 5}
                  searchPlaceholder="Filter branches…"
                  placeholder="Choose base branch"
                  options={branches.map((b) => ({ value: b, label: b }))}
                  onChange={(nextBranch) => setBaseBranch(nextBranch)}
                />
              ) : (
                <input
                  id="wt-base-branch"
                  className="input"
                  value={baseBranch}
                  placeholder="HEAD (or origin/main)"
                  disabled={submitting}
                  onChange={(e) => setBaseBranch(e.target.value)}
                />
              )}
              {branchError ? <div className="banner error">{branchError}</div> : null}
            </div>
          </div>
        ) : null}
      </div>

      {error ? <div className="banner error">{error}</div> : null}
    </Modal>
  );
}
