// ASHLINE entry point: input, game loop, cameras and screenshot staging.
// Fly the R-07 Tephra along the ash plume, fill the sample canisters,
// then land at the coastal research base before the turbine chokes.

import { buildPlumePuffs, RUNWAY, forwardOf } from './world.js';
import { newSortieState, stepFlight, purgeAsh } from './flight.js';
import { Camera, drawWorld, VIEW } from './render.js';
import { drawCockpit, drawHud, drawTitle, drawDebrief, drawCrashed, drawPaused } from './cockpit.js';
import { AshlineAudio } from './audio.js';
import { WorldGL } from './webgl.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const glCanvas = document.getElementById('gl');
let worldGL = null;
try { worldGL = new WorldGL(glCanvas); } catch { worldGL = null; }
const audio = new AshlineAudio();

let state = newSortieState(0);
let plumePuffs = buildPlumePuffs(state.sortie.plumeScale);
if (worldGL) worldGL.setPuffs(plumePuffs);
let screen = 'title'; // title | fly | paused
let cameraMode = 'cockpit';
let lastTimestamp = performance.now();

const keys = new Set();
const mouseYoke = { active: false, pitch: 0, roll: 0 };

function fitCanvas() {
  const scale = Math.min(window.innerWidth / VIEW.w, window.innerHeight / VIEW.h);
  for (const c of [canvas, glCanvas]) {
    c.style.width = `${Math.floor(VIEW.w * scale)}px`;
    c.style.height = `${Math.floor(VIEW.h * scale)}px`;
  }
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

function startSortie(index) {
  state = newSortieState(index);
  plumePuffs = buildPlumePuffs(state.sortie.plumeScale);
  if (worldGL) worldGL.setPuffs(plumePuffs);
  cameraMode = 'cockpit';
  screen = 'fly';
}

function readInput() {
  const has = (...codes) => codes.some((c) => keys.has(c));
  return {
    pitchUp: has('KeyW', 'ArrowUp') || mouseYoke.pitch > 0.25,
    pitchDown: has('KeyS', 'ArrowDown') || mouseYoke.pitch < -0.25,
    rollLeft: has('KeyA', 'ArrowLeft') || mouseYoke.roll < -0.25,
    rollRight: has('KeyD', 'ArrowRight') || mouseYoke.roll > 0.25,
    rudderLeft: has('KeyQ'),
    rudderRight: has('KeyE'),
    throttleUp: has('ShiftLeft', 'ShiftRight'),
    throttleDown: has('ControlLeft', 'ControlRight'),
    boost: has('Space'),
  };
}

window.addEventListener('keydown', (event) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.code)) {
    event.preventDefault();
  }
  audio.ensureStarted();
  if (event.repeat) return;
  keys.add(event.code);
  if (screen === 'title' && (event.code === 'Enter' || event.code === 'Space')) {
    startSortie(0);
    return;
  }
  if (event.code === 'KeyM') audio.toggleMute();
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (screen === 'fly') screen = 'paused';
    else if (screen === 'paused') screen = 'fly';
  }
  if (screen !== 'fly') return;
  if (event.code === 'KeyC') cameraMode = cameraMode === 'cockpit' ? 'chase' : 'cockpit';
  if (event.code === 'KeyG') state.gearDown = !state.gearDown;
  if (event.code === 'KeyB') state.airbrake = !state.airbrake;
  if (event.code === 'KeyF') purgeAsh(state);
  if (event.code === 'KeyR') startSortie(state.sortieIndex);
  if (event.code === 'Enter' && state.phase === 'debrief') {
    startSortie(state.sortieIndex < 2 ? state.sortieIndex + 1 : 0);
  }
});
window.addEventListener('keyup', (event) => keys.delete(event.code));
window.addEventListener('wheel', (event) => {
  if (screen !== 'fly') return;
  state.throttle = Math.max(0, Math.min(1, state.throttle - Math.sign(event.deltaY) * 0.06));
}, { passive: true });

canvas.addEventListener('pointerdown', (event) => {
  audio.ensureStarted();
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * VIEW.w;
  const y = (event.clientY - rect.top) / rect.height * VIEW.h;
  if (screen === 'title' && x > 128 && x < 312 && y > 203 && y < 260) {
    startSortie(0);
    return;
  }
  mouseYoke.active = true;
  mouseYoke.startX = x;
  mouseYoke.startY = y;
});
window.addEventListener('pointermove', (event) => {
  if (!mouseYoke.active) return;
  const rect = canvas.getBoundingClientRect();
  const x = (event.clientX - rect.left) / rect.width * VIEW.w;
  const y = (event.clientY - rect.top) / rect.height * VIEW.h;
  mouseYoke.roll = Math.max(-1, Math.min(1, (x - mouseYoke.startX) / 130));
  mouseYoke.pitch = Math.max(-1, Math.min(1, (mouseYoke.startY - y) / 110));
});
window.addEventListener('pointerup', () => {
  mouseYoke.active = false;
  mouseYoke.pitch = 0;
  mouseYoke.roll = 0;
});

