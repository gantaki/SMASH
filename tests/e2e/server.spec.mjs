import { expect, test } from "@playwright/test";

// Online play on the authoritative game server (ADR 0051): the server runs the match, each player predicts its own
// champion and follows the server's snapshots, over WebRTC data channels on UDP, or over the WebSocket without them.
// A connection that drops comes back to its seat (ADR 0055).

/** A page's connections to the game server, routed through the test so it can cut them: `{ page, server }` sides. */
const playSockets = new WeakMap();

async function openClient(browser, baseURL, errors, { webrtc = true, routePlay = false } = {}) {
  const context = await browser.newContext({ baseURL, reducedMotion: "reduce", deviceScaleFactor: 0.5, viewport: { width: 800, height: 600 } });
  // A browser (or a network) where WebRTC does not get through: the match must go over the WebSocket.
  if (!webrtc) await context.addInitScript(() => (window.RTCPeerConnection = undefined));
  const sockets = [];
  if (routePlay) await context.routeWebSocket(/\/play$/, (ws) => void sockets.push({ page: ws, server: ws.connectToServer() }));
  const page = await context.newPage();
  playSockets.set(page, sockets);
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

/** The fight stands still on this page: no tick for a while. */
async function expectPaused(page) {
  const tick = await page.evaluate(() => window.__smash.state.tick);
  await page.waitForTimeout(1500);
  expect(await page.evaluate(() => window.__smash.state.tick)).toBe(tick);
}

/**
 * The guest's connection dies under it without the server hearing of it (a network gone): the guest opens a new one,
 * takes its seat back, and plays on from a full snapshot. Then the guest's page is loaded again mid-fight: the match is
 * paused for the other player, who is told why, and the guest comes back into it. Then the guest closes its tab: the
 * game's menu open in another tab offers to go back, and it does. Returns the guest's page as it is at the end.
 */
async function dropAndReturn(host, guest, errors) {
  const sockets = playSockets.get(guest);
  const before = sockets.length;
  await sockets.at(-1).page.close({ code: 4999, reason: "test: the network dropped" });
  await expect.poll(() => sockets.length).toBeGreaterThan(before);
  await expect(guest.locator(".net-banner")).toHaveCount(0);
  await guest.waitForFunction(() => window.__smash.state.phase === "fight");
  await checkControls(guest, host, 1);

  await guest.reload({ waitUntil: "domcontentloaded" });
  await expect(host.locator(".net-banner")).toContainText(/Pause: the opponent (lost the connection|is coming back)/);
  await expectPaused(host);
  await guest.waitForFunction(() => !document.querySelector(".loading") || document.querySelector(".loading.gate"), null, { timeout: 90_000 });
  if (await guest.locator(".loading.gate").count()) await guest.mouse.click(10, 10);
  await waitForFight(guest);
  expect(await guest.evaluate(() => window.__smash.viewerSlot)).toBe(1);
  await expect(host.locator(".net-banner")).toHaveCount(0);
  await checkControls(guest, host, 1);

  // The game is open in another tab of the same browser, at the menu (loaded first: on a slow machine a page can take
  // longer to load than the server holds the seat). It offers no seat a page still plays…
  const back = await guest.context().newPage();
  back.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  back.setDefaultTimeout(30_000);
  await openMenu(back, "/");
  await expect(back.getByRole("button", { name: "Return to the match" })).toHaveCount(0);
  // …and offers it the moment that page is closed.
  await guest.close({ runBeforeUnload: true });
  await expect(host.locator(".net-banner")).toContainText("Pause: the opponent lost the connection");
  await back.getByRole("button", { name: "Return to the match" }).click();
  await waitForFight(back);
  expect(await back.evaluate(() => window.__smash.viewerSlot)).toBe(1);
  await expect(host.locator(".net-banner")).toHaveCount(0);
  await checkControls(back, host, 1);
  return back;
}

async function duel(browser, playwright, baseURL, testInfo, path) {
  const secondBrowser = await playwright.chromium.launch(testInfo.project.use.launchOptions);
  const errors = [];
  const webrtc = path === "udp";
  try {
    const host = await openClient(browser, baseURL, errors, { webrtc });
    let guest = await openClient(secondBrowser, baseURL, errors, { webrtc, routePlay: true });
    await openMenu(host, "/");
    // The host makes a room (a duel against a player, the form's default) and takes its first seat; the guest comes
    // in by its link as a spectator and takes the free seat. The form is a window of its own, opened from the sheet's
    // head (an empty list offers the same button in its middle: the first is the head's).
    await host.getByRole("button", { name: /^Rooms/ }).click();
    await host.getByRole("button", { name: "Create room", exact: true }).first().click();
    await host.getByRole("dialog", { name: "Create room" }).getByRole("button", { name: "Create", exact: true }).click();
    await expect(host).toHaveURL(/\/r\/[A-Z2-9]{4}$/);
    await openMenu(guest, host.url());
    await guest.getByRole("button", { name: "Take a seat", exact: true }).click();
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
    guest = await dropAndReturn(host, guest, errors);

    // The match is the server's: a tab that gets no frames holds nobody else up.
    await host.evaluate(() => {
      window.testRaf = window.requestAnimationFrame;
      window.requestAnimationFrame = () => 0;
    });
    const start = await guest.evaluate(() => window.__smash.state.tick);
    await guest.waitForFunction((t) => window.__smash.state.tick > t + 60, start);

    // A player whose tab is gone: the other is told it waits for it, and once the server gives the seat up
    // (RESUME_GRACE_MS) the match is over for it.
    await host.context().close();
    await expect(guest.locator(".net-banner")).toContainText("Pause: the opponent lost the connection");
    await expect(guest.getByRole("heading", { name: "Opponent disconnected" })).toBeVisible({ timeout: 45_000 });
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
    // The link opened the rooms sheet: it stays open with the refusal, to make a room or join another.
    await expect(page.getByRole("button", { name: "Create room", exact: true }).first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await page.context().close();
  }
});
