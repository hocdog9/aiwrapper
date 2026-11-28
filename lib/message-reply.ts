export type MessageReply = { index: number; role: "user" | "assistant"; text: string };
export function withReplyContext(question: string, reply?: MessageReply | null): string {
  if (!reply) return question;
  return `${question}\n\nReply context (selected earlier message):\n${JSON.stringify({ role: reply.role, text: reply.text })}`;
}
