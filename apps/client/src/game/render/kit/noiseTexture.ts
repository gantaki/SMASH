import * as THREE from "three";

/**
 * A tiling value-noise map (four octaves), for drifting smoke and cloud layers: deterministic, made once. Data, not
 * a colour: no colour space.
 */
export function noiseTexture(): THREE.DataTexture {
  const n = 128;
  const hash = (x: number, y: number, o: number): number => {
    let h = (x * 374761393 + y * 668265263 + o * 2147483647) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
  };
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      let v = 0;
      let amp = 0.5;
      for (let o = 0; o < 4; o++) {
        const cells = 4 << o;
        const fx = (x / n) * cells;
        const fy = (y / n) * cells;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const sx = tx * tx * (3 - 2 * tx);
        const sy = ty * ty * (3 - 2 * ty);
        const g = (i: number, j: number) => hash(((i % cells) + cells) % cells, ((j % cells) + cells) % cells, o);
        const top = g(x0, y0) + (g(x0 + 1, y0) - g(x0, y0)) * sx;
        const bottom = g(x0, y0 + 1) + (g(x0 + 1, y0 + 1) - g(x0, y0 + 1)) * sx;
        v += (top + (bottom - top) * sy) * amp;
        amp *= 0.5;
      }
      const b = Math.round(Math.min(1, v / 0.9375) * 255);
      const k = (y * n + x) * 4;
      data[k] = data[k + 1] = data[k + 2] = b;
      data[k + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
