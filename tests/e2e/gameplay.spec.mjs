import { expect, test } from "@playwright/test";

// Exercise the browser's input and renderer without a signaling service or two live WebGL clients.
test.beforeEach(async ({ page }) => {
  await page.route("**/gameplay-fixture", (route) => route.fulfill({
    contentType: "text/html",
    body: '<canvas style="width:480px;height:300px"></canvas><div id="hud"></div><div id="overlay"></div><button id="resume">Resume</button><button id="settings">Settings</button>',
  }));
  await page.goto("/gameplay-fixture");
});

test("an online tick samples a new pointer position and the pause menu receives Tab", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ Game }, { MatchInput }, { Hud }, sim] = await Promise.all([
      import("/src/game/Game.ts"), import("/src/game/MatchInput.ts"), import("/src/game/Hud.ts"), import("/@id/@smash/sim"),
    ]);
    const state = sim.createMatch({ testGround: true, seed: 7, mode: "duel",
      players: ["cairn", "pyra"].map((champion) => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const [me, foe] = [0, 1].map((i) => sim.championOfSlot(state, i));
    const canvas = document.querySelector("canvas");
    const hud = new Hud(document.querySelector("#hud"), me, foe, false);
    const game = Object.create(Game.prototype);
    let packet;
    let resets = 0;
    Object.assign(game, {
      state, hud, viewerSlot: 0, controls: new MatchInput(), cleanup: [], begun: true,
      opts: { mode: "online", canvas, audio: { unlock() {}, setMusicDim() {} }, online: { room: { canSendSnap: () => false } } },
      aim: { x: -8, z: 2 }, mouse: { x: 0, y: 0 },
      view: { aimAt: (x, y) => ({ x: x / 10, z: y / 10 }), snapshot() {}, denied() {}, handle() {}, reset() { resets++; } },
      clock: { advanceSim: () => ({ ticks: 1, scale: 1 }) }, deathSlow: { observe() {} },
      hostSession: { stepTick(input) { packet = input; return { events: [], snapshot: null }; } },
    });
    game.bindInput();
    sim.setStatus(me, "empowered", { time: 3, source: me.id });
    hud.update(state, me, 1 / 60);
    canvas.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2, buttons: 2, clientX: 90, clientY: 40 }));
    game.pump(performance.now());
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit5" }));
    game.setPaused(true);
    document.querySelector("#resume").focus();
    return { aim: packet.aim, press: packet.press, resets, primed: document.querySelector('[data-slot="primary"]').classList.contains("primed") };
  });
  expect(result).toEqual({ aim: { x: 9, z: 4 }, press: ["secondary"], resets: 0, primed: true });
  await page.keyboard.press("Tab");
  await expect(page.locator("#settings")).toBeFocused();
});

