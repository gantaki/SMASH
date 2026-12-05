import * as THREE from "three";
import { describe, expect, it } from "vitest";
import { anchorShadersOn, freeMaterial, keep, release, releaseOwned, share, shareTexture } from "./gfx.ts";

/** Counts the dispose events a resource sends (what the renderer frees on the GPU). */
function disposals(...things: THREE.EventDispatcher<{ dispose: object }>[]): () => number[] {
  const counts = things.map(() => 0);
  things.forEach((t, i) => t.addEventListener("dispose", () => counts[i]!++));
  return () => counts;
}

/** A renderer as far as the anchors ask it: whether a material has a program yet. */
function fakeRenderer(compiled: Set<THREE.Material>): THREE.WebGLRenderer {
  return { properties: { get: (m: THREE.Material) => (compiled.has(m) ? { currentProgram: {} } : {}) } } as unknown as THREE.WebGLRenderer;
}

describe("release (a view going away on the session's renderer, ADR 0045)", () => {
  it("frees what the view made and leaves what is shared", () => {
    const ownTex = new THREE.Texture();
    const sharedTex = shareTexture(new THREE.Texture());
    const ownGeo = new THREE.BoxGeometry();
    const sharedGeo = share(new THREE.BoxGeometry());
    const ownMat = new THREE.MeshBasicMaterial({ map: ownTex });
    const sharedMapMat = new THREE.MeshBasicMaterial({ map: sharedTex });
    const keptMat = keep(new THREE.MeshBasicMaterial({ map: new THREE.Texture() }));
    const root = new THREE.Group();
    root.add(new THREE.Mesh(ownGeo, ownMat), new THREE.Mesh(sharedGeo, sharedMapMat), new THREE.Mesh(new THREE.BoxGeometry(), keptMat));
    const seen = disposals(ownTex, sharedTex, ownGeo, sharedGeo, ownMat, sharedMapMat, keptMat);
    release(root);
    expect(seen()).toEqual([1, 0, 1, 0, 1, 1, 0]);
  });

  it("frees a light's shadow map and a skeleton's bone texture", () => {
    const sun = new THREE.DirectionalLight();
    let shadowFreed = 0;
    sun.shadow.dispose = () => void shadowFreed++;
    const bone = new THREE.Bone();
    const skinned = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
    skinned.add(bone);
    skinned.bind(new THREE.Skeleton([bone]));
    let skeletonFreed = 0;
    skinned.skeleton.dispose = () => void skeletonFreed++;
    const root = new THREE.Group();
    root.add(sun, skinned);
    release(root);
    expect([shadowFreed, skeletonFreed]).toEqual([1, 1]);
  });

  it("keeps the first compiled shader material of each source as its anchor, and only that one", () => {
    const shader = { vertexShader: "void main(){gl_Position=vec4(0.0);}", fragmentShader: "void main(){gl_FragColor=vec4(1.0);}" };
    const first = new THREE.ShaderMaterial(shader);
    const second = new THREE.ShaderMaterial(shader);
    const other = new THREE.ShaderMaterial({ ...shader, fragmentShader: "void main(){gl_FragColor=vec4(0.5);}" });
    const uncompiled = new THREE.ShaderMaterial({ ...shader, fragmentShader: "void main(){gl_FragColor=vec4(0.25);}" });
    anchorShadersOn(fakeRenderer(new Set([first, second, other])));
    const seen = disposals(first, second, other, uncompiled);
    const root = new THREE.Group();
    root.add(new THREE.Mesh(new THREE.BoxGeometry(), first), new THREE.Mesh(new THREE.BoxGeometry(), second));
    release(root);
    freeMaterial(other);
    freeMaterial(uncompiled);
    // The anchor met again (another path frees it too) is still kept.
    freeMaterial(first);
    expect(seen()).toEqual([0, 1, 0, 1]);
  });

  it("frees what an owner holds off the scene (an effect's rock kept for its next cast), each thing once", () => {
    const rockGeo = new THREE.BoxGeometry();
    const rockTex = new THREE.Texture();
    const rockMat = new THREE.MeshStandardMaterial({ emissiveMap: rockTex });
    const sharedGeo = share(new THREE.BoxGeometry());
    const sharedTex = shareTexture(new THREE.Texture());
    const inScene = new THREE.MeshBasicMaterial();
    const scene = new THREE.Group();
    scene.add(new THREE.Mesh(sharedGeo, inScene));
    class Meteor {
      readonly rockGeo = rockGeo;
      readonly rockMat = rockMat;
      readonly falls = new Map([[1, { mesh: new THREE.Mesh(rockGeo, inScene) }]]);
      readonly picture = sharedTex;
      readonly onEnd = () => rockMat;
    }
    const seen = disposals(rockGeo, rockTex, rockMat, sharedGeo, sharedTex, inScene);
    releaseOwned({ scene, fx: { meteor: new Meteor(), same: scene } });
    expect(seen()).toEqual([1, 1, 1, 0, 0, 1]);
  });
});
