import "server-only";
import { inspectLoaderPng } from "../appearance-images";

export async function validateCustomLoaderPng(file: File) {
  const { bytes, width, height } = await inspectLoaderPng(file);
  return { imageDataUrl: `data:image/png;base64,${Buffer.from(bytes).toString("base64")}`, width, height };
}