test("Zari shows planted needles and can use EX recall on an empty field", async ({ page }) => {
  const states = await page.evaluate(async () => {
    const [{ Hud }, sim] = await Promise.all([import("/src/game/Hud.ts"), import("/@id/@smash/sim")]);
    const state = sim.createMatch({ testGround: true, seed: 7, mode: "duel",
      players: ["nagi", "solara"].map((champion) => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const me = sim.championOfSlot(state, 0);
    me.energy = 100;
    const hud = new Hud(document.querySelector("#hud"), me, sim.championOfSlot(state, 1), false);
    function read(shift) {
      hud.update(state, me, 1 / 60, shift);
      return {
        blocked: document.querySelector('[data-slot="secondary"]').classList.contains("blocked"),
        pins: document.querySelectorAll('[data-slot="primary"] .ammo .on').length,
      };
    }
    const empty = read(false);
    const ex = read(true);
    me.sewing.pins.push({ x: 1, z: 4, id: state.nextId++, left: 4 });
    return [empty, ex, read(false)];
  });
  expect(states).toEqual([{ blocked: true, pins: 0 }, { blocked: false, pins: 0 }, { blocked: false, pins: 1 }]);
});

test("a guest delivers its result once when it reconnects after the final event", async ({ page }) => {
  const results = await page.evaluate(async () => {
    const [{ Game }, { GuestSession, MatchHost, SnapshotStream }] = await Promise.all([
      import("/src/game/Game.ts"), import("/@id/@smash/netcode"),
    ]);
    const config = { matchId: 7, seed: 10, champions: ["pyra", "grakk"] };
    const host = new MatchHost(config);
    const guest = new GuestSession(config, 1);
    const stream = new SnapshotStream(config.matchId);
    let deliver;
    const room = { onSnap(fn) { deliver = fn; return () => {}; }, onControl: () => () => {} };
    const results = [];
    const game = Object.assign(Object.create(Game.prototype), {
      opts: { mode: "online", audio: { stopMusic() {} }, onMatchEnd: (won, score, summary) => results.push({ won, score, slot: summary.viewerSlot }) },
      state: guest.state, guestSession: guest, viewerSlot: 1, viewerTeam: 1, begun: true, cleanup: [], snapQueue: [], lastSnapAt: null,
      view: { correct() {}, handle() {} }, deathSlow: { observe() {} },
    });
    game.bindOnline({ ...config, room, peerIds: ["server", "server"] });
    Object.assign(host.state, { tick: 101, phase: "matchEnd", winner: 1, score: [1, 3] });
    deliver(stream.fullNow(host.state, host.acks()), "server");
    host.state.tick++;
    deliver(stream.fullNow(host.state, host.acks()), "server");
    // The guest consumes the queued snapshots together on the following tick.
    game.takeSnapshots();
    return results;
  });
  expect(results).toEqual([{ won: true, score: [1, 3], slot: 1 }]);
});

test("fog remembers the last visible position and draws every eye in a 3v3", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [sim, { GameView }] = await Promise.all([import("/@id/@smash/sim"), import("/src/game/render/GameView.ts")]);
    const roster = ["feint", "pyra", "grakk", "gochu", "trill", "hush"];
    const state = sim.createMatch({ seed: 42, mode: "duel", arena: "classic", players: roster.map((champion) => ({ champion, controller: "human" })) });
    state.phase = "fight";
    state.obstacles = [];
    const me = sim.championOfSlot(state, 0);
    const foe = sim.championOfSlot(state, 1);
    for (const u of state.units) Object.assign(u, { x: 0, z: u.team === 0 ? 10 : -12 });
    const view = new GameView(document.querySelector("canvas"), document.querySelector("#overlay"), state, 0, null, { message() {} });
    try {
      const render = () => view.render(state, 1, 1 / 60, 0, me.aim);
      render();
      const unseenMarks = view.fog.ghosts.length;
      foe.z = -6;
      render();
      const seen = view.champs.get(foe.id).root.visible;
      view.snapshot(state);
      foe.z = -12;
      render();
      const hidden = !view.champs.get(foe.id).root.visible;
      const marks = view.fog.ghosts.map((g) => g.mesh.position.z);
      me.energy = 100;
      const input = { ...sim.emptyInput(), aim: { x: 0, z: 6 }, press: ["ultimate"] };
      for (let i = 0; i < 50; i++) {
        const events = sim.step(state, [input]);
        input.press = [];
        if (events.some((e) => e.t === "mirrors")) break;
      }
      render();
      return { unseenMarks, seen, hidden, marks, watchers: sim.watchers(state, 0).length, uniform: view.fog.maskMat.uniforms.uEyeCount.value };
    } finally {
      view.dispose();
    }
  });
  expect(result).toMatchObject({ unseenMarks: 0, seen: true, hidden: true, marks: [-6] });
  expect(result.watchers).toBeGreaterThan(6);
  expect(result.uniform).toBe(result.watchers);
});

