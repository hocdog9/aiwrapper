import test from "node:test";
import assert from "node:assert/strict";
import { validateCustomBackground } from "./custom-background";

function png(width: number, height: number) {
  const bytes = new Uint8Array(33);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.set([73, 72, 68, 82], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return new File([bytes], "background.png", { type: "image/png" });
}

function gif(width: number, height: number) {
  const bytes = new Uint8Array(14);
  bytes.set(new TextEncoder().encode("GIF89a"));
  bytes[6] = width & 255;
  bytes[7] = width >> 8;
  bytes[8] = height & 255;
  bytes[9] = height >> 8;
  bytes[13] = 0x3b;
  return new File([bytes], "background.gif", { type: "image/gif" });
}

function jpeg(width: number, height: number, extension: "jpg" | "jpeg" = "jpg") {
  const bytes = new Uint8Array([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x11, 0x08,
    (height >> 8) & 255, height & 255,
    (width >> 8) & 255, width & 255,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00,
    0xff, 0xd9,
  ]);
  return new File([bytes], `background.${extension}`, { type: "image/jpeg" });
}

test("custom backgrounds accept PNGs, JPGs, and GIFs within their limits", async () => {
  const pngResult = await validateCustomBackground(png(1200, 800));
  assert.equal(pngResult.mimeType, "image/png");
  assert.equal(pngResult.width, 1200);
  assert.match(pngResult.dataUrl, /^data:image\/png;base64,/);

  const gifResult = await validateCustomBackground(gif(640, 480));
  assert.equal(gifResult.mimeType, "image/gif");
  assert.equal(gifResult.height, 480);
  assert.match(gifResult.dataUrl, /^data:image\/gif;base64,/);

  const jpegResult = await validateCustomBackground(jpeg(1920, 1080));
  assert.equal(jpegResult.mimeType, "image/jpeg");
  assert.equal(jpegResult.width, 1920);
  assert.equal(jpegResult.height, 1080);
  assert.match(jpegResult.dataUrl, /^data:image\/jpeg;base64,/);

  assert.equal((await validateCustomBackground(jpeg(800, 600, "jpeg"))).mimeType, "image/jpeg");
});

test("custom backgrounds reject unsupported and oversized images", async () => {
  await assert.rejects(validateCustomBackground(new File(["x"], "background.webp", { type: "image/webp" })), /PNG, JPG, or GIF/);
  await assert.rejects(validateCustomBackground(new File(["x"], "background.jpg", { type: "image/jpeg" })), /valid JPG/);
  await assert.rejects(validateCustomBackground(jpeg(4097, 800)), /4096/);
  await assert.rejects(validateCustomBackground(png(4097, 800)), /4096/);
});
