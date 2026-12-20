// Flight model and sortie rules for the R-07 Tephra research turboprop.
// Arcade-honest physics: throttle and turn discipline matter, ash is a
// risk-reward resource, and a dead engine still glides home.

import { SORTIES, buildRings, plumeDistanceAt, runwayFrame, terrainHeightAt, RUNWAY } from './world.js';

const KTS_TO_MS = 0.514444;
const DEG = Math.PI / 180;

export function newSortieState(sortieIndex) {
  return {
    phase: 'fly', // fly | debrief | crashed
    sortieIndex,
    sortie: SORTIES[sortieIndex],
    rings: buildRings(sortieIndex),
    x: 0, z: 0, y: 278,               // 910 ft over the turquoise bay
    headingDeg: 65,
    pitchDeg: 2, rollDeg: -6,
    speedKts: 145,
    throttle: 0.62,
    verticalMs: 1.5,
    gearDown: false,
    airbrake: false,
    sample: 0,                        // percent of quota, can over-collect to 150
    sampleByZone: { trace: 0, amber: 0, core: 0 },
    sampleRate: 0,
    zone: 'clean',                    // clean | trace | amber | core
    ashLoad: 6,                       // intake load, purgeable
    engineHealth: 100,                // permanent abrasion damage
    engineDead: false,
    purgeCooldown: 0,
    boost: false,
    staticWarn: 0,                    // seconds of lightning telegraph left
    lightningFlash: 0,
    nearStrikes: 0,
    ringsHit: 0,
    score: 0,
    timeSec: 0,
    rtbReady: false,
    message: '',
    messageTimer: 0,
    touchdown: null,
    crashReason: '',
    shake: 0,
    glassAsh: 0,
    ashFrontKm: 4.4 - sortieIndex * 0.55, // ash front closing on the base
    frontWarned: false,
  };
}

export function zoneAt(state) {
  const d = plumeDistanceAt(state.x, state.y, state.z, state.sortie.plumeScale);
  if (d < 300) return 'core';
  if (d < 520) return 'amber';
  if (d < 820) return 'trace';
  return 'clean';
}

const ZONE_RATE = { clean: 0, trace: 1.1, amber: 2.4, core: 4.6 };
const ZONE_ASH = { clean: -2.6, trace: 1.5, amber: 4.2, core: 8.5 };

