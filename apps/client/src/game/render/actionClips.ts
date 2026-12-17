// Build once per loaded GLB. Each cut uses the original skeleton and scale tracks, including Tala's prop switches.
// Times in a phrase are [new clip fraction, fraction in the source take]. A repeated pose is a deliberate hold.
import * as THREE from "three";

type Phrase = readonly (readonly [number, number])[];

function sample(phrase: Phrase, t: number): number {
  for (let i = 1; i < phrase.length; i++) {
    const [end, to] = phrase[i]!;
    if (t > end) continue;
    const [start, from] = phrase[i - 1]!;
    return from + (to - from) * (t - start) / (end - start);
  }
  return phrase[phrase.length - 1]![1];
}

/** Aim a hand in model space without changing elbow flexion or the prop grip. */
function raisePalm(root: THREE.Object3D, clip: THREE.AnimationClip, side: "Left" | "Right", lift: Phrase, overhead = false): void {
  const arm = root.getObjectByName(side + "Arm");
  const hand = root.getObjectByName(side + "Hand");
  const track = clip.tracks.find(t => t.name === side + "Arm.quaternion");
  if (!arm?.parent || !hand || !track) return;
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const parent = new THREE.Quaternion();
  const from = new THREE.Vector3(), to = new THREE.Vector3();
  const turn = new THREE.Quaternion(), base = new THREE.Quaternion();
  for (const [i, at] of track.times.entries()) {
    mixer.setTime(at);
    arm.parent.getWorldQuaternion(parent).invert();
    hand.getWorldPosition(from).sub(arm.getWorldPosition(to)).normalize().applyQuaternion(parent);
    const high = sample(lift, at);
    if (overhead) to.set(side === "Left" ? 0.36 : -0.36, 1, 0.27);
    else to.set(0.22, -0.95 + high * 2.1, 0.87);
    to.normalize().applyQuaternion(parent);
    turn.setFromUnitVectors(from, to);
    base.copy(arm.quaternion);
    base.slerp(turn.multiply(arm.quaternion), overhead ? high : Math.min(1, high * 2)).toArray(track.values, i * 4);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
}

/** Hystrix rolls onto his toes too early. Lift the toe on approach, then aim the leg along the
 * contact line. Only rotate existing joints, retaining the knee bend and bone lengths of the take. */
function plantRun(root: THREE.Object3D, run: THREE.AnimationClip, stride: number) {
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(run);
  action.setLoop(THREE.LoopOnce, 1);
  action.clampWhenFinished = true;
  action.play();
  const pos = new THREE.Vector3(), tip = new THREE.Vector3(), target = new THREE.Vector3();
  const parent = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const axis = new THREE.Vector3(1, 0, 0);
  for (const side of ["Left", "Right"]) {
    const leg = root.getObjectByName(side + "UpLeg"), foot = root.getObjectByName(side + "Foot");
    const toe = root.getObjectByName(side + "ToeBase");
    const hipKeys = run.tracks.find(t => t.name === side + "UpLeg.quaternion");
    const footKeys = run.tracks.find(t => t.name === side + "Foot.quaternion");
    if (!leg?.parent || !foot?.parent || !toe || !hipKeys || !footKeys) continue;
    for (const [i, at] of hipKeys.times.entries()) {
      const phase = (at / run.duration + (side === "Left" ? 0 : 0.5)) % 1;
      if (phase < 0.06 || phase > 0.58) continue;
      mixer.setTime(at);
      const roll = sample([[0, 0], [0.1, 0], [0.16, -0.32], [0.21, -0.33], [0.29, 0], [1, 0]], phase);
      foot.parent.getWorldQuaternion(parent).invert();
      turn.setFromAxisAngle(axis, roll).premultiply(parent).multiply(parent.invert());
      turn.multiply(foot.quaternion).toArray(footKeys.values, i * 4);

      const weight = sample([[0, 0], [0.23, 0], [0.30, 1], [0.48, 1], [0.57, 0], [1, 0]], phase);
      if (!weight) continue;
      leg.parent.getWorldQuaternion(parent).invert();
      leg.getWorldPosition(pos);
      toe.getWorldPosition(tip);
      target.set(side === "Left" ? 0.13 : -0.13, tip.y, 0.11 + (0.4 - phase) * run.duration * stride);
      tip.sub(pos).normalize().applyQuaternion(parent);
      target.sub(pos).normalize().applyQuaternion(parent);
      turn.setFromUnitVectors(tip, target).multiply(leg.quaternion);
      new THREE.Quaternion().copy(leg.quaternion).slerp(turn, weight).toArray(hipKeys.values, i * 4);
    }
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
}

/** Give the airborne legs a resting pose with one knee forward and both toes pointed.
 * Samples are in model space, so this works on either side of the mirrored skeleton. */
function floatLegs(root: THREE.Object3D, clip: THREE.AnimationClip): void {
  const mixer = new THREE.AnimationMixer(root);
  const action = mixer.clipAction(clip.clone()).play();
  const pitch = new THREE.Vector3(1, 0, 0), parent = new THREE.Quaternion(), turn = new THREE.Quaternion();
  const keys = clip.tracks.filter(t => /^(Left|Right)(UpLeg|Leg|Foot)\.quaternion$/.test(t.name));
  for (const key of keys) {
    const joint = root.getObjectByName(key.name.split(".")[0]!);
    if (!joint?.parent) continue;
    const front = joint.name.startsWith("Left");
    for (const [i, at] of key.times.entries()) {
      mixer.setTime(at);
      const wave = Math.sin(2 * Math.PI * at);
      const angle = joint.name.endsWith("UpLeg") ? (front ? -0.49 : 0.08) + wave * 0.05
        : joint.name.endsWith("Foot") ? 0.32 : (front ? 0.81 : 0.35) - wave * 0.07;
      joint.parent.getWorldQuaternion(parent).invert();
      turn.setFromAxisAngle(pitch, angle).premultiply(parent).multiply(parent.invert());
      turn.multiply(joint.quaternion).toArray(key.values, i * 4);
    }
  }
  action.stop();
  mixer.uncacheRoot(root);
}

/** The view moves the whole rig vertically. Bend the spine and trail the legs behind the hips. */
function faultLeap(clip: THREE.AnimationClip): void {
  const bend: Phrase = [[0, 0], [0.13, 0], [0.28, 0.7], [0.4, 1], [0.52, 1], [0.6, 0.68], [0.69, 0], [1, 0]];
  const pitch: Record<string, number> = {
    Spine02: -0.095, LeftUpLeg: -0.18, RightUpLeg: 0.13,
    LeftLeg: 0.52, RightLeg: 0.63, LeftFoot: 0.28, RightFoot: 0.34,
  };
  const rotation = new THREE.Quaternion(), turn = new THREE.Quaternion(), x = new THREE.Vector3(1, 0, 0);
  for (const track of clip.tracks) {
    const angle = pitch[track.name.split(".")[0]!];
    if (!angle || !track.name.endsWith(".quaternion")) continue;
    for (const [i, t] of track.times.entries()) {
      rotation.fromArray(track.values, i * 4);
      turn.setFromAxisAngle(x, angle * sample(bend, t)).multiply(rotation).normalize().toArray(track.values, i * 4);
    }
  }
}

// Contact key for cairn.glb. Baked two-bone IK, in local joint space. Pitch the torso
// forward to reach the floor without stretching the arms. The leading wrist is
// 0.336 m high, the hammer's short striking face is at y=0 about 2 m ahead.
function maulContact(clip: THREE.AnimationClip, strike: number): void {
  const pose: Record<string, number[]> = {
    Spine02: [ 0.704247, 0.089201, -0.203753, 0.674214 ],
    RightArm: [ 0.25967, 0.262841, 0.627607, 0.68527 ],
    RightForeArm: [ 0.270166, -0.20112, 0.112498, 0.93483 ],
    RightHand: [ 0.145737, 0.712093, -0.217237, 0.65153 ],
    LeftArm: [ -0.148741, 0.305611, 0.801337, -0.49228 ],
    LeftForeArm: [ 0.160254, 0.162722, -0.173462, 0.957993 ],
    LeftHand: [ 0.533446, 0.048668, -0.020971, 0.844173 ],
  };
  const contact = Math.round(strike * 60);
  const release = contact + 3;
  for (const track of clip.tracks) {
    const rotation = track.name.endsWith(".quaternion");
    const key = rotation && pose[track.name.split(".")[0]!];
    if (key) {
      const target = new THREE.Quaternion().fromArray(key).normalize();
      const q = new THREE.Quaternion();
      for (let i = contact - 5; i <= release; i++) {
        const weight = THREE.MathUtils.smoothstep(i, contact - 5.4, contact);
        q.fromArray(track.values, i * 4).slerp(target, weight).toArray(track.values, i * 4);
      }
    }
    // Recover through a low guard instead of snapping back to the old, tilted
    // follow-through, which would drive the hammer through the floor.
    const stride = track.getValueSize();
    const value = (i: number) => track.values.slice(i * stride, (i + 1) * stride);
    const planted = value(release), guard = value(contact - 3), rest = value(0);
    const q = new THREE.Quaternion(), target = new THREE.Quaternion();
    for (let i = release + 1; i <= 60; i++) {
      const t = (i - release) / (60 - release);
      const up = THREE.MathUtils.smoothstep(t, 0, 0.65);
      const back = THREE.MathUtils.smoothstep(t, 0.25, 1);
      if (rotation) {
        q.fromArray(planted).slerp(target.fromArray(guard), up).slerp(target.fromArray(rest), back).toArray(track.values, i * stride);
      } else {
        for (let j = 0; j < stride; j++) {
          const lifted = THREE.MathUtils.lerp(planted[j]!, guard[j]!, up);
          track.values[i * stride + j] = THREE.MathUtils.lerp(lifted, rest[j]!, back);
        }
      }
    }
  }
}

// Interpolate joint rotations on the same quaternion hemisphere, then project
// onto the unit sphere. Bake once, keeping the exact contact and recovery keys.
function smoothLift(root: THREE.Object3D, clip: THREE.AnimationClip): void {
  const keys = [0, 12, 25, 30, 33, 36, 39];
  for (const track of clip.tracks) {
    const width = track.getValueSize();
    const rotation = track.name.endsWith(".quaternion");
    const values = new Float32Array(keys.length * width);
    const q = new THREE.Quaternion();
    keys.forEach((key, i) => {
      const start = key * width;
      values.set(track.values.subarray(start, start + width), i * width);
      if (rotation && i && q.fromArray(values, i * 4).dot(new THREE.Quaternion().fromArray(values, i * 4 - 4)) < 0) {
        for (let j = 0; j < 4; j++) values[i * 4 + j] = -values[i * 4 + j]!;
      }
    });
    const curve = new THREE.CubicInterpolant(new Float32Array(keys), values, width);
    for (let i = 0; i < 36; i++) {
      const v = curve.evaluate(i);
      if (rotation) q.fromArray(v).normalize().toArray(track.values, i * 4);
      else track.values.set(v, i * width);
    }
  }
  // Ease once over the actual distance travelled by the hammer head. Equal
  // angular steps on the two arms would still give two separate speed peaks.
  const hand = root.getObjectByName("RightHand");
  if (!hand) return;
  const mixer = new THREE.AnimationMixer(root);
  mixer.clipAction(clip).play();
  const lengths = [0];
  const last = new THREE.Vector3();
  for (let i = 0; i <= 25; i++) {
    mixer.setTime(i / 60);
    const head = hand.localToWorld(new THREE.Vector3(-39.1, 67.36, 43.35));
    if (i) lengths.push(lengths[i - 1]! + head.distanceTo(last));
    last.copy(head);
  }
  mixer.stopAllAction();
  mixer.uncacheRoot(root);
  if (!lengths[25]) return;
  const times: number[] = [];
  let j = 1;
  for (let i = 1; i < 25; i++) {
    const distance = lengths[25] * THREE.MathUtils.smoothstep(i, 0, 25);
    while (j < 25 && lengths[j]! < distance) j++;
    const fraction = (distance - lengths[j - 1]!) / Math.max(1e-6, lengths[j]! - lengths[j - 1]!);
    times.push((j - 1 + fraction) / 60);
  }
  for (const track of clip.tracks) {
    const interp = track.clone().InterpolantFactoryMethodLinear();
    for (let i = 1; i < 25; i++) track.values.set(interp.evaluate(times[i - 1]!), i * track.getValueSize());
  }
}

export function actionClips(id: string, root: THREE.Object3D, clips: THREE.AnimationClip[]): THREE.AnimationClip[] {
  const result = clips.slice();
  function cut(name: string, source: string, phrase: Phrase, legs?: [string, Phrase]): THREE.AnimationClip | undefined {
    const take = clips.find(c => c.name === source);
    const feet = legs && clips.find(c => c.name === legs[0]);
    if (!take || (legs && !feet)) return;
    const times = Float32Array.from({ length: 61 }, (_, n) => n / 60);
    const tracks = take.tracks.map(track => {
      let src = track, path = phrase, duration = take.duration;
      if (legs && feet && /^(Hips|(Left|Right)(UpLeg|Leg|Foot|ToeBase))\./.test(track.name)) {
        src = feet.tracks.find(t => t.name === track.name) ?? track;
        path = legs[1];
        duration = feet.duration;
      }
      const dst = src.clone();
      const interp = src.getInterpolation() === THREE.InterpolateDiscrete
        ? src.InterpolantFactoryMethodDiscrete() : src.InterpolantFactoryMethodLinear();
      const width = src.getValueSize();
      dst.times = times.slice();
      dst.values = new Float32Array(width * times.length);
      for (const [i, t] of times.entries()) dst.values.set(interp.evaluate(sample(path, t) * duration), i * width);
      return dst;
    });
    const clip = new THREE.AnimationClip(name, 1, tracks);
    result.push(clip);
    return clip;
  }

  if (id === "cairn") {
    // Sample just the guard, crest, descent and landing from the two-handed take.
    // A continuous spline avoids the stops at the old lift / reverse / strike joins.
    const overhead = cut("overhead", "slam", [
      [0, 0], [12 / 60, 0.485], [25 / 60, 0.45], [0.5, 0.464],
      [0.55, 0.49], [0.6, 0.5284], [0.65, 0.5284], [0.78, 0.714], [1, 1],
    ]);
    if (overhead) {
      maulContact(overhead, 0.6);
      smoothLift(root, overhead);
    }
    // Retain the longer POWER anticipation. Plant the same face on frame 32 of 60.
    const power = cut("powerMaul", "slam", [[0, 0], [0.45, 0.45], [32 / 60, 0.5284], [35 / 60, 0.5284], [1, 1]]);
    if (power) maulContact(power, 32 / 60);
    // Two-bone IK baked against the first brace frame. The hammer's forward
    // axis points down, putting the head on the floor and the left grip above the right.
    const planted = cut("planted", "brace", [[0, 0], [1, 0]]);
    if (planted) {
      const grip: Record<string, number[]> = {
        RightArm: [-0.26224, -0.104163, 0.691871, 0.664601],
        RightForeArm: [0.269306, -0.374513, 0.262875, 0.847414],
        RightHand: [-0.837057, 0.053596, -0.182248, 0.513077],
        LeftArm: [0.202972, -0.055412, 0.594783, -0.775864],
        LeftForeArm: [0.525405, 0.443369, -0.405153, 0.602681],
        LeftHand: [-0.220099, -0.730266, 0.646669, 0.009316],
      };
      for (const track of planted.tracks) {
        const key = grip[track.name.split(".")[0]!];
        if (!key || !track.name.endsWith(".quaternion")) continue;
        for (let i = 0; i < track.values.length; i += 4) track.values.set(key, i);
      }
      planted.optimize();
    }
    // Baked from brace at frame zero. Left knee down, right sole forward,
    // hammer beside the right foot. The animator blends into this full-body hold.
    const kneel = cut("kneel", "brace", [[0, 0], [1, 0]]);
    if (kneel) {
      const pose: Record<string, number[]> = {
        "Hips.position": [-0.359375, 58.152344, 0.332031],
        "LeftUpLeg.quaternion": [0.988893, 0.141921, -0.023934, -0.037106],
        "LeftLeg.quaternion": [0.852389, 0.005304, -0.013288, 0.522712],
        "LeftFoot.quaternion": [0.746084, -0.092477, 0.200571, -0.628154],
        "RightUpLeg.quaternion": [0.751409, -0.08114, -0.104476, 0.646441],
        "RightLeg.quaternion": [0.778401, 0.066316, -0.096313, 0.61678],
        "RightFoot.quaternion": [-0.378647, 0.008111, 0.255433, 0.889559],
        "Spine02.quaternion": [0.368004, 0.036441, 0.012888, 0.92902],
        "neck.quaternion": [-0.200894, 0.059795, -0.05222, 0.976391],
        "RightArm.quaternion": [-0.035919, -0.212186, 0.016628, 0.976427],
        "RightForeArm.quaternion": [0.797582, 0.132049, 0.147592, 0.569778],
        "RightHand.quaternion": [-0.816216, -0.091458, 0.46878, 0.32507],
        "LeftArm.quaternion": [0.30333, -0.167137, 0.438592, -0.829273],
        "LeftForeArm.quaternion": [0.384241, 0.50369, -0.394229, 0.665762],
        "LeftHand.quaternion": [0.068224, -0.924468, 0.324917, 0.187437],
      };
      for (const track of kneel.tracks) {
        const key = pose[track.name];
        if (!key) continue;
        for (let i = 0; i < track.values.length; i += key.length) track.values.set(key, i);
      }
      kneel.optimize();
    }
    // Keep the wall cast planted.
    const step: Phrase = [[0, 0], [0.34, 0.35], [0.5, 0.5], [0.64, 0.58], [1, 1]];
    const wall = cut("raise", "stomp", step);
    const lift: Phrase = [[0, 0], [0.22, 0.04], [0.32, 0.15], [0.5, 0.8], [0.6, 1], [0.68, 0.94], [0.86, 0.17], [1, 0]];
    if (wall) raisePalm(root, wall, "Left", lift);
    // Fault Line. The packed hammer first touches y=0 at 0.5284 of the two-handed slam.
    // Keep both hands on that take. The legs trail the hips until the downswing.
    const drive = cut("drive", "slam", [
      [0, 0], [0.12, 0.165], [0.22, 0.225], [0.37, 0.31], [0.45, 0.35],
      [0.53, 0.395], [0.57, 0.425], [0.625, 0.461], [0.675, 0.505],
      [0.7, 0.5284], [0.75, 0.5284], [0.79, 0.59], [0.83, 0.69], [1, 1],
    ]);
    if (drive) {
      faultLeap(drive);
      maulContact(drive, 0.7);
    }
    cut("arena", "slam", [[0, 0], [0.23, 0.15], [0.34, 0.18], [0.5, 0.267], [0.62, 0.276], [0.72, 0.263], [0.9, 0.15], [1, 0]]);
  }
  if (id === "pyra") {
    // Compress into the blink and spring back up at the destination.
    cut("vanish", "meteor", [[0, 0.91], [0.16, 0.81], [0.4, 0.59], [0.46, 0.58], [0.68, 0.8], [1, 1]]);
    cut("kindle", "bolt", [[0, 0.27], [0.26, 0.43], [0.46, 0.5], [0.75, 0.72], [1, 1]]);
  }
  if (id === "tally") {
    // The drum can fire again before the arm returns. Start the recoil at release, settle back onto the sight line.
    cut("quick", "shot", [[0, 0], [0.08, 0], [0.18, 0.15], [0.29, 0.225], [0.46, 0.4], [0.77, 0.5], [1, 0.62]]);
    cut("last", "shot", [[0, 0], [0.08, 0], [0.2, 0.15], [0.32, 0.19], [0.5, 0.38], [0.72, 0.66], [1, 1]]);
    // Overhead throw, then tension on the extended line instead of following the mine to the ground.
    cut("lasso", "toss", [[0, 0], [0.18, 0.14], [0.26, 0.195], [0.4, 0.35], [0.49, 0.397], [0.64, 0.388], [0.82, 0.495], [1, 0.97]]);
  }
  if (id === "hush") {
    cut("pollen", "moth", [[0, 0], [0.25, 0.19], [0.32, 0.22], [0.45, 0.45], [0.59, 0.56], [0.8, 0.66], [1, 1]]);
  }
  if (id === "grakk") {
    // Stop before the original uppercut carries the shield past the enemy and over his head.
    cut("shove", "bash", [[0, 0], [0.24, 0.19], [0.34, 0.27], [0.5, 0.437], [0.57, 0.44], [0.77, 0.396], [1, 0.33]]);
    cut("guard", "bash", [[0, 0.32], [0.72, 0.41], [1, 0.416]]);
    cut("plant", "bash", [[0, 0.39], [0.22, 0.4], [0.42, 0.2], [0.52, 0.16], [0.64, 0.18], [1, 0.35]]);
  }
  if (id === "solara") {
    // Gather above the head, then open out along the advancing wave.
    const nova = cut("sunburst", "dawn", [[0, 0], [0.35, 0.38], [0.5, 0.5], [0.66, 0.72], [1, 1]]);
    const arc: Phrase = [[0, 0], [0.18, 0], [0.37, 0.87], [0.43, 1], [0.5, 0.95], [0.63, 0.06], [0.75, 0], [1, 0]];
    if (nova) for (const side of ["Left", "Right"] as const) raisePalm(root, nova, side, arc, true);
  }
  if (id === "trill") {
    // Hold the upbeat, then bring both hands down on release. The mute ends in an abrupt stop.
    cut("downbeat", "ritardando", [[0, 0], [0.18, 0.18], [0.29, 0.21], [0.42, 0.42], [0.53, 0.55], [0.73, 0.64], [1, 1]]);
    cut("cutoff", "tacet", [[0, 0], [0.29, 0.19], [0.41, 0.41], [0.62, 0.41], [0.76, 0.56], [1, 1]]);
  }
  if (id === "quill") {
    const run = cut("stride", "run", [[0, 0], [1, 1]]);
    const index = clips.findIndex(c => c.name === "run");
    if (run && index >= 0) {
      run.name = "run";
      run.duration = clips[index]!.duration;
      for (const track of run.tracks) track.scale(run.duration);
      // 5.6 in model space × 1.22 body scale = 6.832 m/s.
      plantRun(root, run, 5.6);
      result.pop();
      result[index] = run.optimize();
    }
    // Brace the shoulder before dispatching the Hoglet.
    cut("send", "rain", [[0, 0.12], [0.19, 0.25], [0.33, 0.42], [0.62, 0.46], [1, 0.93]]);
  }
  if (id === "lune") {
    // Repeat just the wrist flick on later releases. The torso stays extended until the volley ends.
    cut("volley", "shard", [[0, 0], [0.26, 0.34], [0.4, 0.56], [0.5, 0.445], [0.64, 0.64], [0.8, 0.74], [1, 1]]);
    cut("halo", "maelstrom", [[0, 0], [0.32, 0.24], [0.5, 0.4], [0.66, 0.38], [1, 0]]);
    cut("orbit", "push", [[0, 0.11], [0.35, 0.5], [0.67, 0.62], [1, 1]]);
    // Gather at the chest in the first tenth, open the arms as the spotlight returns.
    cut("beam", "push", [[0, 0.08], [0.125, 0.31], [0.75, 0.32], [0.875, 0.48], [1, 0.95]]);
    const drift: Phrase = [[0, 0.28], [0.5, 0.34], [1, 0.28]];
    const hover = cut("float", "maelstrom", drift, ["idle", [[0, 0], [1, 0]]]);
    if (hover) floatLegs(root, hover);
  }
  if (id === "gochu") {
    // Reach, catch, then lift the claw behind the head instead of repeating the primary slash.
    cut("toss", "heavy", [[0, 0], [0.26, 0.18], [0.45, 0.47], [0.53, 0.53], [0.72, 0.77], [1, 1]]);
    cut("pot", "throw", [[0, 0.25], [0.3, 0.51], [0.6, 0.67], [1, 1]]);
    const sideways = cut("sidestep", "heavy", [[0, 0.15], [0.5, 0.22], [1, 0.15]], ["walk", [[0, 0], [1, 1]]]);
    if (sideways) {
      sideways.duration = 0.18;
      for (const track of sideways.tracks) track.scale(sideways.duration);
    }
  }
  if (id === "nagi") {
    // Four points at 0.4 s intervals, followed by the high pull while the loop tightens for 0.5 s.
    cut("stitch", "embroidery", [[0, 0], [0.175, 0.16], [0.35, 0.32], [0.525, 0.475], [0.7, 0.625],
      [0.8, 0.68], [0.915, 0.76], [1, 1]]);
    cut("cross", "unravel", [[0, 0], [0.27, 0.21], [0.4, 0.41], [0.57, 0.25], [0.71, 0.48], [1, 1]]);
  }
  if (id === "haul") {
    // Gaff reaches full extension later than the authored marker. Land it at 43%, coast, then drag back.
    cut("thrust", "gaff", [[0, 0], [0.24, 0.29], [0.32, 0.34], [0.43, 0.51], [0.52, 0.57], [0.74, 0.73], [1, 1]]);
    // The harpoon scale track must disappear at release. Check the reach before yanking the line taut.
    cut("reel", "harpoon", [[0, 0], [0.23, 0.28], [0.36, 0.39], [0.42, 0.421], [0.45, 0.455], [0.51, 0.53],
      [0.66, 0.59], [0.76, 0.79], [0.88, 0.88], [1, 1]]);
    // Stow the prop while both flippers are occupied. Otherwise the shaft crosses the carried model.
    const stow = (clip: THREE.AnimationClip | undefined, visibility: Phrase) => {
      const prop = clip?.tracks.find(t => t.name === "Harpoon.scale");
      if (prop) prop.times.forEach((t, i) => prop.values.fill(sample(visibility, t), 3 * i, 3 * i + 3));
    };
    const grab = cut("catch", "grab", [[0, 0], [0.23, 0.28], [0.42, 0.36], [0.6, 0.6], [0.68, 0.63], [1, 1]]);
    // The lift takes the load in two beats, then pitches forward straight from the last held pose.
    const lift = cut("lift", "hoist", [[0, 0], [0.07, 0.025], [0.23, 0.26], [0.35, 0.19], [0.51, 0.42], [1, 1]]);
    const pitch = cut("pitch", "hurl", [[0, 0], [0.12, 0.21], [0.32, 0.42], [0.53, 0.49], [0.8, 0.81], [1, 1]]);
    stow(grab, [[0, 1], [0.09, 1], [0.23, 0], [0.72, 0], [0.91, 1], [1, 1]]);
    stow(lift, [[0, 0], [1, 0]]);
    stow(pitch, [[0, 0], [0.56, 0], [0.8, 1], [1, 1]]);
    // skipTo(0.5) on an early stop goes straight into the push off the floor.
    cut("coast", "slide", [[0, 0], [0.09, 0.14], [0.5, 0.64], [0.64, 0.72], [0.82, 0.82], [1, 1]]);
  }
  if (id === "fold") {
    // Gather, hold a sharp crease and unfold. The blink stays on the narrowest silhouette.
    cut("snap", "dart", [[0, 0], [0.21, 0.23], [0.28, 0.25], [0.39, 0.39], [0.49, 0.44], [0.7, 0.69], [1, 1]]);
    cut("press", "crease", [[0, 0], [0.24, 0.27], [0.35, 0.3], [0.46, 0.46], [0.58, 0.5], [0.78, 0.76], [1, 1]]);
    cut("tuck", "slip", [[0, 0], [0.17, 0.21], [0.25, 0.25], [0.31, 0.26], [0.53, 0.61], [1, 1]]);
    cut("flatten", "foldover", [[0, 0], [0.17, 0.21], [0.27, 0.23], [0.4, 0.4], [0.56, 0.47], [1, 1]]);
  }
  if (id === "wick") {
    cut("drop", "drip", [[0, 0], [0.27, 0.3], [0.35, 0.33], [0.45, 0.46], [0.63, 0.54], [1, 1]]);
    // Linger at the brim before drawing the flame back, then let the heavy sleeve settle.
    cut("pinch", "hex", [[0, 0], [0.17, 0.21], [0.28, 0.24], [0.43, 0.43], [0.55, 0.55], [0.65, 0.61], [1, 1]]);
    cut("bind", "effigy", [[0, 0], [0.28, 0.32], [0.43, 0.38], [0.55, 0.55], [0.7, 0.61], [1, 1]]);
  }
  if (id === "feint") {
    // A short backhand vs the long overarm draw. Wrap, spring and settle on the far side of Switch.
    cut("backhand", "flick", [[0, 0], [0.22, 0.28], [0.32, 0.32], [0.44, 0.44], [0.58, 0.59], [0.77, 0.71], [1, 1]]);
    cut("overarm", "dart", [[0, 0], [0.21, 0.28], [0.39, 0.39], [0.46, 0.445], [0.54, 0.54], [0.68, 0.64], [1, 1]]);
    cut("wrap", "switch", [[0, 0], [0.14, 0.17], [0.21, 0.21], [0.27, 0.22], [0.44, 0.5], [0.64, 0.61], [1, 1]]);
    cut("fan", "mirrors", [[0, 0], [0.23, 0.29], [0.32, 0.32], [0.46, 0.46], [0.59, 0.56], [0.78, 0.71], [1, 1]]);
  }
  if (id === "gulp") {
    // Hold the breath, then open the jaw on the same frame as the projectile.
    cut("pop", "spit", [[0, 0], [0.21, 0.27], [0.32, 0.3], [0.44, 0.45], [0.52, 0.56], [0.74, 0.71], [1, 1]]);
    cut("lash", "tongue", [[0, 0], [0.23, 0.29], [0.36, 0.34], [0.46, 0.46], [0.58, 0.51], [0.72, 0.68], [1, 1]]);
    cut("inhale", "gulp", [[0, 0], [0.24, 0.29], [0.34, 0.31], [0.46, 0.46], [0.58, 0.5], [1, 1]]);
    cut("belly", "flop", [[0, 0], [0.15, 0.21], [0.49, 0.44], [0.73, 0.61], [0.91, 0.88], [1, 1]]);
  }
  if (id === "latch") {
    cut("line", "dragline", [[0, 0], [0.26, 0.26], [0.35, 0.3], [0.45, 0.45], [0.62, 0.5], [0.76, 0.78], [1, 1]]);
    // Stay coiled near the apex. Unfold early enough for the feet to meet the landing.
    cut("vault", "flip", [[0, 0], [0.17, 0.22], [0.36, 0.37], [0.59, 0.55], [0.81, 0.87], [1, 1]]);
    cut("spring", "pounce", [[0, 0], [0.16, 0.24], [0.46, 0.42], [0.68, 0.6], [0.85, 0.86], [1, 1]]);
    cut("rend", "fang_heavy", [[0, 0], [0.29, 0.34], [0.42, 0.41], [0.58, 0.58], [0.71, 0.67], [1, 1]]);
    // Keep the arms spread after the roar. Attacks and locomotion still take priority.
    cut("prowl", "frenzy", [[0, 0.23], [0.5, 0.29], [1, 0.23]], ["idle", [[0, 0], [1, 1]]]);
  }
  if (id === "borza") {
    // The retargeted right arm rolls by 130° between two run keys. Carry the hand-keyed
    // shoulder grip through each stride instead. Keep the animated clavicle, torso and feet.
    const idle = clips.find(c => c.name === "idle");
    if (idle) for (const name of ["walk", "run"]) {
      const i = result.findIndex(c => c.name === name);
      if (i < 0) continue;
      const stride = result[i]!.clone();
      stride.tracks = stride.tracks.map(track => {
        if (!/^Right(Arm|ForeArm|Hand)\.quaternion$/.test(track.name)) return track;
        const grip = idle.tracks.find(t => t.name === track.name);
        return grip?.clone().scale(stride.duration / idle.duration) ?? track;
      });
      result[i] = stride;
    }
    // Set the aim in the minimum wind-up. The remaining motion is the slow pull.
    cut("tension", "draw", [[0, 0], [0.25, 0.49], [0.54, 0.65], [0.81, 0.85], [1, 1]]);
    cut("kick", "loose", [[0, 0], [0.12, 0.18], [0.32, 0.3], [0.61, 0.54], [1, 1]]);
    cut("snap", "shot", [[0, 0], [0.2, 0.25], [0.29, 0.31], [0.39, 0.39], [0.49, 0.53], [0.7, 0.65], [1, 1]]);
    cut("signal", "sic", [[0, 0], [0.21, 0.3], [0.39, 0.49], [0.61, 0.53], [1, 1]]);
  }
  if (id === "ferro") {
    // Retain the scale keys at either hand's release. Let the wrist hover before it folds back.
    for (const [name, source] of [["castRight", "attack"], ["castLeft", "backhand"]] as const) {
      cut(name, source, [[0, 0], [0.28, 0.32], [0.38, 0.36], [0.5, 0.5], [0.61, 0.56], [0.8, 0.77], [1, 1]]);
    }
    cut("scatter", "singularity", [[0, 0], [0.26, 0.31], [0.35, 0.34], [17 / 39, 17 / 39], [0.62, 0.55], [1, 1]]);
  }
  for (const clip of result.slice(clips.length)) clip.optimize();
  return result;
}
