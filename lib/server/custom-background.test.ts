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

test("custom backgrounds accept PNGs and GIFs within their limits", async () => {
  const pngResult = await validateCustomBackground(png(1200, 800));
  assert.equal(pngResult.mimeType, "image/png");
  assert.equal(pngResult.width, 1200);
  assert.match(pngResult.dataUrl, /^data:image\/png;base64,/);

  const gifResult = await validateCustomBackground(gif(640, 480));
  assert.equal(gifResult.mimeType, "image/gif");
  assert.equal(gifResult.height, 480);
  assert.match(gifResult.dataUrl, /^data:image\/gif;base64,/);
});

test("custom backgrounds reject unsupported and oversized images", async () => {
  await assert.rejects(validateCustomBackground(new File(["x"], "background.jpg", { type: "image/jpeg" })), /PNG or GIF/);
  await assert.rejects(validateCustomBackground(png(4097, 800)), /4096/);
});
