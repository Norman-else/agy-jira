import type { App } from "@modelcontextprotocol/ext-apps";
import type { TicketListItem } from "../shared/types";

export async function callTool<T>(
  app: App,
  name: string,
  args: Record<string, unknown> = {},
): Promise<T> {
  const result = await app.callServerTool({ name, arguments: args });
  const structured = result.structuredContent as Record<string, unknown> | undefined;
  if (result.isError) {
    const errMsg =
      (typeof structured?.error === "string" && structured.error) ||
      result.content
        ?.map((block) => (block.type === "text" ? block.text : ""))
        .filter(Boolean)
        .join("\n") ||
      `Tool ${name} failed`;
    throw new Error(errMsg);
  }
  if (structured !== undefined) {
    return structured as T;
  }
  const text = result.content
    ?.map((block) => (block.type === "text" ? block.text : ""))
    .join("");
  if (text) {
    try {
      return JSON.parse(text) as T;
    } catch {
      return text as unknown as T;
    }
  }
  return {} as T;
}

export interface HostCapabilitiesSummary {
  canSendMessage: boolean;
  canUpdateContext: boolean;
  canOpenLinks: boolean;
}

export function readCapabilities(app: App | null): HostCapabilitiesSummary {
  const caps = app?.getHostCapabilities() as Record<string, unknown> | undefined;
  return {
    canSendMessage: Boolean(caps?.message),
    canUpdateContext: Boolean(caps?.updateModelContext),
    canOpenLinks: Boolean(caps?.openLinks),
  };
}

export async function openExternal(app: App | null, url: string): Promise<void> {
  if (!url) return;
  if (app && readCapabilities(app).canOpenLinks) {
    await app.openLink({ url });
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export async function sendMessageToConversation(
  app: App,
  prompt: string,
  target: "current" | "new",
): Promise<{ conversationId?: string }> {
  const params: Record<string, unknown> = {
    role: "user",
    content: [{ type: "text", text: prompt }],
  };
  if (target === "new") {
    params._meta = {
      "com.google.antigravity/message": { target: "new" },
    };
  }
  const response = (await app.sendMessage(params as Parameters<App["sendMessage"]>[0])) as
    | { _meta?: Record<string, Record<string, unknown>> }
    | undefined;
  const agyMeta = response?._meta?.["com.google.antigravity/message"];
  const conversationId =
    typeof agyMeta?.conversationId === "string" ? agyMeta.conversationId : undefined;
  return { conversationId };
}

export async function attachTicketToNextMessage(app: App, ticket: TicketListItem): Promise<void> {
  const summary = [
    `Jira Ticket: ${ticket.key} — ${ticket.title}`,
    `URL: ${ticket.url}`,
    ticket.status ? `Status: ${ticket.status}` : null,
    ticket.assignee ? `Assignee: ${ticket.assignee}` : null,
    ticket.storyPoints !== null ? `Story Points: ${ticket.storyPoints}` : null,
    `Suggested branch name: ${ticket.key}`,
  ]
    .filter(Boolean)
    .join("\n");

  await app.updateModelContext({
    content: [{ type: "text", text: summary }],
  });
}

export async function copyToClipboard(text: string): Promise<void> {
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const area = document.createElement("textarea");
  area.value = text;
  area.style.position = "fixed";
  area.style.opacity = "0";
  document.body.appendChild(area);
  area.select();
  document.execCommand("copy");
  document.body.removeChild(area);
}
