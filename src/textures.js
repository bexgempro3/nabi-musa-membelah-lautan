import * as THREE from "three";
import { mulberry32 } from "./constants.js";

function makeCanvas(size) {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  return c;
}

function finalizeTex(canvas, { repeatX = 1, repeatY = 1, srgb = true } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function valueNoise2D(size, grid, seed) {
  const rng = mulberry32(seed);
  const g = new Float32Array((grid + 1) * (grid + 1));
  for (let y = 0; y <= grid; y++) {
    for (let x = 0; x <= grid; x++) {
      g[y * (grid + 1) + x] = rng();
    }
  }
  const out = new Float32Array(size * size);
  for (let py = 0; py < size; py++) {
    const gy = (py / size) * grid;
    const y0 = Math.floor(gy) % grid;
    const y1 = (y0 + 1) % grid;
    const ty = gy - Math.floor(gy);
    const sy = ty * ty * (3 - 2 * ty);
    for (let px = 0; px < size; px++) {
      const gx = (px / size) * grid;
      const x0 = Math.floor(gx) % grid;
      const x1 = (x0 + 1) % grid;
      const tx = gx - Math.floor(gx);
      const sx = tx * tx * (3 - 2 * tx);
      const v00 = g[y0 * (grid + 1) + x0];
      const v10 = g[y0 * (grid + 1) + x1];
      const v01 = g[y1 * (grid + 1) + x0];
      const v11 = g[y1 * (grid + 1) + x1];
      const a = v00 + (v10 - v00) * sx;
      const b = v01 + (v11 - v01) * sx;
      out[py * size + px] = a + (b - a) * sy;
    }
  }
  return out;
}

function fbmGrid(size, seed) {
  const n1 = valueNoise2D(size, 8, seed);
  const n2 = valueNoise2D(size, 20, seed + 101);
  const n3 = valueNoise2D(size, 48, seed + 307);
  const out = new Float32Array(size * size);
  for (let i = 0; i < out.length; i++) {
    out[i] = n1[i] * 0.56 + n2[i] * 0.29 + n3[i] * 0.15;
  }
  return out;
}

export function createMaterialTextures() {
  // 1. Desert Sand & Shoreline (wind ripples + grain)
  const sandSize = 512;
  const sandN = fbmGrid(sandSize, 17);
  const sandAlb = makeCanvas(sandSize);
  const sandRgh = makeCanvas(sandSize);
  const sandBmp = makeCanvas(sandSize);
  {
    const ca = sandAlb.getContext("2d");
    const cr = sandRgh.getContext("2d");
    const cb = sandBmp.getContext("2d");
    const ia = ca.createImageData(sandSize, sandSize);
    const ir = cr.createImageData(sandSize, sandSize);
    const ib = cb.createImageData(sandSize, sandSize);
    for (let y = 0; y < sandSize; y++) {
      for (let x = 0; x < sandSize; x++) {
        const idx = y * sandSize + x;
        const n = sandN[idx];
        const u = x / sandSize;
        const v = y / sandSize;
        const warp = n * 3.8 + 0.45 * Math.sin(u * Math.PI * 4.0);
        const ripple = 0.5 + 0.5 * Math.sin((v * 14.0 + u * 3.0) * Math.PI * 2.0 + warp);
        const fineGrain = ((x * 73856093) ^ (y * 19349663)) & 255;
        const grain = n * 0.62 + ripple * 0.24 + (fineGrain / 255) * 0.14;
        const p = idx * 4;
        ia.data[p] = Math.round(118 + grain * 52);
        ia.data[p + 1] = Math.round(88 + grain * 42);
        ia.data[p + 2] = Math.round(58 + grain * 30);
        ia.data[p + 3] = 255;

        const rVal = Math.round(218 + (1 - ripple) * 28);
        ir.data[p] = ir.data[p + 1] = ir.data[p + 2] = rVal;
        ir.data[p + 3] = 255;

        const bVal = Math.round(92 + ripple * 75 + n * 55 + (fineGrain / 255) * 24);
        ib.data[p] = ib.data[p + 1] = ib.data[p + 2] = Math.min(255, bVal);
        ib.data[p + 3] = 255;
      }
    }
    ca.putImageData(ia, 0, 0);
    cr.putImageData(ir, 0, 0);
    cb.putImageData(ib, 0, 0);
  }

  // 2. Wet Basalt & Seabed Coral Rock (speckled mineral + slick puddle variation)
  const rockSize = 512;
  const rockN = fbmGrid(rockSize, 43);
  const rockAlb = makeCanvas(rockSize);
  const rockRgh = makeCanvas(rockSize);
  const rockBmp = makeCanvas(rockSize);
  {
    const ca = rockAlb.getContext("2d");
    const cr = rockRgh.getContext("2d");
    const cb = rockBmp.getContext("2d");
    const ia = ca.createImageData(rockSize, rockSize);
    const ir = cr.createImageData(rockSize, rockSize);
    const ib = cb.createImageData(rockSize, rockSize);
    for (let i = 0; i < rockSize * rockSize; i++) {
      const n = rockN[i];
      const crack = Math.abs(n - 0.52) < 0.028 ? 0.55 : 1.0;
      const p = i * 4;
      ia.data[p] = Math.round((42 + n * 38) * crack);
      ia.data[p + 1] = Math.round((40 + n * 35) * crack);
      ia.data[p + 2] = Math.round((36 + n * 31) * crack);
      ia.data[p + 3] = 255;

      // Wet puddles (low roughness ~0.18) vs exposed mineral (~0.74)
      const puddle = n < 0.44 ? 48 : Math.round(125 + (n - 0.44) * 165);
      ir.data[p] = ir.data[p + 1] = ir.data[p + 2] = Math.min(255, puddle);
      ir.data[p + 3] = 255;

      const bmp = Math.round(clamp255((n * 210 + (crack < 1 ? -65 : 20))));
      ib.data[p] = ib.data[p + 1] = ib.data[p + 2] = bmp;
      ib.data[p + 3] = 255;
    }
    ca.putImageData(ia, 0, 0);
    cr.putImageData(ir, 0, 0);
    cb.putImageData(ib, 0, 0);
  }

  // 3. Woven Linen Cloth (subtle cross-hatch weave)
  const clothSize = 256;
  const clothN = fbmGrid(clothSize, 88);
  const clothAlb = makeCanvas(clothSize);
  const clothBmp = makeCanvas(clothSize);
  {
    const ca = clothAlb.getContext("2d");
    const cb = clothBmp.getContext("2d");
    const ia = ca.createImageData(clothSize, clothSize);
    const ib = cb.createImageData(clothSize, clothSize);
    for (let y = 0; y < clothSize; y++) {
      for (let x = 0; x < clothSize; x++) {
        const idx = y * clothSize + x;
        const warp = Math.sin(x * 0.9) * 0.5 + 0.5;
        const weft = Math.sin(y * 0.9) * 0.5 + 0.5;
        const weave = (warp * 0.5 + weft * 0.5) * 0.65 + clothN[idx] * 0.35;
        const p = idx * 4;
        ia.data[p] = Math.round(186 + weave * 46);
        ia.data[p + 1] = Math.round(156 + weave * 42);
        ia.data[p + 2] = Math.round(115 + weave * 36);
        ia.data[p + 3] = 255;

        const bv = Math.round(100 + weave * 125);
        ib.data[p] = ib.data[p + 1] = ib.data[p + 2] = bv;
        ib.data[p + 3] = 255;
      }
    }
    ca.putImageData(ia, 0, 0);
    cb.putImageData(ib, 0, 0);
  }

  // 4. Olivewood Staff Grain
  const woodSize = 256;
  const woodN = fbmGrid(woodSize, 131);
  const woodAlb = makeCanvas(woodSize);
  const woodBmp = makeCanvas(woodSize);
  {
    const ca = woodAlb.getContext("2d");
    const cb = woodBmp.getContext("2d");
    const ia = ca.createImageData(woodSize, woodSize);
    const ib = cb.createImageData(woodSize, woodSize);
    for (let y = 0; y < woodSize; y++) {
      for (let x = 0; x < woodSize; x++) {
        const idx = y * woodSize + x;
        const ring = Math.sin((x / woodSize) * Math.PI * 18 + woodN[idx] * 6.5) * 0.5 + 0.5;
        const streak = ring * 0.72 + woodN[idx] * 0.28;
        const p = idx * 4;
        ia.data[p] = Math.round(92 + streak * 48);
        ia.data[p + 1] = Math.round(56 + streak * 32);
        ia.data[p + 2] = Math.round(28 + streak * 18);
        ia.data[p + 3] = 255;

        const bv = Math.round(80 + streak * 145);
        ib.data[p] = ib.data[p + 1] = ib.data[p + 2] = bv;
        ib.data[p + 3] = 255;
      }
    }
    ca.putImageData(ia, 0, 0);
    cb.putImageData(ib, 0, 0);
  }

  // 5. Hammered Egyptian Bronze
  const bronzeSize = 256;
  const bronzeN = fbmGrid(bronzeSize, 211);
  const bronzeAlb = makeCanvas(bronzeSize);
  const bronzeRgh = makeCanvas(bronzeSize);
  const bronzeBmp = makeCanvas(bronzeSize);
  {
    const ca = bronzeAlb.getContext("2d");
    const cr = bronzeRgh.getContext("2d");
    const cb = bronzeBmp.getContext("2d");
    const ia = ca.createImageData(bronzeSize, bronzeSize);
    const ir = cr.createImageData(bronzeSize, bronzeSize);
    const ib = cb.createImageData(bronzeSize, bronzeSize);
    for (let i = 0; i < bronzeSize * bronzeSize; i++) {
      const n = bronzeN[i];
      const p = i * 4;
      ia.data[p] = Math.round(134 + n * 48);
      ia.data[p + 1] = Math.round(101 + n * 38);
      ia.data[p + 2] = Math.round(52 + n * 24);
      ia.data[p + 3] = 255;

      const rv = Math.round(68 + (1 - n) * 85);
      ir.data[p] = ir.data[p + 1] = ir.data[p + 2] = rv;
      ir.data[p + 3] = 255;

      const bv = Math.round(95 + n * 120);
      ib.data[p] = ib.data[p + 1] = ib.data[p + 2] = bv;
      ib.data[p + 3] = 255;
    }
    ca.putImageData(ia, 0, 0);
    cr.putImageData(ir, 0, 0);
    cb.putImageData(ib, 0, 0);
  }

  // 6. Soft Particle Sprite (sea spray / dust / glow)
  const sprSize = 128;
  const sprCanvas = makeCanvas(sprSize);
  {
    const ctx = sprCanvas.getContext("2d");
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    g.addColorStop(0.0, "rgba(255,255,255,1.0)");
    g.addColorStop(0.32, "rgba(245,252,250,0.68)");
    g.addColorStop(0.7, "rgba(220,242,240,0.18)");
    g.addColorStop(1.0, "rgba(220,242,240,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, sprSize, sprSize);
  }

  return {
    sandMap: finalizeTex(sandAlb, { repeatX: 16, repeatY: 16, srgb: true }),
    sandRoughness: finalizeTex(sandRgh, { repeatX: 16, repeatY: 16, srgb: false }),
    sandBump: finalizeTex(sandBmp, { repeatX: 16, repeatY: 16, srgb: false }),

    rockMap: finalizeTex(rockAlb, { repeatX: 14, repeatY: 14, srgb: true }),
    rockRoughness: finalizeTex(rockRgh, { repeatX: 14, repeatY: 14, srgb: false }),
    rockBump: finalizeTex(rockBmp, { repeatX: 14, repeatY: 14, srgb: false }),

    clothMap: finalizeTex(clothAlb, { repeatX: 3, repeatY: 3, srgb: true }),
    clothBump: finalizeTex(clothBmp, { repeatX: 3, repeatY: 3, srgb: false }),

    woodMap: finalizeTex(woodAlb, { repeatX: 1, repeatY: 4, srgb: true }),
    woodBump: finalizeTex(woodBmp, { repeatX: 1, repeatY: 4, srgb: false }),

    bronzeMap: finalizeTex(bronzeAlb, { repeatX: 2, repeatY: 2, srgb: true }),
    bronzeRoughness: finalizeTex(bronzeRgh, { repeatX: 2, repeatY: 2, srgb: false }),
    bronzeBump: finalizeTex(bronzeBmp, { repeatX: 2, repeatY: 2, srgb: false }),

    spraySprite: finalizeTex(sprCanvas, { repeatX: 1, repeatY: 1, srgb: true }),
  };
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v;
}
