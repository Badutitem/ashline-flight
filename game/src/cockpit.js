// Panoramic bubble-canopy cockpit, lit instruments, glass HUD and screens.
// Dashboard occupies the bottom quarter; the bay, plume and runway stay open.

import { PALETTE, VOLCANO, RUNWAY } from './world.js';
import { clamp, bearingTo, nextRing, medalFor, wrap360 } from './flight.js';

const W = 1280, H = 720;
const DEG = Math.PI / 180;

export function drawCockpit(ctx, state) {
  drawCanopyFrame(ctx, state);
  drawNoseAndWings(ctx, state);
  drawDashboard(ctx, state);
  if (state.glassAsh > 0.02) drawGlassAsh(ctx, state);
}

function drawCanopyFrame(ctx, state) {
  ctx.strokeStyle = 'rgba(28,34,43,0.92)';
  ctx.lineWidth = 13;
  ctx.beginPath();
  ctx.moveTo(6, 560);
  ctx.quadraticCurveTo(40, 120, 330, 26);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W - 6, 560);
  ctx.quadraticCurveTo(W - 40, 120, W - 330, 26);
  ctx.stroke();
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(330, 26);
  ctx.quadraticCurveTo(W / 2, -14, W - 330, 26);
  ctx.stroke();
  // Sunset sheen on the glass.
  ctx.strokeStyle = 'rgba(255,205,150,0.35)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(60, 430);
  ctx.quadraticCurveTo(96, 180, 330, 66);
  ctx.stroke();
}

function drawNoseAndWings(ctx, state) {
  const cx = W / 2;
  const bob = Math.sin(state.timeSec * 2.4) * 2.5;
  // Wing roots sweeping in from both lower corners, probe booms with lit tips.
  for (const side of [-1, 1]) {
    const rootX = cx + side * 128, tipX = cx + side * 618;
    const grad = ctx.createLinearGradient(rootX, 0, tipX, 0);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#c3ced6');
    ctx.beginPath();
    ctx.moveTo(rootX, 566 + bob);
    ctx.lineTo(tipX, 612 + bob);
    ctx.lineTo(tipX, 648 + bob);
    ctx.lineTo(rootX, 622 + bob);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(cx + side * 470, 596 + bob);
    ctx.lineTo(tipX, 612 + bob);
    ctx.lineTo(tipX, 648 + bob);
    ctx.lineTo(cx + side * 470, 634 + bob);
    ctx.closePath();
    ctx.fillStyle = PALETTE.planeOrange;
    ctx.fill();
    // Sensor probe boom angling forward from the wing.
    ctx.strokeStyle = '#39424d';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(cx + side * 392, 600 + bob);
    ctx.lineTo(cx + side * 452, 540 + bob);
    ctx.stroke();
    glowDot(ctx, cx + side * 456, 536 + bob, 7, PALETTE.hud);
    glowDot(ctx, cx + side * 610, 622 + bob, 7, side < 0 ? '#ff2e2e' : '#2eff7a');
  }
  // Long research nose, white with safety-orange cheatline, prop disc ahead.
  const nose = ctx.createLinearGradient(cx - 92, 0, cx + 92, 0);
  nose.addColorStop(0, '#aeb9c2');
  nose.addColorStop(0.32, '#ffffff');
  nose.addColorStop(0.62, PALETTE.planeWhite);
  nose.addColorStop(1, '#98a5af');
  ctx.beginPath();
  ctx.moveTo(cx - 96, 720);
  ctx.quadraticCurveTo(cx - 86, 540 + bob, cx - 28, 470 + bob);
  ctx.quadraticCurveTo(cx, 454 + bob, cx + 28, 470 + bob);
  ctx.quadraticCurveTo(cx + 86, 540 + bob, cx + 96, 720);
  ctx.closePath();
  ctx.fillStyle = nose;
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - 86, 566 + bob);
  ctx.quadraticCurveTo(cx, 538 + bob, cx + 86, 566 + bob);
  ctx.lineTo(cx + 90, 604 + bob);
  ctx.quadraticCurveTo(cx, 576 + bob, cx - 90, 604 + bob);
  ctx.closePath();
  ctx.fillStyle = PALETTE.planeOrange;
  ctx.fill();
  ctx.fillStyle = '#26313c';
  ctx.font = '700 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('R-07 TEPHRA', cx, 522 + bob);
  // Propeller disc: translucent arc, blades blurred by speed.
  const propR = 104;
  const propY = 462 + bob;
  ctx.beginPath();
  ctx.ellipse(cx, propY, propR, propR * 0.96, 0, 0, Math.PI * 2);
  ctx.fillStyle = state.engineDead ? 'rgba(220,230,238,0.05)' : 'rgba(220,230,238,0.13)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(240,248,252,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  if (!state.engineDead) {
    const a = state.timeSec * 46;
    ctx.strokeStyle = 'rgba(40,48,58,0.55)';
    ctx.lineWidth = 9;
    for (let i = 0; i < 3; i++) {
      const ang = a + (i * Math.PI * 2) / 3;
      ctx.beginPath();
      ctx.moveTo(cx, propY);
      ctx.lineTo(cx + Math.cos(ang) * propR * 0.94, propY + Math.sin(ang) * propR * 0.9);
      ctx.stroke();
    }
  }
  glowDot(ctx, cx, propY, 9, '#39424d');
}

