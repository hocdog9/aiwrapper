import "server-only";
import { inspectBackground } from "../appearance-images";

export async function validateCustomBackground(file: File) {
  const { bytes, mimeType, width, height } = await inspectBackground(file);
  return { dataUrl: `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`, mimeType, width, height };
}
