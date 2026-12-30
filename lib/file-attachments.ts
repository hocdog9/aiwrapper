import type { PdfReference } from "./pdf-context";
import { MAX_MESSAGE_CHARACTERS } from "./chat-context";
export const FILE_ACCEPT = ".xlsx,.xls,.docx,.pptx,.pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.json,.log,.xml,.yaml,.yml,.js,.ts,.py,.html,.css";
export const MAX_IMAGE_BYTES = 3 * 1024 * 1024;
export const MAX_PROMPT_CHARACTERS = MAX_MESSAGE_CHARACTERS;
export type AttachedDocument = { name: string; text: string; pages?: PdfReference["pages"] };
export type AttachedImage = { dataUrl: string; mimeType: string; name?: string };
export const UPLOADS_REQUIRE_PREMIUM = "Upgrade to Premium to upload files.";

export function hasFileAttachments(messages: { content: string; images?: readonly unknown[] }[]) {
  return messages.some(message => message.images?.length ||
    /(?:^|\n\n)(?:Attached file: |PDF reference excerpts \()/.test(message.content));
}
const imageTypes: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif",
};
const textExtensions = new Set(["txt", "md", "csv", "json", "log", "xml", "yaml", "yml", "js", "ts", "py", "html", "css"]);

export function classifyFile(file: { name: string; type: string; size: number }): { kind: "image" | "text" | "pdf" | "office"; mimeType: string } {
  if (!file.size) throw new Error(`${file.name} is empty.`);
  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (["xlsx", "xls", "docx", "pptx"].includes(extension)) {
    if (file.size > 10 * 1024 * 1024) throw new Error("Office files must be no larger than 10 MB.");
    return { kind: "office", mimeType: file.type };
  }
  if (extension === "pdf" || file.type === "application/pdf") {
    if (file.size > 50 * 1024 * 1024) throw new Error("PDFs must be no larger than 50 MB.");
    return { kind: "pdf", mimeType: "application/pdf" };
  }
  const mimeType = imageTypes[extension] ?? (Object.values(imageTypes).includes(file.type) ? file.type : undefined);
  if (mimeType) {
    if (file.size > MAX_IMAGE_BYTES) throw new Error("Images must total no more than 3 MB.");
    return { kind: "image", mimeType };
  }
  if (textExtensions.has(extension)) {
    if (file.size > 1024 * 1024) throw new Error(`${file.name} is too large. Use a short text excerpt.`);
    return { kind: "text", mimeType: "text/plain" };
  }
  throw new Error(`${file.name} is not supported. Use XLSX, XLS, DOCX, PPTX, PDF, images or text files. Save older DOC/PPT files as DOCX/PPTX first.`);
}

export function attachmentPrompt(input: string, documents: AttachedDocument[]): string {
  return [input.trim(), ...documents.map(file => `Attached file: ${file.name}\n${file.pages ? `[${file.pages.length}-page PDF reference attached]` : file.text}`)].filter(Boolean).join("\n\n");
}

export function validateAttachments(input: string, images: AttachedImage[], documents: AttachedDocument[]) {
  if (images.length > 4) throw new Error("Attach no more than 4 images or PDF pages per message.");
  const bytes = images.reduce((sum, image) => {
    const data = image.dataUrl.split(",", 2)[1] ?? "";
    return sum + Math.floor(data.length * 3 / 4) - (data.endsWith("==") ? 2 : data.endsWith("=") ? 1 : 0);
  }, 0);
  if (bytes > MAX_IMAGE_BYTES) throw new Error("Images must total no more than 3 MB.");
  if (documents.length > 4) throw new Error("Attach no more than 4 documents per message.");
  if (documents.length && attachmentPrompt(input, documents).length > MAX_PROMPT_CHARACTERS) {
    throw new Error("The message and document text exceed 100,000 characters. Shorten the message or attach a smaller excerpt; files will not be truncated.");
  }
}