function drawDashboard(ctx, state) {
  const top = 548;
  const grad = ctx.createLinearGradient(0, top, 0, H);
  grad.addColorStop(0, '#2a323d');
  grad.addColorStop(0.12, '#1c222b');
  grad.addColorStop(1, '#12161d');
  ctx.beginPath();
  ctx.moveTo(0, H);
  ctx.lineTo(0, top + 44);
  ctx.quadraticCurveTo(W / 2, top - 34, W, top + 44);
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,130,0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, top + 44);
  ctx.quadraticCurveTo(W / 2, top - 34, W, top + 44);
  ctx.stroke();

  drawDial(ctx, 238, 640, 52, 'SPD', state.speedKts, 0, 220, 'KT', '#7df9ff');
  drawDial(ctx, 372, 640, 52, 'ALT', state.y * 3.28084 / 100, 0, 40, 'x100 FT', '#7df9ff');
  drawHorizon(ctx, 506, 640, 54, state);
  drawMfd(ctx, 640, 640, state);
  drawArcGauge(ctx, 776, 640, 52, 'ASH', state.ashLoad, state.ashLoad > 68 ? '#ff4a2b' : '#ffb636');
  drawArcGauge(ctx, 910, 640, 52, 'ENG', state.engineHealth,
    state.engineHealth < 35 ? '#ff4a2b' : '#52ffa8');
  drawSampleStack(ctx, 1036, 640, state);
  drawStatusLamps(ctx, state);
}

function drawDial(ctx, cx, cy, r, label, value, min, max, unit, colour) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0d1420'; ctx.fill();
  ctx.strokeStyle = '#46525f'; ctx.lineWidth = 3; ctx.stroke();
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * 0.75 + (i / 10) * Math.PI * 1.5;
    ctx.strokeStyle = i > 8 ? '#ff8a5c' : '#cfe8f2';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
    ctx.lineTo(cx + Math.cos(a) * (r - 3), cy + Math.sin(a) * (r - 3));
    ctx.stroke();
  }
  const frac = clamp((value - min) / (max - min), 0, 1);
  const na = Math.PI * 0.75 + frac * Math.PI * 1.5;
  ctx.strokeStyle = colour;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx + Math.cos(na) * (r - 13), cy + Math.sin(na) * (r - 13));
  ctx.stroke();
  glowDot(ctx, cx, cy, 5, colour);
  ctx.fillStyle = '#eaf6fb';
  ctx.font = '700 15px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(label, cx, cy + r - 14);
  ctx.font = '600 10px system-ui, sans-serif';
  ctx.fillStyle = '#8fb6c6';
  ctx.fillText(unit, cx, cy - r + 20);
}