function handleEvents(events) {
  for (const event of events) {
    if (event === 'ring') audio.ringChime();
    if (event === 'rtb-ready') audio.rtbChime();
    if (event === 'lightning') audio.thunder();
    if (event === 'engine-out' || event === 'crashed') audio.warning();
  }
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastTimestamp) / 1000);
  lastTimestamp = now;
  if (screen === 'title') {
    // Live title scene: the Tephra holds its sampling run behind the logo.
    state.timeSec += dt;
    state.rollDeg = -6 + Math.sin(state.timeSec * 0.4) * 3;
    state.forceLightning = (state.timeSec % 7) < 0.55;
  } else if (screen === 'fly' && !shotMode) {
    const events = [];
    stepFlight(state, readInput(), dt, events);
    handleEvents(events);
    audio.update(state);
  }
  const cam = new Camera(state, cameraMode);
  ctx.clearRect(0, 0, VIEW.w, VIEW.h);
  if (worldGL) worldGL.draw(state, cameraMode);
  else drawWorld(ctx, state, cam, plumePuffs);
  if (cameraMode === 'cockpit') drawCockpit(ctx, state);
  if (screen === 'title') {
    drawHud(ctx, state, cameraMode, { title: true });
    drawTitle(ctx, state);
  } else {
    drawHud(ctx, state, cameraMode);
    if (state.phase === 'debrief') drawDebrief(ctx, state);
    if (state.phase === 'crashed') drawCrashed(ctx, state);
    if (screen === 'paused') drawPaused(ctx);
  }
  requestAnimationFrame(frame);
}

// Screenshot staging (?shot=cover|chase|approach|debrief): deterministic
// real renders of the game's own scenes for the entry dossier.
const shotMode = new URLSearchParams(window.location.search).get('shot');
function stageShot(name) {
  screen = 'fly';
  if (name === 'cover') {
    screen = 'title';
    state.x = -300; state.z = -190; state.y = 350;
    state.pitchDeg = 6; state.rollDeg = -4;
    state.timeSec = 3.2;
    state.sample = 45;
    state.sampleByZone = { trace: 30, amber: 15, core: 0 };
    state.ashLoad = 34;
    state.engineHealth = 92;
    state.score = 2840;
    state.forceLightning = true;
    state.message = 'RING 1 AHEAD — TRACE ASH 1x';
    state.messageTimer = 3;
  } else if (name === 'chase') {
    startSortie(1);
    state.x = 800; state.z = 600; state.y = 640;
    state.headingDeg = 34;
    state.rollDeg = -34;
    state.pitchDeg = 5;
    state.speedKts = 168;
    state.throttle = 0.86;
    state.sample = 86;
    state.sampleByZone = { trace: 34, amber: 38, core: 14 };
    state.ashLoad = 74;
    state.engineHealth = 78;
    state.zone = 'amber';
    state.staticWarn = 0.9;
    state.forceLightning = true;
    state.ringsHit = 3;
    state.rings.forEach((ring, i) => { ring.done = i < 3; });
    state.score = 6920;
    state.ashFrontKm = 1.8;
    state.glassAsh = 0.55;
    state.timeSec = 96;
    state.message = 'STATIC WARN — PURGE READY (F)';
    state.messageTimer = 3;
    cameraMode = 'chase';
  } else if (name === 'approach') {
    startSortie(1);
    const f = forwardOf(RUNWAY.headingDeg);
    state.x = RUNWAY.cx - f.x * 720;
    state.z = RUNWAY.cz - f.z * 720;
    state.y = 150;
    state.headingDeg = RUNWAY.headingDeg;
    state.rollDeg = 3;
    state.pitchDeg = -4;
    state.speedKts = 108;
    state.throttle = 0.34;
    state.gearDown = true;
    state.sample = 124;
    state.sampleByZone = { trace: 40, amber: 52, core: 32 };
    state.ashLoad = 41;
    state.engineHealth = 83;
    state.rtbReady = true;
    state.ringsHit = 5;
    state.rings.forEach((ring) => { ring.done = true; });
    state.score = 9840;
    state.ashFrontKm = 0.7;
    state.glassAsh = 0.4;
    state.timeSec = 214;
    state.message = 'FINAL — GEAR DOWN, PAPI TWO WHITE TWO RED';
    state.messageTimer = 3;
  } else if (name === 'debrief') {
    startSortie(2);
    const f = forwardOf(RUNWAY.headingDeg);
    state.x = RUNWAY.cx + f.x * 40;
    state.z = RUNWAY.cz + f.z * 40;
    state.y = RUNWAY.elevation + 2.2;
    state.headingDeg = RUNWAY.headingDeg;
    state.rollDeg = 0;
    state.pitchDeg = 0;
    state.speedKts = 0;
    state.throttle = 0;
    state.gearDown = true;
    state.sample = 146;
    state.sampleByZone = { trace: 38, amber: 54, core: 54 };
    state.ashLoad = 58;
    state.engineHealth = 71;
    state.rtbReady = true;
    state.ringsHit = 6;
    state.rings.forEach((ring) => { ring.done = true; });
    state.nearStrikes = 4;
    state.score = 15260;
    state.ashFrontKm = 0.4;
    state.timeSec = 342;
    state.touchdown = { sinkMs: 1.8, centerlineM: 3, speedKts: 102, deadStick: false };
    state.phase = 'debrief';
  }
}
if (shotMode) stageShot(shotMode);

requestAnimationFrame(frame);