test("a reloaded player's score screen shows its server pick and the next match uses its new choice", async ({ page }) => {
  const { GameServer } = await import("../../apps/server/src/game.ts");
  const { PROTOCOL_VERSION } = await import("../../packages/protocol/src/index.ts");
  let next = 3;
  const server = new GameServer({ randomInt: (n) => next++ % n, random: () => 0.3, schedule: () => () => {} });
  let code, token;
  const first = server.connect({
    send(raw) {
      const msg = JSON.parse(raw);
      if (msg.t === "welcome") token = msg.token;
      if (msg.t === "room") code = msg.room.code;
    },
    bufferedAmount: () => 0, close() {},
  });
  for (const msg of [
    { t: "hello", version: PROTOCOL_VERSION, name: "Ada" },
    { t: "create", champion: "grakk", format: { size: 1, vs: "bots" } },
    { t: "start" }, { t: "loaded", matchId: 1 },
  ]) first.receive(JSON.stringify(msg));
  first.close({ code: 1006 });
  await page.addInitScript((seat) => {
    sessionStorage.setItem("smash.seat", JSON.stringify({ ...seat, aliveAt: Date.now(), left: true }));
  }, { code, token });
  await page.routeWebSocket(/\/play$/, (ws) => {
    const link = server.connect({ send: (msg) => ws.send(msg), bufferedAmount: () => 0, close() {} });
    ws.onMessage((msg) => link.receive(msg));
    ws.onClose(() => link.close({ code: 1006 }));
  });
  // This flow exercises the real App, Game, guest session and server. It only needs a ready drawing surface.
  await page.route("**/src/game/render/GameView.ts*", (route) => route.fulfill({
    contentType: "application/javascript",
    body: `export class GameView {
      modelsReady = new Promise(() => {});
      async prepare(progress) { progress(1); }
      aimAt() { return null; }
      still() { return null; }
      begin() {} setFeel() {} setTimeSoundRate() {} setPan() {} render() {} snapshot() {} correct() {} denied() {} handle() {} dispose() {}
    }`,
  }));
  await page.goto("/r/" + code);
  await page.waitForFunction(() => window.__smash?.opts.online?.matchId === 1);
  const match = [...server.matches.values()][0];
  await expect.poll(() => match.isHeld, { timeout: 45_000 }).toBe(false);
  Object.assign(match.state, { phase: "roundEnd", phaseTime: 0, score: [3, 1] });
  server.advance(1 / 60);
  server.advance(3);
  await expect(page.getByRole("heading", { name: "Victory" })).toBeVisible();
  await page.locator(".end-actions").getByRole("button", { name: /champion/i }).click();
  await expect(page.locator(".end-pick [aria-pressed=true]")).toContainText("Grakk");
  await page.locator(".end-pick").getByRole("button", { name: "Pyra", exact: true }).click();
  await page.locator(".end-actions button.go").click();
  await page.waitForFunction(() => window.__smash?.opts.online?.matchId === 2);
  expect(await page.evaluate(() => window.__smash.opts.online.champions[0])).toBe("pyra");
});

test("Efua alternates throws on the move and releases each cast on its keyed frame", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [models, { ChampionView }, sim] = await Promise.all([
      import("/src/game/render/characters.ts"), import("/src/game/render/Units.ts"), import("/@id/@smash/sim"),
    ]);
    await models.loadCharacter("efua");
    const state = sim.createMatch({ testGround: true, seed: 7, mode: "duel",
      players: ["efua", "pyra"].map((champion) => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const me = sim.championOfSlot(state, 0);
    const view = new ChampionView(me, true, { emit() {} });
    const pose = { x: 0, z: 0, face: 0 };
    let frame = 0;
    function advance(count) {
      for (let i = 0; i < count; i++) {
        pose.x += me.vx / 60;
        view.update(me, pose, ++frame / 60, 1 / 60);
      }
    }
    const mask = view.root.getObjectByName("SpiritMask");
    view.attack(sim.abilityOf(me, "companion"));
    view.stowed = true;
    advance(1);
    const spirit = [view.animator.current, mask.scale.x];
    view.stowed = false;
    advance(40);
    spirit.push(mask.scale.x);
    const releases = [];
    for (const button of ["primary", "primary", "secondary", "mobility", "q", "e", "ultimate", "exQ"]) {
      const slot = button === "exQ" ? "q" : button;
      if (button === "exQ") me.ex = ["q"];
      const ability = sim.abilityOf(me, slot);
      const total = ability.castTime;
      me.vx = slot === "primary" ? 1.32 : 0;
      me.cast = { slot, total, time: total };
      advance(Math.round(total * 60));
      me.cast = null;
      view.attack(ability);
      releases.push([view.animator.current, Math.round(view.animator.shot.upper.time * 24), view.animator.full]);
      advance(slot === "primary" ? 9 : 50);
    }
    view.dispose();
    return { spirit, releases };
  });
  expect(result.spirit).toEqual(["spirit", 0, 1]);
  expect(result.releases).toEqual([
    ["sling", 7, false], ["cowrie", 7, false], ["rush", 14, true], ["shroud", 5, true],
    ["dread", 5, true], ["circle", 7, true], ["masquerade", 24, true], ["terror", 5, true],
  ]);
});
