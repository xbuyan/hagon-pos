import { api } from "./client";

export interface AssistantHistoryEntry {
  role: "user" | "assistant";
  content: string;
}

export async function askAssistant(
  question: string,
  history: AssistantHistoryEntry[]
): Promise<string> {
  const response = await api.post<{ answer: string }>("/assistant/chat", {
    question,
    history: history.slice(-6),
  }, { timeout: 30_000 });
  return response.data.answer;
}
