import * as THREE from "three";
import { describe, expect, it } from "vitest";
import type { RGB } from "../gfx.ts";
import { Particles } from "../Particles.ts";
import { Kit, sparkStep } from "./kit.ts";
import { FlameShield } from "./FlameShield.ts";
import { FireShots } from "./FireShots.ts";

describe("vfx kit", () => {
  it("limits sparks on high refresh displays and never catches up after a pause or slow frame", () => {
    for (const fps of [30, 60, 90, 120, 144, 240]) {
      const source = { sparkPhase: 0.5 };
      let batches = 0;
      for (let i = 0; i < fps; i++) if (sparkStep(source, 1 / fps)) batches++;
      expect(batches).toBe(Math.min(fps, 60));
      expect(sparkStep(source, 0)).toBe(false);
      expect(sparkStep(source, 0.3)).toBe(true);
      expect(sparkStep(source, 0)).toBe(false);
    }
  });

  it("keeps shield, charge and flight sparks at the same density on a fast display", () => {
    const col: [RGB, RGB] = [[1, 0.5, 0.1], [0.9, 0.2, 0.1]];
    for (const fps of [60, 144]) {
      const particles = new Particles();
      const kit = new Kit(particles);
      const shield = new FlameShield(kit);
      const shots = new FireShots(kit);
      const dt = 1 / fps;
      for (let i = 0; i < fps / 2; i++) {
        shield.hold(1, 0, 0, col, dt);
        shots.gather(2, 1, 0, 0, 1, i * dt, col, dt);
        shots.fly(3, 0, 1, i * dt, 0, 1, 0.24, false, false, col, dt);
        shield.endFrame();
        shots.endFrame();
      }
      // Count emissions before ageing any particles. Each step gives two, three and one.
      particles.update(0);
      expect(particles.points.geometry.drawRange.count).toBe(30 * (2 + 3 + 1));
      shield.clear();
      shots.clear();
      expect(kit.group.children).toHaveLength(0);
      particles.dispose();
    }
  });

  it("keeps the swing inside its sector and shares its program with waves", () => {
    const particles = new Particles();
    const kit = new Kit(particles);
    kit.swing(2, -3, 0.8, 4, 0.7, 0xad8aff, 0.55);
    kit.wave(0, 0, 1, 3, 0.4, 0xabcdee, 0.85, false);
    expect(kit.group.children).toHaveLength(2);
    const arc = kit.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const wave = kit.group.children[1] as typeof arc;
    expect(arc.position.toArray()).toEqual([2, 0.065, -3]);
    expect(arc.rotation.y).toBe(0.8);
    expect(arc.scale.toArray()).toEqual([4, 1, 4]);
    expect(arc.material.fragmentShader).toBe(wave.material.fragmentShader);
    expect(arc.material.uniforms.uEnds!.value.x).toBeCloseTo(Math.cos(0.7));
    expect(arc.material.uniforms.uReach!.value).toBeGreaterThan(0);
    expect(wave.material.uniforms.uEnds!.value.toArray()).toEqual([1, 1]);
    expect(wave.scale.x).toBe(1);
    kit.update(0.22, 0.22);
    expect(arc.material.uniforms.uFront!.value).toBe(1);
    expect(arc.material.uniforms.uAlpha!.value).toBe(0);
    expect(arc.material.uniforms.uReach!.value).toBeGreaterThan(0);
    expect(wave.scale.x).toBeGreaterThan(1);
    expect(wave.scale.x).toBeLessThan(3);
    kit.update(0.13, 0.35);
    expect(arc.parent).toBeNull();
    expect(wave.parent).toBe(kit.group);
    kit.update(0.06, 0.41);
    expect(wave.scale.x).toBe(3);
    expect(kit.group.children).toHaveLength(0);
    particles.dispose();
  });

  it("removes fades and debris from the scene when they are over, and disposes what a fade owns", () => {
    const kit = new Kit(new Particles());
    const mat = new THREE.MeshBasicMaterial();
    let disposed = false;
    mat.addEventListener("dispose", () => (disposed = true));
    const steps: number[] = [];
    const flash = new THREE.Mesh(new THREE.BoxGeometry(), mat);
    kit.fade(flash, [mat], 0.5, (k) => steps.push(k));
    const rock = new THREE.Object3D();
    kit.chunk(rock, 0, 1, 0, new THREE.Vector3(1, 5, 0), 0.3, 0.8);
    expect(flash.parent).toBe(kit.group);
    expect(rock.parent).toBe(kit.group);

    for (let i = 0; i < 60; i++) kit.update(1 / 60, i / 60);

    expect(flash.parent).toBeNull();
    expect(rock.parent).toBeNull();
    expect(disposed).toBe(true);
    expect(steps[0]).toBe(0);
    expect(steps.at(-1)).toBe(1);
  });

  it("does not move or end anything while the game is paused", () => {
    const kit = new Kit(new Particles());
    const rock = new THREE.Object3D();
    kit.chunk(rock, 0, 1, 0, new THREE.Vector3(1, 5, 0), 0.3, 0.8);
    for (let i = 0; i < 120; i++) kit.update(0, 1);
    expect(rock.parent).toBe(kit.group);
    expect(rock.position.toArray()).toEqual([0, 1, 0]);
  });

  it("clear() takes everything off the scene", () => {
    const kit = new Kit(new Particles());
    const rock = new THREE.Object3D();
    kit.chunk(rock, 0, 1, 0, new THREE.Vector3(), 0.3, 5);
    kit.clear();
    expect(rock.parent).toBeNull();
  });
});
