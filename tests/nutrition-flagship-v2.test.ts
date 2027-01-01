import assert from "node:assert/strict";
import test from "node:test";
import { generateQrMatrix, generateQrSvgPath } from "../src/lib/qrSvg";
import { shouldSkipTelegramFullscreen } from "../src/services/MiniAppClient";
import { LiveSyncClient } from "../src/services/LiveSyncClient";

test("generateQrMatrix produces valid square QR matrix and SVG path offline", () => {
  const url = "https://t.me/TyagaFitBot?start=lnk_abc123def456";
  const matrix = generateQrMatrix(url);
  assert.ok(matrix.length >= 25 && matrix.length <= 37);
  assert.equal(matrix.length, matrix[0].length);
  const svg = generateQrSvgPath(url);
  assert.equal(svg.size, matrix.length + 4);
  assert.ok(svg.path.startsWith("M"));
});

test("shouldSkipTelegramFullscreen guards Android 10 status-bar overlap bug", () => {
  assert.equal(
    shouldSkipTelegramFullscreen("Mozilla/5.0 (Linux; Android 10; SM-G960F) AppleWebKit/537.36"),
    true,
  );
  assert.equal(
    shouldSkipTelegramFullscreen("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36"),
    false,
  );
  assert.equal(
    shouldSkipTelegramFullscreen("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"),
    false,
  );
});

test("LiveSyncClient supports subscribe and clean stop in Node environment", () => {
  let called = 0;
  const client = new LiveSyncClient(() => {
    called++;
  });
  const unsub = client.subscribe(() => {});
  client.start();
  client.stop();
  unsub();
  assert.equal(called, 0);
});
