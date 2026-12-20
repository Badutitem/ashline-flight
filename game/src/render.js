// World renderer: golden-hour bay, sculpted ash plume, volcano, base runway.
// Canvas 2D with a real perspective projection — no libraries, no network.

import {
  PALETTE, VOLCANO, RUNWAY, ISLAND, PENINSULA, SEA_STACKS,
  forwardOf, rightOf, seededRandom,
} from './world.js';
import { clamp } from './flight.js';

const DEG = Math.PI / 180;
export const VIEW = { w: 1280, h: 720, focal: 660, horizon: 332 };

export class Camera {
  constructor(state, mode) {
    this.mode = mode;
    this.headingDeg = state.headingDeg;
    this.pitchDeg = state.pitchDeg;
    this.rollDeg = state.rollDeg;
    const f = forwardOf(state.headingDeg);
    if (mode === 'chase') {
      this.x = state.x - f.x * 34;
      this.z = state.z - f.z * 34;
      this.y = state.y + 11;
      this.pitchDeg = state.pitchDeg - 4;
    } else {
      this.x = state.x; this.z = state.z; this.y = state.y;
    }
    const shakeAmp = state.shake * 1.6;
    this.shakeX = Math.sin(state.timeSec * 31) * shakeAmp;
    this.shakeY = Math.cos(state.timeSec * 27) * shakeAmp;
  }

  project(x, y, z) {
    const dx = x - this.x, dy = y - this.y, dz = z - this.z;
    const h = this.headingDeg * DEG;
    const rz = dx * Math.sin(h) + dz * Math.cos(h);
    const rx = dx * Math.cos(h) - dz * Math.sin(h);
    if (rz < 6) return null;
    let sx = VIEW.w / 2 + (rx / rz) * VIEW.focal;
    let sy = VIEW.horizon - ((dy - rz * Math.tan(this.pitchDeg * DEG)) / rz) * VIEW.focal;
    // Roll rotates the whole world around the view centre.
    const roll = -this.rollDeg * DEG;
    const cx = VIEW.w / 2, cy = VIEW.horizon;
    const ox = sx - cx, oy = sy - cy;
    sx = cx + ox * Math.cos(roll) - oy * Math.sin(roll) + this.shakeX;
    sy = cy + ox * Math.sin(roll) + oy * Math.cos(roll) + this.shakeY;
    return { x: sx, y: sy, depth: rz, scale: VIEW.focal / rz };
  }
}

