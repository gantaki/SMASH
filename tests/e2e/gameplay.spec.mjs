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
    me.weapon.power = "primary";
    hud.update(state, me, 1 / 60);
    canvas.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 2, buttons: 2, clientX: 90, clientY: 40 }));
    game.pump(performance.now());
    window.dispatchEvent(new KeyboardEvent("keydown", { code: "Digit5" }));
    // Alt is the card's details key: the browser's menu bar stays shut, and the keys played with it held still play.
    const key = (type, code, altKey) => {
      const event = new KeyboardEvent(type, { code, altKey, cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };
    const alt = [key("keydown", "AltLeft", true), game.altHeld, key("keydown", "KeyD", true), game.controls.moveDir().x !== 0, key("keyup", "AltLeft", false), game.altHeld];
    key("keydown", "Tab", false);
    const score = [!document.querySelector(".score-board").hidden];
    key("keyup", "Tab", false);
    score.push(!document.querySelector(".score-board").hidden);
    game.setPaused(true);
    document.querySelector("#resume").focus();
    return { alt, score, aim: packet.aim, press: packet.press, resets, primed: document.querySelector('[data-slot="primary"]').classList.contains("primed") };
  });
  expect(result).toEqual({ alt: [true, true, true, true, true, false], score: [true, false], aim: { x: 9, z: 4 }, press: ["secondary"], resets: 0, primed: true });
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
      const local = document.querySelectorAll("#overlay .hb.viewer");
      const marked = local.length === 1 && local[0] === view.overlay.bars.get(me.id).el;
      const noEnemyEnergy = !document.querySelector("#overlay .hb.foe .en");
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
      return { marked, noEnemyEnergy, unseenMarks, seen, hidden, marks, watchers: sim.watchers(state, 0).length, uniform: view.fog.maskMat.uniforms.uEyeCount.value };
    } finally {
      view.dispose();
    }
  });
  expect(result).toMatchObject({ marked: true, noEnemyEnergy: true, unseenMarks: 0, seen: true, hidden: true, marks: [-6] });
  expect(result.watchers).toBeGreaterThan(6);
  expect(result.uniform).toBe(result.watchers);
});

test("a crowded centre keeps status timers, shields and team notices distinct", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  const result = await page.evaluate(async () => {
    const [sim, { GameView }, { Hud }, { lang }] = await Promise.all([
      import("/@id/@smash/sim"), import("/src/game/render/GameView.ts"), import("/src/game/Hud.ts"),
      import("/src/i18n/locale.ts"), import("/src/styles.css"),
    ]);
    lang.set("en");
    const canvas = document.querySelector("canvas");
    canvas.style.cssText = "width:1280px;height:720px";
    const root = document.querySelector("#hud");
    root.className = "hud";
    const layer = document.querySelector("#overlay");
    layer.className = "ov";
    const players = ["pyra", "grakk", "cairn", "solara"].map(champion => ({ champion, controller: "human" }));
    const state = sim.createMatch({ seed: 42, mode: "duel", arena: "classic", players });
    state.phase = "fight";
    state.orb.alive = true;
    const champions = players.map((_, i) => sim.championOfSlot(state, i));
    const [me, foe, ally] = champions;
    for (const u of champions) Object.assign(u, { x: 0, z: 0 });
    sim.setStatus(me, "stun", { time: 0.5, total: 1 });
    sim.setStatus(me, "shield", { time: 2, amount: 38 });
    sim.setStatus(ally, "root", { time: 1.5, total: 2 });
    sim.setStatus(foe, "counter", { time: 0.2, total: 1 });
    const hud = new Hud(root, me, foe, false, false, champions);
    const notices = [];
    const view = new GameView(canvas, layer, state, 0, null, {
      message(text, time, big) { notices.push(text); hud.message(text, time, big); },
    });
    try {
      view.handle([{ t: "orbSpawn" }], state);
      view.render(state, 1, 1 / 60, 0, me.aim);
      hud.update(state, me, 1 / 60);
      const bars = [...layer.querySelectorAll(".hb")].filter(el => el.offsetWidth);
      const rects = [...bars, root.querySelector(".msg.small")].map(el => el.getBoundingClientRect());
      const overlap = rects.some((a, i) => rects.slice(i + 1).some(b =>
        a.right > b.left && b.right > a.left && a.bottom > b.top && b.bottom > a.top));
      const clocks = [...root.querySelectorAll(".st:not([hidden])")].map(el => el.style.getPropertyValue("--left"));
      const tags = [...layer.querySelectorAll(".tag:not([hidden]) span")].map(el => el.textContent).sort();
      const icons = document.querySelectorAll(".hb .tag svg, .frame .st svg").length;
      const shield = [layer.querySelector(".viewer .shielded"), root.querySelector(".you .shielded")]
        .every(el => el && getComputedStyle(el, "::before").backgroundImage !== "none");
      for (const by of [me.id, ally.id, foe.id, -1]) {
        view.handle([{ t: "orbBreak", by, x: 0, z: 0, heal: 20, energy: 25 }], state);
      }
      for (const owner of [me, ally, foe]) {
        view.handle([{ t: "companionDeath", unit: sim.companionOf(state, owner).id, killer: -1 }], state);
      }
      return { notices, count: bars.length, overlap, clocks, tags, icons, shield };
    } finally {
      view.dispose();
      hud.dispose();
    }
  });
  expect(result).toEqual({
    notices: ["Orb at centre", "Orb · +20 health · +25 energy", "Ally took the orb", "The opponent took the orb",
      "Your companion is back in 15 s", "Ally companion down", "Enemy companion down"],
    count: 5, overlap: false, clocks: ["0.50", "0.75"], tags: ["counter", "root", "stun"], icons: 0, shield: true,
  });
});