function drawHorizon(ctx, cx, cy, r, state) {
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.clip();
  ctx.translate(cx, cy);
  ctx.rotate(-state.rollDeg * DEG);
  const pitchPx = clamp(state.pitchDeg, -25, 25) * 1.7;
  ctx.fillStyle = '#2e7fb8';
  ctx.fillRect(-r * 1.6, -r * 1.6 + pitchPx, r * 3.2, r * 1.6);
  ctx.fillStyle = '#8a5a34';
  ctx.fillRect(-r * 1.6, pitchPx, r * 3.2, r * 1.6);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.moveTo(-r * 1.6, pitchPx); ctx.lineTo(r * 1.6, pitchPx); ctx.stroke();
  ctx.restore();
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.strokeStyle = '#46525f'; ctx.lineWidth = 3; ctx.stroke();
  ctx.strokeStyle = '#ffd166';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx - 30, cy); ctx.lineTo(cx - 10, cy); ctx.lineTo(cx, cy + 7);
  ctx.lineTo(cx + 10, cy); ctx.lineTo(cx + 30, cy);
  ctx.stroke();
}

function drawMfd(ctx, cx, cy, state) {
  const w = 118, h = 104;
  ctx.fillStyle = '#08131c';
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 9);
  ctx.fill();
  ctx.strokeStyle = '#2e7f8f';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.save();
  roundRect(ctx, cx - w / 2, cy - h / 2, w, h, 9);
  ctx.clip();
  const mapX = (x) => cx + (x - 700) / 26;
  const mapY = (z) => cy - (z - 350) / 26;
  // Plume heat blobs: cyan trace, amber margin, red core.
  for (const [r, colour] of [[52, 'rgba(59,240,222,0.30)'], [36, 'rgba(255,182,54,0.42)'],
    [21, 'rgba(255,74,43,0.62)']]) {
    ctx.beginPath();
    ctx.ellipse(mapX(VOLCANO.x + 260), mapY(VOLCANO.z - 60), r, r * 0.72, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = colour;
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(mapX(VOLCANO.x), mapY(VOLCANO.z), 7, 0, Math.PI * 2);
  ctx.fillStyle = '#ffe599';
  ctx.fill();
  // Runway strip and next ring.
  ctx.strokeStyle = '#f4f6f8';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(mapX(RUNWAY.cx - 250), mapY(RUNWAY.cz - 110));
  ctx.lineTo(mapX(RUNWAY.cx + 250), mapY(RUNWAY.cz + 110));
  ctx.stroke();
  const ring = nextRing(state);
  if (ring) {
    ctx.beginPath();
    ctx.arc(mapX(ring.x), mapY(ring.z), 6, 0, Math.PI * 2);
    ctx.strokeStyle = '#ffb636';
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  // Own ship triangle.
  ctx.save();
  ctx.translate(mapX(state.x), mapY(state.z));
  ctx.rotate(state.headingDeg * DEG);
  ctx.beginPath();
  ctx.moveTo(0, -9); ctx.lineTo(6, 7); ctx.lineTo(-6, 7); ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  if (state.staticWarn > 0 && Math.floor(state.timeSec * 8) % 2 === 0) {
    ctx.fillStyle = 'rgba(190,230,255,0.35)';
    ctx.fillRect(cx - w / 2, cy - h / 2, w, h);
  }
  ctx.restore();
  ctx.fillStyle = '#7df9ff';
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PLUME RADAR', cx, cy + h / 2 - 6);
}

function drawArcGauge(ctx, cx, cy, r, label, percent, colour) {
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = '#0d1420'; ctx.fill();
  ctx.strokeStyle = '#46525f'; ctx.lineWidth = 3; ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 11, Math.PI * 0.75, Math.PI * 0.75 + Math.PI * 1.5);
  ctx.strokeStyle = '#2c3a46'; ctx.lineWidth = 9; ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 11, Math.PI * 0.75,
    Math.PI * 0.75 + Math.PI * 1.5 * clamp(percent / 100, 0, 1));
  ctx.strokeStyle = colour; ctx.stroke();
  ctx.fillStyle = '#eaf6fb';
  ctx.font = '800 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.round(percent)}%`, cx, cy + 4);
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.fillStyle = '#8fb6c6';
  ctx.fillText(label, cx, cy + 24);
}

