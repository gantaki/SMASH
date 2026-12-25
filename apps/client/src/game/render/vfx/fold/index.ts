// Senba's code effects (docs/VFX_GUIDE.md §9, "A champion's module"; the approved previews tools/vfx-preview/kits/fold.js
// and fold_kit.js; her effect language: docs/champions/senba.md, "Effects"). She folds space, and her effects are paper
// and folds: flat planes with two sides (peach outside, cream inside) lit by the arena as objects, straight creases of
// light, triangles and squares; the seam where something passes her gates.
// One file per effect beside this one: Dart (LMB, and the shots Return to Sender gives back), Crease (RMB), Pleat (Q,
// Shift+Q), Slip (Space), Frog (E), Hoops (the Crane's gates, R), FoldOver (X); engine (the lights, lives, scraps and paper things they
// all draw with, sent once a frame); parts (the palette, the paper, the shaders, the pooled threads).

import type { Ability } from "@smash/content";
import type { MatchState, Projectile, SimEvent } from "@smash/sim";
import type { ChampionFxFactory, FxCtx } from "../kits.ts";
import { foldCode } from "./codes.ts";
import { flourish } from "../Flourish.ts";
import { Crease } from "./Crease.ts";
import { Dart } from "./Dart.ts";
import { Paper } from "./engine.ts";
import { Pleat } from "./Pleat.ts";
import { Slip } from "./Slip.ts";
import { Frog } from "./Frog.ts";
import { Hoops } from "./Hoops.ts";
import { FoldOver } from "./FoldOver.ts";

/** A shot she owns that is not of her kit: one her fold swallowed and gave back (Return to Sender), drawn as her dart. */
function givenBack(p: Pick<Projectile, "owner" | "abilityId">, state: MatchState): boolean {
  if (foldCode(p.abilityId)) return false;
  const u = state.units.find((x) => x.id === p.owner);
  return u?.kind === "champion" && u.champion === "fold";
}

/** A unit that is Senba. */
function isSenba(unit: number, state: MatchState): boolean {
  const u = state.units.find((x) => x.id === unit);
  return u?.kind === "champion" && u.champion === "fold";
}

