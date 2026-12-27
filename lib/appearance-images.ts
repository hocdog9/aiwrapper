export const CUSTOM_LOADER_MAX_BYTES = 500 * 1024;
export const CUSTOM_LOADER_MAX_DIMENSION = 512;

export async function inspectLoaderPng(file: File) {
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
  return { bytes, width, height };
}

export const CUSTOM_BACKGROUND_MAX_BYTES = 2 * 1024 * 1024;
export const CUSTOM_BACKGROUND_MAX_DIMENSION = 4096;

export async function inspectBackground(file: File) {
  const lowerName = file.name.toLowerCase();
  const isPng = file.type === "image/png" && lowerName.endsWith(".png");
  const isGif = file.type === "image/gif" && lowerName.endsWith(".gif");
  const isJpeg = file.type === "image/jpeg" && (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg"));
  if (!isPng && !isGif && !isJpeg) throw new Error("Choose a PNG, JPG, or GIF file.");
  if (!file.size || file.size > CUSTOM_BACKGROUND_MAX_BYTES) throw new Error("The background must be 2 MB or smaller.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  let width = 0;
  let height = 0;
  if (isPng) {
    const signature = [137, 80, 78, 71, 13, 10, 26, 10];
    if (bytes.length < 33 || !signature.every((value, index) => bytes[index] === value) ||
        String.fromCharCode(...bytes.slice(12, 16)) !== "IHDR") throw new Error("The file is not a valid PNG.");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    width = view.getUint32(16); height = view.getUint32(20);
  } else if (isGif) {
    const header = new TextDecoder("ascii").decode(bytes.slice(0, 6));
    if (bytes.length < 14 || !["GIF87a", "GIF89a"].includes(header) || bytes[bytes.length - 1] !== 0x3b) {
      throw new Error("The file is not a valid GIF.");
    }
    width = bytes[6] | (bytes[7] << 8); height = bytes[8] | (bytes[9] << 8);
  } else {
    if (bytes.length < 12 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) {
      throw new Error("The file is not a valid JPG.");
    }
    const startOfFrameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
    let offset = 2;
    while (offset + 3 < bytes.length) {
      if (bytes[offset] !== 0xff) { offset += 1; continue; }
      while (bytes[offset] === 0xff) offset += 1;
      const marker = bytes[offset++];
      if (marker === 0xd9) break;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (offset + 1 >= bytes.length) break;
      const segmentLength = (bytes[offset] << 8) | bytes[offset + 1];
      if (segmentLength < 2 || offset + segmentLength > bytes.length) break;
      if (startOfFrameMarkers.has(marker) && segmentLength >= 7) {
        height = (bytes[offset + 3] << 8) | bytes[offset + 4];
        width = (bytes[offset + 5] << 8) | bytes[offset + 6];
        break;
      }
      offset += segmentLength;
    }
    if (!width || !height) throw new Error("The file is not a valid JPG.");
  }
  if (!width || !height || width > CUSTOM_BACKGROUND_MAX_DIMENSION || height > CUSTOM_BACKGROUND_MAX_DIMENSION) {
    throw new Error("Use an image no larger than 4096 × 4096 pixels.");
  }
  const mimeType = isPng ? "image/png" : isGif ? "image/gif" : "image/jpeg";
  return { bytes, mimeType, width, height };
}
