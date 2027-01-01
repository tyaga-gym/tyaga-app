import assert from "node:assert/strict";
import test from "node:test";
import { generateQrMatrix, generateQrSvgPath } from "../src/lib/qrSvg";
import { configureTelegramNativeChrome, shouldSkipTelegramFullscreen } from "../src/services/MiniAppClient";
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

test("Telegram Mini App opens in native sheet mode (never forces fullscreen) with Tyaga Atelier chrome", () => {
  assert.equal(shouldSkipTelegramFullscreen("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), true);
  assert.equal(shouldSkipTelegramFullscreen("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), true);

  let readyCalled = 0;
  let expandCalled = 0;
  let fullscreenCalled = 0;
  let exitFullscreenCalled = 0;
  const colors: string[] = [];

  configureTelegramNativeChrome({
    version: "9.0",
    colorScheme: "dark",
    isFullscreen: true,
    ready: () => { readyCalled++; },
    expand: () => { expandCalled++; },
    requestFullscreen: () => { fullscreenCalled++; },
    exitFullscreen: () => { exitFullscreenCalled++; },
    setHeaderColor: (c) => colors.push(c),
    setBackgroundColor: (c) => colors.push(c),
    setBottomBarColor: (c) => colors.push(c),
  });

  assert.equal(readyCalled, 1);
  assert.equal(expandCalled, 1);
  assert.equal(fullscreenCalled, 0);
  assert.equal(exitFullscreenCalled, 1);
  assert.deepEqual(colors, ["#0f0f0d", "#0f0f0d", "#151513"]);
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