test("a reloaded player's score screen shows its server pick and the next match uses its new choice", async ({ page }) => {
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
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
      setPan() {} begin() {} previewReach() {} reset() {} setBasicTelegraphs() {} dragLook() {} wheel() {}
      setFeel() {} setTimeSoundRate() {} render() {} snapshot() {} correct() {} denied() {} handle() {} dispose() {}
    }`,
  }));
  await page.goto("/r/" + code);
  await page.waitForFunction(() => window.__smash?.opts.online?.matchId === 1);
  const match = [...server.matches.values()][0];
  await expect.poll(() => match.isHeld, { timeout: 45_000 }).toBe(false);
  // Two totals recorded on the server. The guest must get the delta for the selected round.
  const stats = match.state.stats;
  stats.rounds = [0, 0];
  Object.assign(stats.players[0], { slams: 1, exEnergy: 25 });
  stats.roundTotals = [stats.players.map(p => ({ ...p }))];
  Object.assign(stats.players[0], { slams: 3, interrupts: 2, exEnergy: 75, commandEnergy: 25 });
  Object.assign(match.state, { phase: "roundEnd", phaseTime: 0, score: [3, 1] });
  server.advance(1 / 60);
  server.advance(3);
  await expect(page.getByRole("heading", { name: "Victory" })).toBeVisible();
  const cells = page.locator(".sb-row .sb-half.me .sb-sum");
  await page.getByRole("button", { name: "Combat", exact: true }).click();
  await expect(cells).toHaveText(["3", "2", "0", "0"]);
  await page.locator(".end-rounds button").last().click();
  await expect(cells).toHaveText(["2", "2", "0", "0"]);
  await page.getByRole("button", { name: "Resources", exact: true }).click();
  await expect(cells).toHaveText(["0.0 s", "0", "25", "50", "0"]);
  await page.locator(".end-rounds .match").click();
  await expect(cells).toHaveText(["0.0 s", "0", "25", "75", "0"]);
  await page.locator(".end-actions").getByRole("button", { name: /champion/i }).click();
  await expect(page.locator(".end-pick [aria-pressed=true]")).toContainText("Grakk");
  await page.locator(".end-pick").getByRole("button", { name: "Pyra", exact: true }).click();
  await expect(page.locator(".rematch-face img")).toHaveAttribute("src", /tiles\/pyra/);
  await page.locator(".end-actions button.go").click();
  await page.waitForFunction(() => window.__smash?.opts.online?.matchId === 2);
  expect(await page.evaluate(() => window.__smash.opts.online.champions[0])).toBe("pyra");
  expect(errors).toEqual([]);
});

test("authored strikes and cancelled wind-ups follow the simulation on the shipped rigs", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, content, { GameView }] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"), import("/src/game/render/characters.ts"),
      import("/@id/@smash/sim"), import("/@id/@smash/content"), import("/src/game/render/GameView.ts"),
    ]);
    const cases = [
      ["pyra", "secondary"], ["quill", "secondary"], ["fold", "secondary"], ["solara", "ultimate"],
      ["lune", "primary"], ["gochu", "e"], ["nagi", "ultimate"], ["grakk", "e"], ["trill", "e"], ["hush", "e"], ["hush", "secondary"], ["tally", "e"], ["lune", "secondary"], ["haul", "secondary"], ["trill", "ultimate"],
      ["haul", "primary"], ["fold", "secondary"], ["wick", "secondary"], ["feint", "secondary"],
      ["gulp", "secondary"], ["latch", "secondary"], ["borza", "primary"], ["ferro", "secondary"],
    ];
    await Promise.all(cases.map(([id]) => ch.loadCharacter(id)));
    const particles = new Particles();
    function run(id, slot, cancel) {
      const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
        players: [id, "grakk"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      const me = sim.championOfSlot(state, 0);
      Object.assign(me, { x: -2, z: 0, energy: 100, face: Math.PI / 2 });
      Object.assign(sim.championOfSlot(state, 1), { x: 2, z: 0 });
      const view = new ChampionView(me, true, particles);
      const game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot: 0, viewerTeam: 0, champs: new Map([[me.id, view]]), castSounds: new Map(),
        fx: { claims: () => false, kitEvent() {} }, particles, overlay: { floatText() {} },
      });
      const ability = content.getChampion(id).abilities[slot];
      const entry = ch.abilityClip(ch.modelAnim(id), ability.id);
      let strike = null, release = null, cancelled = false;
      for (let i = -4; i < (cancel ? 21 : 110); i++) {
        const input = { ...sim.emptyInput(), press: i === 0 ? [slot] : [], cancel: cancel && i === 5, aim: { x: 2, z: 0 } };
        for (const e of sim.step(state, [input, sim.emptyInput()])) {
          if (e.unit !== me.id) continue;
          if (e.t === "castCancel") {
            game.handle([e], state);
            cancelled = true;
          }
          if (e.t === "abilityFire") {
            view.attack(content.abilityById(e.abilityId));
            if (!entry.leap) release = i;
          }
          // A leap with a clip of its own strikes as it lands, on that clip's mark.
          if (e.t === "leapLand" && entry.leap) release = i;
        }
        view.update(me, me, (i + 4) / 60, 1 / 60);
        const upper = view.animator.shot?.upper;
        const clip = upper?.getClip();
        const ours = clip && (!entry.leap || view.animator.current === entry.leap);
        if (ours && strike === null && upper.time / clip.duration >= (entry.leap ? entry.lands : entry.strike) - 1e-6) strike = i;
      }
      return { strike, release, cancelled, current: view.animator.current };
    }
    return cases.map(([id, slot]) => ({ id, full: run(id, slot, false), cut: run(id, slot, true) }));
  });
  for (const { id, full, cut } of result) {
    expect(full.strike, id).not.toBeNull();
    expect(full.release, id).not.toBeNull();
    expect(Math.abs(full.strike - full.release), id).toBeLessThanOrEqual(2);
    expect(cut, id).toMatchObject({ cancelled: true, strike: null, release: null, current: null });
  }
});

test("private casts stay off enemy models and bars, including cancellation and EX", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ GameView }, { Overlay }, sim, { PerspectiveCamera }] = await Promise.all([
      import("/src/game/render/GameView.ts"), import("/src/game/render/Overlay.ts"), import("/@id/@smash/sim"), import("/@id/three"),
    ]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: ["feint", "grakk"].map(champion => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const jana = sim.championOfSlot(state, 0);
    const sounds = [], poses = [], bars = [];
    const game = Object.assign(Object.create(GameView.prototype), {
      viewerSlot: 1, viewerTeam: 1, castSounds: new Map(), fx: { claims: () => false, kitEvent() {} },
      sound(id) { if (id) sounds.push(id); },
    });
    for (const [slot, abilityId] of [["mobility", "feint.switch"], ["q", "feint.fakeOut"], ["q", "feint.fakeOut.ex"]]) {
      const cast = { unit: jana.id, slot, abilityId };
      jana.cast = { slot, time: 0.05, total: 0.1, ex: abilityId.endsWith(".ex") };
      game.handle([{ ...cast, t: "castStart" }, { ...cast, t: "abilityFire", x: 0, z: 0, aimX: 1, aimZ: 1 },
        { ...cast, t: "castCancel", reason: "cancelled" }, { ...cast, t: "castCancel", reason: "interrupted" }], state);
      for (const team of [1, 0]) {
        game.viewerTeam = team;
        poses.push(!!game.presentedChampion(jana).cast);
        const root = document.createElement("div");
        const overlay = new Overlay(root, document.createElement("canvas"), new PerspectiveCamera());
        overlay.toScreen = () => ({ visible: true, x: 0, y: 0 });
        overlay.addChampion(jana, "Jana", team === 0);
        overlay.update(state, 1 / 60, true, u => u, () => 2, undefined, new Set());
        bars.push(root.querySelector(".cast").style.visibility);
      }
      game.viewerTeam = 1;
    }
    return { sounds, poses, bars };
  });
  expect(result.sounds).toEqual([]);
  expect(result.poses).toEqual([false, true, false, true, false, true]);
  expect(result.bars).toEqual(["hidden", "visible", "hidden", "visible", "hidden", "visible"]);
});

test("reference kits keep their poses, drum order and impact cues on the shipped models", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, { GameView }] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"),
      import("/src/game/render/characters.ts"), import("/@id/@smash/sim"), import("/src/game/render/GameView.ts"),
    ]);
    const ids = ["cairn", "pyra", "tally", "hush", "solara", "grakk", "trill", "quill", "lune", "gochu", "nagi", "haul", "fold", "wick", "feint", "gulp", "latch", "borza", "ferro"];
    await Promise.all(ids.map(id => ch.loadCharacter(id)));
    const missing = [];
    for (const id of ids) {
      const setup = ch.modelAnim(id);
      const { clips } = ch.characterModel(id);
      for (const key of Object.keys(setup.abilities)) {
        const entry = ch.abilityClip(setup, key);
        for (const name of [entry.clip, entry.lastRound, entry.charge, entry.carry, entry.toss, entry.rise, entry.leap, entry.alternate, entry.empowered?.clip]) {
          if (name && !clips.some(c => c.name === name && c.validate())) missing.push([key, name]);
        }
      }
    }
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: ["tally", "grakk"].map(champion => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const me = sim.championOfSlot(state, 0);
    Object.assign(me, { x: -2, z: 0, energy: 100 });
    Object.assign(sim.championOfSlot(state, 1), { x: 2, z: 0 });
    const particles = new Particles();
    const view = new ChampionView(me, true, particles);
    const calls = [], actions = [], jumps = [];
    const game = Object.assign(Object.create(GameView.prototype), {
      viewerSlot: 0, viewerTeam: 0, champs: new Map([[me.id, view]]), castSounds: new Map(), flights: new Map(),
      fx: { claims: () => false, kitEvent() {}, wave() {}, maul: { play() {} } }, particles, overlay: { deny() {} },
      sound(id) { if (id) calls.push(id); }, palette: () => [[], []], unseen: () => false,
      spine: { play: () => true }, combatLight: { power() {} }, hexOf: () => 0,
    });
    const hand = view.root.getObjectByName("RightHand");
    let previous;
    for (let i = -5; i < 140; i++) {
      const press = [0, 11, 22, 33, 44, 55, 68].includes(i);
      const input = { ...sim.emptyInput(), press: press ? ["primary"] : [], aim: { x: 2, z: 0 } };
      const batch = sim.step(state, [input, sim.emptyInput()]);
      game.handle(batch.filter(e => e.t === "abilityFire" || e.t === "magazineFull"), state);
      game.denied(batch, state);
      view.update(me, { x: 0, z: 0, face: 0 }, (i + 5) / 60, 1 / 60);
      const pt = hand.getWorldPosition(hand.position.clone());
      if (press && i > 0 && i < 60) jumps.push(pt.distanceTo(previous));
      if (batch.some(e => e.t === "abilityFire")) actions.push(view.animator.current);
      previous = pt;
    }
    const common = { x: 0, z: 0, unit: me.id, owner: me.id };
    game.handle([
      { ...common, t: "projectileEnd", id: 42, reason: "split", abilityId: "pyra.fireball", team: 0 },
      { ...common, t: "smash", abilityId: "cairn.maul", empowered: false, radius: 1.8 },
      { ...common, t: "smash", abilityId: "cairn.maul", empowered: true, radius: 2.8 },
      { ...common, t: "statusEnd", status: "tied", reason: "expired" },
      { ...common, t: "statusEnd", status: "tied", reason: "snapped" },
      { ...common, t: "projectileEnd", id: 43, reason: "blocked", abilityId: "tally.lasso", team: 0 },
      { ...common, t: "projectileEnd", id: 44, reason: "blocked", abilityId: "tally.lasso", team: 0, obstacle: "crate" },
      { ...common, t: "projectilePierce", id: 45, abilityId: "tally.longshot", team: 0, obstacle: "wood" },
      { ...common, t: "projectilePierce", id: 45, abilityId: "tally.longshot", team: 0 },
    ], state);
    return { missing, calls, actions, jumps };
  });
  expect(result.missing).toEqual([]);
  expect(result.actions).toEqual(["quick", "quick", "quick", "quick", "quick", "last"]);
  expect(Math.max(...result.jumps)).toBeLessThan(0.15);
  expect(result.calls).toEqual(["brass_1", "brass_2", "brass_3", "brass_4", "brass_5", "brass_6",
    "drum_empty", "drum_ready", "wisp_split", "maul", "maul_charged", "cable_snap", "stone_hit", "heavy_hit"]);
});

test("body contacts distinguish wood, stone, raised walls, spikes and an anchor", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ GameView }, { Kit }, { Particles }, sim] = await Promise.all([
      import("/src/game/render/GameView.ts"), import("/src/game/render/vfx/kit.ts"),
      import("/src/game/render/Particles.ts"), import("/@id/@smash/sim"),
    ]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: ["pyra", "haul"].map(champion => ({ champion, controller: "human" })) });
    const victim = sim.championOfSlot(state, 0);
    const anchor = sim.companionOf(state, sim.championOfSlot(state, 1));
    const calls = [], reactions = [];
    const game = Object.assign(Object.create(GameView.prototype), {
      viewerSlot: 0, viewerTeam: 0, champs: new Map([[victim.id, { react(kind) { reactions.push(kind); } }]]),
      fx: { claims: () => true, kitEvent() {}, wave() {}, colosseum: { slam() {} }, kit: new Kit(new Particles()) },
      camTarget: { x: 0, z: 0 }, feel: { shake: 0, kickMax: 0 }, kick: { hit() {} }, lastImpactFlash: -Infinity,
      shakeAt() {}, overlay: { floatText() {} }, sound(id) { calls.push(id); },
    });
    const common = { unit: victim.id, x: victim.x - 0.7, z: victim.z, stacks: 0 };
    for (const kind of ["wood", "stone", "wall", "spikes", "anchor"]) {
      const into = kind === "anchor" ? { kind: "unit", id: anchor.id } : { kind: "obstacle", id: state.nextId++ };
      if (into.kind === "obstacle") state.obstacles.push({ id: into.id, kind });
      game.handle([{ ...common, t: kind === "wood" ? "bump" : "slam", into }], state);
    }
    return { calls, reactions };
  });
  expect(result.calls).toEqual(["wood_contact", "wall_contact", "wall_contact", "iron_contact", "anchor_clang"]);
  expect(result.reactions).toEqual(["wood", "wall", "wall", "wall", "wall"]);
});

test("wing joints, Vigil finale, shield hold and Bloom follow the actual simulation", async ({ page }) => {
  const out = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, { GameView }, content] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"), import("/src/game/render/characters.ts"),
      import("/@id/@smash/sim"), import("/src/game/render/GameView.ts"), import("/@id/@smash/content"),
    ]);
    await Promise.all(["hush", "grakk", "solara"].map(ch.loadCharacter));
    const particles = new Particles();
    function run(id, slot, { cancel, disc, tap } = {}) {
      const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
        players: [id, "grakk"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      const me = sim.championOfSlot(state, 0);
      Object.assign(me, { x: -2, z: 0, energy: 100, face: Math.PI / 2 });
      Object.assign(sim.championOfSlot(state, 1), { x: 2, z: 0 });
      me.hp -= 60;
      const view = new ChampionView(me, true, particles);
      const calls = [], frames = [];
      const game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot: 0, viewerTeam: 0, champs: new Map([[me.id, view]]), particles,
        fx: { claims: () => false, kitEvent() {}, wave() {}, disc() {} }, spine: { play: () => false },
        sound(key) { if (key) calls.push(key); }, combatLight: { heal() {} }, overlay: { floatHeal() {} },
      });
      const wing = view.root.getObjectByName("WingL");
      const other = id === "hush" && ch.characterModel(id).model.getObjectByName("WingL");
      const rest = wing?.quaternion.clone();
      let swing = 0;
      for (let i = -17; i <= 155; i++) {
        const input = { ...sim.emptyInput(), aim: { x: -1.6, z: 0 }, cancel: i === cancel,
          press: i === -17 && disc ? ["companion"] : i === 0 ? [slot] : [],
          held: !tap && i >= 0 && slot === "secondary" ? [slot] : [] };
        const batch = sim.step(state, [input, sim.emptyInput()]);
        for (const e of batch) if (e.t === "abilityFire") view.attack(content.abilityById(e.abilityId));
        game.handle(batch.filter(e => ["nova", "channelTick", "channelEnd", "heal"].includes(e.t)), state);
        view.update(me, me, (i + 17) / 60, 1 / 60);
        if (wing) swing = Math.max(swing, rest.angleTo(wing.quaternion));
        if (i >= 0) frames.push([view.animator.current, view.animator.progress]);
      }
      return { calls, swing, isolated: other && rest.angleTo(other.quaternion) < 1e-5, frames };
    }
    return {
      vigil: run("hush", "ultimate"), interrupted: run("hush", "ultimate", { cancel: 33 }),
      guard: run("grakk", "q", { cancel: 22 }), bloom: run("solara", "secondary"),
      disc: run("solara", "secondary", { disc: true }), tap: run("solara", "secondary", { tap: true }),
    };
  });
  expect(out.vigil.swing).toBeGreaterThan(0.25);
  expect(out.vigil.isolated).toBe(true);
  expect(out.vigil.calls).toEqual([...Array(6).fill("vigil_pulse"), "vigil_sleep"]);
  expect(out.interrupted.calls).toEqual(["vigil_pulse", "vigil_pulse"]);
  expect(out.guard.frames[6]).toEqual(["guard", 1]);
  expect(out.guard.frames[21]).toEqual(["guard", 1]);
  expect(out.guard.frames[22][0]).toBeNull();
  expect(out.bloom.frames[23][1]).toBeCloseTo(0.5, 1);
  expect(out.bloom.calls).toEqual(["sun_heal"]);
  expect(out.disc.calls).toEqual(["sun_heal"]);
  expect(out.tap.calls).toEqual(["sun_heal"]);
  expect(out.tap.frames[16][0]).toBe("gift");
});

test("a note resolves on the right side, a blocked note never confirms a cooldown hit", async ({ page }) => {
  const out = await page.evaluate(async () => {
    const [{ GameView }, sim, { HitSequence }] = await Promise.all([
      import("/src/game/render/GameView.ts"), import("/@id/@smash/sim"), import("/src/game/render/impactMotion.ts"),
    ]);
    function exchange(slot, friend = false, block = false, melee = false) {
      const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
        players: [melee ? "grakk" : "trill", "grakk", "solara", "cairn"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      const [me, foe, ally, far] = [0, 1, 2, 3].map(i => sim.championOfSlot(state, i));
      Object.assign(me, { x: -2, z: 0, face: Math.PI / 2, energy: 100 });
      Object.assign(foe, { x: melee ? 0 : 2, z: 0, face: -Math.PI / 2 });
      Object.assign(ally, { x: 0, z: friend ? 0 : 8 });
      Object.assign(far, { x: 8, z: 8 });
      const calls = [], reactions = [], targets = [];
      const game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot: 0, viewerTeam: 0, champs: new Map([[foe.id, { hits: new HitSequence(), flash() {}, react(kind) { reactions.push(kind); } }]]),
        flights: new Map(), lastHit: new Map(), feel: {}, hitKick() {}, combatLight: { hit() {}, block() {} },
        fx: { claims: () => false, kitEvent() {}, returnedShot() {}, boom() {}, wave() {} }, particles: { contact() {}, emit() {} },
        unseen: () => false, overlay: { floatDamage() {}, floatText() {} }, spine: { play: () => true },
        sound(key) { if (key) calls.push(key); },
      });
      const include = new Set(["shieldBlock", "throughAlly", "damage", "shotJump", "projectileEnd", "projectilePierce", "tone", "statusEnd"]);
      // Follow the guard through its release. Grakk receives the stored shield when the stance ends.
      for (let i = -4; i < 90; i++) {
        const press = (key, to) => ({ ...sim.emptyInput(), aim: { x: to.x, z: 0 }, press: i === 0 && key ? [key] : [] });
        const batch = sim.step(state, [press(slot, foe), press(block ? "q" : null, me), sim.emptyInput(), sim.emptyInput()]);
        for (const e of batch) {
          if (e.t === "tone") targets.push(e.target === ally.id ? "ally" : e.target === foe.id ? "foe" : "other");
        }
        game.handle(batch.filter(e => include.has(e.t)), state);
      }
      return { calls, reactions, targets };
    }
    return [exchange("primary", true), exchange("primary"), exchange("secondary"),
      exchange("primary", false, true), exchange("primary", false, true, true), exchange("e", false, true)];
  });
  // Note plays the same first tone on either target. Aria still plays the two sides in order.
  expect(out.map(x => x.targets)).toEqual([["ally"], ["foe"], [], [], [], []]);
  expect(out.slice(0, 3).map(x => x.calls)).toEqual([["trill_tone_1"], ["trill_tone_1"], ["tempo_down", "tempo_up"]]);
  for (const blocked of out.slice(3)) {
    expect(blocked.calls).toEqual(["shield_stop", "shield_punish"]);
    expect(blocked.reactions).toEqual(["guard"]);
  }
});

test("a fan hits once, Moonshard stays extended, steam stays behind and stitches follow actual pins", async ({ page }) => {
  const out = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, { GameView }, { Kit }] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"), import("/src/game/render/characters.ts"),
      import("/@id/@smash/sim"), import("/src/game/render/GameView.ts"), import("/src/game/render/vfx/kit.ts"),
    ]);
    await Promise.all(["quill", "lune", "gochu", "nagi"].map(ch.loadCharacter));
    const particles = new Particles();
    function run(id, slot, { cancel, distance = 4, spool, hidden } = {}) {
      const state = sim.createMatch({ mode: "duel", seed: 21, testGround: true,
        players: [id, "grakk"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      state.obstacles = []; // Keep the far target clear of the training crate.
      const u = sim.championOfSlot(state, 0), foe = sim.championOfSlot(state, 1);
      Object.assign(u, { x: -2, z: 0, energy: 100, face: Math.PI / 2 });
      Object.assign(foe, { x: -2 + distance, z: 0 });
      const view = new ChampionView(u, true, particles);
      const calls = [], releases = [], frames = [], contacts = [];
      let tick;
      const game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot: 0, viewerTeam: 0, champs: new Map([[u.id, view]]), quillContacts: new Map(),
        castSounds: new Map(), flights: new Map(), hidden: new Set(), particles,
        unseen: () => !!hidden, shakeAt() {}, combatLight: { power() {} }, spine: { play: () => true },
        fx: { kit: new Kit(particles), claims: () => false, kitEvent() {}, returnedShot() {}, wave() {}, disc() {}, boom() {}, cone() {}, kitCode: () => true },
        sound(key, x, z, volume) { if (key) calls.push({ key, tick, x, z, volume }); },
      });
      const include = new Set(["abilityFire", "burstShot", "barbs", "lighten", "projectileEnd", "groundBurst", "stitch"]);
      for (tick = -24; tick <= 215; tick++) {
        if (tick === 0 && spool) {
          for (const x of [3, 4]) u.sewing.pins.push({ x, z: 0, left: 4, id: state.nextId++ });
        }
        const input = { ...sim.emptyInput(), press: tick === -20 && spool ? ["companion"] : tick === 0 ? [slot] : [],
          aim: tick < 0 && spool ? { x: -2, z: 3 } : { x: foe.x, z: foe.z }, cancel: tick === cancel };
        if ((id === "gochu" || id === "lune") && slot === "mobility" && tick > 0 && tick < 50)
          input.move = { x: 0, z: 1 };
        if (id === "gochu" && slot === "q" && tick > 0) input.move = { x: 0, z: 1 };
        if (id === "lune" && slot === "mobility" && tick === 13) input.press = ["primary"];
        const batch = sim.step(state, [input, sim.emptyInput()]);
        for (const e of batch) {
          if (e.t === "projectileEnd" && e.quillHit) contacts.push(e.quillHit.salvo);
          if (e.t === "castCancel") view.cancelCast(e.abilityId);
        }
        game.handle(batch.filter(e => include.has(e.t)), state);
        game.flushQuills(state);
        view.update(u, u, (tick + 24) / 60, 1 / 60);
        if (batch.some(e => e.t === "abilityFire" || e.t === "burstShot")) releases.push(view.animator.progress);
        if (tick >= 0) frames.push([view.animator.current, view.animator.base.lower.getClip().name]);
      }
      return { calls, releases, contacts, frames, z: u.z };
    }
    return {
      fan: run("quill", "primary"), far: run("quill", "primary", { distance: 6.9 }), hidden: run("quill", "primary", { hidden: true }),
      volley: run("lune", "primary"), stop: run("lune", "primary", { cancel: 16 }), beam: run("lune", "mobility"),
      ring: run("lune", "e"), repulse: run("lune", "q"), steam: run("gochu", "q"), toss: run("gochu", "e"), scurry: run("gochu", "mobility"),
      stitch: run("nagi", "ultimate"), cut: run("nagi", "ultimate", { cancel: 12 }), recall: run("nagi", "secondary", { spool: true }),
    };
  });
  const matching = (result, key) => result.calls.filter(c => c.key === key);
  const times = (result, key) => matching(result, key).map(c => c.tick);
  expect(out.fan.contacts).toHaveLength(5);
  expect(new Set(out.fan.contacts).size).toBe(1);
  expect(matching(out.fan, "spine_hit")).toHaveLength(1);
  expect(matching(out.fan, "barb_1")).toHaveLength(1);
  expect(out.far.contacts).toHaveLength(3);
  expect(matching(out.far, "spine_hit")[0].volume).toBeLessThan(matching(out.fan, "spine_hit")[0].volume);
  expect(matching(out.hidden, "spine_hit")).toHaveLength(0);
  expect(out.volley.releases).toHaveLength(3);
  for (const phase of out.volley.releases) expect(phase).toBeGreaterThanOrEqual(0.39);
  expect(out.volley.calls.filter(c => c.key.startsWith("shard_")).map(c => c.key)).toEqual(["shard_1", "shard_2", "shard_3"]);
  expect(out.stop.releases).toHaveLength(1);
  expect(out.beam.frames[20][0]).toBe("beam");
  expect(out.beam.frames[125][1]).toBe("idle.lower");
  expect(times(out.ring, "moonlight_3")).toHaveLength(1);
  expect(times(out.repulse, "moon_push")[0] - times(out.repulse, "moon_mark")[0]).toBeGreaterThanOrEqual(20);
  expect(times(out.steam, "steam")).toEqual([0]);
  expect(matching(out.steam, "steam")[0].z).toBe(0);
  expect(out.steam.z).toBeGreaterThan(1);
  expect(out.toss.frames[6][0]).toBe("toss");
  expect(out.scurry.frames[3][1]).toBe("sidestep.lower");
  expect(out.scurry.frames[19][1]).not.toBe("sidestep.lower");
  expect(out.beam.releases).toHaveLength(1);
  expect(times(out.stitch, "silk_pin")).toHaveLength(1);
  expect(times(out.stitch, "silk_pull")).toEqual([]);
  expect(times(out.cut, "silk_pin")).toEqual([]);
  expect(times(out.cut, "silk_pull")).toEqual([]);
  expect(times(out.recall, "silk_out")).toHaveLength(2);
  expect(times(out.recall, "silk_back")).toHaveLength(2);
  expect(times(out.recall, "silk_second")).toHaveLength(1);
});

test("a miss has no catch, a seal holds on time, and a mirrored shot has one shared origin", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, { GameView }, { Kit }] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"), import("/src/game/render/characters.ts"),
      import("/@id/@smash/sim"), import("/src/game/render/GameView.ts"), import("/src/game/render/vfx/kit.ts"),
    ]);
    await Promise.all(["haul", "wick", "feint"].map(ch.loadCharacter));
    const particles = new Particles();
    function scene(id, slot, miss = false) {
      const state = sim.createMatch({ mode: "duel", seed: 21, testGround: true,
        players: [id, "grakk"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      state.obstacles = [];
      const u = sim.championOfSlot(state, 0), foe = sim.championOfSlot(state, 1);
      Object.assign(u, { x: -2, z: 0, energy: 100, face: Math.PI / 2 });
      Object.assign(foe, { x: 0, z: 0 });
      const view = new ChampionView(u, true, particles);
      const calls = [], frames = [], game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot: 0, viewerTeam: 0, champs: new Map([[u.id, view]]), castSounds: new Map(), doubles: new Map(),
        hidden: new Set(), particles, shakeAt() {}, combatLight: { power() {} }, spine: { play: () => true },
        fx: { kit: new Kit(particles), claims: () => false, kitEvent() {}, wave() {}, disc() {}, cone() {}, kitCode: () => true },
        sound(key, x) { if (key) calls.push([key, x]); },
      });
      if (id === "feint") {
        game.viewerSlot = game.viewerTeam = 1;
        const copy = sim.companionOf(state, u);
        Object.assign(copy, { x: 4, z: 0, echo: 0.5, dead: false });
        const cast = { unit: u.id, slot, abilityId: "feint.pincer" };
        game.handle([{ ...cast, t: "castStart" }, { ...cast, t: "abilityFire", x: u.x, z: 0, aimX: 0, aimZ: 0 }], state);
        copy.echo = 0;
        game.handle([{ ...cast, t: "castStart" }], state);
        return calls;
      }
      const include = new Set(["abilityFire", "heaveGrab", "heaveThrow", "statusEnd"]);
      for (let i = -5; i < 100; i++) {
        const input = { ...sim.emptyInput(), press: i === 0 ? [slot] : [], aim: { x: miss ? -7 : 0, z: 0 } };
        const batch = sim.step(state, [input, sim.emptyInput()]);
        game.handle(batch.filter(e => include.has(e.t)), state);
        view.update(u, u, (i + 5) / 60, 1 / 60);
        if (i >= 0) frames.push([view.animator.current, view.animator.progress, !!u.status.block]);
      }
      return { calls: calls.map(c => c[0]), frames };
    }
    return { hit: scene("haul", "ultimate"), miss: scene("haul", "ultimate", true),
      seal: scene("wick", "q"), volley: scene("feint", "secondary") };
  });
  expect(result.hit.calls).toEqual(["scoop", "heave_grip", "heave_toss"]);
  expect(result.miss.calls).toEqual(["scoop"]);
  expect(result.hit.frames[30][0]).toBe("lift");
  expect(result.hit.frames[81][0]).toBe("pitch");
  expect(result.miss.frames.some(([name]) => name === "lift" || name === "pitch")).toBe(false);
  expect(result.seal.calls).toEqual(["wax_seal", "seal_cool"]);
  const held = result.seal.frames.filter(f => f[2]);
  expect(held[0][0]).toBe("seal");
  expect(held[0][1]).toBeCloseTo(1);
  expect(held.at(-1)[1]).toBeLessThan(0.82);
  expect(result.volley).toEqual([["feather_draw", 1], ["feather_pincer", 1], ["feather_draw", -2]]);
});

test("a fold has separate intake and exit sounds and a candle only warns while still burning", async ({ page }) => {
  const out = await page.evaluate(async () => {
    const [{ GameView }, sim] = await Promise.all([import("/src/game/render/GameView.ts"), import("/@id/@smash/sim")]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: ["fold", "wick"].map(champion => ({ champion, controller: "human" })) });
    const u = sim.championOfSlot(state, 0), source = sim.championOfSlot(state, 1).id;
    const calls = [], directions = [];
    const game = Object.assign(Object.create(GameView.prototype), {
      viewerSlot: 0, viewerTeam: 0, flights: new Map(), palette: () => [[], []], hexOf: () => 0,
      fx: { claims: () => false, kitEvent() {}, wave() {} }, particles: { emit(x, y, z, o) { if (o.dx) directions.push(o.dx); } },
      unseen: () => false, shakeAt() {}, sound(id) { calls.push(id); },
    });
    const at = { x: 1, z: 0, unit: u.id, source };
    const end = { ...at, t: "projectileEnd", reason: "swallowed", id: 5, team: 1 };
    const warn = { ...at, t: "doomWarning" };
    game.handle([end, { ...end, well: 0 }, { ...at, t: "wellPass", dx: -1, dz: 0 },
      { ...at, t: "wellReturn" }, warn], state);
    u.status.doom = { source, time: 0.5 };
    game.handle([warn], state);
    u.status.doom.time = 3;
    game.handle([warn, { ...at, t: "doomBurst", outlived: true }, { ...at, t: "doomBurst", snuffed: true },
      { ...at, t: "doomBurst" }], state);
    return { calls, directions };
  });
  expect(out.directions).toEqual([-1]);
  expect(out.calls).toEqual(["pleat_in", "pleat_out", "pleat_return", "hex_warn", "hex_fade", "hex_snuff", "hex_burst"]);
});

test("draw and guard poses follow the clock, landings recover, and the Core can be recalled during deployment", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, { GameView }] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"), import("/src/game/render/characters.ts"),
      import("/@id/@smash/sim"), import("/src/game/render/GameView.ts"),
    ]);
    await Promise.all(["gulp", "latch", "borza", "ferro"].map(ch.loadCharacter));
    const particles = new Particles();
    function run(id, slot, hold = 0, command = false, cancel = false) {
      const state = sim.createMatch({ mode: "duel", seed: 21, testGround: true,
        players: [id, "grakk"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      state.obstacles = [];
      const u = sim.championOfSlot(state, 0), foe = sim.championOfSlot(state, 1);
      Object.assign(u, { x: -2, z: 0, energy: 100, face: Math.PI / 2 });
      Object.assign(foe, { x: 1, z: 0 });
      const view = new ChampionView(u, true, particles), frames = [], calls = [];
      const game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot: 0, viewerTeam: 0, champs: new Map([[u.id, view]]), castSounds: new Map(), counterSounds: new Map(),
        doubles: new Map(), pets: new Map(), hidden: new Set(), particles, shakeAt() {}, combatLight: { power() {} },
        spine: { play: () => true }, fx: { claims: () => false, kitEvent() {}, wave() {}, disc() {}, cone() {}, kitCode: () => true },
        overlay: { floatText() {} },
        sound(key) { if (key) { calls.push(key); return () => calls.push("stop " + key); } },
      });
      const include = new Set(["castStart", "castCancel", "abilityFire", "companionLeave", "companionWhistle", "companionAttack"]);
      for (let i = -12; i <= 95; i++) {
        const input = { ...sim.emptyInput(), aim: { x: 1, z: 0 }, press: i === 0 ? [slot] : i === 33 && command ? ["companion"] : [],
          held: i >= 0 && i < hold ? [slot] : [], cancel: cancel && i === 40 };
        const batch = sim.step(state, [input, sim.emptyInput()]);
        game.handle(batch.filter(e => include.has(e.t)), state);
        const pet = sim.companionOf(state, u);
        view.stowed = !!pet && sim.onField(pet);
        view.update(u, u, (i + 12) / 60, 1 / 60);
        if (i >= 0) frames.push({ clip: view.animator.current, progress: view.animator.progress,
          height: view.body.scale.y, core: view.stowBone?.scale.x, pouch: view.throatPuff });
      }
      return { calls, frames };
    }
    // Sample actual world rotations above the shoulder, including the seam in both directions.
    function carry(speed, heading) {
      const state = sim.createMatch({ mode: "duel", seed: 21, testGround: true,
        players: ["borza", "grakk"].map(champion => ({ champion, controller: "human" })) });
      const view = new ChampionView(sim.championOfSlot(state, 0), true, particles);
      const a = view.animator, bow = view.root.getObjectByName("Crossbow");
      a.locomote(speed, "idle", heading);
      a.update(0.4);
      const q = bow.getWorldQuaternion(bow.quaternion.clone());
      const last = q.clone();
      let max = 0;
      for (let i = 0; i < 100; i++) {
        a.update(1 / 60);
        bow.getWorldQuaternion(q);
        max = Math.max(max, q.angleTo(last));
        last.copy(q);
      }
      return max * 180 / Math.PI;
    }
    return { carry: [carry(6.62, 0), carry(6.62, Math.PI), carry(2.09, 0)],
      draw: run("borza", "secondary", 90, true), cancel: run("borza", "secondary", 90, true, true),
      tap: run("borza", "secondary"), hunter: run("borza", "companion", 0, true), guard: run("latch", "q"),
      flop: run("gulp", "mobility"), pop: run("gulp", "primary"), core: run("ferro", "companion", 0, true) };
  });
  expect(Math.max(...result.carry)).toBeLessThan(10);
  expect(result.draw.frames[33].clip).toBe("tension");
  expect(result.draw.frames[33].progress).toBeCloseTo(0.47, 1);
  expect(result.draw.frames[60].progress).toBeGreaterThan(0.8);
  expect(result.draw.calls).toContain("hunt_full");
  expect(result.tap.calls).toEqual(["hunt_tension", "stop hunt_tension", "hunt_loose"]);
  expect(result.cancel.calls).toContain("stop hunt_tension");
  expect(result.cancel.calls).not.toContain("hunt_full");
  expect(result.cancel.calls).not.toContain("hunt_loose");
  expect(result.hunter.calls).toEqual(expect.arrayContaining(["hunt_whistle", "hunt_redirect", "hunt_pounce"]));
  expect(result.guard.frames[6].progress).toBeCloseTo(1);
  expect(result.guard.frames[40].clip).toBe("guard");
  expect(result.flop.frames[33].height).toBeLessThan(result.flop.frames[0].height * 0.9);
  expect(result.flop.frames[60].height).toBeCloseTo(result.flop.frames[0].height);
  expect(result.pop.frames[10].pouch).toBeGreaterThan(1.1);
  expect(result.core.frames[18].core).toBe(0);
  expect(result.core.frames[33].clip).toBe("recall");
  expect(result.core.frames[60].core).toBeGreaterThan(0.9);
  expect(result.core.calls).toEqual(["ferro_core", "ferro_recall"]);
});

test("two simultaneous five-disc fans each sound once per phase, even across separate batches", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ GameView }, sim] = await Promise.all([import("/src/game/render/GameView.ts"), import("/@id/@smash/sim")]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: [0, 1].map(() => ({ champion: "ferro", controller: "human" })) });
    state.phase = "fight";
    state.obstacles = [];
    const shooters = [0, 1].map(i => sim.championOfSlot(state, i));
    shooters.forEach((u, i) => Object.assign(u, { x: -4, z: i ? 5 : -5, energy: 100, face: Math.PI / 2 }));
    const calls = [], phases = [];
    const game = Object.assign(Object.create(GameView.prototype), {
      viewerSlot: 0, viewerTeam: 0, discSounds: new Map(), fx: { claims: () => false, kitEvent() {} },
      sound(id, x, z, volume, emitter) { calls.push([id, emitter]); },
    });
    for (let i = 0; i < 205; i++) {
      const inputs = shooters.map(u => ({ ...sim.emptyInput(), aim: { x: 5, z: u.z }, press: i === 0 ? ["ultimate"] : [] }));
      for (const e of sim.step(state, inputs)) {
        if (e.t !== "discPhase") continue;
        phases.push([e.owner, e.phase]);
        game.handle([e], state);
      }
    }
    return shooters.map(u => ({ calls: calls.filter(c => c[1] === u.id).map(c => c[0]), locks: phases.filter(([owner, p]) => owner === u.id && p === "lock").length }));
  });
  for (const shooter of result) {
    expect(shooter.locks).toBe(5);
    expect(shooter.calls).toEqual(["ferro_lock", "ferro_collapse", "ferro_catch"]);
  }
});

test("mouth contents and web traversal have separate cues and a passenger can leave silently", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ GameView }, sim] = await Promise.all([import("/src/game/render/GameView.ts"), import("/@id/@smash/sim")]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: ["gulp", "latch"].map(champion => ({ champion, controller: "human" })) });
    const mouth = { unit: sim.championOfSlot(state, 0).id, x: 1, z: 0 };
    const web = { unit: sim.championOfSlot(state, 1).id, x: 2, z: 0, abilityId: "latch.dragline" };
    const calls = [];
    const game = Object.assign(Object.create(GameView.prototype), {
      viewerSlot: 0, viewerTeam: 0, fx: { claims: () => false, kitEvent() {}, wave() {}, strand() {} },
      particles: { emit() {} }, unseen: () => false, sound(id) { calls.push(id); },
    });
    game.handle([
      ...["shots", "gulp", "ally", "crate"].map(what => ({ ...mouth, t: "swallow", what, target: -1 })),
      ...[["shots", "spit"], ["gulp", "spit"], ["crate", "drop"], ["gulp", "cough"], ["ally", "out"]]
        .map(([what, how]) => ({ ...mouth, t: "spit", what, how })),
      { ...web, t: "tether", perch: true }, { ...web, t: "perch" }, { ...web, t: "touchDown" },
    ], state);
    return calls;
  });
  expect(result).toEqual(["gulp_shot", "gulp_chomp", "gulp_carry", "gulp_crate",
    "gulp_spray", "gulp_eject", "gulp_drop", "gulp_cough", "web_taut", "web_hang", "web_land"]);
});

test("a replayed draw never plays the defeat sting for either team", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ GameView }, sim] = await Promise.all([import("/src/game/render/GameView.ts"), import("/@id/@smash/sim")]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
      players: ["gulp", "latch"].map(champion => ({ champion, controller: "human" })) });
    return [0, 1].map(viewerSlot => {
      const calls = [];
      const game = Object.assign(Object.create(GameView.prototype), {
        viewerSlot, viewerTeam: sim.championOfSlot(state, viewerSlot).team, fx: { claims: () => false, kitEvent() {} },
        cb: { message() { calls.push("message"); } }, sound(id) { calls.push(id); },
      });
      for (const winner of [0, -1, 1]) game.handle([{ t: "roundEnd", winner, score: [1, 1] }], state);
      return calls;
    });
  });
  expect(result).toEqual([["round_win", "message", "round_lose"], ["round_lose", "message", "round_win"]]);
});

test("all fighters recover after a fall and Ferro's field goes dark until respawn", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ ChampionView }, { Particles }, ch, sim, content] = await Promise.all([
      import("/src/game/render/Units.ts"), import("/src/game/render/Particles.ts"), import("/src/game/render/characters.ts"),
      import("/@id/@smash/sim"), import("/@id/@smash/content"),
    ]);
    await Promise.all(content.playableChampions.map(c => ch.loadCharacter(c.id)));
    const particles = new Particles(), failures = [], field = [];
    for (const { id } of content.playableChampions) {
      const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
        players: [id, "grakk"].map(champion => ({ champion, controller: "human" })) });
      const u = sim.championOfSlot(state, 0), view = new ChampionView(u, true, particles);
      const scene = new view.root.constructor();
      scene.add(view.root);
      const pose = { x: 0, z: 0, face: 1.15 };
      function frame(i) {
        view.update(u, pose, i / 60, 1 / 60);
        scene.updateMatrixWorld(true);
        scene.traverse(obj => {
          if (!obj.matrixWorld.elements.every(Number.isFinite)) throw new Error(id + " invalid pose " + i);
          if (id === "ferro" && obj.isInstancedMesh && obj.material.uniforms?.strength && [29, 149, 179].includes(i))
            field.push(obj.visible && obj.material.uniforms.strength.value > 0);
        });
      }
      for (let i = 0; i < 30; i++) frame(i);
      u.dead = true;
      view.startRagdoll(scene, { x: -2, z: 1, up: 2 }, { collide: () => null, impact() {} }, pose);
      for (let i = 30; i < 150; i++) frame(i);
      if (!view.ragdolling) failures.push(id);
      u.dead = false;
      for (let i = 150; i < 180; i++) frame(i);
      if (view.ragdolling || !view.ring.visible) failures.push(id);
      view.dispose();
    }
    return { failures, field };
  });
  expect(result.failures).toEqual([]);
  expect(result.field).toEqual([true, false, true]);
});

test("selection keeps the roster still and opens the actual skill from a combo", async ({ page }) => {
  test.setTimeout(135_000);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.setViewportSize({ width: 1366, height: 768 });
  await page.goto("/?lang=ru", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => !document.querySelector(".loading") || document.querySelector(".loading.gate"), null, { timeout: 90_000 });
  if (await page.locator(".loading.gate").count()) await page.locator(".loading.gate").click();
  await expect(page.locator(".loading")).toHaveCount(0);
  const toggle = page.locator(".combo-toggle");
  const roster = page.locator(".champs");
  const before = await roster.boundingBox();
  const positions = () => roster.locator("button").evaluateAll(buttons => buttons.map(b => [b.offsetLeft, b.offsetTop]));
  const original = await positions();
  await expect(roster.locator(".roster-group h2")).toHaveCount(3);
  for (const group of ["melee", "ranged", "support"]) {
    const rows = await roster.locator(`.${group} button`).evaluateAll(buttons => {
      const counts = new Map();
      for (const button of buttons) counts.set(button.offsetTop, (counts.get(button.offsetTop) ?? 0) + 1);
      return [...counts.values()];
    });
    expect(rows).toHaveLength(group === "ranged" ? 2 : 1);
    expect(Math.max(...rows)).toBeLessThanOrEqual(6);
  }
  await expect(page.locator(".kit-slot.companion .blk")).toHaveCount(1);
  await expect(page.locator(".kit-slot.ultimate .blk")).toHaveCount(4);
  await page.keyboard.down("Shift");
  await expect(page.locator(".kit-slot.mobility .blk")).toHaveCount(1);
  await page.keyboard.up("Shift");
  await expect(page.locator(".kit-slot.mobility .blk")).toHaveCount(0);
  await expect(roster.locator(".support").getByText("Solara")).toBeVisible();
  await expect(roster.locator(".ranged").getByText("Pyra")).toBeVisible();
  await expect(roster.locator(".melee").getByText("Grakk")).toBeVisible();
  await toggle.click();
  await expect(page.locator(".combo-row")).toHaveCount(2);
  await expect(page.locator(".combo-move kbd")).toHaveText(["E", "ПКМ", "R", "E", "ПКМ"]);
  expect(await roster.boundingBox()).toEqual(before);
  expect(await positions()).toEqual(original);
  await page.locator(".combo-move").nth(2).press("Enter");
  await expect(page.locator(".kit-info b").first()).toHaveText("Wisp");
  await expect(page.locator(".kit-slot.companion button")).toBeFocused();
  await toggle.click();
  await roster.getByRole("button", { name: "Ferro", exact: true }).click();
  await expect(page.locator(".combo-move kbd")).toHaveText(["E", "ПКМ", "R", "E", "ЛКМ"]);
  await roster.getByRole("button", { name: "Efua", exact: true }).click();
  await expect(page.locator(".combo-move kbd")).toHaveText(["E", "ПКМ", "R", "ЛКМ", "Q"]);
  // Random stands under every group, and picking it moves nothing.
  const random = page.locator(".champ-random");
  const support = await roster.locator(".support").boundingBox();
  const plate = await random.boundingBox();
  expect(plate.y).toBeGreaterThanOrEqual(support.y + support.height);
  expect(plate.width).toBeCloseTo(before.width, 0);
  await random.click();
  await expect(page.locator(".hero-name").first()).toHaveText("Случайный");
  await expect(toggle).toBeHidden();
  await expect(page.locator(".hero-combos")).toBeHidden();
  await expect(page.locator(".try-hero")).toBeHidden();
  expect(await roster.boundingBox()).toEqual(before);
  expect(await positions()).toEqual(original);
  await roster.getByText("Grakk").click();
  await page.locator(".try-hero").click();
  await page.waitForFunction(() => window.__smash?.opts.mode === "training");
  expect(await page.evaluate(() => window.__smash.opts.champion)).toBe("grakk");
  await expect(page.locator("aside.training")).toBeVisible({ timeout: 60_000 });
  await page.keyboard.press("Escape");
  await page.locator(".pause-actions button").last().click();
  await expect(page.locator(".hero-name")).toHaveText("Grakk");
  await expect(page.locator(".hero-head .eyebrow")).toHaveText("Щит павших");
  await page.locator(".door").last().click();
  await expect(page.locator('.practice [aria-selected="true"]')).toHaveText("Против ботов");
  expect(errors).toEqual([]);
});

test("all playable kits can switch a valid attack into a ready defense through the input bindings", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ MatchInput }, sim, { playableChampions }] = await Promise.all([
      import("/src/game/MatchInput.ts"), import("/@id/@smash/sim"), import("/@id/@smash/content"),
    ]);
    const failures = [];
    for (const { id } of playableChampions) {
      for (const from of ["primary", "secondary"]) {
        for (const to of ["q", "mobility"]) {
          const state = sim.createMatch({ mode: "duel", testGround: true, seed: 21,
            players: [id, "grakk"].map((champion) => ({ champion, controller: "human" })) });
          state.phase = "fight";
          // Unravel requires at least one planted pin before the base RMB can start.
          const me = sim.championOfSlot(state, 0);
          if (me.sewing) me.sewing.pins.push({ x: 1, z: 4, id: state.nextId++, left: 4 });
          const input = new MatchInput(id);
          const tick = () => sim.step(state, [input.read({ x: 0, z: 6 }), sim.emptyInput()]);
          if (from === "primary") input.pointer(1, true, 0);
          else input.pointer(2, true, 2);
          tick();
          input.keyDown(to === "q" ? "KeyQ" : "Space", false);
          const events = tick();
          const old = events.find((event) => event.t === "castCancel");
          const next = events.find((event) => event.t === "castStart" || event.t === "abilityFire");
          if (old?.reason !== "replaced" || old.slot !== from || next?.slot !== to) failures.push({ id, from, to, events });
        }
      }
    }
    return failures;
  });
  expect(result).toEqual([]);
});

test("a fresh RMB takes over from held LMB and a late tap lights its key until the queued cast starts", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ Hud }, { MatchInput }, sim] = await Promise.all([
      import("/src/game/Hud.ts"), import("/src/game/MatchInput.ts"), import("/@id/@smash/sim"), import("/src/styles.css"),
    ]);
    const state = sim.createMatch({ mode: "duel", testGround: true, seed: 22,
      players: ["pyra", "grakk"].map((champion) => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const me = sim.championOfSlot(state, 0);
    const root = document.querySelector("#hud");
    const hud = new Hud(root, me, sim.championOfSlot(state, 1), false);
    const input = new MatchInput(me.champion);
    const tick = () => sim.step(state, [input.read({ x: 0, z: 6 }), sim.emptyInput()]);
    input.pointer(1, true, 0);
    tick();
    input.pointer(3, true, 2);
    const cancelled = tick().find((event) => event.t === "castCancel");
    input.pointer(0, true);
    for (let i = 0; i < 60 && me.cast?.time > 0.2; i++) tick();
    input.pointer(1, true, 0);
    input.pointer(0, true);
    tick();
    hud.update(state, me, sim.TICK_DT);
    const marker = root.querySelector('[data-slot="primary"].queued kbd');
    const color = marker && getComputedStyle(marker).backgroundColor;
    const starts = [];
    for (let i = 0; i < 54; i++) starts.push(...tick().filter((event) => event.t === "castStart").map((event) => event.slot));
    hud.update(state, me, sim.TICK_DT);
    const cleared = !root.querySelector(".slot.queued");
    hud.dispose();
    return { reason: cancelled?.reason, color, starts, cleared };
  });
  expect(result).toEqual({ reason: "replaced", color: "rgb(57, 208, 255)", starts: ["primary"], cleared: true });
});

test("the combat HUD distinguishes a payable EX, reserved energy, control and a free redirect", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ Hud }, sim] = await Promise.all([import("/src/game/Hud.ts"), import("/@id/@smash/sim")]);
    const root = document.querySelector("#hud");
    const setup = (champion) => {
      const state = sim.createMatch({ mode: "duel", testGround: true, seed: 22,
        players: [champion, "grakk"].map((champion) => ({ champion, controller: "human" })) });
      state.phase = "fight";
      const me = sim.championOfSlot(state, 0);
      const hud = new Hud(root, me, sim.championOfSlot(state, 1), false);
      const ready = (energy) => {
        me.energy = energy;
        hud.update(state, me, 1 / 60);
        return [!!root.querySelector(".command-ready"), !!root.querySelector(".ex-ready")];
      };
      return { me, state, hud, ready };
    };
    const { me, state, hud, ready } = setup("pyra");
    me.hp = 70;
    me.healCap = 108;
    hud.showScore(true);
    const low = ready(24.9);
    const full = ready(25);
    const hp = root.querySelector(".you .fhp span").textContent;
    const pet = sim.companionOf(state, me);
    pet.respawn = 1;
    const waiting = ready(25);
    pet.respawn = 0;
    sim.step(state, [{ ...sim.emptyInput(), press: ["mobility"], ex: ["mobility"] }, sim.emptyInput()]);
    const reserved = ready(25);
    const spare = ready(50);
    hud.dispose();
    const closed = !root.classList.contains("score-open");
    const controlled = setup("pyra");
    sim.setStatus(controlled.me, "stun", { time: 0.5, total: 1 });
    const stunned = controlled.ready(25);
    const timer = root.querySelector(".you .st:not([hidden])")?.style.getPropertyValue("--left");
    controlled.me.dead = true;
    controlled.ready(25);
    const hidden = root.querySelector(".you .st").hidden;
    controlled.hud.dispose();
    await import("/src/styles.css");
    const redirect = setup("ferro");
    redirect.me.energy = 25;
    sim.step(redirect.state, [{ ...sim.emptyInput(), press: ["companion"] }, sim.emptyInput()]);
    redirect.ready(0);
    const free = root.querySelector(".pet.again:not(.broke) .cost")?.hidden;
    const ring = getComputedStyle(root.querySelector(".pet.again .agn")).borderRadius;
    const hint = getComputedStyle(root.querySelector(".hint")).visibility;
    redirect.hud.dispose();
    return { low, full, hp, waiting, reserved, spare, stunned, timer, hidden, free, closed, ring, hint };
  });
  expect(result).toEqual({
    low: [false, false], full: [true, true], hp: "70 / 108", waiting: [false, true],
    reserved: [false, false], spare: [true, false], stunned: [false, false], timer: "0.50", hidden: true, free: true, closed: true, ring: "50%", hint: "hidden",
  });
});

test("Tab is the score alone and Alt opens the card over a slot, both whole on the screen", async ({ page }) => {
  for (const [lang, width, height] of ["en", "ru"].flatMap((lang) => [[1920, 1080], [1366, 768], [1280, 720], [1366, 640], [1024, 768]].map((size) => [lang, ...size]))) {
    await page.evaluate((lang) => localStorage.setItem("smash.lang", lang), lang);
    await page.goto("/gameplay-fixture");
    await page.addStyleTag({ url: "/src/styles.css?direct" });
    await page.setViewportSize({ width, height });
    const failures = await page.evaluate(async () => {
      const [{ Hud }, sim, content] = await Promise.all([
        import("/src/game/Hud.ts"), import("/@id/@smash/sim"), import("/@id/@smash/content"),
      ]);
      const root = document.querySelector("#hud");
      root.className = "hud";
      const bad = [];
      const box = (selector) => root.querySelector(selector).getBoundingClientRect();
      for (const hero of content.playableChampions) {
        const state = sim.createMatch({ mode: "duel", testGround: true, seed: 22,
          players: [hero.id, "grakk", "tally", "ferro", "trill", "hush"].map((champion) => ({ champion, controller: "human" })) });
        state.phase = "fight";
        // The widest numbers beside the smallest.
        state.stats.players.forEach((p, i) => Object.assign(p, { damage: i < 2 ? 1 : 1234, protection: 900, control: i === 2 ? 0.1 : 31.4, kills: 4 }));
        const me = sim.championOfSlot(state, 0);
        const hud = new Hud(root, me, sim.championOfSlot(state, 1), false, true, sim.champions(state));
        hud.showScore(true);
        hud.update(state, me, 1 / 60);
        const board = box(".score-board");
        if (board.left < box(".team.me").right || board.right > box(".team.foe").left || board.top < box(".top").bottom || board.bottom > box(".dock").top) bad.push([hero.id, "board"]);
        for (const part of root.querySelectorAll(".sb-bar span, .sb-sum")) if (part.scrollWidth > part.clientWidth + 1) bad.push([hero.id, part.textContent]);
        for (const bar of root.querySelectorAll(".sb-bar")) if (bar.getBoundingClientRect().width > bar.parentElement.getBoundingClientRect().width + 1) bad.push([hero.id, "bar"]);
        hud.showScore(false);
        for (const slot of root.querySelectorAll(".slot")) {
          slot.dispatchEvent(new PointerEvent("pointerenter"));
          const shown = (selector) => [...root.querySelectorAll(selector)].some((el) => el.offsetParent);
          if (!shown(".tip .tip-more") || shown(".tip .tip-full")) bad.push([hero.id, slot.dataset.slot, "closed"]);
          hud.update(state, me, 1 / 60, false, true);
          const tip = box(".tip");
          if (shown(".tip .tip-more") || !shown(".tip .tip-full")) bad.push([hero.id, slot.dataset.slot, "open"]);
          if (tip.top < 0 || tip.left < 0 || tip.right > innerWidth) bad.push([hero.id, slot.dataset.slot, Math.round(tip.top)]);
          hud.update(state, me, 1 / 60);
          slot.dispatchEvent(new PointerEvent("pointerleave"));
        }
        hud.dispose();
      }
      return bad;
    });
    expect(failures, `${lang} ${width}x${height}`).toEqual([]);
  }
});

test("inline comparisons keep highlights across rounds and distinguish misses from unused buttons", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 600 });
  await page.route("https://fonts.googleapis.com/**", route => route.abort());
  await page.route("**/src/main.tsx*", route => route.fulfill({ contentType: "application/javascript", body: "" }));
  await page.goto("/?lang=ru");
  await page.evaluate(async () => {
    await import("/src/styles.css");
    const [{ default: React }, { default: dom }, { EndScreen }, sim] = await Promise.all([
      import("/@id/react"), import("/@id/react-dom/client"), import("/src/ui/EndScreen.tsx"), import("/@id/@smash/sim"),
    ]);
    const state = sim.createMatch({ mode: "duel", seed: 34, testGround: true,
      players: ["hush", "wick", "quill", "solara", "grakk", "gulp"].map(champion => ({ champion, controller: "human" })) });
    state.winner = 0;
    for (const p of state.stats.players) Object.assign(p, { basicHits: 19, basicCasts: 34, heavyHits: 7, heavyCasts: 9,
      defenses: 7, defensesTriggered: 5, ultimateDamage: 233, ultimates: 2, ultimateTargets: 3 });
    const rows = sim.summarizeMatch(state);
    const first = rows.map(row => ({ ...row, basicHits: 0, basicCasts: 2, heavyCasts: 0, heavyHits: 0, defenses: 0, defensesTriggered: 0 }));
    rows.find(row => row.slot === 0).damage = 120;
    rows.find(row => row.slot === 1).damage = 60;
    const summary = { rows, rounds: [0, 0], roundRows: [first, rows], viewerSlot: 0, viewerTeam: 0,
      playerNames: ["Ada", "Max", null, null, null, null] };
    const online = { status: "offline", rematchState: { mine: false, theirs: false } };
    dom.createRoot(document.querySelector("#root")).render(React.createElement(EndScreen, {
      won: true, score: [2, 0], summary, label: "3v3", champion: "hush", online, onlineRole: null, onlineCoop: false,
    }));
  });
  const players = page.locator("button.sb-who");
  const row = (name) => page.locator(`.sb-row[aria-label="${name}"]`);
  const ada = (name) => row(name).locator('.sb-bar span[data-slot="0"]');
  await expect(page.locator(".sb-head .sb-half.me")).toContainText("Ada");
  await expect(page.locator(".sb-head .sb-half.foe")).toContainText("Max");
  // One bar a team, each cut by champion, the shorter team's half as long, the leading sum in gold; no row of kills.
  await expect(page.locator(".sb-row > small")).toHaveText(["Урон", "Защита", "Контроль", "Очки"]);
  await expect(row("Урон").locator(".sb-sum")).toHaveText(["120", "60"]);
  await expect(row("Урон").locator(".sb-sum.lead")).toHaveText("120");
  const [mine, theirs] = await Promise.all([".me", ".foe"].map((side) => row("Урон").locator(`${side} .sb-bar`).boundingBox()));
  expect(theirs.width / mine.width).toBeCloseTo(0.5, 1);
  // The viewer's own part is at full colour until someone is pressed.
  const own = page.locator(".sb-row .sb-bar span.own");
  expect(await own.evaluateAll((parts) => [...new Set(parts.map((part) => part.dataset.slot))])).toEqual(["0"]);
  await players.first().press("Enter");
  await players.last().click();
  await expect(page.locator('.sb-row .sb-bar span[data-slot="0"]').first()).toHaveAttribute("data-dim", "false");
  await expect(page.locator('.sb-row .sb-bar span[data-slot="1"]').first()).toHaveAttribute("data-dim", "true");
  expect(await own.evaluateAll((parts) => parts.some((part) => part.dataset.dim === "true"))).toBe(false);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  const tab = name => page.getByRole("button", { name, exact: true });
  await tab("Точность").click();
  await expect(players).toHaveCount(6);
  for (const [name, text, tries] of [["ЛКМ", "56%", "19/34"], ["ПКМ", "78%", "7/9"], ["Блоки и контратаки", "71%", "5/7"]]) {
    await expect(ada(name)).toHaveText(`${text} ${tries}`);
    // Alike for everyone, so the team's rate is the same.
    await expect(row(name).locator(".sb-sum")).toHaveText([text, text]);
  }
  await page.locator(".end-rounds button").nth(1).click();
  await expect(ada("ЛКМ")).toHaveText("0% 0/2");
  await expect(ada("ПКМ")).toHaveText(/^—\s*$/);
  await expect(row("ПКМ").locator(".sb-sum")).toHaveText(["—", "—"]);
  await expect(page.locator('.sb-who[aria-pressed="true"]')).toHaveCount(2);
  await tab("Сменить героя").click();
  await expect(page.locator(".score-bars")).toBeHidden();
  await tab("К счёту").click();
  await expect(tab("Точность")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('.sb-who[aria-pressed="true"]')).toHaveCount(2);
  await expect(ada("ЛКМ")).toHaveText("0% 0/2");
  await tab("Ульта").click();
  await expect(row("Урон").locator(".sb-sum")).toHaveText(["699", "699"]);
  await expect(ada("Урон")).toHaveText("233");
  const exit = page.locator(".end-actions button.go");
  const place = await exit.boundingBox();
  await tab("Действия").click();
  // Three rows take the room of five: the buttons stay where they are.
  expect(await exit.boundingBox()).toEqual(place);
  await expect(page.locator(".sb-row .me .sb-sum")).toHaveText(["0", "0", "0"]);
  await expect(page.locator(".sb-bar span")).toHaveCount(0);
  await expect(page.locator(".end-actions button.go")).toHaveText("Реванш");
  await expect(page.locator(".end-actions .end-exit")).toHaveCount(0);
  await expect(page.locator(".end-exit")).toBeVisible();
});

test("Run to Ground shows the simulated pursuit and stops biting when the quarry escapes", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ Fx }, { Particles }, { loadCharacter }, sim] = await Promise.all([
      import("/src/game/render/Fx.ts"), import("/src/game/render/Particles.ts"),
      import("/src/game/render/characters.ts"), import("/@id/@smash/sim"),
    ]);
    await loadCharacter("hound");
    const fx = new Fx(new Particles(), 0);
    const state = sim.createMatch({ mode: "duel", seed: 21, testGround: true,
      players: ["borza", "pyra"].map(champion => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const u = sim.championOfSlot(state, 0), foe = sim.championOfSlot(state, 1);
    Object.assign(u, { x: -6, z: 13, energy: 100, face: Math.PI });
    Object.assign(foe, { x: -6, z: 6 });
    let gap = 0, error = 0, hits = 0, bites = 0;
    for (let i = 0; i < 4.3 / sim.TICK_DT; i++) {
      const attack = sim.emptyInput(), flee = sim.emptyInput();
      attack.aim = { x: -6, z: 6 };
      if (!i) attack.press = ["ultimate"];
      if (i * sim.TICK_DT > 1.2) flee.move.z = -1;
      const events = sim.step(state, [attack, flee]);
      hits += events.filter(e => e.t === "damage" && e.target === foe.id).length;
      fx.sync(state, i * sim.TICK_DT, sim.TICK_DT, u => u);
      const dog = sim.statusOf(foe, "maul")?.hound;
      if (!dog) continue;
      const view = fx.mauls.get(foe.id);
      const p = view.group.position;
      gap = Math.max(gap, Math.hypot(foe.x - p.x, foe.z - p.z));
      error = Math.max(error, Math.hypot(dog.x - p.x, dog.z - p.z));
      bites = view.bites;
    }
    return { hits, bites, gap, error, left: fx.mauls.size };
  });
  expect(result.gap).toBeGreaterThan(2);
  expect(result).toMatchObject({ error: 0, hits: 3, bites: 3, left: 0 });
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

test("Crosscut follows the cursor during wind-up and Polarity stays at full range", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ Fx }, { Particles }, sim] = await Promise.all([
      import("/src/game/render/Fx.ts"), import("/src/game/render/Particles.ts"), import("/@id/@smash/sim"),
    ]);
    return [false, true].map(ex => {
      const fx = new Fx(new Particles(), 0);
      const state = sim.createMatch({ mode: "duel", seed: 21, testGround: true,
        players: ["ferro", "pyra"].map(champion => ({ champion, controller: "human" })) });
      state.phase = "fight";
      const u = sim.championOfSlot(state, 0);
      Object.assign(u, { x: -4, z: 4.5, energy: 100 });
      return [3, 16, 6].map((distance, i) => {
        const input = sim.emptyInput();
        input.aim = { x: u.x + distance, z: u.z };
        if (!i) {
          input.press = ["secondary"];
          if (ex) input.ex = ["secondary"];
        }
        sim.step(state, [input, sim.emptyInput()]);
        fx.sync(state, i * sim.TICK_DT, sim.TICK_DT, unit => unit);
        const v = fx.casts.get(u.id);
        return v.head ? v.head.root.position.z + v.head.long * v.head.root.scale.z : v.progress.position.z;
      });
    });
  });
  expect(result).toEqual([[13, 13, 13], [3, 13, 6]]);
});

test("Krom shows Fault Line on RMB and tracks both wall charges on E", async ({ page }) => {
  const result = await page.evaluate(async () => {
    const [{ Hud }, sim, { ABILITY_ART }] = await Promise.all([
      import("/src/game/Hud.ts"), import("/@id/@smash/sim"), import("/src/ui/art.ts"),
    ]);
    const state = sim.createMatch({ testGround: true, seed: 7, mode: "duel",
      players: ["cairn", "solara"].map(champion => ({ champion, controller: "human" })) });
    state.phase = "fight";
    const me = sim.championOfSlot(state, 0);
    Object.assign(me, { x: -4.5, z: 12 });
    const hud = new Hud(document.querySelector("#hud"), me, sim.championOfSlot(state, 1), false);
    const icon = slot => document.querySelector('[data-slot="' + slot + '"] img').getAttribute("src");
    const read = () => {
      hud.update(state, me, sim.TICK_DT, false);
      return document.querySelectorAll('[data-slot="e"] .ammo .on').length;
    };
    const charges = [read()];
    for (const z of [9, 6]) {
      for (let i = 0; i < 50; i++) {
        sim.step(state, [{ ...sim.emptyInput(), press: i ? [] : ["e"], aim: { x: me.x, z } }, sim.emptyInput()]);
      }
      charges.push(read());
    }
    return { charges, line: icon("secondary") === ABILITY_ART.shatter, wall: icon("e") === ABILITY_ART.wall };
  });
  expect(result).toEqual({ charges: [2, 1, 0], line: true, wall: true });
});

test("Lune clears her thighs and keeps each support foot planted when strafing", async ({ page }) => {
  const samples = await page.evaluate(async () => {
    const ch = await import("/src/game/render/characters.ts");
    const { Animator } = await import("/src/game/render/animator.ts");
    const { TravelPose } = await import("/src/game/render/TravelPose.ts");
    await ch.loadCharacter("lune");
    const results = [];
    // Contact intervals in lune_clips.py, sampled between the baked keys too.
    for (const [speed, cycle, contact] of [[6.6, 16, 5], [2.2, 24, 14]]) {
      for (const heading of [0, Math.PI / 2, -Math.PI / 2, Math.PI]) for (const reduced of [false, true]) {
        const { model, clips } = ch.characterModel("lune");
        model.scale.setScalar(1.22);
        const anim = new Animator(model, clips, ch.modelAnim("lune").gait);
        const travel = new TravelPose("lune");
        const vx = Math.sin(heading) * speed, vz = Math.cos(heading) * speed;
        const dt = 1 / 120;
        const legs = ["Left", "Right"].map(side => ({
          toe: model.getObjectByName(side + "ToeBase"),
          thigh: model.getObjectByName(side + "UpLeg"),
          hand: model.getObjectByName(side + "Hand"),
        }));
        const point = () => model.position.clone();
        let slide = 0, gap = Infinity, plants = 0;
        for (let tick = 0; tick < 360; tick++) {
          model.position.x += vx * dt;
          model.position.z += vz * dt;
          anim.locomote(speed, "idle", heading);
          if (!reduced) travel.update(dt, vx, vz, 0, "ground", false);
          anim.update(dt, travel.x, travel.z);
          if (tick < 120) continue;
          const frame = anim.base.lower.time * 24;
          legs.forEach((leg, i) => {
            const phase = ((heading === Math.PI ? cycle - frame : frame) + i * cycle / 2) % cycle;
            gap = Math.min(gap, leg.hand.getWorldPosition(point()).distanceTo(leg.thigh.getWorldPosition(point())));
            if (phase > contact) {
              leg.start = null;
              return;
            }
            const toe = leg.toe.getWorldPosition(point());
            if (!leg.start) {
              leg.start = toe;
              plants++;
            }
            slide = Math.max(slide, Math.hypot(toe.x - leg.start.x, toe.z - leg.start.z));
          });
        }
        results.push({ speed, heading, reduced, slide, gap, plants });
      }
    }
    return results;
  });
  for (const sample of samples) {
    expect(sample.plants).toBeGreaterThan(3);
    expect(sample.slide, JSON.stringify(sample)).toBeLessThan(0.01);
    expect(sample.gap, JSON.stringify(sample)).toBeGreaterThan(0.17);
  }
});
