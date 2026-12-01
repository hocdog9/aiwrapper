import "server-only";

export const CUSTOM_BACKGROUND_MAX_BYTES = 2 * 1024 * 1024;
export const CUSTOM_BACKGROUND_MAX_DIMENSION = 4096;

export async function validateCustomBackground(file: File) {
  const lowerName = file.name.toLowerCase();
  const isPng = file.type === "image/png" && lowerName.endsWith(".png");
  const isGif = file.type === "image/gif" && lowerName.endsWith(".gif");
  if (!isPng && !isGif) throw new Error("Choose a PNG or GIF file.");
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
  } else {
    const header = new TextDecoder("ascii").decode(bytes.slice(0, 6));
    if (bytes.length < 14 || !["GIF87a", "GIF89a"].includes(header) || bytes[bytes.length - 1] !== 0x3b) {
      throw new Error("The file is not a valid GIF.");
    }
    width = bytes[6] | (bytes[7] << 8); height = bytes[8] | (bytes[9] << 8);
  }
  if (!width || !height || width > CUSTOM_BACKGROUND_MAX_DIMENSION || height > CUSTOM_BACKGROUND_MAX_DIMENSION) {
    throw new Error("Use an image no larger than 4096 × 4096 pixels.");
  }
  const mimeType = isPng ? "image/png" : "image/gif";
  return { dataUrl: `data:${mimeType};base64,${Buffer.from(bytes).toString("base64")}`, mimeType, width, height };
}
