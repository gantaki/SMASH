# ADR 0008: Animated champion models on Meshy's humanoid rig, with clips played by an AnimationMixer

Status: accepted (every champion, the Hound, the Owl and the Lantern Moth)

## Context

ADR 0007 brought glTF champion models with a handful of pivots (`arm`, `shield`, `leg_L`, `leg_R`) driven by code.
With no spine, hips, knees or elbows, a model moves as one stiff piece: it slides, and only its arm and legs swing.
GAME_DESIGN.md §6 "Roadmap" plans a shared humanoid skeleton, clips and a state machine for M3.

## Decisions

1. **The skeleton and the clips come from Meshy.** Meshy auto-rigs the same image-to-3D task (`rigging`, 5 credits)
   into its humanoid skeleton (Hips, Spine…, Left/RightArm…, 24 bones), which comes with walk and run clips. Other
   motions come from Meshy's animation library applied to that rig (`animate`, 3 credits per action). Every champion
   on this rig shares bone names, so clip handling in the client is the same for all of them.
2. **`tools/blender/anim_import.py` builds the game model** from the rig and the clips in
   `art-source/characters/<id>/` (`rig_out/`, `anim_out*/`, git-ignored): optionally mirror the model so the weapon
   is in the right hand (library attacks swing the right arm), re-weight parts the auto-rig misreads (Gochu's claws),
   keep only the colour texture, name the clips (`idle`, `walk`, `run`, `attack`, `cast`, `hit`, champion extras),
   cut each library clip down to its blow, turn or lean a clip whose motion is aimed off the champion's forward (Grakk's
   chop), make held weapons and shields rigid on their bone, hold the hips over the rest spot (the sim moves the champion), scale to the
   roster's size and export one GLB with one animation per clip.
3. **The client plays clips with a two-layer animator** (`render/animator.ts`): locomotion (idle, walk or run picked
   by ground speed, the stride matched to it) and one-shots over it. Each clip is split into a lower half (hips and
   legs) and an upper half: standing, a one-shot drives the whole body; on the move it drives the upper half while the
   legs keep running.
4. **Abilities map to clips per champion** (`render/characters.ts`). A clip starts with the ability's wind-up (cast,
   leap or channel) and is fitted so the blow lands as the ability goes off; an ability with no wind-up plays its clip
   on release. Hits play a flinch unless an attack is playing. All of it is presentation: the animator reads unit
   state and never writes it.
5. **Four-legged companions get their own skeleton.** Meshy's auto-rig refuses anything but a humanoid, so
   `tools/blender/hound_rig.py` builds the Hound's: bones placed in measure space, bone-heat weights computed on a
   voxel-remeshed copy and carried over to the mesh (each leg only on its side), and its clips (idle, trot, gallop,
   bite, pounce, hit) keyed from gait functions, the legs by a two-bone solve to where each paw should stand, so
   planted paws neither slide nor sink. It plays through the same animator; a bite plays `bite`, the pounce landing
   `pounce`. The Owl (Hystrix's first companion; no champion has it right now), a flyer, is built the same way by `tools/blender/owl_rig.py`: body, head, tail, three bones
   a wing and the legs, and clips idle (hovering beats), walk and run (flight, leant in, faster beats), attack (wings
   flung forward with its feather volley) and hit; its origin is the middle of the body, lifted to its flying height
   by the view. The Lantern Moth (Phalena's) is built by `tools/blender/lantern_moth_rig.py` from a reference
   drawn from above (wings flat for the game camera): body, head, abdomen, antennae, a forewing of two bones and a
   hindwing a side, clips idle, walk, run, hit and `hang`, which the view plays standing in place of the idle while the
   moth holds its light (`Animator.locomote`'s `still`). Its glowing parts are an emissive map, the one a toon material
   keeps (`toonFrom`).
6. Rigid-pivot models (ADR 0007) and primitive placeholders keep working; a champion moves to an animated model by
   being given an `anim` entry.

## Consequences

- Champions bend, step and swing naturally; adding a motion costs one library action and a line of config.
- Library motions are generic humanoid ones: non-human bodies need re-weighting (Gochu's upper claws ride the upper
  arms, his lower arms keep the rig's weights), and a weapon-specific move may not exist.
- The death ragdoll drives the humanoid skeleton itself (`render/BoneRagdoll.ts`), so a model must keep Meshy's bone
  names (`humanoidBones`); one that does not falls back to the placeholders' chain, as one piece.
- The auto-rig needs limbs clear of the body and of props. Cairn's first model, fists against his thighs and the
  maul's head low in front of his feet, was rigged with the maul head as a knee; his body is Meshy's A-pose remake
  (`--pose-mode a-pose`) and the maul, cut from the first model by `tools/blender/split_prop.py`, is put back on his
  hand (`attach`). Held props are made rigid on their bone (`props`), and `upright` turns one so it stands as drawn
  in the idle (Pyra's staff).
- The mirrored model is the reference image's mirror image; nothing in the game depends on which hand is which.