function poly(ctx, points, fill, stroke) {
  const pts = points.filter(Boolean);
  if (pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}

export function drawWorld(ctx, state, cam, plumePuffs) {
  drawSky(ctx, state);
  drawSea(ctx, state, cam);
  // Land masses, far shore first.
  poly(ctx, ISLAND.map(([x, z]) => cam.project(x, 24, z)), PALETTE.forest);
  poly(ctx, ISLAND.map(([x, z]) => cam.project(x, 8, z)), null, 'rgba(244,251,250,0.85)');
  poly(ctx, PENINSULA.map(([x, z]) => cam.project(x, 15, z)), '#c9a06b');
  for (const stack of SEA_STACKS) drawSeaStack(ctx, cam, stack);
  drawVolcano(ctx, state, cam);
  drawLavaBombs(ctx, state, cam);
  drawPlume(ctx, state, cam, plumePuffs);
  drawAshFrontCurtain(ctx, state, cam);
  drawResearchBoat(ctx, state, cam);
  if (state.lightningFlash > 0.12 || state.forceLightning) drawLightning(ctx, cam, state);
  drawBase(ctx, state, cam);
  drawRings(ctx, state, cam);
  if (state.zone !== 'clean') drawAshStreaks(ctx, state);
  if (cam.mode === 'chase') drawChasePlane(ctx, state);
}

function drawSky(ctx, state) {
  const g = ctx.createLinearGradient(0, 0, 0, VIEW.horizon + 130);
  g.addColorStop(0, PALETTE.skyZenith);
  g.addColorStop(0.45, PALETTE.skyMid);
  g.addColorStop(0.78, PALETTE.horizon);
  g.addColorStop(1, PALETTE.horizonSoft);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW.w, VIEW.h);
  // Low sun, left of frame so the plume is side-lit, never back-lit.
  const sunX = 215 - state.headingDeg * 0.4, sunY = 238;
  const sunGlow = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 190);
  sunGlow.addColorStop(0, 'rgba(255,236,190,0.95)');
  sunGlow.addColorStop(0.18, 'rgba(255,197,120,0.55)');
  sunGlow.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = sunGlow;
  ctx.fillRect(sunX - 200, sunY - 200, 400, 400);
  ctx.beginPath();
  ctx.arc(sunX, sunY, 26, 0, Math.PI * 2);
  ctx.fillStyle = '#fff3d6';
  ctx.fill();
  // Thin sunset clouds, warm undersides.
  const rnd = seededRandom(77);
  for (let i = 0; i < 16; i++) {
    const cx = rnd() * VIEW.w, cy = 40 + rnd() * 210, w = 90 + rnd() * 220;
    ctx.beginPath();
    ctx.ellipse(cx, cy, w, 6 + rnd() * 8, 0, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255,${190 + Math.floor(rnd() * 40)},160,${0.07 + rnd() * 0.11})`;
    ctx.fill();
  }
}

function drawSea(ctx, state, cam) {
  const g = ctx.createLinearGradient(0, VIEW.horizon - 40, 0, VIEW.h);
  g.addColorStop(0, '#2b8fa3');
  g.addColorStop(0.35, PALETTE.seaShallow);
  g.addColorStop(1, PALETTE.seaDeep);
  ctx.fillStyle = g;
  ctx.fillRect(0, VIEW.horizon - 6, VIEW.w, VIEW.h - VIEW.horizon + 6);
  // Sunset glitter path on the water, left side under the sun.
  const rnd = seededRandom(1234);
  ctx.strokeStyle = 'rgba(255,214,150,0.5)';
  for (let i = 0; i < 90; i++) {
    const y = VIEW.horizon + 8 + Math.pow(rnd(), 1.6) * 300;
    const spread = 30 + (y - VIEW.horizon) * 0.55;
    const x = 250 + (rnd() - 0.5) * spread * 2 - state.headingDeg;
    const len = 8 + rnd() * 34 * ((y - VIEW.horizon) / 300 + 0.3);
    ctx.globalAlpha = 0.14 + rnd() * 0.4;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // Shallow turquoise shelf around the base peninsula.
  const shelf = PENINSULA.map(([x, z]) => {
    const cx = 1010, cz = -60;
    return cam.project(cx + (x - cx) * 1.35, 2, cz + (z - cz) * 1.35);
  });
  poly(ctx, shelf, 'rgba(64,224,208,0.35)');
}

function drawSeaStack(ctx, cam, stack) {
  const apex = cam.project(stack.x, stack.h, stack.z);
  const left = cam.project(stack.x - stack.r, 0, stack.z);
  const right = cam.project(stack.x + stack.r, 0, stack.z);
  if (!apex || !left || !right) return;
  poly(ctx, [apex, left, right], '#3d4a42');
  poly(ctx, [apex, left, { x: (left.x + right.x) / 2, y: left.y }], '#5b6e52');
}

function drawVolcano(ctx, state, cam) {
  const apex = cam.project(VOLCANO.x, VOLCANO.height, VOLCANO.z);
  if (!apex) return;
  const facets = 26;
  const basePts = [];
  for (let i = 0; i <= facets; i++) {
    const a = (i / facets) * Math.PI * 2;
    basePts.push(cam.project(
      VOLCANO.x + Math.cos(a) * VOLCANO.radius, 10,
      VOLCANO.z + Math.sin(a) * VOLCANO.radius));
  }
  for (let i = 0; i < facets; i++) {
    if (!basePts[i] || !basePts[i + 1]) continue;
    const sunSide = Math.cos((i / facets) * Math.PI * 2) < 0.25;
    const shade = sunSide
      ? (i % 2 ? '#4a3a33' : '#5d463a')
      : (i % 2 ? '#241f26' : '#2e2830');
    poly(ctx, [apex, basePts[i], basePts[i + 1]], shade);
    // Green lower apron on the flanks.
    const midA = lerpPoint(apex, basePts[i], 0.62);
    const midB = lerpPoint(apex, basePts[i + 1], 0.62);
    poly(ctx, [midA, midB, basePts[i + 1], basePts[i]],
      sunSide ? 'rgba(87,120,66,0.85)' : 'rgba(38,74,48,0.9)');
  }
  // Lava streams: glowing cracks from crater to the shore.
  const rnd = seededRandom(4242);
  for (let s = 0; s < 5; s++) {
    const a = -0.9 + s * 0.42 + rnd() * 0.15;
    ctx.beginPath();
    let started = false;
    for (let t = 0; t <= 1.001; t += 0.09) {
      const r = VOLCANO.radius * Math.pow(t, 1.15) * 0.96;
      const y = VOLCANO.height * Math.pow(1 - t, 1.25) + 6;
      const p = cam.project(VOLCANO.x + Math.cos(a + Math.sin(t * 9 + s) * 0.05) * r,
        y, VOLCANO.z + Math.sin(a) * r);
      if (!p) continue;
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = PALETTE.lavaEdge;
    ctx.lineWidth = 7;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.lava;
    ctx.lineWidth = 3.4;
    ctx.stroke();
    ctx.strokeStyle = PALETTE.lavaCore;
    ctx.lineWidth = 1.4;
    ctx.stroke();
  }
  // Crater glow.
  const craterR = Math.max(8, 120 * apex.scale);
  const glow = ctx.createRadialGradient(apex.x, apex.y, 2, apex.x, apex.y, craterR * 2.2);
  glow.addColorStop(0, 'rgba(255,229,153,0.95)');
  glow.addColorStop(0.35, 'rgba(255,90,31,0.75)');
  glow.addColorStop(1, 'rgba(255,90,31,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(apex.x, apex.y, craterR * 2.2, craterR * 0.9, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Incandescent lava bombs arc out of the crater on ballistic trails —
// the volcano is actively throwing rocks at the sampling corridor.
function drawLavaBombs(ctx, state, cam) {
  const rnd = seededRandom(31337);
  for (let i = 0; i < 14; i++) {
    const cycle = 3.4 + rnd() * 2.6;
    const t = ((state.timeSec + rnd() * cycle) % cycle) / cycle;
    const angle = -2.4 + rnd() * 1.9;
    const range = 260 + rnd() * 420;
    const x = VOLCANO.x + Math.cos(angle) * range * t;
    const z = VOLCANO.z + Math.sin(angle) * range * t;
    const y = VOLCANO.height + Math.sin(t * Math.PI) * (190 + rnd() * 160) - t * t * 320;
    const p = cam.project(x, y, z);
    if (!p) continue;
    const r = clamp(15 * p.scale, 1.6, 9);
    const glow = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r * 3.2);
    glow.addColorStop(0, 'rgba(255,229,153,0.95)');
    glow.addColorStop(0.4, 'rgba(255,90,31,0.75)');
    glow.addColorStop(1, 'rgba(255,90,31,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(p.x, p.y, r * 3.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,150,80,0.55)';
    ctx.lineWidth = Math.max(1, r * 0.45);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x - Math.cos(angle) * r * 4.5, p.y + r * 2.6);
    ctx.stroke();
  }
}

// The ash front: a dark indigo curtain crawling across the bay toward base.
function drawAshFrontCurtain(ctx, state, cam) {
  const closeness = clamp(1 - state.ashFrontKm / 4.4, 0, 1);
  if (closeness < 0.25) return;
  const baseX = 1500 - closeness * 700;
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const z = -700 + i * 260;
    const wob = Math.sin(state.timeSec * 0.7 + i * 1.7) * 60;
    pts.push(cam.project(baseX + wob, 620 - (i % 3) * 90, z));
  }
  const ground = [];
  for (let i = 8; i >= 0; i--) ground.push(cam.project(baseX, 0, -700 + i * 260));
  const all = [...pts, ...ground].filter(Boolean);
  if (all.length < 4) return;
  ctx.beginPath();
  ctx.moveTo(all[0].x, all[0].y);
  for (const p of all.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 120, 0, 560);
  g.addColorStop(0, `rgba(43,51,71,${0.10 + closeness * 0.16})`);
  g.addColorStop(1, `rgba(70,58,54,${0.16 + closeness * 0.2})`);
  ctx.fillStyle = g;
  ctx.fill();
}

// Research boat holding station off the peninsula, wake trailing behind.
function drawResearchBoat(ctx, state, cam) {
  const bx = 760 + Math.sin(state.timeSec * 0.05) * 60;
  const bz = -520;
  const hull = [cam.project(bx - 42, 4, bz), cam.project(bx + 52, 4, bz),
    cam.project(bx + 34, 16, bz), cam.project(bx - 30, 16, bz)];
  poly(ctx, hull, '#e8ecef');
  const cabin = [cam.project(bx - 12, 16, bz), cam.project(bx + 16, 16, bz),
    cam.project(bx + 16, 34, bz), cam.project(bx - 12, 34, bz)];
  poly(ctx, cabin, PALETTE.planeOrange);
  const stern = cam.project(bx - 48, 2, bz);
  const wakeEnd = cam.project(bx - 230, 1, bz - 26);
  if (stern && wakeEnd) {
    ctx.strokeStyle = 'rgba(244,251,250,0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(stern.x, stern.y); ctx.lineTo(wakeEnd.x, wakeEnd.y); ctx.stroke();
  }
}

function drawPlume(ctx, state, cam, puffs) {
  const projected = [];
  for (const puff of puffs) {
    const wob = Math.sin(state.timeSec * 0.5 + puff.wobble) * 14;
    const p = cam.project(puff.x + wob, puff.y, puff.z);
    if (!p) continue;
    projected.push({ puff, p, r: clamp(puff.radius * p.scale, 4, 300) });
  }
  projected.sort((a, b) => b.p.depth - a.p.depth);
  for (const { puff, p, r } of projected) {
    const lit = puff.side < 0.15;
    const g = ctx.createRadialGradient(
      p.x - r * 0.35, p.y - r * 0.4, r * 0.1, p.x, p.y, r);
    if (puff.heat > 0.45) {
      g.addColorStop(0, '#f6cf9f');
      g.addColorStop(0.45, '#dd7c42');
      g.addColorStop(1, 'rgba(104,68,60,0.94)');
    } else if (lit) {
      g.addColorStop(0, PALETTE.plumeSun);
      g.addColorStop(0.55, PALETTE.plumeMid);
      g.addColorStop(1, 'rgba(110,82,78,0.94)');
    } else {
      g.addColorStop(0, PALETTE.plumeShadeSoft);
      g.addColorStop(0.6, PALETTE.plumeShade);
      g.addColorStop(1, 'rgba(24,28,42,0.96)');
    }
    // Cauliflower cluster, never one perfect circle: five offset lobes
    // with seeded radii so the column reads as torn ash, not balloons.
    const lobeRnd = seededRandom(Math.floor(puff.wobble * 1000) + 17);
    ctx.fillStyle = g;
    for (let lobe = 0; lobe < 5; lobe++) {
      const la = lobeRnd() * Math.PI * 2;
      const ld = lobe === 0 ? 0 : r * (0.34 + lobeRnd() * 0.3);
      const lr = r * (lobe === 0 ? 0.86 : 0.42 + lobeRnd() * 0.3);
      ctx.beginPath();
      ctx.ellipse(p.x + Math.cos(la) * ld, p.y + Math.sin(la) * ld * 0.72,
        lr, lr * (0.72 + lobeRnd() * 0.3), la, 0, Math.PI * 2);
      ctx.fill();
    }
    // Golden rim light on the sun side of each cluster.
    if (lit || puff.heat > 0.45) {
      ctx.strokeStyle = 'rgba(255,209,128,0.75)';
      ctx.lineWidth = Math.max(1.2, r * 0.045);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.92, Math.PI * 0.85, Math.PI * 1.75);
      ctx.stroke();
    }
    // Dark ash streaks dragged down the shaded side.
    ctx.strokeStyle = 'rgba(30,30,44,0.35)';
    ctx.lineWidth = Math.max(1, r * 0.05);
    for (let streak = 0; streak < 3; streak++) {
      const sx = p.x + r * (0.1 + streak * 0.24);
      ctx.beginPath();
      ctx.moveTo(sx, p.y - r * 0.5);
      ctx.quadraticCurveTo(sx + r * 0.16, p.y, sx + r * 0.05, p.y + r * 0.62);
      ctx.stroke();
    }
  }
  drawAshFall(ctx, state);
  drawThermalRibbons(ctx, state, cam);
}

// Thermal ribbons: golden updraft bands streaming up the plume flank,
// the visible lift a pilot can ride or get shoved by.
function drawThermalRibbons(ctx, state, cam) {
  for (let band = 0; band < 3; band++) {
    ctx.beginPath();
    let started = false;
    for (let t = 0; t <= 1.001; t += 0.05) {
      const y = 900 + t * 1150;
      const sway = Math.sin(t * 9 - state.timeSec * 2.2 + band * 2.1) * 55;
      const p = cam.project(VOLCANO.x + 430 + band * 150 + sway + t * 260, y,
        VOLCANO.z - 240 + band * 90);
      if (!p) continue;
      if (!started) { ctx.moveTo(p.x, p.y); started = true; } else ctx.lineTo(p.x, p.y);
    }
    ctx.strokeStyle = `rgba(255,209,128,${0.34 - band * 0.08})`;
    ctx.lineWidth = 7 - band * 1.6;
    ctx.lineCap = 'round';
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,248,231,0.5)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }
}

// Ash rain: fine diagonal streaks drifting through the whole frame,
// denser near the plume — the air itself is dirty here.
function drawAshFall(ctx, state) {
  const rnd = seededRandom(60606);
  ctx.strokeStyle = 'rgba(240,226,205,0.4)';
  ctx.lineWidth = 1.1;
  for (let i = 0; i < 70; i++) {
    const drift = (state.timeSec * 26 + rnd() * 1400) % 1400;
    const x = (rnd() * VIEW.w + drift * 0.35) % VIEW.w;
    const y = (rnd() * VIEW.h + drift) % VIEW.h;
    const len = 5 + rnd() * 11;
    ctx.globalAlpha = 0.05 + rnd() * 0.16;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len * 0.4, y + len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawLightning(ctx, cam, state) {
  const top = { x: VOLCANO.x + 560, y: 1720, z: VOLCANO.z - 160 };
  const rnd = seededRandom(9001 + Math.floor(state.timeSec * 2));
  const points = [];
  const segments = 9;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    points.push(cam.project(
      top.x - t * 260 + (rnd() - 0.5) * 130 * Math.sin(t * Math.PI),
      top.y - t * 760,
      top.z + (rnd() - 0.5) * 60));
  }
  const pts = points.filter(Boolean);
  if (pts.length < 2) return;
  for (const [width, colour] of [[7, 'rgba(147,210,255,0.45)'], [3, '#93d2ff'], [1.6, '#ebf8ff']]) {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (const p of pts.slice(1)) ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  // Branch fork halfway down.
  const mid = pts[Math.floor(pts.length / 2)];
  ctx.beginPath();
  ctx.moveTo(mid.x, mid.y);
  ctx.lineTo(mid.x + 46, mid.y + 52);
  ctx.lineTo(mid.x + 30, mid.y + 104);
  ctx.strokeStyle = 'rgba(235,248,255,0.8)';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawBase(ctx, state, cam) {
  const f = forwardOf(RUNWAY.headingDeg), r = rightOf(RUNWAY.headingDeg);
  const corner = (along, across, y = RUNWAY.elevation) => cam.project(
    RUNWAY.cx + f.x * along + r.x * across, y,
    RUNWAY.cz + f.z * along + r.z * across);
  const hl = RUNWAY.length / 2, hw = RUNWAY.width / 2;
  // Asphalt strip with warm apron.
  poly(ctx, [corner(-hl - 26, -hw - 20), corner(hl + 26, -hw - 20),
    corner(hl + 26, hw + 20), corner(-hl - 26, hw + 20)], '#8a6f4d');
  poly(ctx, [corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw)], '#2c3138');
  // Threshold bars (yellow) and white centreline dashes.
  for (let i = -3; i <= 3; i++) {
    poly(ctx, [corner(-hl + 4, i * 6 - 2), corner(-hl + 34, i * 6 - 2),
      corner(-hl + 34, i * 6 + 2), corner(-hl + 4, i * 6 + 2)], '#ffd166');
  }
  for (let a = -hl + 60; a < hl - 40; a += 56) {
    poly(ctx, [corner(a, -1.6), corner(a + 30, -1.6), corner(a + 30, 1.6), corner(a, 1.6)], '#f4f6f8');
  }
  // Edge lights and PAPI glidepath lights.
  for (let a = -hl; a <= hl; a += 70) {
    for (const side of [-hw - 3, hw + 3]) {
      const p = corner(a, side, RUNWAY.elevation + 2);
      if (p) dot(ctx, p.x, p.y, clamp(4.5 * p.scale, 1.6, 5), '#ffe9b0');
    }
  }
  for (let i = 0; i < 4; i++) {
    const p = corner(-hl + 90, -hw - 14 - i * 7, RUNWAY.elevation + 2);
    if (p) dot(ctx, p.x, p.y, clamp(6 * p.scale, 2, 6), i < 2 ? '#ffffff' : '#ff4a2b');
  }
  // Prismatic beacon pillars: warm light columns over both thresholds so
  // the strip reads through ash haze from far out.
  for (const along of [-hl, hl]) {
    const foot = corner(along, 0, RUNWAY.elevation);
    const top = corner(along, 0, RUNWAY.elevation + 340);
    if (foot && top) {
      const beam = ctx.createLinearGradient(foot.x, foot.y, top.x, top.y);
      beam.addColorStop(0, 'rgba(255,209,128,0.5)');
      beam.addColorStop(1, 'rgba(255,209,128,0)');
      ctx.fillStyle = beam;
      const w = clamp(26 * foot.scale, 3, 22);
      ctx.beginPath();
      ctx.moveTo(foot.x - w, foot.y);
      ctx.lineTo(foot.x + w, foot.y);
      ctx.lineTo(top.x + w * 0.3, top.y);
      ctx.lineTo(top.x - w * 0.3, top.y);
      ctx.closePath();
      ctx.fill();
    }
  }
  drawHangar(ctx, cam, corner);
  drawRadarDome(ctx, state, cam, corner);
  // Windsock reacting to the sortie crosswind.
  const sockBase = corner(-hl + 40, hw + 34, RUNWAY.elevation);
  const sockTop = corner(-hl + 40, hw + 34, RUNWAY.elevation + 16);
  if (sockBase && sockTop) {
    ctx.strokeStyle = '#e8ecef';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
    const flap = Math.sin(state.timeSec * 6) * 3;
    poly(ctx, [sockTop, { x: sockTop.x + 26, y: sockTop.y + 4 + flap },
      { x: sockTop.x + 2, y: sockTop.y + 9 }], PALETTE.planeOrange);
  }
}

function drawHangar(ctx, cam, corner) {
  const a = corner(60, 86), b = corner(170, 86), c = corner(170, 86, RUNWAY.elevation + 26);
  const d = corner(60, 86, RUNWAY.elevation + 26);
  const e = corner(170, 140, RUNWAY.elevation + 26), f2 = corner(60, 140, RUNWAY.elevation + 26);
  poly(ctx, [d, c, e, f2], '#7a4a34');           // roof
  poly(ctx, [a, b, c, d], '#a96242');            // warm wall
  if (a && b && c && d) {
    const doorX = (a.x + b.x) / 2, doorY = (a.y + b.y) / 2;
    ctx.fillStyle = 'rgba(255,214,140,0.95)';
    ctx.fillRect(doorX - 16, doorY - 18, 32, 18); // lit hangar mouth
  }
}

function drawRadarDome(ctx, state, cam, corner) {
  const base = corner(230, 96, RUNWAY.elevation);
  const top = corner(230, 96, RUNWAY.elevation + 34);
  if (!base || !top) return;
  ctx.strokeStyle = '#dfe6ea';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(base.x, base.y); ctx.lineTo(top.x, top.y); ctx.stroke();
  const r = clamp(30 * top.scale, 7, 34);
  const g = ctx.createRadialGradient(top.x - r * 0.3, top.y - r * 0.4, 2, top.x, top.y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(1, '#c8d2d8');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(top.x, top.y - r * 0.4, r, Math.PI, 0); ctx.fill();
  ctx.fillStyle = PALETTE.planeOrange;
  ctx.fillRect(top.x - r, top.y - r * 0.45, r * 2, 3);
  // Rotating sweep arm.
  const sweep = state.timeSec * 1.4;
  ctx.strokeStyle = 'rgba(75,240,224,0.8)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(top.x, top.y - r * 0.4);
  ctx.lineTo(top.x + Math.cos(sweep) * r * 1.5, top.y - r * 0.4 + Math.sin(sweep) * r * 0.5);
  ctx.stroke();
}

function drawRings(ctx, state, cam) {
  const colours = { trace: PALETTE.ringTrace, amber: PALETTE.ringAmber, core: PALETTE.ringCore };
  const sorted = [...state.rings].sort((a, b) =>
    Math.hypot(b.x - state.x, b.z - state.z) - Math.hypot(a.x - state.x, a.z - state.z));
  for (const ring of sorted) {
    const p = cam.project(ring.x, ring.y, ring.z);
    if (!p) continue;
    const r = clamp(ring.radius * p.scale, 5, 260);
    const colour = ring.done ? 'rgba(160,255,190,0.55)' : colours[ring.zone];
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(-state.rollDeg * DEG * 0.6);
    ctx.beginPath();
    ctx.ellipse(0, 0, r, r * 0.94, 0, 0, Math.PI * 2);
    ctx.strokeStyle = colour;
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = Math.max(3, r * 0.16);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([r * 0.42, r * 0.2]);
    ctx.lineDashOffset = -state.timeSec * 26;
    ctx.lineWidth = Math.max(2.4, r * 0.075);
    ctx.stroke();
    ctx.setLineDash([]);
    // Segment nodes and flow chevrons.
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + state.timeSec * 0.35;
      dot(ctx, Math.cos(a) * r, Math.sin(a) * r * 0.94, Math.max(2, r * 0.055), colour);
    }
    if (!ring.done && r > 26) {
      ctx.fillStyle = colour;
      ctx.font = `700 ${Math.max(11, r * 0.2)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(String(ring.id + 1), 0, -r - 8);
    }
    ctx.restore();
  }
}