export function stepFlight(state, input, dt, events) {
  if (state.phase !== 'fly') return;
  state.timeSec += dt;
  state.ashFrontKm = Math.max(0, state.ashFrontKm - dt * 0.016);
  if (!state.frontWarned && state.ashFrontKm < 1.1) {
    state.frontWarned = true;
    say(state, 'ASH FRONT 1 KM FROM BASE — land before it swallows the strip');
    events.push('front-warn');
  }
  state.messageTimer = Math.max(0, state.messageTimer - dt);
  state.purgeCooldown = Math.max(0, state.purgeCooldown - dt);
  state.lightningFlash = Math.max(0, state.lightningFlash - dt * 2.4);

  // --- Controls -----------------------------------------------------------
  const pitchInput = (input.pitchUp ? 1 : 0) - (input.pitchDown ? 1 : 0);
  const rollInput = (input.rollRight ? 1 : 0) - (input.rollLeft ? 1 : 0);
  state.pitchDeg += pitchInput * 26 * dt;
  state.pitchDeg += (0 - state.pitchDeg) * 0.35 * dt; // gentle stability
  state.pitchDeg = clamp(state.pitchDeg, -24, 22);
  const targetRoll = rollInput * 52;
  state.rollDeg += (targetRoll - state.rollDeg) * Math.min(1, 3.2 * dt);
  if (input.throttleUp) state.throttle = clamp(state.throttle + 0.55 * dt, 0, 1);
  if (input.throttleDown) state.throttle = clamp(state.throttle - 0.55 * dt, 0, 1);
  state.boost = !!input.boost && !state.engineDead;

  // Coordinated turn: bank drives heading, rudder trims it on final.
  const turnRate = Math.tan(state.rollDeg * DEG) * 9.81 / Math.max(28, state.speedKts * KTS_TO_MS);
  state.headingDeg = wrap360(state.headingDeg + turnRate / DEG * dt
    + ((input.rudderRight ? 1 : 0) - (input.rudderLeft ? 1 : 0)) * 7 * dt);

  // --- Energy -------------------------------------------------------------
  const power = state.engineDead ? 0
    : state.throttle * (0.45 + 0.55 * state.engineHealth / 100) * (state.boost ? 1.35 : 1);
  const drag = 0.00042 * state.speedKts * state.speedKts
    + (state.gearDown ? 5.5 : 0) + (state.airbrake ? 13 : 0)
    + Math.abs(state.rollDeg) * 0.05;
  const accelKts = power * 46 - drag - Math.sin(state.pitchDeg * DEG) * 62;
  state.speedKts = clamp(state.speedKts + accelKts * dt, 0, 215);

  const stalled = state.speedKts < 72 && state.y > terrainHeightAt(state.x, state.z) + 30;
  if (stalled) {
    state.pitchDeg -= 30 * dt;
    if (state.messageTimer <= 0) say(state, 'STALL — nose down, add power');
  }
  const liftFactor = clamp((state.speedKts - 58) / 55, 0, 1);
  state.verticalMs = Math.sin(state.pitchDeg * DEG) * state.speedKts * KTS_TO_MS * liftFactor
    - (1 - liftFactor) * 9
    - (state.engineDead ? 1.6 : 0);

  // Turbulence and plume updrafts shake the airframe near the column.
  state.zone = zoneAt(state);
  const turb = { clean: 0.15, trace: 0.8, amber: 1.9, core: 3.6 }[state.zone];
  state.shake = turb;
  const wobble = Math.sin(state.timeSec * 7.3) * turb;
  state.verticalMs += (state.zone === 'core' ? 4.5 : state.zone === 'amber' ? 2.2 : 0)
    + Math.sin(state.timeSec * 2.1) * turb * 0.8;

  // Crosswind pushes the ground track sideways; stronger each sortie.
  const windMs = state.sortie.wind * KTS_TO_MS;
  const fwd = { x: Math.sin(state.headingDeg * DEG), z: Math.cos(state.headingDeg * DEG) };
  const right = { x: Math.cos(state.headingDeg * DEG), z: -Math.sin(state.headingDeg * DEG) };
  const groundMs = state.speedKts * KTS_TO_MS;
  state.x += (fwd.x * groundMs + right.x * windMs * 0.35 + wobble * 0.4) * dt;
  state.z += (fwd.z * groundMs + right.z * windMs * 0.35) * dt;
  state.y += state.verticalMs * dt;

  // --- Sampling and ash ---------------------------------------------------
  state.sampleRate = ZONE_RATE[state.zone] * (state.boost ? 0.7 : 1);
  if (state.sampleRate > 0 && state.sample < 150) {
    const gained = Math.min(state.sampleRate * dt, 150 - state.sample);
    state.sample += gained;
    state.sampleByZone[state.zone] += gained;
    state.score += gained * (state.zone === 'core' ? 40 : state.zone === 'amber' ? 22 : 10);
  }
  state.ashLoad = clamp(state.ashLoad + ZONE_ASH[state.zone] * dt
    + (state.boost && state.zone !== 'clean' ? 3.2 * dt : 0), 0, 100);
  state.glassAsh = clamp(state.glassAsh
    + (state.zone === 'clean' ? -0.05 : 0.035) * dt, 0, 0.55);
  if (state.ashLoad > 68 && !state.engineDead) {
    state.engineHealth -= (state.ashLoad - 68) * 0.055 * dt * 10;
    if (state.messageTimer <= 0) say(state, 'ENG WARN — ash melting in the turbine, purge with F');
  }
  if (state.engineHealth <= 0 && !state.engineDead) {
    state.engineHealth = 0;
    state.engineDead = true;
    say(state, 'ENGINE OUT — dead-stick glide, the bay is your friend');
    events.push('engine-out');
  }
  if (!state.rtbReady && state.sample >= state.sortie.quota) {
    state.rtbReady = true;
    say(state, 'RTB READY — quota filled. Land, or push for 150% gold');
    events.push('rtb-ready');
  }

  // Rings: threading one pays a sample bonus in its zone colour.
  for (const ring of state.rings) {
    if (ring.done) continue;
    const d = Math.hypot(state.x - ring.x, state.y - ring.y, state.z - ring.z);
    if (d < ring.radius) {
      ring.done = true;
      state.ringsHit += 1;
      const bonus = ring.zone === 'core' ? 16 : ring.zone === 'amber' ? 12 : 9;
      state.sample = Math.min(150, state.sample + bonus);
      state.sampleByZone[ring.zone] += bonus;
      state.score += 350;
      say(state, `RING ${ring.id + 1} SAMPLED +${bonus}%`);
      events.push('ring');
    }
  }

  // --- Volcanic lightning: telegraphed, fair, loud -----------------------
  const cycle = state.sortie.lightningEvery;
  const phaseInCycle = state.timeSec % cycle;
  const nearPlume = state.zone === 'amber' || state.zone === 'core';
  state.staticWarn = nearPlume && phaseInCycle > cycle - 1.4 ? cycle - phaseInCycle : 0;
  if (nearPlume && phaseInCycle < dt * 1.5 && state.timeSec > 2) {
    state.lightningFlash = 1;
    state.nearStrikes += 1;
    state.score += 120;
    say(state, 'STATIC HARVEST +120 — lightning telemetry banked');
    events.push('lightning');
  }

  // --- Ground truth -------------------------------------------------------
  const frame = runwayFrame(state.x, state.z);
  const onRunwayStrip = Math.abs(frame.along) < RUNWAY.length / 2 && Math.abs(frame.across) < RUNWAY.width / 2 + 6;
  const ground = onRunwayStrip ? RUNWAY.elevation : terrainHeightAt(state.x, state.z);
  if (state.y <= ground + 2.2) {
    const sink = -state.verticalMs;
    const aligned = Math.abs(angleDelta(state.headingDeg, RUNWAY.headingDeg)) < 28
      || Math.abs(angleDelta(state.headingDeg, RUNWAY.headingDeg + 180)) < 28;
    if (onRunwayStrip && state.gearDown && aligned && state.speedKts < 148 && sink < 6.5) {
      state.y = ground + 2.2;
      state.touchdown = {
        sinkMs: sink, centerlineM: Math.abs(frame.across),
        speedKts: state.speedKts, deadStick: state.engineDead,
      };
      state.phase = 'debrief';
      const frontBonus = state.ashFrontKm > 0 ? Math.round(state.ashFrontKm * 220) : -400;
      state.score += Math.round(600 + state.engineHealth * 4
        + Math.max(0, state.sample - 100) * 18 + frontBonus);
      events.push('landed');
    } else {
      state.phase = 'crashed';
      state.crashReason = !onRunwayStrip
        ? (ground > 40 ? 'Flew into the volcano flank' : 'Ditced in the bay')
        : !state.gearDown ? 'Belly landing — gear was up (G)'
        : !aligned ? 'Touched down across the strip'
        : state.speedKts >= 148 ? 'Too fast — ran out of runway'
        : 'Slammed in — sink rate too high';
      if (state.crashReason.startsWith('Ditced')) state.crashReason = 'Ditched in the bay';
      events.push('crashed');
    }
  }
  state.y = Math.min(state.y, 2600);
}

export function purgeAsh(state) {
  if (state.phase !== 'fly' || state.purgeCooldown > 0) return false;
  state.ashLoad = Math.max(0, state.ashLoad - 38);
  state.purgeCooldown = 9;
  state.throttle = Math.max(0, state.throttle - 0.18);
  say(state, 'AIR-BYPASS PURGE — intake clearing');
  return true;
}

export function medalFor(state) {
  if (!state.touchdown) return '—';
  if (state.sample >= 140 && state.engineHealth >= 55) return 'GOLD';
  if (state.sample >= 100) return 'SILVER';
  return 'BRONZE';
}

function say(state, text) {
  state.message = text;
  state.messageTimer = 3.4;
}
export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
export function wrap360(deg) { return ((deg % 360) + 360) % 360; }
export function angleDelta(a, b) {
  let d = wrap360(a - b);
  if (d > 180) d -= 360;
  return d;
}
export function bearingTo(state, x, z) {
  return wrap360(Math.atan2(x - state.x, z - state.z) / DEG);
}
export function nextRing(state) {
  return state.rings.find((r) => !r.done) || null;
}
