import test from "node:test";
import assert from "node:assert/strict";
import { validateCustomLoaderPng } from "./custom-loader";

function png(width: number, height: number, size = 45) {
  const bytes = new Uint8Array(size);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  bytes.set([73, 72, 68, 82], 12);
  view.setUint32(16, width);
  view.setUint32(20, height);
  bytes[24] = 8;
  bytes[25] = 6;
  view.setUint32(33, 0);
  bytes.set([73, 69, 78, 68], 37);
  return new File([bytes], "loader.png", { type: "image/png" });
}

test("custom loader accepts bounded square PNGs", async () => {
  const result = await validateCustomLoaderPng(png(128, 128));
  assert.equal(result.width, 128);
  assert.match(result.imageDataUrl, /^data:image\/png;base64,/);
});

test("custom loader rejects wrong formats, non-square images and oversized dimensions", async () => {
  await assert.rejects(validateCustomLoaderPng(new File(["x"], "loader.jpg", { type: "image/jpeg" })), /PNG/);
  await assert.rejects(validateCustomLoaderPng(png(128, 64)), /square PNG/);
  await assert.rejects(validateCustomLoaderPng(png(1024, 1024)), /512/);
});