function drawAshStreaks(ctx, state) {
  const rnd = seededRandom(555 + Math.floor(state.timeSec * 14));
  ctx.strokeStyle = state.zone === 'core' ? 'rgba(90,70,60,0.55)' : 'rgba(120,105,95,0.4)';
  for (let i = 0; i < 42; i++) {
    const x = rnd() * VIEW.w, y = rnd() * 520;
    const len = 14 + rnd() * 42;
    ctx.lineWidth = 1 + rnd() * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x - len, y + len * 0.22);
    ctx.stroke();
  }
}

// Full R-07 Tephra for chase view: high wing, white/orange safety livery,
// sensor probes with lit tips, red left / green right navigation lights.
export function drawChasePlane(ctx, state) {
  const cx = VIEW.w / 2, cy = 452 + Math.sin(state.timeSec * 2.2) * 4;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(state.rollDeg * DEG * 0.82);
  const s = 1.55;
  ctx.scale(s, s);
  // Tailplane and fin with R-07 marking.
  poly(ctx, [{ x: -64, y: 6 }, { x: 64, y: 6 }, { x: 40, y: 20 }, { x: -40, y: 20 }], '#d8dee3');
  poly(ctx, [{ x: -7, y: -58 }, { x: 9, y: -58 }, { x: 13, y: 8 }, { x: -11, y: 8 }], PALETTE.planeOrange);
  ctx.fillStyle = '#ffffff';
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R-07', 1, -26);
  // High wing with orange tips and probe booms.
  poly(ctx, [{ x: -196, y: -16 }, { x: 196, y: -16 }, { x: 168, y: 4 }, { x: -168, y: 4 }], PALETTE.planeWhite);
  poly(ctx, [{ x: -196, y: -16 }, { x: -152, y: -16 }, { x: -140, y: 4 }, { x: -168, y: 4 }], PALETTE.planeOrange);
  poly(ctx, [{ x: 196, y: -16 }, { x: 152, y: -16 }, { x: 140, y: 4 }, { x: 168, y: 4 }], PALETTE.planeOrange);
  for (const side of [-1, 1]) {
    ctx.strokeStyle = '#39424d';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(side * 118, -4);
    ctx.lineTo(side * 150, 30);
    ctx.stroke();
    dot(ctx, side * 152, 33, 5, PALETTE.hud);
  }
  dot(ctx, -198, -12, 6, '#ff2e2e');   // left red
  dot(ctx, 198, -12, 6, '#2eff7a');    // right green
  // Fuselage, canopy, cowling stripe.
  const body = ctx.createLinearGradient(0, -34, 0, 42);
  body.addColorStop(0, '#ffffff');
  body.addColorStop(0.6, PALETTE.planeWhite);
  body.addColorStop(1, '#b9c4cc');
  ctx.beginPath();
  ctx.ellipse(0, 2, 30, 44, 0, 0, Math.PI * 2);
  ctx.fillStyle = body;
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(0, -16, 19, 17, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#17384a';
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(-6, -22, 8, 6, -0.5, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255,205,150,0.85)';
  ctx.fill();
  poly(ctx, [{ x: -30, y: 14 }, { x: 30, y: 14 }, { x: 26, y: 30 }, { x: -26, y: 30 }], PALETTE.planeOrange);
  if (state.gearDown) {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = '#2c3138';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(side * 16, 34); ctx.lineTo(side * 24, 58); ctx.stroke();
      dot(ctx, side * 25, 62, 8, '#171b20');
    }
  }
  if (state.engineDead || state.ashLoad > 72) {
    ctx.fillStyle = 'rgba(70,64,60,0.4)';
    for (let i = 0; i < 5; i++) {
      ctx.beginPath();
      ctx.arc(8 + i * 9, 30 + i * 7 + Math.sin(state.timeSec * 9 + i) * 3, 7 + i * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function dot(ctx, x, y, r, colour) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = colour;
  ctx.fill();
}
function lerpPoint(a, b, t) {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}
