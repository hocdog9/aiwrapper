import { prepareChatMessages } from "./chat-attachments";
import { attachmentPrompt, hasFileAttachments, UPLOADS_REQUIRE_PREMIUM, validateAttachments, type AttachedDocument, type AttachedImage } from "./file-attachments";
import { messageDisplay } from "./message-display";
import type { PdfReference } from "./pdf-context";

export type ProjectFile = { id: string; name: string; images: AttachedImage[]; documents: AttachedDocument[] };
export type Project = { id: string; name: string; files: ProjectFile[] };
type Turn = { role: string; content: string; images?: AttachedImage[]; image?: AttachedImage; referenceDocuments?: PdfReference[] };

export function projectForChat(projects: Project[], chat: { project_id?: string | null } | null | undefined) {
  const projectId = chat?.project_id ?? null;
  if (!projectId) return undefined;
  return projects.find((project) => project.id === projectId);
}

export function prepareProjectMessages(messages: Turn[], files: ProjectFile[] = [], allowUploads = true) {
  if (!allowUploads) {
    const latest = messages.at(-1);
    if (latest && (latest.image || latest.referenceDocuments?.length || hasFileAttachments([latest]))) {
      throw new Error(UPLOADS_REQUIRE_PREMIUM);
    }
    // Preserve saved files in the chat, but send only the visible text after a downgrade.
    return prepareChatMessages(messages.map(message => ({
      role: message.role, content: messageDisplay(message).text,
    })).filter(message => message.content.trim()));
  }
  if (!files.length) return prepareChatMessages(messages);
  const latest = messages.at(-1);
  if (!latest || latest.role !== "user") throw new Error("Add a question before using project files.");
  const documents = files.flatMap(file => file.documents);
  const images = files.flatMap(file => file.images);
  validateAttachments(latest.content, images, documents);
  const content = attachmentPrompt(latest.content, documents);
  return prepareChatMessages([...messages.slice(0, -1), {
    ...latest, content,
    images: [...(latest.images ?? (latest.image ? [latest.image] : [])), ...images],
    referenceDocuments: [...(latest.referenceDocuments ?? []), ...documents.filter(d => d.pages).map(d => ({ name: d.name, pages: d.pages! }))],
  }]);
}
