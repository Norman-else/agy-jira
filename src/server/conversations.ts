/**
 * Optional integration with Antigravity's local ConversationService.
 * When the MCP server inherits ANTIGRAVITY_LS_ADDRESS and ANTIGRAVITY_CSRF_TOKEN,
 * users in the global sidebar view can launch new conversations directly.
 */
export function hasConversationService(): boolean {
  return Boolean(process.env.ANTIGRAVITY_LS_ADDRESS && process.env.ANTIGRAVITY_CSRF_TOKEN);
}

export async function createAntigravityConversation(input: {
  title?: string;
  prompt: string;
  model?: string;
  tags?: string[];
  projectId?: string;
}): Promise<{ conversationId: string }> {
  const address = process.env.ANTIGRAVITY_LS_ADDRESS;
  const csrfToken = process.env.ANTIGRAVITY_CSRF_TOKEN;
  if (!address || !csrfToken) {
    throw new Error(
      "Local Antigravity ConversationService is not exposed in this MCP environment. Open Jira in the side pane (+) to launch directly, or copy the prompt.",
    );
  }

  const payload: Record<string, unknown> = {
    prompt: [{ text: input.prompt }],
    tags: input.tags ?? ["jira"],
  };
  if (input.title) payload.title = input.title;
  if (input.model) payload.model = input.model;
  const projectId = input.projectId || process.env.ANTIGRAVITY_PROJECT_ID;
  if (projectId) payload.projectId = projectId;

  const response = await fetch(
    `http://${address}/product.v1.ConversationService/CreateConversation`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Connect-Protocol-Version": "1",
        "x-antigravity-csrf-token": csrfToken,
      },
      body: JSON.stringify(payload),
    },
  );

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`ConversationService failed (${response.status}): ${text || response.statusText}`);
  }

  const data = (await response.json()) as { conversation?: { id?: string } };
  const conversationId = data.conversation?.id;
  if (!conversationId) {
    throw new Error("ConversationService did not return a conversation ID.");
  }
  return { conversationId };
}
