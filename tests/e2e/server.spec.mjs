import { expect, test } from "@playwright/test";

// Online play on the authoritative game server (ADR 0051): the server runs the match, each player predicts its own
// champion and follows the server's snapshots, over WebRTC data channels on UDP, or over the WebSocket without them.

async function openClient(browser, baseURL, errors, { webrtc = true } = {}) {
  const context = await browser.newContext({ baseURL, reducedMotion: "reduce", deviceScaleFactor: 0.5, viewport: { width: 800, height: 600 } });
  // A browser (or a network) where WebRTC does not get through: the match must go over the WebSocket.
  if (!webrtc) await context.addInitScript(() => (window.RTCPeerConnection = undefined));
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.setDefaultTimeout(30_000);
  return page;
}

async function openMenu(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.querySelector(".loading") || document.querySelector(".loading.gate"), null, { timeout: 90_000 });
  // Any press opens the gate (a listener on the window): a press at a point, not a locator's click, which waits for
  // the gate to hold still over two frames, and a busy runner drawing two browsers in software may not give it those.
  if (await page.locator(".loading.gate").count()) await page.mouse.click(10, 10);
  await expect(page.locator(".loading")).toHaveCount(0, { timeout: 60_000 });
}

async function waitForFight(page) {
  await page.waitForFunction(() => window.__smash?.opts.online && window.__smash.state.phase === "fight", null, { timeout: 85_000 });
}

/** +1 when D walks the actor toward +x, -1 when its view is turned half round for team 1 (render/turnedView.ts). */
const screenRight = (page) => page.evaluate(() => (window.__smash.view.turned ? -1 : 1));

/** The actor walks and casts; the observer, another player, sees it in the server's snapshots. */
async function checkControls(actor, observer, slot) {
  const startX = await observer.evaluate((id) => window.__smash.state.units.find((u) => u.slot === id).x, slot);
  const way = await screenRight(actor);
  await actor.keyboard.down("d");
  try {
    await observer.waitForFunction(({ slot, startX, way }) =>
      (window.__smash.state.units.find((u) => u.slot === slot).x - startX) * way > 0.3, { slot, startX, way });
  } finally {
    await actor.keyboard.up("d");
  }
  await actor.keyboard.press("q");
  await observer.waitForFunction((id) => window.__smash.state.units.find((u) => u.slot === id).cooldowns.q > 0, slot);
}

async function duel(browser, playwright, baseURL, testInfo, path) {
  const secondBrowser = await playwright.chromium.launch(testInfo.project.use.launchOptions);
  const errors = [];
  const webrtc = path === "udp";
  try {
    const host = await openClient(browser, baseURL, errors, { webrtc });
    const guest = await openClient(secondBrowser, baseURL, errors, { webrtc });
    await openMenu(host, "/");
    await host.getByRole("button", { name: "Online", exact: true }).click();
    await host.getByRole("button", { name: "Create room" }).click();
    await expect(host).toHaveURL(/\/r\/[A-Z2-9]{4}$/);
    await openMenu(guest, host.url());
    for (const page of [host, guest]) await page.getByRole("button", { name: "Ready", exact: true }).click();
    for (const page of [host, guest]) await waitForFight(page);
    expect(await host.evaluate(() => window.__smash.viewerSlot)).toBe(0);
    expect(await guest.evaluate(() => window.__smash.viewerSlot)).toBe(1);
    for (const page of [host, guest]) {
      await page.waitForFunction((want) => window.__smash.opts.online.room.path() === want, path);
      await expect(page.locator(".net-ping")).toContainText(path.toUpperCase());
    }
    await checkControls(host, guest, 0);
    await checkControls(guest, host, 1);

    // The match is the server's: a tab that gets no frames holds nobody else up.
    await host.evaluate(() => {
      window.testRaf = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;
    });
    const start = await guest.evaluate(() => window.__smash.state.tick);
    await guest.waitForFunction((t) => window.__smash.state.tick > t + 60, start);

    // A player that leaves ends the match for the other.
    await host.context().close();
    await expect(guest.getByRole("heading", { name: "Opponent disconnected" })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await secondBrowser.close();
  }
}

test("two players play a duel run by the server, over UDP", async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(300_000);
  await duel(browser, playwright, baseURL, testInfo, "udp");
});

test("without WebRTC the server's match goes over the WebSocket", async ({ browser, playwright, baseURL }, testInfo) => {
  test.setTimeout(300_000);
  await duel(browser, playwright, baseURL, testInfo, "tcp");
});

test("a wrong room code is refused and leaves the lobby as it was", async ({ browser, baseURL }) => {
  const errors = [];
  const page = await openClient(browser, baseURL, errors);
  try {
    await openMenu(page, "/r/ZZZZ");
    await expect(page.getByText("There is no room ZZZZ")).toBeVisible();
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("button", { name: "Create room" })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});
