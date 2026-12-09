import { expect, test } from "@playwright/test";
import { createDiscoveryRelay } from "./discovery.mjs";

// The direct WebRTC rooms (ADR 0050), still played with ?p2p=1; the game server's rooms are server.spec.mjs.

async function openClient(browser, discovery, baseURL, errors) {
  const context = await browser.newContext({ baseURL, reducedMotion: "reduce", deviceScaleFactor: 0.5, viewport: { width: 800, height: 600 } });
  await context.routeWebSocket(/^wss:\/\//, discovery);
  // Exercise the relay-only path as well as the real application's signaling and input transport.
  await context.addInitScript(() => {
    const NativePeer = window.RTCPeerConnection;
    window.RTCPeerConnection = class extends NativePeer {
      constructor(config) {
        super({ ...config, iceTransportPolicy: "relay" });
      }
      createDataChannel(label, options) {
        const channel = super.createDataChannel(label, options);
        if (label === "inp-fast") window.testInputChannel = channel;
        if (label === "snap") {
          window.testSnapChannel = channel;
          window.testSnapsReceived = 0;
          channel.addEventListener("message", () => window.testSnapsReceived++);
        }
        return channel;
      }
    };
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.stack ?? error.message));
  page.setDefaultTimeout(30_000);
  return page;
}

async function openMenu(page, url) {
  await page.goto(url, { waitUntil: "domcontentloaded" });
  await dismissTitle(page);
}

async function dismissTitle(page) {
  await page.waitForFunction(() => !document.querySelector(".loading") || document.querySelector(".loading.gate"), null, { timeout: 90_000 });
  const gate = page.locator(".loading.gate");
  if (await gate.count()) await gate.click();
  await expect(page.locator(".loading")).toHaveCount(0);
}

/**
 * Those of the champions that have a model file to fetch. A first draft is drawn as a placeholder built in code
 * (render/Units.ts) and asks for no file, and a bot may be given any champion of the roster.
 */
async function withModel(page, ids) {
  return page.evaluate(async (list) => {
    const { characterModelStatus } = await import("/src/game/render/characters.ts");
    return list.filter((id) => characterModelStatus(id) !== "unavailable");
  }, ids);
}

async function waitForFight(page, previousId) {
  await page.waitForFunction((previous) => {
    const game = window.__smash;
    return game?.opts.online?.matchId > previous && game.state.phase === "fight";
  }, previousId, { timeout: 85_000 });
  return page.evaluate(() => window.__smash.opts.online.matchId);
}

/** +1 when D walks the actor toward +x, -1 when its view is turned half round for team 1 (render/turnedView.ts). */
const screenRight = (page) => page.evaluate(() => (window.__smash.view.turned ? -1 : 1));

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

/**
 * A hidden tab gets no animation frames: the host's sim runs on its own ticker (simTicker.ts), so the match goes on
 * for the guest. The frames are held here by keeping requestAnimationFrame's callbacks, then given back.
 */
async function holdHostFrames(host, guest) {
  await host.evaluate(() => {
    window.testHeldFrames = [];
    window.testRaf = window.requestAnimationFrame;
    window.requestAnimationFrame = (cb) => (window.testHeldFrames.push(cb), 0);
  });
  try {
    const [hostStart, guestStart] = [await host.evaluate(() => window.__smash.state.tick), await guest.evaluate(() => window.__smash.state.tick)];
    await host.waitForTimeout(2000);
    const hostTicks = (await host.evaluate(() => window.__smash.state.tick)) - hostStart;
    // Two seconds are 120 ticks; a slow runner and the ticker's own jitter leave some short of it.
    expect(hostTicks).toBeGreaterThan(60);
    await guest.waitForFunction((start) => window.__smash.state.tick > start + 60, guestStart);
  } finally {
    await host.evaluate(() => {
      window.requestAnimationFrame = window.testRaf;
      for (const cb of window.testHeldFrames.splice(0)) window.requestAnimationFrame(cb);
    });
  }
}

async function suspendMovingGuest(guest, host) {
  const cdp = await guest.context().newCDPSession(guest);
  await cdp.send("Debugger.enable");
  const way = await screenRight(guest);
  await guest.keyboard.down("d");
  try {
    await host.waitForFunction((way) => window.__smash.state.units.find((u) => u.slot === 1).move.x * way > 0, way);
    // A background browser may keep WebRTC pages active. Suspend the guest's JS thread itself
    // so no animation frame can produce a neutral command. The host must time out independently.
    const paused = new Promise((resolve) => cdp.once("Debugger.paused", resolve));
    await cdp.send("Debugger.pause");
    await paused;
    try {
      await host.waitForFunction(() => window.__smash.state.units.find((u) => u.slot === 1).move.x === 0);
    } finally {
      await cdp.send("Debugger.resume");
    }
  } finally {
    await guest.keyboard.up("d");
    await cdp.detach();
  }
}

test("the P2P guest gets the full result when its snapshot channel stalls", async ({ browser, baseURL }) => {
  const relay = createDiscoveryRelay();
  const errors = [];
  const peers = [];
  try {
    for (const slot of [0, 1]) {
      const page = await openClient(browser, relay, baseURL, errors);
      peers.push(page);
      await page.route("**/match-wire", (route) => route.fulfill({ contentType: "text/html", body: "<title>Match</title>" }));
      await page.goto("/match-wire");
      await page.evaluate(async (slot) => {
        const [{ createP2PRoom }, { HostSession, GuestSession }, { emptyInput }] = await Promise.all([
          import("/src/net/p2p.ts"), import("/@id/@smash/netcode"), import("/@id/@smash/sim"),
        ]);
        const config = { matchId: 1, champions: ["pyra", "grakk"], seed: 7 };
        const room = createP2PRoom("MATCH_WIRE");
        if (slot === 0) {
          const host = new HostSession(config);
          window.wire = { host, room, tick() {
            const { snapshot } = host.stepTick(emptyInput(), room.canSendSnap());
            if (snapshot) room.sendSnap(snapshot);
          } };
        } else {
          const guest = new GuestSession(config, slot);
          room.onSnap((snap) => {
            const result = guest.applySnapshot(snap);
            if (result) window.received = { base: snap.base, phase: result.authState.phase, score: result.authState.score };
          });
        }
      }, slot);
    }
    const [host, guest] = peers;
    for (const page of peers) await page.waitForFunction(() => window.testSnapChannel?.readyState === "open");
    await host.evaluate(() => { for (let i = 0; i < 3; i++) window.wire.tick(); });
    await guest.waitForFunction(() => window.received?.phase === "countdown" && window.testSnapsReceived > 0);
    await host.evaluate(() => {
      // Lose the next delta, then leave the dedicated channel both backed up and unable to deliver.
      window.testSnapChannel.send = () => {};
      for (let i = 0; i < 3; i++) window.wire.tick();
      Object.defineProperty(window.testSnapChannel, "bufferedAmount", { value: 1_000_000 });
      Object.assign(window.wire.host.state, { phase: "roundEnd", phaseTime: 0, score: [3, 1] });
      window.wire.tick();
    });
    await expect.poll(() => guest.evaluate(() => window.received)).toEqual({ base: -1, phase: "matchEnd", score: [3, 1] });
    expect(errors).toEqual([]);
  } finally {
    await Promise.all(peers.map((page) => page.context().close()));
  }
});

test("two players join by link, play, finish a duel and control their champions again after a rematch", async ({
  browser, playwright, baseURL,
}, testInfo) => {
  // Three rounds with their pauses (rules.roundEndDelay, rules.countdown) on a slow runner: the fixed clock catches up
  // at most a few ticks a frame, so at a few frames a second the match runs well below real time.
  test.setTimeout(480_000);
  const secondBrowser = await playwright.chromium.launch(testInfo.project.use.launchOptions);
  const errors = [];
  const clients = [];
  try {
    const discovery = createDiscoveryRelay();
    const host = await openClient(browser, discovery, baseURL, errors);
    const guest = await openClient(secondBrowser, discovery, baseURL, errors);
    clients.push(host, guest);
    await openMenu(host, "/?p2p=1");
    await host.getByRole("button", { name: /^Rooms/ }).click();
    await host.getByRole("button", { name: "Create room" }).click();
    await expect(host).toHaveURL(/\/r\/[A-Z2-9]{4}\?p2p=1$/);
    await openMenu(guest, host.url());
    for (const page of [host, guest]) await page.getByRole("button", { name: "Ready", exact: true }).click();
    const firstId = await waitForFight(host, 0);
    expect(await waitForFight(guest, 0)).toBe(firstId);
    await guest.waitForFunction(() => window.testInputChannel?.readyState === "open");
    // The snapshots come over their own channel, not trystero's shared one (p2p.ts).
    await guest.waitForFunction(() => window.testSnapsReceived > 20);
    await checkControls(host, guest, 0);
    await checkControls(guest, host, 1);
    await holdHostFrames(host, guest);
    await suspendMovingGuest(guest, host);

    // Shorten the rounds with the dev console handle. The sim awards the points, records
    // the replays and delivers the final result through the normal match flow.
    const toWin = await host.evaluate(async () => (await import("/@id/@smash/content")).rules.roundsToWin);
    for (let round = 1; round <= toWin; round++) {
      await host.waitForFunction((n) => window.__smash.state.round === n && window.__smash.state.phase === "fight", round, { timeout: 90_000 });
      await host.evaluate(async () => {
        const { setStatus } = await import("/@id/@smash/sim");
        const target = window.__smash.state.units.find((u) => u.slot === 1);
        target.hp = 14;
        setStatus(target, "burn", { time: 5, amount: 10, tick: 0.5 });
      });
    }
    await expect(host.getByRole("heading", { name: "Victory" })).toBeVisible({ timeout: 90_000 });
    await expect(guest.getByRole("heading", { name: "Defeat" })).toBeVisible();
    // The rematch must also work when only the original reliable channel survives.
    await guest.evaluate(() => {
      window.testInputChannel.close();
      window.testSnapChannel.close();
    });
    await guest.waitForFunction(() => window.testInputChannel.readyState === "closed" && window.testSnapChannel.readyState === "closed");
    for (const page of [host, guest]) await page.getByRole("button", { name: /rematch/i }).click();
    const nextId = await waitForFight(host, firstId);
    expect(await waitForFight(guest, firstId)).toBe(nextId);
    await checkControls(guest, host, 1);
    await checkControls(host, guest, 0);
    expect(errors).toEqual([]);
  } catch (error) {
    const states = await Promise.all(clients.map((page) => page.evaluate(() => {
      const game = window.__smash;
      return game && { role: game.opts.online?.role, tick: game.state.tick, phase: game.state.phase,
        score: game.state.score, phaseTime: game.state.phaseTime };
    })));
    throw new Error(JSON.stringify({ states, errors: [...new Set(errors)].slice(0, 3) }, null, 2), { cause: error });
  } finally {
    await Promise.all(clients.map((page) => page.context().close()));
    await secondBrowser.close();
  }
});


test("co-op loads its roster first and assigns the guest its allied slot", async ({ browser, playwright, baseURL }, testInfo) => {
  const secondBrowser = await playwright.chromium.launch(testInfo.project.use.launchOptions);
  const errors = [];
  const discovery = createDiscoveryRelay();
  const host = await openClient(browser, discovery, baseURL, errors);
  const guest = await openClient(secondBrowser, discovery, baseURL, errors);
  const requested = [];
  const held = new Map();
  const allowed = new Set();
  let delaying = true;
  const release = (id) => {
    allowed.add(id);
    held.get(id)?.();
  };
  try {
    await host.route("**/characters/*.glb", async (route) => {
      const id = new URL(route.request().url()).pathname.split("/").pop().replace(/\.glb$/, "");
      requested.push(id);
      if (delaying && !allowed.has(id)) await new Promise((resolve) => held.set(id, resolve));
      await route.continue();
    });
    await host.goto("/?p2p=1", { waitUntil: "domcontentloaded" });
    await host.waitForFunction(() => window.__smash?.opts.mode === "demo");
    const demo = await host.evaluate(() => window.__smash.state.config.players.map((p) => p.champion));
    await expect.poll(() => requested.slice().sort()).toEqual((await withModel(host, [...new Set(demo)])).sort());
    release(demo[0]);
    await host.waitForFunction(() => {
      const game = window.__smash;
      const [first, second] = game.state.units.filter((u) => u.kind === "champion");
      return game.view.champs.get(first.id).animator && !game.view.champs.get(second.id).animator;
    });
    await dismissTitle(host);

    await host.getByRole("button", { name: /^Rooms/ }).click();
    await host.getByRole("button", { name: "2v2 vs bots", exact: true }).click();
    await host.getByRole("button", { name: "Create room" }).click();
    await expect(host).toHaveURL(/\/r\/[A-Z2-9]{4}\?p2p=1$/);
    await openMenu(guest, host.url());
    await guest.getByRole("button", { name: "Grakk", exact: true }).click();
    await expect(guest.getByRole("button", { name: "2v2 vs bots" })).toHaveAttribute("aria-pressed", "true");
    for (const page of [host, guest]) await page.getByRole("button", { name: "Ready", exact: true }).click();
    await host.waitForFunction(() => window.__smash?.opts.mode === "online");
    const roster = await host.evaluate(() => window.__smash.state.config.players.map((p) => p.champion));
    const modelled = await withModel(host, roster);
    await expect.poll(() => modelled.every((id) => requested.includes(id))).toBe(true);
    for (const id of roster) release(id);
    const pets = await host.evaluate(() => window.__smash.state.units.filter((u) => u.kind === "companion").map((u) => u.def));
    for (const id of [...pets, "grakk_axe"]) release(id);
    // Unrelated catalog files are still held when prepare() finishes and the real match begins.
    await host.evaluate(() => window.__smash.view.modelsReady);
    const matchId = await waitForFight(host, 0);
    expect(await waitForFight(guest, 0)).toBe(matchId);
    expect(await guest.evaluate(() => [window.__smash.viewerSlot, window.__smash.viewerTeam])).toEqual([2, 0]);
    expect(await host.evaluate(() => window.__smash.state.config.players.map((p) => p.controller))).toEqual(["human", "bot", "human", "bot"]);
    await guest.keyboard.down("d");
    try {
      await host.waitForFunction(() => window.__smash.state.units.find((u) => u.slot === 2).move.x > 0);
    } finally {
      await guest.keyboard.up("d");
    }
    expect(new Set(requested).size).toBe(requested.length);
    expect(errors).toEqual([]);
  } finally {
    delaying = false;
    for (const resume of held.values()) resume();
    await host.unrouteAll({ behavior: "wait" });
    await host.context().close();
    await secondBrowser.close();
  }
});