function drawSampleStack(ctx, cx, cy, state) {
  ctx.fillStyle = '#0d1420';
  roundRect(ctx, cx - 46, cy - 52, 92, 104, 9);
  ctx.fill();
  ctx.strokeStyle = '#46525f'; ctx.lineWidth = 3; ctx.stroke();
  const zones = [['core', '#ff4a2b'], ['amber', '#ffb636'], ['trace', '#3bf0de']];
  let y = cy + 34;
  for (const [zone, colour] of zones) {
    const h = clamp(state.sampleByZone[zone] / 150, 0, 1) * 74;
    ctx.fillStyle = colour;
    ctx.fillRect(cx - 30, y - h, 60, h);
    y -= h;
  }
  ctx.strokeStyle = '#ffffff';
  ctx.setLineDash([4, 3]);
  const quotaY = cy + 34 - (100 / 150) * 74;
  ctx.beginPath(); ctx.moveTo(cx - 36, quotaY); ctx.lineTo(cx + 36, quotaY); ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#eaf6fb';
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(`${Math.floor(state.sample)}%`, cx, cy - 34);
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillStyle = '#8fb6c6';
  ctx.fillText('SAMPLE', cx, cy + 48);
}

function drawStatusLamps(ctx, state) {
  const lamps = [
    ['RTB', state.rtbReady, '#3bf0de'],
    ['GEAR', state.gearDown, '#52ffa8'],
    ['PURGE', state.purgeCooldown <= 0, '#ffb636'],
    ['STATIC', state.staticWarn > 0, '#ff4a2b'],
    ['ENG', state.ashLoad > 68 || state.engineDead, '#ff4a2b'],
  ];
  lamps.forEach(([label, on, colour], i) => {
    const x = 1106, y = 600 + i * 24;
    glowDot(ctx, x, y, 6, on ? colour : '#33404c');
    ctx.fillStyle = on ? '#eaf6fb' : '#71808c';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 14, y + 4);
  });
  ctx.fillStyle = '#8fb6c6';
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.fillText(`THR ${Math.round(state.throttle * 100)}%`, 1106, 584);
}

