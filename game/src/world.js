// ASHLINE world layout: a tropical bay, one erupting stratovolcano,
// a coastal research base runway, and the sampling corridor along the plume.
// World units are metres. x = east, z = north, y = altitude above the sea.

export const PALETTE = {
  skyZenith: '#164878', skyMid: '#3d7ea6', horizon: '#f29e5e', horizonSoft: '#ffd59e',
  seaDeep: '#0d4a60', seaShallow: '#21b6ba', foam: '#f4fbfa',
  forest: '#2f6843', forestLight: '#577842', cliff: '#a96242', basalt: '#242026',
  plumeSun: '#e9b48a', plumeMid: '#c8987e', plumeShade: '#2b3347', plumeShadeSoft: '#47506b',
  lavaCore: '#ffe599', lava: '#ff5a1f', lavaEdge: '#8c1d18', plumeGlow: '#f06b26',
  planeWhite: '#f4f6f8', planeOrange: '#ff4d1c', graphite: '#1c222b',
  ringTrace: '#3bf0de', ringAmber: '#ffb636', ringCore: '#ff4a2b', hud: '#4bf0e0',
};

export const VOLCANO = { x: 1522, z: 1703, height: 880, radius: 760 };
export const RUNWAY = {
  cx: 1133, cz: 54, headingDeg: 65, length: 560, width: 48, elevation: 14,
};
export const BASE = { x: 820, z: -40 };

const DEG = Math.PI / 180;
export function forwardOf(headingDeg) {
  const h = headingDeg * DEG;
  return { x: Math.sin(h), z: Math.cos(h) };
}
export function rightOf(headingDeg) {
  const h = headingDeg * DEG;
  return { x: Math.cos(h), z: -Math.sin(h) };
}

// Three sorties of rising advisory level. Each adds rings closer to the core,
// stronger crosswind and more frequent volcanic lightning.
export const SORTIES = [
  { name: 'SORTIE 1 · YELLOW ADVISORY', sub: 'Initial vent — sample the outer plume, come home whole',
    rings: 4, quota: 100, wind: 4, lightningEvery: 14, plumeScale: 0.9 },
  { name: 'SORTIE 2 · ORANGE ADVISORY', sub: 'Lava surge — two rings sit on the amber margin',
    rings: 5, quota: 100, wind: 9, lightningEvery: 9, plumeScale: 1.05 },
  { name: 'SORTIE 3 · RED ADVISORY', sub: 'Paroxysm — wind shear on final, engine margin is thin',
    rings: 6, quota: 100, wind: 14, lightningEvery: 6, plumeScale: 1.22 },
];

// Sampling corridor: rings curve from clean air toward the plume edge.
// Zone colours encode the risk the pilot is buying with each ring.
export function buildRings(sortieIndex) {
  const spots = [
    { fwd: 240, left: 0, alt: 288, zone: 'trace' },
    { fwd: 560, left: 190, alt: 352, zone: 'trace' },
    { fwd: 960, left: 430, alt: 438, zone: 'amber' },
    { fwd: 1330, left: 640, alt: 522, zone: 'amber' },
    { fwd: 1620, left: 820, alt: 604, zone: 'core' },
    { fwd: 1880, left: 980, alt: 686, zone: 'core' },
  ];
  const f = forwardOf(65), l = { x: -rightOf(65).x, z: -rightOf(65).z };
  const count = SORTIES[sortieIndex].rings;
  return spots.slice(0, count).map((s, i) => ({
    id: i,
    x: f.x * s.fwd + l.x * s.left,
    z: f.z * s.fwd + l.z * s.left,
    y: s.alt,
    zone: s.zone,
    radius: 58,
    done: false,
  }));
}

// Deterministic pseudo-random so every screenshot renders the same world.
export function seededRandom(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

// Plume puffs: sculpted cauliflower cluster along a wind-bent axis.
// side < 0 faces the low sun (apricot), side > 0 is the indigo shadow face.
export function buildPlumePuffs(scale) {
  const rnd = seededRandom(20261219);
  const puffs = [];
  const steps = 46;
  for (let i = 0; i < steps; i++) {
    const t = i / (steps - 1);
    const bend = Math.pow(t, 1.7) * 980 * scale;
    const cx = VOLCANO.x + bend * 0.82;
    const cz = VOLCANO.z - bend * 0.35;
    const cy = VOLCANO.height + 30 + t * 980 * scale;
    const spread = (90 + t * 330) * scale;
    const perStep = t < 0.12 ? 3 : 5;
    for (let j = 0; j < perStep; j++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.pow(rnd(), 0.6) * spread;
      puffs.push({
        x: cx + Math.cos(a) * r,
        z: cz + Math.sin(a) * r * 0.8,
        y: cy + (rnd() - 0.5) * spread * 0.55,
        radius: (52 + rnd() * 88 + t * 108) * scale,
        side: Math.cos(a),
        heat: Math.max(0, 1 - t * 2.6),
        wobble: rnd() * Math.PI * 2,
      });
    }
  }
  return puffs;
}

// Island coastline polygon (bay dogleg: volcano left, base peninsula right).
export const ISLAND = [
  [-900, 300], [-420, 900], [200, 1350], [820, 1950], [1522, 2550], [2150, 2350],
  [2620, 1600], [2500, 800], [1900, 300], [1400, 80], [1180, -320], [760, -430],
  [430, -360], [300, -80], [-80, -140], [-560, -40],
];
export const PENINSULA = [
  [560, -360], [900, -500], [1300, -420], [1480, -120], [1360, 190], [980, 230],
  [650, 110], [540, -110],
];
export const SEA_STACKS = [
  { x: -260, z: 520, h: 120, r: 90 }, { x: 420, z: -560, h: 80, r: 70 },
  { x: 1560, z: 420, h: 150, r: 110 }, { x: -720, z: -260, h: 95, r: 80 },
];

export function terrainHeightAt(x, z) {
  const dx = x - VOLCANO.x, dz = z - VOLCANO.z;
  const d = Math.hypot(dx, dz);
  let h = 0;
  if (d < VOLCANO.radius) h = Math.max(h, VOLCANO.height * Math.pow(1 - d / VOLCANO.radius, 1.25));
  if (pointInPolygon(x, z, ISLAND)) h = Math.max(h, 26);
  if (pointInPolygon(x, z, PENINSULA)) h = Math.max(h, RUNWAY.elevation);
  for (const s of SEA_STACKS) {
    const sd = Math.hypot(x - s.x, z - s.z);
    if (sd < s.r) h = Math.max(h, s.h * (1 - sd / s.r));
  }
  return h;
}

export function pointInPolygon(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

// Distance from a point to the plume axis segment (for ash zones).
export function plumeDistanceAt(x, y, z, scale) {
  const ax = VOLCANO.x, ay = VOLCANO.height, az = VOLCANO.z;
  const bx = VOLCANO.x + 800 * scale, by = VOLCANO.height + 980 * scale, bz = VOLCANO.z - 340 * scale;
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const t = Math.max(0, Math.min(1,
    ((x - ax) * abx + (y - ay) * aby + (z - az) * abz) / (abx * abx + aby * aby + abz * abz)));
  const px = ax + abx * t, py = ay + aby * t, pz = az + abz * t;
  return Math.hypot(x - px, y - py, z - pz);
}

export function runwayFrame(x, z) {
  const f = forwardOf(RUNWAY.headingDeg), r = rightOf(RUNWAY.headingDeg);
  const dx = x - RUNWAY.cx, dz = z - RUNWAY.cz;
  return { along: dx * f.x + dz * f.z, across: dx * r.x + dz * r.z };
}
