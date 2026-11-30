import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { App as McpApp } from "@modelcontextprotocol/ext-apps";
import { useApp, useHostStyles } from "@modelcontextprotocol/ext-apps/react";
import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  ExternalLink,
  Loader2,
  Paperclip,
  Play,
  RefreshCw,
  Search,
  Settings,
  User,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import {
  defaultSprints,
  type PublicSettings,
  type Sprint,
  type TicketDetails,
  type TicketListItem,
} from "../shared/types";
import {
  attachTicketToNextMessage,
  callTool,
  copyToClipboard,
  openExternal,
  readCapabilities,
} from "./api";
import { MarkdownView } from "./components/MarkdownView";
import { SettingsView } from "./components/SettingsView";
import { StartModal } from "./components/StartModal";
import {
  AssignModal,
  SprintActionModal,
  StatusModal,
  StoryPointsModal,
} from "./components/TicketModals";

const ALL_ACTIVE = "active";

interface InitialViewPayload {
  tab?: "board" | "settings";
  query?: string;
  sprintId?: number | null;
  ticketKey?: string | null;
}

interface OpenJiraResult {
  settings?: PublicSettings;
  initialView?: InitialViewPayload;
  hasConversationService?: boolean;
}

interface ToastItem {
  id: number;
  message: string;
  variant: "info" | "success" | "error";
}

function sprintLabel(sp: Sprint): string {
  if (sp.state === "active") return `${sp.name} · active`;
  if (sp.state === "future") return `${sp.name} · upcoming`;
  return sp.name;
}

function statusToneClass(category: string): string {
  if (category === "done") return "tone-done";
  if (category === "indeterminate") return "tone-indeterminate";
  return "tone-new";
}