function drawGlassAsh(ctx, state) {
  // Silica deposit: amber glass crust creeping in from the canopy corners
  // as melted ash coats the glass — the threat reads without any text.
  const creep = state.glassAsh;
  const corners = [[0, 0, 1, 1], [W, 0, -1, 1], [0, 560, 1, -1], [W, 560, -1, -1]];
  for (const [cx, cy, sx, sy] of corners) {
    for (let i = 0; i < 22; i++) {
      const t = i / 22;
      if (t > creep + 0.15) break;
      const x = cx + sx * (t * 330 + Math.sin(i * 7.3) * 26);
      const y = cy + sy * (t * 210 + Math.cos(i * 5.1) * 20);
      const r = 34 - t * 18;
      const g = ctx.createRadialGradient(x, y, 1, x, y, r);
      g.addColorStop(0, `rgba(255,196,61,${0.34 * creep + 0.1})`);
      g.addColorStop(0.6, `rgba(217,107,67,${0.3 * creep + 0.08})`);
      g.addColorStop(1, 'rgba(217,107,67,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.62, i, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// --- Glass HUD -------------------------------------------------------------
export function drawHud(ctx, state, cameraMode, options = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,20,30,0.75)';
  ctx.shadowBlur = 5;
  drawCompassTape(ctx, state);
  drawTape(ctx, 64, 'SPD', Math.round(state.speedKts), 'KT', state.speedKts, 10, 1.5);
  drawTape(ctx, W - 64, 'ALT', Math.round(state.y * 3.28084), 'FT', state.y * 3.28084, 250, 0.17);
  // Flight path marker.
  ctx.strokeStyle = PALETTE.hud;
  ctx.lineWidth = 2.4;
  ctx.beginPath(); ctx.arc(W / 2, 318, 13, 0, Math.PI * 2); ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(W / 2 - 34, 318); ctx.lineTo(W / 2 - 15, 318);
  ctx.moveTo(W / 2 + 15, 318); ctx.lineTo(W / 2 + 34, 318);
  ctx.moveTo(W / 2, 303); ctx.lineTo(W / 2, 292);
  ctx.stroke();
  // Corner status block (the title screen carries its own text instead).
  if (!options.title) {
  ctx.textAlign = 'left';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.fillText(state.sortie.name, 26, 40);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#c9f4ee';
  ctx.fillText(state.sortie.sub, 26, 62);
  ctx.font = '800 17px system-ui, sans-serif';
  const zoneLabel = { clean: 'CLEAN AIR', trace: 'TRACE ASH 1x', amber: 'SO2 MARGIN 2x', core: 'PYROCLAST CORE 4x' }[state.zone];
  ctx.fillStyle = { clean: '#bfe8ff', trace: PALETTE.ringTrace, amber: PALETTE.ringAmber, core: PALETTE.ringCore }[state.zone];
  ctx.fillText(zoneLabel, 26, 92);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(`ASH ${Math.round(state.ashLoad)}%   ENG ${Math.round(state.engineHealth)}%   SAMPLE ${Math.floor(state.sample)}%`, 26, 118);
  ctx.fillStyle = state.ashFrontKm < 1.1 ? '#ff8a5c' : '#ffd9a8';
  ctx.fillText(`ASH FRONT ${state.ashFrontKm.toFixed(1)} KM FROM BASE`, 26, 144);
  }
  ctx.textAlign = 'right';
  ctx.fillText(`SCORE ${Math.round(state.score)}`, W - 26, 40);
  ctx.font = '600 14px system-ui, sans-serif';
  ctx.fillStyle = '#c9f4ee';
  const mins = Math.floor(state.timeSec / 60), secs = Math.floor(state.timeSec % 60);
  ctx.fillText(`${mins}:${String(secs).padStart(2, '0')}  ·  ${cameraMode.toUpperCase()} CAM`, W - 26, 62);
  if (state.rtbReady) {
    ctx.fillStyle = PALETTE.ringTrace;
    ctx.font = '800 17px system-ui, sans-serif';
    ctx.fillText('RTB READY — LAND AT BASE', W - 26, 90);
  }
  if (state.staticWarn > 0) {
    ctx.fillStyle = Math.floor(state.timeSec * 8) % 2 ? '#ffffff' : '#93d2ff';
    ctx.font = '800 19px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('STATIC WARN — LIGHTNING IMMINENT', W / 2, 128);
  }
  if (state.messageTimer > 0 && state.message) {
    ctx.fillStyle = 'rgba(6,26,36,0.72)';
    const w = ctx.measureText(state.message).width + 90;
    roundRect(ctx, W / 2 - w / 2, 452, w, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(state.message, W / 2, 476);
  }
  ctx.restore();
}

function drawCompassTape(ctx, state) {
  const cx = W / 2, y = 34, half = 230;
  ctx.fillStyle = 'rgba(6,26,36,0.55)';
  roundRect(ctx, cx - half, y - 18, half * 2, 40, 10);
  ctx.fill();
  ctx.font = '700 14px system-ui, sans-serif';
  ctx.textAlign = 'center';
  for (let d = -60; d <= 60; d += 15) {
    const heading = wrap360(Math.round((state.headingDeg + d) / 15) * 15);
    const offset = ((heading - state.headingDeg + 540) % 360) - 180;
    const x = cx + offset * 3.6;
    if (x < cx - half + 14 || x > cx + half - 14) continue;
    ctx.fillStyle = '#c9f4ee';
    ctx.fillText(String(heading).padStart(3, '0'), x, y + 5);
    ctx.fillRect(x - 1, y + 10, 2, 7);
  }
  ctx.fillStyle = '#ffd166';
  ctx.beginPath();
  ctx.moveTo(cx, y + 24); ctx.lineTo(cx - 8, y + 36); ctx.lineTo(cx + 8, y + 36);
  ctx.closePath(); ctx.fill();
  ctx.font = '800 16px system-ui, sans-serif';
  ctx.fillText(`HDG ${String(Math.round(state.headingDeg) % 360).padStart(3, '0')}`, cx, y - 26 + 18);
  // Amber diamond = next sample ring, cyan chevron = base runway.
  const ring = nextRing(state);
  if (ring) markerOnTape(ctx, state, bearingTo(state, ring.x, ring.z), '#ffb636', 'diamond');
  markerOnTape(ctx, state, bearingTo(state, RUNWAY.cx, RUNWAY.cz), PALETTE.ringTrace, 'chevron');
}

function markerOnTape(ctx, state, bearing, colour, shape) {
  let offset = ((bearing - state.headingDeg + 540) % 360) - 180;
  offset = clamp(offset, -62, 62);
  const x = W / 2 + offset * 3.6, y = 66;
  ctx.fillStyle = colour;
  ctx.beginPath();
  if (shape === 'diamond') {
    ctx.moveTo(x, y - 8); ctx.lineTo(x + 7, y); ctx.lineTo(x, y + 8); ctx.lineTo(x - 7, y);
  } else {
    ctx.moveTo(x - 8, y - 6); ctx.lineTo(x, y + 4); ctx.lineTo(x + 8, y - 6);
    ctx.lineTo(x, y - 1);
  }
  ctx.closePath();
  ctx.fill();
}

function drawTape(ctx, x, label, value, unit, scroll, step, pxPerUnit) {
  const cy = 318, h = 210;
  ctx.fillStyle = 'rgba(6,26,36,0.55)';
  roundRect(ctx, x - 38, cy - h / 2, 76, h, 10);
  ctx.fill();
  ctx.font = '600 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  const base = Math.round(scroll / step) * step;
  for (let i = -4; i <= 4; i++) {
    const v = base + i * step;
    const y = cy - (v - scroll) * pxPerUnit;
    if (y < cy - h / 2 + 14 || y > cy + h / 2 - 8) continue;
    ctx.fillStyle = 'rgba(201,244,238,0.75)';
    ctx.fillText(String(Math.round(v)), x, y + 4);
  }
  ctx.fillStyle = '#ffd166';
  roundRect(ctx, x - 36, cy - 17, 72, 34, 7);
  ctx.fill();
  ctx.fillStyle = '#14202a';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(String(value), x, cy + 7);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 14px system-ui, sans-serif';
  ctx.fillText(`${label} ${unit}`, x, cy - h / 2 - 10);
}

// --- Screens ---------------------------------------------------------------
export function drawTitle(ctx, state) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,20,30,0.8)';
  ctx.shadowBlur = 8;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText('ASHLINE', 132, 112);
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillStyle = '#ffd9a8';
  ctx.fillText('VOLCANIC ASH RESEARCH · R-07 TEPHRA', 135, 136);
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillStyle = '#eaf6fb';
  ctx.fillText('Sample the plume. Mind the turbine. Bring the advisory home.', 135, 158);
  ctx.fillStyle = PALETTE.planeOrange;
  roundRect(ctx, 135, 172, 150, 38, 19);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 18px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('▶  FLY', 210, 197);
  ctx.textAlign = 'left';
  ctx.font = '600 13.5px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(234,246,251,0.92)';
  const lines = [
    'W/S pitch · A/D bank · Shift/Ctrl throttle · Space boost',
    'F purge ash · G gear · B brake · C camera · R restart · M mute',
    'Greed pays 4x in the red core — and melts engines.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 135, 238 + i * 19));
  ctx.restore();
}

export function drawDebrief(ctx, state) {
  panel(ctx, 760, 470);
  const cx = W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = PALETTE.ringTrace;
  ctx.font = '900 40px system-ui, sans-serif';
  ctx.fillText('ADVISORY FILED', cx, 168);
  ctx.fillStyle = '#ffd9a8';
  ctx.font = '700 17px system-ui, sans-serif';
  ctx.fillText(`${state.sortie.name} · ${medalFor(state)} MEDAL`, cx, 198);
  const rows = [
    ['Sample collected', `${Math.floor(state.sample)}% of quota`],
    ['  trace / amber / pyroclast',
      `${Math.floor(state.sampleByZone.trace)}% / ${Math.floor(state.sampleByZone.amber)}% / ${Math.floor(state.sampleByZone.core)}%`],
    ['Rings threaded', `${state.ringsHit} of ${state.rings.length}`],
    ['Engine health remaining', `${Math.round(state.engineHealth)}%${state.touchdown.deadStick ? ' (dead-stick arrival)' : ''}`],
    ['Near lightning strikes', String(state.nearStrikes)],
    ['Touchdown sink / centreline',
      `${state.touchdown.sinkMs.toFixed(1)} m/s · ${state.touchdown.centerlineM.toFixed(0)} m`],
    ['Ash front at touchdown', state.ashFrontKm > 0
      ? `${state.ashFrontKm.toFixed(1)} km out — beat it home` : 'over the strip — late arrival'],
    ['Score', String(Math.round(state.score))],
  ];
  ctx.font = '600 19px system-ui, sans-serif';
  rows.forEach(([label, value], i) => {
    const y = 248 + i * 36;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#bfe0ea';
    ctx.fillText(label, cx - 320, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(value, cx + 320, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText(state.sortieIndex < 2
    ? 'ENTER — next sortie        R — refly this one'
    : 'ENTER — fly the campaign again        R — refly', cx, 540);
}

export function drawCrashed(ctx, state) {
  panel(ctx, 680, 300);
  const cx = W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ff8a5c';
  ctx.font = '900 42px system-ui, sans-serif';
  ctx.fillText('AIRCRAFT LOST', cx, 268);
  ctx.fillStyle = '#ffffff';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText(state.crashReason, cx, 312);
  ctx.fillStyle = '#bfe0ea';
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillText(`Sample aboard ${Math.floor(state.sample)}% · rings ${state.ringsHit}/${state.rings.length} · score ${Math.round(state.score)}`, cx, 350);
  ctx.fillStyle = '#ffd166';
  ctx.font = '800 19px system-ui, sans-serif';
  ctx.fillText('R — restart sortie instantly', cx, 408);
}

export function drawPaused(ctx) {
  panel(ctx, 560, 330);
  const cx = W / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 36px system-ui, sans-serif';
  ctx.fillText('PAUSED', cx, 250);
  ctx.font = '600 17px system-ui, sans-serif';
  ctx.fillStyle = '#bfe0ea';
  const lines = [
    'W/S or ↑/↓ pitch · A/D or ←/→ bank · Q/E rudder',
    'Shift/Ctrl or mouse wheel throttle · Space boost',
    'F purge ash intake · G gear · B airbrake',
    'C camera (cockpit / chase) · R restart · M mute',
    'Fill 100% sample, then land on the coastal strip.',
    'Over-collect to 150% for gold — if the turbine survives.',
  ];
  lines.forEach((line, i) => ctx.fillText(line, cx, 292 + i * 28));
}

function panel(ctx, w, h) {
  ctx.fillStyle = 'rgba(7,24,36,0.82)';
  roundRect(ctx, W / 2 - w / 2, H / 2 - h / 2, w, h, 22);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,190,130,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glowDot(ctx, x, y, r, colour) {
  const g = ctx.createRadialGradient(x, y, 1, x, y, r * 2.6);
  g.addColorStop(0, colour);
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r * 2.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath(); ctx.arc(x, y, r * 0.62, 0, Math.PI * 2); ctx.fill();
}
