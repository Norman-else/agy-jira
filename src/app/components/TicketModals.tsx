import { useEffect, useState } from "react";
import type { App } from "@modelcontextprotocol/ext-apps";
import { Loader2, RefreshCw, Search, UserCheck, UserMinus } from "lucide-react";
import {
  formatSprintDate,
  parseSprintDate,
  parseStoryPoints,
  type AssignableUser,
  type Sprint,
  type SprintCompletionPlan,
  type StoryPointField,
  type TicketListItem,
  type Transition,
} from "../../shared/types";
import { callTool } from "../api";
import { Modal } from "./Modal";

function statusToneClass(category: string): string {
  if (category === "done") return "tone-done";
  if (category === "indeterminate") return "tone-indeterminate";
  return "tone-new";
}

export function StatusModal({
  app,
  item,
  onClose,
  onChanged,
  onToast,
}: {
  app: App;
  item: TicketListItem;
  onClose: () => void;
  onChanged: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [transitions, setTransitions] = useState<Transition[]>([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    callTool<{ transitions: Transition[] }>(app, "app_list_transitions", { key: item.key })
      .then((res) => {
        if (active) setTransitions(res.transitions);
      })
      .catch((err) => {
        if (active) setError((err as Error).message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [app, item.key]);

  async function applyTransition(t: Transition) {
    setSubmitting(true);
    setError(null);
    try {
      await callTool(app, "app_transition_ticket", { key: item.key, transitionId: t.id });
      onToast(`${item.key} moved to ${t.to}`, "success");
      onChanged();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={`Change status · ${item.key}`}
      onClose={onClose}
      closeDisabled={submitting}
      footer={
        <button type="button" className="btn" disabled={submitting} onClick={onClose}>
          Cancel
        </button>
      }
    >
      <div className="field-hint">
        Current status: <strong>{item.status || "Unknown"}</strong>
      </div>
      {loading ? (
        <div className="row-inline">
          <Loader2 size={14} className="spin" />
          <span>Loading transitions…</span>
        </div>
      ) : null}
      {error ? <div className="banner error">{error}</div> : null}
      {!loading && !error && transitions.length === 0 ? (
        <div className="field-hint">No workflow transitions are available for this ticket.</div>
      ) : null}
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {transitions.map((t) => (
          <button
            key={t.id}
            type="button"
            className="list-option"
            disabled={submitting}
            onClick={() => void applyTransition(t)}
          >
            <span className="row-inline">
              <span className={`status-pill ${statusToneClass(t.toCategory)}`}>
                <span className="status-dot" />
                {t.to}
              </span>
              {t.name !== t.to ? <span className="field-hint">({t.name})</span> : null}
            </span>
          </button>
        ))}
      </div>
    </Modal>
  );
}

export function AssignModal({
  app,
  item,
  onClose,
  onChanged,
  onToast,
}: {
  app: App;
  item: TicketListItem;
  onClose: () => void;
  onChanged: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [users, setUsers] = useState<AssignableUser[]>([]);
  const [me, setMe] = useState<string>("");

  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      setLoading(true);
      setError(null);
      callTool<{ users: AssignableUser[]; me: string }>(app, "app_search_assignees", {
        key: item.key,
        query,
      })
        .then((res) => {
          if (!active) return;
          setUsers(res.users);
          setMe(res.me);
        })
        .catch((err) => {
          if (active) setError((err as Error).message);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [app, item.key, query]);

  async function assign(accountId: string | null, label: string) {
    setSubmitting(true);
    setError(null);
    try {
      await callTool(app, "app_assign_ticket", { key: item.key, accountId });
      onToast(
        accountId ? `${item.key} assigned to ${label}` : `${item.key} unassigned`,
        "success",
      );
      onChanged();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      title={`Assignee · ${item.key}`}
      onClose={onClose}
      closeDisabled={submitting}
      footer={
        <button type="button" className="btn" disabled={submitting} onClick={onClose}>
          Cancel
        </button>
      }
    >
      <div className="search-bar">
        <Search size={14} />
        <input
          className="search-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search assignable users…"
          autoFocus
        />
      </div>
      <div className="row-inline">
        {me ? (
          <button
            type="button"
            className="btn btn-sm btn-accent-outline"
            disabled={submitting}
            onClick={() => void assign(me, "you")}
          >
            <UserCheck size={13} />
            Assign to me
          </button>
        ) : null}
        <button
          type="button"
          className="btn btn-sm"
          disabled={submitting}
          onClick={() => void assign(null, "Unassigned")}
        >
          <UserMinus size={13} />
          Unassign
        </button>
      </div>
      {error ? <div className="banner error">{error}</div> : null}
      {loading ? (
        <div className="row-inline">
          <Loader2 size={14} className="spin" />
          <span>Searching users…</span>
        </div>
      ) : (
        <div className="scroll-box">
          {users.length === 0 ? (
            <div className="scroll-item field-hint">No matching assignable users.</div>
          ) : (
            users.map((user) => (
              <button
                key={user.accountId}
                type="button"
                className="menu-item"
                disabled={submitting}
                onClick={() => void assign(user.accountId, user.displayName)}
              >
                <div>
                  <div style={{ fontWeight: 500 }}>{user.displayName}</div>
                  {user.email ? <div className="field-hint">{user.email}</div> : null}
                </div>
                {user.accountId === me ? <span className="count-pill">You</span> : null}
              </button>
            ))
          )}
        </div>
      )}
    </Modal>
  );
}

export function StoryPointsModal({
  app,
  item,
  onClose,
  onChanged,
  onToast,
}: {
  app: App;
  item: TicketListItem;
  onClose: () => void;
  onChanged: () => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<StoryPointField[]>([]);
  const [fieldId, setFieldId] = useState("");
  const [value, setValue] = useState("");

  async function loadFields() {
    setLoading(true);
    setError(null);
    try {
      const res = await callTool<{ fields: StoryPointField[] }>(app, "app_get_story_points", {
        key: item.key,
      });
      setFields(res.fields);
      if (res.fields.length === 1) {
        setFieldId(res.fields[0].id);
        setValue(res.fields[0].value?.toString() ?? "");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadFields();
  }, [app, item.key]);

  let validation = "";
  try {
    parseStoryPoints(value);
  } catch (err) {
    validation = (err as Error).message;
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await callTool(app, "app_set_story_points", {
        key: item.key,
        fieldId,
        value: parseStoryPoints(value),
      });
      onToast(`${item.key} Story Points updated`, "success");
      onChanged();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      title={`Story Points · ${item.key}`}
      onClose={onClose}
      closeDisabled={saving}
      footer={
        <>
          <button type="button" className="btn" disabled={saving} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={loading || !fieldId || Boolean(validation) || saving}
            onClick={() => void save()}
          >
            {saving ? "Saving…" : "Save"}
          </button>
        </>
      }
    >
      <div style={{ fontWeight: 500 }}>{item.title}</div>
      {loading ? (
        <div className="row-inline">
          <Loader2 size={14} className="spin" />
          <span>Loading estimate fields…</span>
        </div>
      ) : error && fields.length === 0 ? (
        <div className="banner error">
          <span>{error}</span>
          <button type="button" className="btn btn-sm" onClick={() => void loadFields()}>
            Retry
          </button>
        </div>
      ) : fields.length === 0 ? (
        <div className="field-hint">
          Story Points is not editable for this ticket. Check its field configuration and your Jira
          permissions.
        </div>
      ) : (
        <>
          {fields.length > 1 ? (
            <div className="field">
              <div className="field-label">Choose the estimate field to edit</div>
              {fields.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`list-option ${f.id === fieldId ? "selected" : ""}`}
                  disabled={saving}
                  onClick={() => {
                    setFieldId(f.id);
                    setValue(f.value?.toString() ?? "");
                  }}
                >
                  <span>{f.name}</span>
                  <span className="field-hint">{f.value ?? "Not estimated"}</span>
                </button>
              ))}
            </div>
          ) : null}
          <div className="field">
            <label className="field-label" htmlFor="sp-input">
              Story Points
            </label>
            <input
              id="sp-input"
              className="input"
              inputMode="decimal"
              value={value}
              disabled={!fieldId || saving}
              placeholder="Not estimated"
              onChange={(e) => setValue(e.target.value)}
            />
            <div className="field-hint">
              Leave blank to clear the estimate. Zero is a valid estimate.
            </div>
          </div>
          {validation ? <div className="banner error">{validation}</div> : null}
        </>
      )}
      {error && fields.length > 0 ? <div className="banner error">{error}</div> : null}
    </Modal>
  );
}

export function SprintActionModal({
  app,
  sprint,
  onClose,
  onChanged,
  onToast,
}: {
  app: App;
  sprint: Sprint;
  onClose: () => void;
  onChanged: (completed: boolean) => void;
  onToast: (message: string, variant?: "success" | "error") => void;
}) {
  const starting = sprint.state === "future";
  const [startDate, setStartDate] = useState(() =>
    formatSprintDate(sprint.startDate ? new Date(sprint.startDate) : new Date()),
  );
  const [endDate, setEndDate] = useState(() => {
    if (sprint.endDate) return formatSprintDate(new Date(sprint.endDate));
    const end = sprint.startDate ? new Date(sprint.startDate) : new Date();
    end.setDate(end.getDate() + 14);
    return formatSprintDate(end);
  });
  const [previewLoading, setPreviewLoading] = useState(!starting);
  const [plan, setPlan] = useState<SprintCompletionPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function loadPreview() {
    if (starting) return;
    setPreviewLoading(true);
    setError(null);
    try {
      const nextPlan = await callTool<SprintCompletionPlan>(app, "app_preview_complete_sprint", {
        sprintId: sprint.id,
      });
      setPlan(nextPlan);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setPreviewLoading(false);
    }
  }

  useEffect(() => {
    void loadPreview();
  }, [app, sprint.id, starting]);

  let validation = "";
  if (starting) {
    try {
      if (Date.parse(parseSprintDate(endDate)) <= Date.parse(parseSprintDate(startDate))) {
        validation = "End date must be after start date.";
      }
    } catch (err) {
      validation = (err as Error).message;
    }
  }

  async function submit() {
    setSubmitting(true);
    setError(null);
    try {
      if (starting) {
        await callTool(app, "app_start_sprint", {
          sprintId: sprint.id,
          startDate: parseSprintDate(startDate),
          endDate: parseSprintDate(endDate),
        });
        onToast(`${sprint.name} started`, "success");
        onChanged(false);
      } else if (plan) {
        await callTool(app, "app_complete_sprint", {
          sprintId: sprint.id,
          confirmation: plan.confirmation,
        });
        onToast(`${sprint.name} completed`, "success");
        onChanged(true);
      }
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  const title = starting ? "Start sprint" : "Complete sprint";
  const primaryLabel = submitting
    ? starting
      ? "Starting…"
      : "Completing…"
    : starting
      ? "Start sprint"
      : plan?.recovering
        ? "Retry confirmed move"
        : "Confirm completion";

  return (
    <Modal
      title={title}
      onClose={onClose}
      closeDisabled={submitting}
      footer={
        <>
          {!starting ? (
            <button
              type="button"
              className="btn"
              disabled={previewLoading || submitting}
              onClick={() => void loadPreview()}
            >
              <RefreshCw size={13} className={previewLoading ? "spin" : ""} />
              Refresh preview
            </button>
          ) : null}
          <div className="spacer" />
          <button type="button" className="btn" disabled={submitting} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={
              Boolean(validation) ||
              submitting ||
              (!starting && (!plan || previewLoading || Boolean(plan.blockedReason) || plan.finished))
            }
            onClick={() => void submit()}
          >
            {primaryLabel}
          </button>
        </>
      }
    >
      <div>
        <div style={{ fontSize: 15, fontWeight: 600 }}>{sprint.name}</div>
        {sprint.boardName ? <div className="field-hint">{sprint.boardName}</div> : null}
      </div>

      {starting ? (
        <>
          <div className="field-hint">
            Dates use your local timezone: {Intl.DateTimeFormat().resolvedOptions().timeZone}
          </div>
          <div className="grid-2">
            <div className="field">
              <label className="field-label" htmlFor="sprint-start-date">
                Start date (YYYY-MM-DD HH:mm)
              </label>
              <input
                id="sprint-start-date"
                className="input"
                value={startDate}
                disabled={submitting}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div className="field">
              <label className="field-label" htmlFor="sprint-end-date">
                End date (YYYY-MM-DD HH:mm)
              </label>
              <input
                id="sprint-end-date"
                className="input"
                value={endDate}
                disabled={submitting}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          {validation ? <div className="banner error">{validation}</div> : null}
        </>
      ) : previewLoading ? (
        <div className="row-inline">
          <Loader2 size={14} className="spin" />
          <span>Inspecting sprint issues…</span>
        </div>
      ) : plan ? (
        <>
          <div style={{ fontWeight: 500 }}>
            {plan.doneCount} Done · {plan.incomplete.length} unfinished · {plan.totalCount} total
          </div>
          {plan.finished ? (
            <div className="banner success">
              This sprint and its confirmed issue moves are already complete.
            </div>
          ) : (
            <>
              {plan.recovering ? (
                <div className="banner warning">
                  This sprint is already closed. Retry to finish the previously confirmed issue
                  moves.
                </div>
              ) : null}
              {plan.incomplete.length > 0 ? (
                <>
                  <div className="settings-card" style={{ padding: 10 }}>
                    <div className="field-hint">Move unfinished work to</div>
                    <div style={{ fontWeight: 600 }}>{plan.destination?.name ?? "Backlog"}</div>
                    <div className="field-hint">
                      {plan.destination
                        ? `Next upcoming sprint on ${plan.boardName}, in board order.`
                        : `No upcoming sprint exists on ${plan.boardName}.`}
                    </div>
                  </div>
                  <div className="scroll-box">
                    {plan.incomplete.map((issue) => (
                      <div key={issue.id} className="scroll-item">
                        <div>
                          <strong>{issue.key}</strong> · {issue.title}
                        </div>
                        <div className="field-hint">
                          {issue.status}
                          {issue.parentKey ? ` · Moves with parent ${issue.parentKey}` : ""}
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="field-hint">
                    Confirm to complete this sprint and move the listed unfinished work. Issue
                    statuses stay as they are.
                  </div>
                </>
              ) : (
                <div className="banner success">
                  All visible sprint issues are Done. Confirm to complete this sprint.
                </div>
              )}
              {plan.blockedReason ? (
                <div className="banner error">{plan.blockedReason}</div>
              ) : null}
            </>
          )}
        </>
      ) : null}

      {error ? <div className="banner error">{error}</div> : null}
    </Modal>
  );
}