export const foldFx: ChampionFxFactory = (kit) => {
  const paper = new Paper(kit);
  const dart = new Dart(paper);
  const crease = new Crease(paper);
  const pleat = new Pleat(paper);
  const slip = new Slip(paper);
  const frog = new Frog(paper);
  const hoops = new Hoops(paper);
  const fold = new FoldOver(paper);
  /** The shots given back in flight (drawn as her darts, ended as hers). */
  const back = new Set<number>();

  return {
    claims(e: SimEvent, c: FxCtx): boolean {
      if (e.t === "gateOpen" || e.t === "gateClose") return true;
      if (e.t === "portal") return c.state.gates.some(g => isSenba(g.owner, c.state) &&
        (Math.hypot(g.a.x - e.toX, g.a.z - e.toZ) < g.radius + .6 || Math.hypot(g.b.x - e.toX, g.b.z - e.toZ) < g.radius + .6));
      if (e.t === "wellOpen" || e.t === "nova") return foldCode(e.abilityId) === "fold_pleat";
      if (e.t === "wellPass" || e.t === "wellReturn") return isSenba(e.unit, c.state);
      // The release and where a shot ends are drawn here; sounds stay. A shot folded into her fan, and one it gave back.
      if (e.t === "projectileEnd" && (back.has(e.id) || pleat.takes(e))) return true;
      // Her blink is the flock's; the puffs and rings at its ends are not drawn.
      if (e.t === "blink") return isSenba(e.unit, c.state);
      // The frog's circle: her frog hops to it and leaps when it closes (the ring on the floor is the view's, kept).
      if ((e.t === "groundSpawn" || e.t === "groundBurst") && foldCode(e.abilityId) === "fold_frog") return true;
      // The fold turning over and whoever it carries: the page, its light, the landing.
      if (e.t === "foldBurst" && foldCode(e.abilityId) === "fold_over") return true;
      if (e.t === "foldMove") return fold.carries();
      if (e.t !== "abilityFire" && e.t !== "projectileEnd") return false;
      const code = foldCode(e.abilityId);
      return code === "fold_dart" || code === "fold_crease" || (e.t === "abilityFire" && code === "fold_pleat");
    },

    event(e: SimEvent, c: FxCtx): void {
      if (e.t === "gateOpen" || e.t === "gateClose") hoops.fold(e, c);
      else if (e.t === "nova" && foldCode(e.abilityId) === "fold_pleat") {
        flourish(kit, "fold", e.x, .16, e.z, e.radius, Math.PI / 4, .36);
        kit.wave(e.x, e.z, .3, e.radius, .3, 0xffb887, .78, false);
      }
      else if (e.t === "wellPass" || e.t === "wellReturn") {
        if (isSenba(e.unit, c.state)) pleat.release(e, c);
      } else if (e.t === "projectileSpawn" && givenBack(e, c.state)) {
        back.add(e.id);
      } else if (e.t === "projectileEnd") {
        // Folded into her fan (her own shots too, in a mirror match), then gone as what it was.
        if (pleat.takes(e)) pleat.swallow(e);
        const code = foldCode(e.abilityId);
        if (back.delete(e.id) || code === "fold_dart") dart.end(e, c);
        else if (code === "fold_crease") crease.end(e, c);
      } else if (e.t === "slam") crease.slam(e, c);
      else if (e.t === "blink" && isSenba(e.unit, c.state)) slip.blink(e);
      else if (e.t === "castCancel" && foldCode(e.abilityId) === "fold_slip") slip.cancel(e.unit);
      else if (e.t === "groundSpawn" && foldCode(e.abilityId) === "fold_frog") frog.spawn(e, c.state);
      else if (e.t === "groundBurst" && foldCode(e.abilityId) === "fold_frog") frog.burst(e);
      else if (e.t === "status" && e.status === "frog") frog.turned(e.unit, c);
      else if (e.t === "portal") hoops.passed(e);
      else if (e.t === "foldSpawn" && foldCode(e.abilityId) === "fold_over") fold.spawn(e, c.state);
      else if (e.t === "foldBurst" && foldCode(e.abilityId) === "fold_over") fold.burst(e);
      else if (e.t === "foldMove") fold.move(e);
    },

    frame(c: FxCtx, dt: number): void {
      dart.frame(dt);
      crease.frame(dt);
      pleat.frame(c, dt);
      slip.frame(c, dt);
      frog.frame(c, dt);
      hoops.frame(c, dt);
      fold.frame(c, dt);
      // Last: every effect has drawn its lights for the frame.
      paper.frame(dt);
    },

    projectile(p: Projectile, x: number, z: number, dx: number, dz: number, c: FxCtx, dt: number): boolean {
      const code = foldCode(p.abilityId);
      if (code === "fold_dart") dart.fly(c, p, x, z, dx, dz, dt);
      else if (back.has(p.id) || givenBack(p, c.state)) {
        back.add(p.id);
        dart.fly(c, p, x, z, dx, dz, dt);
      }
      else if (code === "fold_crease") crease.fly(c, p, x, z, dx, dz);
      else return false;
      return true;
    },

    cast(unit: number, x: number, z: number, dx: number, dz: number, a: Ability, k: number, c: FxCtx, dt: number): void {
      const code = foldCode(a.id);
      if (code === "fold_dart") dart.cast(c, unit, x, z, dx, dz, k);
      else if (code === "fold_crease") crease.cast(c, unit, x, z, dx, dz, k);
      else if (code === "fold_slip") slip.cast(c, unit, x, z, dt);
      else if (code === "fold_frog") frog.cast(unit, x, z, dx, dz, k);
      else if (code === "fold_over" && a.kind === "foldOver") fold.cast(c, unit, a, dx, dz, k);
    },

    presence(unit: number): number | undefined {
      const all = [slip.presence(unit), frog.presence(unit), fold.presence(unit)].filter((x) => x != null);
      return all.length ? Math.min(...all) : undefined;
    },

    returns: givenBack,

    clear(): void {
      back.clear();
      dart.clear();
      crease.clear();
      pleat.clear();
      slip.clear();
      frog.clear();
      hoops.clear();
      fold.clear();
      paper.clear();
    },

    warm(_kit, c: FxCtx): void {
      // This instance was built on the warm-up's kit: every part once, so each program compiles.
      dart.warm(c);
      crease.warm();
      pleat.warm();
      slip.warm();
      frog.warm();
      hoops.warm();
      fold.warm();
      paper.warm();
    },
  };
};
