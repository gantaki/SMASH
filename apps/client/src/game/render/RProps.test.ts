import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { createMatch, championOfSlot, companionOf, emptyInput, step } from "@smash/sim";
import { type ChampionId } from "@smash/content";
import { loadCharacters, characterModelStatus } from "./characters.ts";
import { CompanionView } from "./Units.ts";
import { Particles } from "./Particles.ts";
import { buildStake, STAKE_TOP } from "./StakeModel.ts";
import { anchorEye, anchorLay } from "./anchorLay.ts";
import { release } from "./gfx.ts";

it("loads the packed R meshes before summon and uses them through the actual companion and stake placement", async () => {
  // Real GLTFLoader + MeshoptDecoder; only image decoding and HTTP transport are mocked in this Node test.
  vi.stubGlobal("self", globalThis);
  vi.stubGlobal("createImageBitmap", async () => ({ width: 512, height: 512, close() {} }));
  vi.spyOn(THREE.TextureLoader.prototype, "load").mockImplementation(() => new THREE.Texture());
  const root = join(import.meta.dirname, "../../../../..", "assets");
  vi.spyOn(GLTFLoader.prototype, "loadAsync").mockImplementation(function (this: GLTFLoader, url) {
    const file = readFileSync(join(root, url.split("?")[0]!));
    return this.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength) as ArrayBuffer, "");
  });
  const pairs = [
    ["grakk","standard"], ["gochu","kimchiJar"], ["latch","stake"], ["nagi","shuttle"], ["haul","anchor"],
  ] as const;
  try {
    await loadCharacters(pairs.map(([id]) => id), []);
    for (const [hero, id] of pairs) {
      expect(characterModelStatus(id), id).toBe("ready");
      const state = createMatch({mode:"duel",seed:21,testGround:true,
        players:[hero,"pyra"].map(champion=>({champion:champion as ChampionId,controller:"human"}))});
      state.phase="fight"; state.obstacles=[];
      const u=championOfSlot(state,0), foe=championOfSlot(state,1);
      Object.assign(u,{x:-2,z:0,energy:100,face:Math.PI/2});Object.assign(foe,{x:8,z:6});
      const pet=companionOf(state,u)!;
      const particles=new Particles();
      const view=new CompanionView(pet,true,false,particles,id);
      const body=view.root.children[0] as THREE.Group;
      const model=view.root.getObjectByName("R-"+id);
      expect(model,id).toBeDefined();
      if (id==="standard") expect(view.root.children.some(o=>o.scale.x===5)).toBe(true);
      if (id==="kimchiJar") expect(view.root.getObjectByName("pepper-mark")).toBeDefined();
      if (id==="anchor") expect(view.root.getObjectByName("loose-chain")).toBeDefined();
      if (id==="stake") {
        const planted=buildStake(); expect(planted.group.getObjectByName("R-stake")).toBeDefined();
        const size=new THREE.Box3().setFromObject(planted.group);
        expect(size.max.y).toBeCloseTo(STAKE_TOP,2);release(planted.group);
      }
      let planted=false,stand=false,air=false;
      for(let i=0;i<180;i++){
        const input={...emptyInput(),aim:{x:1,z:0},press:i===0?["companion" as const]:[],held:[]};
        step(state,[input,emptyInput()]);
        view.update(pet,pet,i/60,1/60);
        if(!pet.dead){
          air ||= Math.abs(body.rotation.x)>.02 || body.position.y>.05 || pet.mode==="go" || pet.mode==="roll";
          stand ||= pet.mode==="cover";
          if(id==="anchor"){
            // The model's local eye is where anchorLay draws the chain at settled poses.
            if (pet.mode==="cover" && i>145) {
              view.root.updateMatrixWorld(true);
              const actual=body.localToWorld(new THREE.Vector3(0,1.54,0));
              const expected=anchorEye(anchorLay(pet,pet.x,pet.z,pet.face,null));
              expect(actual.distanceTo(new THREE.Vector3(expected.x,expected.y,expected.z))).toBeLessThan(.02);
            }
          }
        }
        planted ||= state.obstacles.some(o=>o.kind==="stake"&&o.alive);
      }
      expect(air,id).toBe(true);
      expect(id==="stake"?planted:stand,id).toBe(true);
      view.dispose();release(view.root);particles.dispose();
    }
  } finally { vi.restoreAllMocks();vi.unstubAllGlobals(); }
});
