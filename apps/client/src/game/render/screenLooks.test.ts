import { STATUS_IDS, type StatusId } from "@smash/content";
import { describe, expect, it } from "vitest";
import { NO_FRAME, NO_ZONE, SCREEN_LOOKS, ZONE_LOOK, followZone, pickScreenStatuses, screenFrame, zoneFrame, type ZonePlace } from "./screenLooks.ts";

const on = (time: number, total = time, amount = 0) => ({ time, total, amount });

describe("status on screen", () => {
  it("leaves out what the rest of the picture already says, and draws the rest", () => {
    // Shown by the buttons, the model, the health bar or the tag; a slow and a burn are on nearly all fight long.
    const left: StatusId[] = ["slow", "burn", "disarm", "ground", "revealed", "quills", "light", "haste", "regen", "surge", "shield", "empowered", "unstoppable", "invulnerable", "guard", "counter", "hover", "bristle", "block", "tied", "reload", "perch", "tempo", "lento", "frenzy", "prey", "maul", "bleed", "magnet", "wound", "pact"];
    for (const id of STATUS_IDS) expect(id in SCREEN_LOOKS, id).toBe(!left.includes(id));
  });

  it("only a blind covers the view; the others leave the middle of the screen clear", () => {
    for (const [id, look] of Object.entries(SCREEN_LOOKS)) {
      if (look.blind) continue;
      expect(look.inner, id).toBeGreaterThanOrEqual(0.4);
      expect(look.vignette + (look.kick ?? 0), id).toBeLessThanOrEqual(0.7);
    }
  });

  it("the edge goes to the highest rank, then to what ends soonest; a blind lies over it", () => {
    const pick = pickScreenStatuses({ slow: on(3), root: on(2), stun: on(1), blind: on(2, 2.5, 4) });
    expect(pick.edge?.id).toBe("stun");
    expect(pick.blind?.amount).toBe(4);
    expect(pickScreenStatuses({ root: on(2), weaken: on(0.5) }).edge?.id).toBe("weaken");
    expect(pickScreenStatuses({ slow: on(3), burn: on(2) })).toEqual({ edge: null, blind: null });
    // How long it has been on comes from the status's own clock: put on again, it starts over.
    expect(pickScreenStatuses({ stun: on(0.25, 1) }).edge?.elapsed).toBeCloseTo(0.75);
  });

  it("a stun sways the camera, wide at first and gently after; reduced motion keeps only the colour", () => {
    const look = SCREEN_LOOKS.stun!;
    const peak = (from: number) => Math.max(...Array.from({ length: 60 }, (_, i) => Math.abs(screenFrame(look, { elapsed: from + i / 50, total: 3 }, 1, false).roll)));
    expect(peak(0)).toBeGreaterThan(peak(2));
    expect(peak(2)).toBeGreaterThan(0);
    const still = screenFrame(look, { elapsed: 0.3, total: 1 }, 1, true);
    expect([still.roll, still.dx, still.dz, still.zoom]).toEqual([0, 0, 0, 1]);
    expect(still.vignette).toBeGreaterThan(0);
  });

  it("fades with its strength, to nothing at all", () => {
    const f = screenFrame(SCREEN_LOOKS.sleep!, { elapsed: 0.5, total: 1.8 }, 0, false);
    expect(f).toEqual({ ...NO_FRAME, inner: f.inner });
  });

  it("a doom closes in as its time runs out", () => {
    const look = SCREEN_LOOKS.doom!;
    const early = screenFrame(look, { elapsed: 0.4, total: 4 }, 1, true);
    const late = screenFrame(look, { elapsed: 3.6, total: 4 }, 1, true);
    expect(late.inner).toBeLessThan(early.inner);
  });
});

describe("sudden death on screen", () => {
  const outside: ZonePlace = { on: true, out: 1, inVoid: false };
  const run = (place: ZonePlace, seconds: number, from = NO_ZONE) => {
    let z = from;
    for (let t = 0; t < seconds; t += 1 / 60) z = followZone(z, place, false, 1 / 60);
    return z;
  };

  it("comes in outside the zone, drains the picture, and goes once back inside", () => {
    const z = run(outside, ZONE_LOOK.fadeIn + 0.05);
    const f = zoneFrame(z, outside);
    expect(f.vignette).toBeCloseTo(ZONE_LOOK.vignette, 5);
    expect(f.saturate).toBeCloseTo(ZONE_LOOK.saturate, 5);
    const inside: ZonePlace = { on: true, out: -10, inVoid: false };
    const back = run(inside, ZONE_LOOK.fadeOut + 0.05, z);
    expect(zoneFrame(back, inside)).toEqual({ vignette: 0, kick: 0, saturate: 1, brightness: 1 });
  });

  it("is darker past the void", () => {
    const z = run(outside, 1);
    expect(zoneFrame(z, { ...outside, inVoid: true }).vignette).toBeGreaterThan(zoneFrame(z, outside).vignette);
  });

  it("kicks red on a tick of damage, in full even on the first step out, and lets it die out", () => {
    const hit = followZone(NO_ZONE, outside, true, 1 / 60);
    expect(zoneFrame(hit, outside).kick).toBeCloseTo(ZONE_LOOK.kick, 5);
    expect(zoneFrame(run(outside, 1, hit), outside).kick).toBeLessThan(0.01);
  });

  it("warns inside, close to the edge, more the closer", () => {
    const at = (out: number) => zoneFrame(NO_ZONE, { on: true, out, inVoid: false }).vignette;
    expect(at(-ZONE_LOOK.warn - 0.1)).toBe(0);
    expect(at(-1)).toBeGreaterThan(0);
    expect(at(-0.2)).toBeGreaterThan(at(-1));
    expect(zoneFrame(NO_ZONE, { on: false, out: -0.2, inVoid: false }).vignette).toBe(0);
  });
});
