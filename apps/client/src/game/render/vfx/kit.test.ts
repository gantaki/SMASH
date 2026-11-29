import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { Particles } from "../Particles.ts";
import { Kit } from "./kit.ts";

describe("vfx kit", () => {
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
