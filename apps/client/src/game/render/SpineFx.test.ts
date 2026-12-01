import { readFileSync } from "node:fs";
import { join } from "node:path";
import { champions, type Champion } from "@smash/content";
import { BlendMode, MeshAttachment, MixBlend, MixDirection, Physics, RegionAttachment, Skeleton } from "@esotericsoftware/spine-core";
import { describe, expect, it } from "vitest";
import { billboardAxes, floorAxes, parseSpine } from "./SpineFx.ts";
import { SPINE_VFX, isSpineVfx, spineFiles, type SpineEffectDef } from "./vfx/spineManifest.ts";

const assets = join(import.meta.dirname, "../../../../../assets/vfx");
const read = (file: string) =>
  parseSpine(readFileSync(join(assets, file, `${file}.atlas`), "utf8"), new Uint8Array(readFileSync(join(assets, file, `${file}.skel`))));

describe("spine effects", () => {
  it("every vfx id in ability data is in the manifest", () => {
    const missing: string[] = [];
    const wrong: string[] = [];
    for (const c of Object.values(champions)) {
      for (const a of Object.values(c.abilities)) {
        // `code` names a code effect, not a Spine one (codeEffects.test.ts holds it to its own list).
        const spineHooks = Object.entries(a.vfx ?? {}).filter(([hook]) => hook !== "code");
        for (const [, id] of spineHooks) if (!isSpineVfx(id)) missing.push(`${a.id}: ${id}`);
        // Only the `loop` and `cast` hooks are held; every other hook plays once and must end by itself.
        for (const [hook, id] of spineHooks)
          if (isSpineVfx(id) && !!(SPINE_VFX[id] as SpineEffectDef).loop !== (hook === "loop" || hook === "cast")) wrong.push(`${a.id}.${hook}: ${id}`);
      }
      // A companion's `shot` is held on its projectile; its other hooks play once.
      const pet: Champion = c;
      for (const [hook, id] of Object.entries(pet.companion?.vfx ?? {}).filter(([h]) => h !== "code")) {
        if (!isSpineVfx(id)) missing.push(`${c.id} companion: ${id}`);
        else if (!!(SPINE_VFX[id] as SpineEffectDef).loop !== (hook === "shot")) wrong.push(`${c.id} companion.${hook}: ${id}`);
      }
    }
    expect(missing).toEqual([]);
    expect(wrong).toEqual([]);
  });

  it("every manifest entry names an animation its skeleton has, and the skeleton loads with its one-page atlas", () => {
    const sheets = new Map(spineFiles().map((file) => [file, read(file)]));
    for (const [, { atlas }] of sheets) expect(atlas.pages).toHaveLength(1);
    for (const [id, def] of Object.entries(SPINE_VFX)) {
      const animation = sheets.get(def.file)!.data.findAnimation(def.animation);
      expect(animation, id).not.toBeNull();
      expect(animation!.duration, id).toBeGreaterThan(0.1);
    }
  });

  it("an effect shows something on its first frame, and a one-shot nothing after its last", () => {
    for (const [id, def] of Object.entries(SPINE_VFX)) {
      const { data } = read(def.file);
      const animation = data.findAnimation(def.animation)!;
      const visibleAt = (t: number): number => {
        const sk = new Skeleton(data);
        sk.setToSetupPose();
        animation.apply(sk, t, t, false, [], 1, MixBlend.setup, MixDirection.mixIn);
        sk.updateWorldTransform(Physics.none);
        return sk.drawOrder.filter((s) => {
          const att = s.getAttachment();
          return (att instanceof RegionAttachment || att instanceof MeshAttachment) && s.color.a * att.color.a > 0.02;
        }).length;
      };
      // The game plays an effect on the event's own frame: nothing may be waiting for a later one.
      expect(visibleAt(0), `${id} at 0`).toBeGreaterThan(0);
      // A one-shot leaves nothing behind; a loop is as full at its seam as anywhere.
      const d: SpineEffectDef = def;
      if (d.loop) expect(visibleAt(animation.duration), `${id} at its seam`).toBeGreaterThan(0);
      else expect(visibleAt(animation.duration), `${id} at its end`).toBe(0);
    }
  });

  it("the exported slots use only the blend modes the renderer draws", () => {
    for (const file of spineFiles())
      for (const slot of read(file).data.slots) expect([BlendMode.Normal, BlendMode.Additive]).toContain(slot.blendMode);
  });

  it("lays a floor effect along the aim, with its +Y to the left of it", () => {
    // Aim +z ("down the screen" for the game camera): left of it is +x.
    expect(floorAxes(0, 1)).toEqual({ x: [0, 0, 1], y: [1, 0, -0] });
    const a = floorAxes(Math.SQRT1_2, Math.SQRT1_2);
    expect(a.x[0] * a.y[0] + a.x[2] * a.y[2]).toBeCloseTo(0);
    expect(a.x[1]).toBe(0);
    expect(a.y[1]).toBe(0);
  });

  it("mirrors a billboard when the blow goes to the left on screen and limits its tilt", () => {
    // A camera looking down -z with x to the right: its world matrix is the identity.
    const cam = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    expect(billboardAxes(cam, 1, 0).x).toEqual([1, 0]);
    expect(billboardAxes(cam, -1, 0).x[0]).toBe(-1);
    // A camera pitched down sees a blow going away from it as "up": the effect leans, but never lies down.
    const pitched = [1, 0, 0, 0, 0, 0.5, -0.87, 0, 0, 0.87, 0.5, 0, 0, 0, 0, 1];
    const up = billboardAxes(pitched, 0, -1);
    expect(Math.atan2(up.x[1], Math.abs(up.x[0]))).toBeCloseTo(0.55);
  });
});
