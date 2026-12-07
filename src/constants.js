// Shared palette, world layout dimensions, deterministic PRNG, easing, and parametric groundY(x, z).

export const PALETTE = {
  skyZenith: 0x0b1524,
  skyMid: 0x1b3b4b,
  skyDawn: 0xe89b48,
  shadowAnchor: 0x070d14,
  basalt: 0x3a352e,
  sand: 0x9c7a54,
  seabed: 0x242a29,
  seaDeep: 0x09323f,
  seaMid: 0x136370,
  seaFoam: 0xb8f2e6,
  heroCloak: 0xc89b62,
  heroInner: 0x5e3a24,
  heroHeadwrap: 0xe6d7be,
  staffWood: 0x784a26,
  staffBronze: 0xb88642,
  focalGold: 0xffd27d,
  chariotBronze: 0x9b743e,
  chariotDarkWood: 0x2d1d14,
  bannerCrimson: 0x7d1e1e,
  dustOchre: 0xc79e6b,
  ivoryText: "#F7F1E3",
  goldAccent: "#E89B48",
};

export const WORLD = {
  westRidgeZ: -75,
  westShoreZ: 0,
  eastShoreZ: 156,
  eastCliffZ: 215,
  terrainMinX: -120,
  terrainMaxX: 120,
  terrainMinZ: -115,
  terrainMaxZ: 230,
  seaSurfaceY: 0.0,
  seabedDepthY: -2.8,
  corridorMaxHalfW: 13.5,
  wallHeight: 44.0,
  mosesHeight: 1.85,
  staffLength: 2.05,
  chariotWheelRadius: 0.58,
  leadInSec: 0.35,
};

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
}

export function smootherstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function remap(v, inMin, inMax, outMin = 0, outMax = 1) {
  return lerp(outMin, outMax, clamp((v - inMin) / (inMax - inMin || 1e-6), 0, 1));
}

export function easeOutCubic(t) {
  const u = 1 - clamp(t, 0, 1);
  return 1 - u * u * u;
}

export function easeInOutCubic(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Single parametric terrain height function groundY(x, z).
 * Ensures every character, rock, wheel, and camera maintains exact ground clearance.
 */
export function groundY(x, z) {
  const duneWave =
    0.55 * Math.sin(x * 0.08 + z * 0.05) +
    0.32 * Math.cos(x * 0.14 - z * 0.07);

  if (z < -36) {
    // Western desert pursuit ridge rising smoothly toward z = -100
    const t = smoothstep(-36, -98, z);
    const ridgeBase = lerp(4.2, 11.4, t);
    const flankRaise = 0.0018 * x * x * smoothstep(-36, -70, z);
    return ridgeBase + duneWave * (0.9 + t * 0.7) + flankRaise;
  }

  if (z <= 0) {
    // Western sloping shore down to waterline y = 0.16 at z = 0
    const t = smoothstep(-36, 0, z);
    const slope = lerp(4.2, 0.16, t);
    const rockMicro = 0.22 * Math.sin(x * 0.22 + 1.1) * (1 - 0.5 * t);
    return slope + rockMicro + duneWave * (1 - t) * 0.6;
  }

  if (z < WORLD.eastShoreZ) {
    // Red Sea seabed corridor: descends gently to -2.8m, flatter in central crossing lane
    const u = z / WORLD.eastShoreZ;
    const basin = Math.sin(Math.PI * u);
    const shoreDip = smoothstep(0, 18, z) * (1 - smoothstep(WORLD.eastShoreZ - 18, WORLD.eastShoreZ, z));
    const baseDepth = lerp(0.16, WORLD.seabedDepthY, 0.45 * basin + 0.55 * shoreDip);
    // Keep central floor walkable with subtle stone undulation, rise slightly toward outer sea
    const laneCenterFlatten = 1 - 0.65 * Math.exp(-(x * x) / 140);
    const seabedRipple =
      (0.14 * Math.sin(x * 0.35 + z * 0.18) + 0.09 * Math.cos(x * 0.62 - z * 0.29)) *
      (0.35 + 0.65 * laneCenterFlatten);
    return baseDepth + seabedRipple;
  }

  // Eastern shore & dawn cliff (z >= 156)
  const te = smoothstep(WORLD.eastShoreZ, WORLD.eastCliffZ, z);
  const eastBase = lerp(0.18, 6.2, te);
  const cliffUndulation = 0.35 * Math.sin(x * 0.11 - z * 0.06) * te;
  return eastBase + cliffUndulation;
}