function formatDate(value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function TicketDetailsPanel({
  app,
  item,
  refreshVersion,
  canAttach,
  onAttach,
  onToast,
}: {
  app: McpApp;
  item: TicketListItem;
  refreshVersion: number;
  canAttach: boolean;
  onAttach: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ticket, setTicket] = useState<TicketDetails | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await callTool<TicketDetails>(app, "app_get_ticket_details", { key: item.key });
      setTicket(data);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [app, item.key]);

  useEffect(() => {
    void load();
  }, [load, refreshVersion]);

  return (
    <div className="ticket-details">
      <div className="details-header">
        <div style={{ fontWeight: 600 }}>Ticket details</div>
        <div className="row-inline">
          {canAttach ? (
            <button type="button" className="btn btn-sm" onClick={onAttach}>
              <Paperclip size={12} />
              Attach to chat
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              void copyToClipboard(item.url).then(() => onToast(`Copied ${item.key} link`, "success"));
            }}
          >
            <Copy size={12} />
            Copy link
          </button>
          <button
            type="button"
            className="btn btn-sm btn-accent-outline"
            onClick={() => void openExternal(app, item.url)}
          >
            Open in Jira
            <ExternalLink size={12} />
          </button>
        </div>
      </div>

      {loading && !ticket ? (
        <div className="row-inline field-hint">
          <Loader2 size={14} className="spin" />
          <span>Loading ticket details…</span>
        </div>
      ) : error ? (
        <div className="banner error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void load()}>
            Retry
          </button>
        </div>
      ) : ticket ? (
        <>
          <div>
            <div className="details-label">Description</div>
            <MarkdownView
              markdown={ticket.description}
              onOpenLink={(url) => void openExternal(app, url)}
            />
          </div>
          <div className="meta-grid">
            <div className="meta-item">
              <span className="details-label">Type</span>
              <span className="meta-value">{ticket.type || "—"}</span>
            </div>
            <div className="meta-item">
              <span className="details-label">Priority</span>
              <span className="meta-value">{ticket.priority || "—"}</span>
            </div>
            <div className="meta-item">
              <span className="details-label">Reporter</span>
              <span className="meta-value">{ticket.reporter ?? "Unassigned"}</span>
            </div>
            <div className="meta-item">
              <span className="details-label">Assignee</span>
              <span className="meta-value">{ticket.assignee ?? "Unassigned"}</span>
            </div>
            <div className="meta-item">
              <span className="details-label">Created</span>
              <span className="meta-value">{formatDate(ticket.created)}</span>
            </div>
            <div className="meta-item">
              <span className="details-label">Updated</span>
              <span className="meta-value">{formatDate(ticket.updated)}</span>
            </div>
          </div>
          {ticket.labels.length > 0 ? (
            <div>
              <div className="details-label">Labels</div>
              <div className="tag-row">
                {ticket.labels.map((label) => (
                  <span key={label} className="tag-chip">
                    {label}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
          {ticket.components.length > 0 ? (
            <div>
              <div className="details-label">Components</div>
              <div className="tag-row">
                {ticket.components.map((comp) => (
                  <span key={comp} className="tag-chip">
                    {comp}
                  </span>
                ))}
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export function JiraApp() {
  const [tab, setTab] = useState<"board" | "settings">("board");
  const [settings, setSettings] = useState<PublicSettings | null>(null);

  const [input, setInput] = useState("");
  const [query, setQuery] = useState("");
  const [sprint, setSprint] = useState<string>(ALL_ACTIVE);
  const [mine, setMine] = useState(true);
  const [showDone, setShowDone] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [detailsRefreshVersion, setDetailsRefreshVersion] = useState(0);

  const [sprints, setSprints] = useState<Sprint[]>([]);
  const [sprintsLoading, setSprintsLoading] = useState(false);
  const [sprintsError, setSprintsError] = useState<string | null>(null);

  const [tickets, setTickets] = useState<TicketListItem[]>([]);
  const [ticketsLoading, setTicketsLoading] = useState(false);
  const [ticketsError, setTicketsError] = useState<string | null>(null);

  const [startingTicket, setStartingTicket] = useState<TicketListItem | null>(null);
  const [statusTicket, setStatusTicket] = useState<TicketListItem | null>(null);
  const [assignTicket, setAssignTicket] = useState<TicketListItem | null>(null);
  const [storyPointsTicket, setStoryPointsTicket] = useState<TicketListItem | null>(null);
  const [managingSprint, setManagingSprint] = useState<Sprint | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);
  const initializedFromResult = useRef(false);

  const addToast = useCallback((message: string, variant: "info" | "success" | "error" = "info") => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev, { id, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const applyInitialPayload = useCallback((payload: OpenJiraResult) => {
    if (payload.settings) {
      setSettings(payload.settings);
    }
    if (payload.initialView) {
      if (payload.initialView.tab) setTab(payload.initialView.tab);
      if (payload.initialView.query !== undefined) {
        setInput(payload.initialView.query);
        setQuery(payload.initialView.query);
      }
      if (payload.initialView.sprintId) {
        setSprint(String(payload.initialView.sprintId));
      }
      if (payload.initialView.ticketKey) {
        const key = payload.initialView.ticketKey.trim().toUpperCase();
        setInput(key);
        setQuery(key);
        setExpandedKey(key);
      }
    }
  }, []);

  const { app, isConnected, error: connectError } = useApp({
    appInfo: { name: "agy-jira", version: "0.1.0" },
    capabilities: {},
    onAppCreated: (createdApp) => {
      createdApp.ontoolresult = (result) => {
        const structured = result.structuredContent as OpenJiraResult | undefined;
        if (structured) {
          initializedFromResult.current = true;
          applyInitialPayload(structured);
        }
      };
    },
  });

  useHostStyles(app, app?.getHostContext());

  // Fallback load if opened without an ontoolresult payload.
  useEffect(() => {
    if (!app || !isConnected) return;
    const timer = setTimeout(() => {
      if (initializedFromResult.current) return;
      void callTool<OpenJiraResult>(app, "app_get_settings")
        .then((res) => {
          applyInitialPayload({
            ...res,
            initialView: { tab: res.settings?.configured ? "board" : "settings" },
          });
        })
        .catch((err) => addToast((err as Error).message, "error"));
    }, 150);
    return () => clearTimeout(timer);
  }, [app, isConnected, applyInitialPayload, addToast]);

  const loadSprints = useCallback(async () => {
    if (!app || !settings?.configured) return;
    setSprintsLoading(true);
    setSprintsError(null);
    try {
      const res = await callTool<{ sprints: Sprint[] }>(app, "app_list_sprints");
      setSprints(res.sprints);
    } catch (err) {
      setSprintsError((err as Error).message);
    } finally {
      setSprintsLoading(false);
    }
  }, [app, settings?.configured]);

  const sprintId = sprint === ALL_ACTIVE ? null : Number(sprint);

  const loadTickets = useCallback(async () => {
    if (!app || !settings?.configured) return;
    setTicketsLoading(true);
    setTicketsError(null);
    try {
      const res = await callTool<{ items: TicketListItem[] }>(app, "app_list_tickets", {
        query,
        sprintId,
        mine,
        showDone,
      });
      setTickets(res.items);
    } catch (err) {
      setTicketsError((err as Error).message);
    } finally {
      setTicketsLoading(false);
    }
  }, [app, settings?.configured, query, sprintId, mine, showDone]);

  useEffect(() => {
    if (tab === "board" && settings?.configured) {
      void loadSprints();
    }
  }, [tab, settings?.configured, settings?.boardIds, loadSprints]);

  useEffect(() => {
    if (tab === "board" && settings?.configured) {
      void loadTickets();
    }
  }, [tab, settings?.configured, settings?.boardIds, loadTickets]);

  const refreshAll = useCallback(() => {
    void loadSprints();
    void loadTickets();
    setDetailsRefreshVersion((v) => v + 1);
  }, [loadSprints, loadTickets]);

  const groupedTickets = useMemo(() => {
    const groups = new Map<string, TicketListItem[]>();
    for (const item of tickets) {
      const name = item.sprint?.name ?? "No sprint";
      groups.set(name, [...(groups.get(name) ?? []), item]);
    }
    return [...groups.entries()];
  }, [tickets]);

  const active = useMemo(() => defaultSprints(sprints), [sprints]);
  const noneActive = active.length > 0 && active[0].state !== "active";
  const soleActive = active.length === 1 ? active[0] : undefined;
  const currentSprint =
    sprints.find((sp) => String(sp.id) === sprint) ??
    (sprint === ALL_ACTIVE ? soleActive : undefined);

  const sprintsByBoard = useMemo(() => {
    const map = new Map<string, Sprint[]>();
    for (const sp of sprints) {
      const board = sp.boardName ?? "Board";
      map.set(board, [...(map.get(board) ?? []), sp]);
    }
    return [...map.entries()];
  }, [sprints]);

  const caps = readCapabilities(app);
  const refreshing = ticketsLoading || sprintsLoading;

  async function handleAttach(item: TicketListItem) {
    if (!app) return;
    try {
      await attachTicketToNextMessage(app, item);
      addToast(`Attached ${item.key} to your next message`, "success");
    } catch (err) {
      addToast((err as Error).message, "error");
    }
  }

  if (connectError) {
    return (
      <div className="app-shell">
        <div className="banner error">Failed to connect to Antigravity host: {connectError.message}</div>
      </div>
    );
  }

  if (!isConnected || !app) {
    return (
      <div className="app-shell">
        <div className="empty-state">
          <Loader2 size={20} className="spin" />
          <span>Connecting to Jira workspace…</span>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      {/* Header bar */}
      <div className="header-bar">
        <div className="brand">
          <span className="brand-mark">J</span>
          <span className="brand-title">Jira</span>
        </div>

        {tab === "board" && settings?.configured ? (
          <>
            <div className="dropdown-wrap">
              <button
                type="button"
                className="btn sprint-trigger"
                onClick={() => setMenuOpen((o) => !o)}
              >
                <Zap size={13} />
                <span>
                  {currentSprint
                    ? sprintLabel(currentSprint)
                    : noneActive
                      ? "Next upcoming sprints"
                      : "All active sprints"}
                </span>
                {menuOpen ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
              </button>

              {menuOpen ? (
                <>
                  <div className="dropdown-backdrop" onClick={() => setMenuOpen(false)} />
                  <div className="dropdown-menu">
                    {!soleActive ? (
                      <button
                        type="button"
                        className={`menu-item ${sprint === ALL_ACTIVE ? "selected" : ""}`}
                        onClick={() => {
                          setSprint(ALL_ACTIVE);
                          setMenuOpen(false);
                        }}
                      >
                        <span>
                          {noneActive ? "Next upcoming sprints" : "All active sprints"}
                          {active.length ? ` (${active.length})` : ""}
                        </span>
                      </button>
                    ) : null}

                    {sprintsLoading && sprints.length === 0 ? (
                      <div className="row-inline field-hint" style={{ padding: 8 }}>
                        <Loader2 size={13} className="spin" />
                        <span>Loading sprints…</span>
                      </div>
                    ) : null}
                    {sprintsError ? (
                      <div className="banner error" style={{ margin: 4 }}>
                        {sprintsError}
                      </div>
                    ) : null}
                    {!sprintsLoading && sprints.length === 0 ? (
                      <div className="field-hint" style={{ padding: 8 }}>
                        Select Scrum boards in Settings to list their sprints.
                      </div>
                    ) : null}

                    {sprintsByBoard.map(([boardName, boardSprints]) => (
                      <div key={boardName}>
                        <div className="menu-group-label">{boardName}</div>
                        {boardSprints.map((sp) => (
                          <button
                            key={sp.id}
                            type="button"
                            className={`menu-item ${sp === currentSprint ? "selected" : ""}`}
                            onClick={() => {
                              setSprint(sp === soleActive ? ALL_ACTIVE : String(sp.id));
                              setMenuOpen(false);
                            }}
                          >
                            <span>{sprintLabel(sp)}</span>
                          </button>
                        ))}
                      </div>
                    ))}
                  </div>
                </>
              ) : null}
            </div>

            {currentSprint &&
            (currentSprint.state === "future" || currentSprint.state === "active") ? (
              <button
                type="button"
                className="btn btn-accent-outline"
                onClick={() => {
                  setMenuOpen(false);
                  setManagingSprint(currentSprint);
                }}
              >
                {currentSprint.state === "future" ? (
                  <Play size={12} />
                ) : (
                  <CheckCircle2 size={12} />
                )}
                {currentSprint.state === "future" ? "Start sprint" : "Complete sprint"}
              </button>
            ) : null}

            <div className="spacer" />

            <button
              type="button"
              className={`chip-btn ${showDone ? "active" : ""}`}
              aria-pressed={showDone}
              onClick={() => setShowDone((v) => !v)}
            >
              <CheckCircle2 size={12} />
              Show done
            </button>
            <button
              type="button"
              className={`chip-btn ${mine ? "active" : ""}`}
              aria-pressed={mine}
              onClick={() => setMine((v) => !v)}
            >
              <User size={12} />
              Only mine
            </button>
            <button
              type="button"
              className="icon-btn"
              title="Refresh"
              disabled={refreshing}
              onClick={refreshAll}
            >
              <RefreshCw size={15} className={refreshing ? "spin" : ""} />
            </button>
          </>
        ) : (
          <div className="spacer" />
        )}

        <button
          type="button"
          className={`icon-btn ${tab === "settings" ? "active" : ""}`}
          title="Settings"
          onClick={() => setTab((current) => (current === "settings" ? "board" : "settings"))}
        >
          <Settings size={15} />
        </button>
      </div>

      {/* Main Content */}
      {tab === "settings" ? (
        settings ? (
          <SettingsView
            app={app}
            settings={settings}
            onSettingsUpdated={(next) => setSettings(next)}
            onDone={() => setTab("board")}
            onToast={(msg, variant) => addToast(msg, variant)}
          />
        ) : (
          <div className="empty-state">
            <Loader2 size={18} className="spin" />
            <span>Loading settings…</span>
          </div>
        )
      ) : !settings ? (
        <div className="empty-state">
          <Loader2 size={18} className="spin" />
          <span>Loading workspace…</span>
        </div>
      ) : !settings.configured ? (
        <div className="empty-state">
          <div style={{ fontSize: 15, fontWeight: 600, color: "var(--text-0)" }}>
            Connect your Jira Cloud workspace
          </div>
          <div>Enter your Jira URL, email, and API token to view sprints and launch tickets.</div>
          <button type="button" className="btn btn-primary" onClick={() => setTab("settings")}>
            <Settings size={14} />
            Open Settings
          </button>
        </div>
      ) : (
        <>
          {/* Search bar */}
          <form
            className="search-bar"
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(input.trim());
            }}
          >
            <Search size={14} />
            <input
              className="search-input"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Search by key (ABC-123), number (6404), or text — press Enter"
            />
            {input || query ? (
              <button
                type="button"
                className="icon-btn"
                aria-label="Clear search"
                onClick={() => {
                  setInput("");
                  setQuery("");
                }}
              >
                <X size={14} />
              </button>
            ) : null}
          </form>

          {ticketsError ? <div className="banner error">{ticketsError}</div> : null}

          {ticketsLoading && tickets.length === 0 ? (
            <div className="empty-state">
              <Loader2 size={18} className="spin" />
              <span>Loading tickets…</span>
            </div>
          ) : groupedTickets.length === 0 ? (
            <div className="empty-state">
              <span>No tickets found.</span>
            </div>
          ) : (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 14,
                opacity: ticketsLoading ? 0.65 : 1,
                transition: "opacity 0.15s ease",
              }}
            >
              {groupedTickets.map(([groupName, groupItems]) => (
                <section key={groupName} className="sprint-section">
                  <div className="sprint-section-header">
                    <span className="sprint-accent-bar" />
                    <span className="sprint-section-title">{groupName}</span>
                    <span className="count-pill">{groupItems.length}</span>
                  </div>
                  {groupItems.map((item) => {
                    const expanded = expandedKey === item.key;
                    const startable = item.statusCategory === "new";
                    return (
                      <div key={item.id} className={`ticket-card ${expanded ? "expanded" : ""}`}>
                        <div className="ticket-row">
                          <button
                            type="button"
                            className="ticket-main-btn"
                            aria-expanded={expanded}
                            onClick={() =>
                              setExpandedKey((cur) => (cur === item.key ? null : item.key))
                            }
                          >
                            <span className="ticket-chevron">
                              {expanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                            </span>
                            <span className="ticket-key">{item.key}</span>
                            <span className="ticket-title">{item.title}</span>
                          </button>

                          <div className="ticket-actions">
                            <button
                              type="button"
                              className="sp-pill"
                              title="Edit Story Points"
                              onClick={() => setStoryPointsTicket(item)}
                            >
                              <span style={{ color: "var(--text-2)" }}>SP</span>
                              <strong>{item.storyPoints ?? "—"}</strong>
                            </button>

                            {item.status ? (
                              <button
                                type="button"
                                className={`status-pill ${statusToneClass(item.statusCategory)}`}
                                title="Change status"
                                onClick={() => setStatusTicket(item)}
                              >
                                <span className="status-dot" />
                                <span>{item.status}</span>
                                <ChevronDown size={11} />
                              </button>
                            ) : null}

                            <button
                              type="button"
                              className="assignee-btn"
                              title={`Assignee: ${item.assignee ?? "Unassigned"}`}
                              onClick={() => setAssignTicket(item)}
                            >
                              <UserRound size={12} />
                              <span>{item.assignee ?? "Unassigned"}</span>
                            </button>

                            {caps.canUpdateContext ? (
                              <button
                                type="button"
                                className="icon-btn"
                                title="Attach ticket to next message"
                                onClick={() => void handleAttach(item)}
                              >
                                <Paperclip size={13} />
                              </button>
                            ) : null}

                            <span className="start-btn-wrap">
                              <button
                                type="button"
                                className={`btn btn-sm ${startable ? "btn-accent-outline" : "btn-start-disabled"}`}
                                aria-disabled={!startable}
                                onClick={() => {
                                  if (startable) {
                                    setStartingTicket(item);
                                  } else {
                                    addToast(
                                      `Only To Do tickets can be started. ${item.key} is “${item.status}”.`,
                                      "info",
                                    );
                                  }
                                }}
                              >
                                <Play size={11} />
                                Start
                              </button>
                              {!startable ? (
                                <span className="start-tooltip" role="tooltip">
                                  Only To Do tickets can be started. {item.key} is “{item.status}”.
                                </span>
                              ) : null}
                            </span>
                          </div>
                        </div>

                        {expanded ? (
                          <TicketDetailsPanel
                            app={app}
                            item={item}
                            refreshVersion={detailsRefreshVersion}
                            canAttach={caps.canUpdateContext}
                            onAttach={() => void handleAttach(item)}
                            onToast={(msg, variant) => addToast(msg, variant)}
                          />
                        ) : null}
                      </div>
                    );
                  })}
                </section>
              ))}
            </div>
          )}
        </>
      )}

      {/* Modals */}
      {statusTicket ? (
        <StatusModal
          app={app}
          item={statusTicket}
          onClose={() => setStatusTicket(null)}
          onChanged={refreshAll}
          onToast={(msg, variant) => addToast(msg, variant)}
        />
      ) : null}

      {assignTicket ? (
        <AssignModal
          app={app}
          item={assignTicket}
          onClose={() => setAssignTicket(null)}
          onChanged={refreshAll}
          onToast={(msg, variant) => addToast(msg, variant)}
        />
      ) : null}

      {storyPointsTicket ? (
        <StoryPointsModal
          app={app}
          item={storyPointsTicket}
          onClose={() => setStoryPointsTicket(null)}
          onChanged={refreshAll}
          onToast={(msg, variant) => addToast(msg, variant)}
        />
      ) : null}

      {managingSprint ? (
        <SprintActionModal
          app={app}
          sprint={managingSprint}
          onClose={() => setManagingSprint(null)}
          onChanged={(completed) => {
            if (completed) setSprint(ALL_ACTIVE);
            refreshAll();
          }}
          onToast={(msg, variant) => addToast(msg, variant)}
        />
      ) : null}

      {startingTicket && settings ? (
        <StartModal
          app={app}
          ticket={startingTicket}
          settings={settings}
          onSettingsUpdated={(next) => setSettings(next)}
          onClose={() => setStartingTicket(null)}
          onToast={(msg, variant) => addToast(msg, variant)}
        />
      ) : null}

      {/* Toasts */}
      {toasts.length > 0 ? (
        <div className="toast-stack" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className={`toast ${toast.variant}`}>
              {toast.message}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
