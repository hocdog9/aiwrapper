import "server-only";

export const CUSTOM_LOADER_MAX_BYTES = 500 * 1024;
export const CUSTOM_LOADER_MAX_DIMENSION = 512;

export async function validateCustomLoaderPng(file: File) {
  if (file.type !== "image/png" || !file.name.toLowerCase().endsWith(".png")) {
    throw new Error("Choose a PNG file.");
  }
  if (!file.size || file.size > CUSTOM_LOADER_MAX_BYTES) {
    throw new Error("The PNG must be 500 KB or smaller.");
  }
  const bytes = new Uint8Array(await file.arrayBuffer());
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (bytes.length < 45 || !signature.every((value, index) => bytes[index] === value)) {
    throw new Error("The file is not a valid PNG.");
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const chunkLength = view.getUint32(8);
  const chunkType = String.fromCharCode(...bytes.slice(12, 16));
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  if (chunkLength !== 13 || chunkType !== "IHDR" || bytes[24] !== 8 || ![0, 2, 4, 6].includes(bytes[25]) || bytes[26] !== 0 || bytes[27] !== 0 || bytes[28] > 1) {
    throw new Error("The file is not a supported PNG.");
  }
  if (!width || width !== height || width > CUSTOM_LOADER_MAX_DIMENSION) {
    throw new Error("Use a square PNG up to 512 × 512 pixels.");
  }
  let offset = 8;
  let hasEnd = false;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const end = offset + 12 + length;
    if (end > bytes.length) throw new Error("The PNG file is incomplete.");
    const type = String.fromCharCode(...bytes.slice(offset + 4, offset + 8));
    if (type === "IEND") { hasEnd = length === 0; break; }
    offset = end;
  }
  if (!hasEnd) throw new Error("The PNG file is incomplete.");
  const encoded = Buffer.from(bytes).toString("base64");
  return { imageDataUrl: `data:image/png;base64,${encoded}`, width, height };
}
