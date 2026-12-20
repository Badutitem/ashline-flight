// Real WebGL2 world renderer per the Gemini brief: sculpted cauliflower
// plume, stratovolcano, turquoise bay, sampling rings and the coastal base
// as lit 3D geometry. The Canvas 2D layer keeps cockpit, HUD and screens.

import { VOLCANO, RUNWAY, PALETTE, forwardOf, rightOf, seededRandom } from './world.js';

const DEG = Math.PI / 180;
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);

const VS = `#version 300 es
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNorm;
layout(location=2) in vec3 aCol;
uniform mat4 uMVP;
out vec3 vNorm; out vec3 vCol; out float vDepth;
void main(){
  vec4 clip = uMVP * vec4(aPos, 1.0);
  gl_Position = clip;
  vNorm = aNorm; vCol = aCol; vDepth = clip.w;
}`;
const FS = `#version 300 es
precision mediump float;
in vec3 vNorm; in vec3 vCol; in float vDepth;
uniform vec3 uSun;
out vec4 outCol;
void main(){
  vec3 n = normalize(vNorm);
  float diff = max(dot(n, normalize(uSun)), 0.0);
  vec3 col = vCol * (0.42 + 0.75 * diff);
  col += vCol * vec3(1.0, 0.62, 0.38) * pow(diff, 3.0) * 0.35;
  float fog = smoothstep(2400.0, 6500.0, vDepth);
  col = mix(col, vec3(0.98, 0.72, 0.52), fog * 0.55);
  outCol = vec4(col, 1.0);
}`;
const SKY_VS = `#version 300 es
layout(location=0) in vec2 aXY;
out vec2 vXY;
void main(){ vXY = aXY; gl_Position = vec4(aXY, 0.999, 1.0); }`;
const SKY_FS = `#version 300 es
precision mediump float;
in vec2 vXY;
out vec4 outCol;
void main(){
  float t = clamp(vXY.y * 0.5 + 0.5, 0.0, 1.0);
  vec3 zen = vec3(0.086, 0.282, 0.471);
  vec3 mid = vec3(0.24, 0.49, 0.65);
  vec3 hor = vec3(0.949, 0.62, 0.369);
  vec3 col = t > 0.52 ? mix(mid, zen, smoothstep(0.52, 1.0, t))
                      : mix(hor, mid, smoothstep(0.30, 0.52, t));
  float sun = pow(max(0.0, 1.0 - length(vXY - vec2(-0.62, 0.18)) * 1.6), 3.0);
  col += vec3(1.0, 0.72, 0.42) * sun * 0.55;
  outCol = vec4(col, 1.0);
}`;

function program(gl, vs, fs) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src); gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh));
    return sh;
  };
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  return p;
}

// Column-major mat4 helpers.
function perspective(fovDeg, aspect, near, far) {
  const f = 1 / Math.tan(fovDeg * DEG / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect; m[5] = f;
  m[10] = (far + near) / (near - far); m[11] = -1;
  m[14] = 2 * far * near / (near - far);
  return m;
}
function multiply(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1]
      + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
function viewMatrix(cam, headingDeg, pitchDeg, rollDeg) {
  const h = headingDeg * DEG, p = pitchDeg * DEG, r = rollDeg * DEG;
  // World: x east, z north, y up. Forward/right/up in world space.
  const fwd = [Math.sin(h) * Math.cos(p), Math.sin(p), Math.cos(h) * Math.cos(p)];
  let right = [Math.cos(h), 0, -Math.sin(h)];
  let up = [
    fwd[1] * right[2] - fwd[2] * right[1],
    fwd[2] * right[0] - fwd[0] * right[2],
    fwd[0] * right[1] - fwd[1] * right[0],
  ];
  const cr = Math.cos(r), sr = Math.sin(r);
  const right2 = right.map((v, i) => v * cr + up[i] * sr);
  const up2 = up.map((v, i) => up[i] * cr - right[i] * sr);
  right = right2; up = up2;
  const m = new Float32Array(16);
  m[0] = right[0]; m[4] = right[1]; m[8] = right[2];
  m[1] = up[0]; m[5] = up[1]; m[9] = up[2];
  m[2] = -fwd[0]; m[6] = -fwd[1]; m[10] = -fwd[2];
  m[12] = -(right[0] * cam.x + right[1] * cam.y + right[2] * cam.z);
  m[13] = -(up[0] * cam.x + up[1] * cam.y + up[2] * cam.z);
  m[14] = fwd[0] * cam.x + fwd[1] * cam.y + fwd[2] * cam.z;
  m[15] = 1;
  return m;
}

// Triangle soup builder with flat normals.
class Soup {
  constructor() { this.data = []; }
  tri(a, b, c, col) {
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const len = Math.hypot(...n) || 1;
    n = n.map((x) => x / len);
    for (const p of [a, b, c]) this.data.push(p[0], p[1], p[2], n[0], n[1], n[2], col[0], col[1], col[2]);
  }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  box(cx, cy, cz, sx, sy, sz, col, yawDeg = 0) {
    const f = forwardOf(yawDeg), r = rightOf(yawDeg);
    const corner = (a, b, y) => [cx + r.x * a + f.x * b, cy + y, cz + r.z * a + f.z * b];
    const A = corner(-sx, -sz, -sy), B = corner(sx, -sz, -sy), C = corner(sx, sz, -sy), D = corner(-sx, sz, -sy);
    const A2 = corner(-sx, -sz, sy), B2 = corner(sx, -sz, sy), C2 = corner(sx, sz, sy), D2 = corner(-sx, sz, sy);
    this.quad(A2, B2, C2, D2, col); this.quad(B, A, D, C, col);
    this.quad(A, B, B2, A2, col); this.quad(B, C, C2, B2, col);
    this.quad(C, D, D2, C2, col); this.quad(D, A, A2, D2, col);
  }
  sphere(cx, cy, cz, radius, col, squash = 0.82, seed = 1) {
    const rnd = seededRandom(seed);
    const rings = 7, segs = 10;
    const pt = (i, j) => {
      const phi = (i / rings) * Math.PI;
      const theta = (j / segs) * Math.PI * 2;
      const wob = 1 + Math.sin(theta * 3 + seed) * 0.13 + Math.cos(phi * 4 + seed * 2) * 0.1;
      return [cx + Math.sin(phi) * Math.cos(theta) * radius * wob,
        cy + Math.cos(phi) * radius * squash,
        cz + Math.sin(phi) * Math.sin(theta) * radius * wob];
    };
    for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
      const shade = 0.9 + rnd() * 0.2;
      const c = col.map((v) => Math.min(1, v * shade));
      this.quad(pt(i, j), pt(i, j + 1), pt(i + 1, j + 1), pt(i + 1, j), c);
    }
  }
}

function buildStaticWorld(puffs) {
  const s = new Soup();
  const rnd = seededRandom(777);
  // Sea: one vast turquoise plane with a shallow shelf tint near base.
  s.quad([-6000, 0, -6000], [6000, 0, -6000], [6000, 0, 6000], [-6000, 0, 6000], hex('#1595a8'));
  // Island landmass under volcano and peninsula.
  const island = (cx, cz, rx, rz, col) => {
    const segs = 28;
    for (let i = 0; i < segs; i++) {
      const a1 = i / segs * Math.PI * 2, a2 = (i + 1) / segs * Math.PI * 2;
      s.tri([cx, 26, cz],
        [cx + Math.cos(a2) * rx, 2, cz + Math.sin(a2) * rz],
        [cx + Math.cos(a1) * rx, 2, cz + Math.sin(a1) * rz], col);
    }
  };
  island(VOLCANO.x, VOLCANO.z, 1250, 1150, hex(PALETTE.forest));
  island(1010, -60, 720, 330, hex('#8a9a58'));
  // Stratovolcano: displaced cone, green apron low, basalt high, lava glow crater.
  const facets = 40, levels = 7;
  const conePt = (level, i) => {
    const t = level / levels;
    const a = i / facets * Math.PI * 2;
    const r = VOLCANO.radius * Math.pow(1 - t, 1.25) * (1 + Math.sin(a * 5 + t * 4) * 0.07);
    return [VOLCANO.x + Math.cos(a) * r, 8 + VOLCANO.height * t, VOLCANO.z + Math.sin(a) * r];
  };
  for (let level = 0; level < levels; level++) {
    for (let i = 0; i < facets; i++) {
      const t = level / levels;
      const col = t < 0.34 ? hex(rnd() > 0.5 ? PALETTE.forest : PALETTE.forestLight)
        : t < 0.72 ? hex(rnd() > 0.5 ? '#4a3a33' : PALETTE.cliff)
          : hex(rnd() > 0.5 ? PALETTE.basalt : '#3a2c2c');
      s.quad(conePt(level, i), conePt(level, i + 1), conePt(level + 1, i + 1), conePt(level + 1, i), col);
    }
  }
  // Crater lava disc.
  for (let i = 0; i < 20; i++) {
    const a1 = i / 20 * Math.PI * 2, a2 = (i + 1) / 20 * Math.PI * 2;
    s.tri([VOLCANO.x, VOLCANO.height + 6, VOLCANO.z],
      [VOLCANO.x + Math.cos(a1) * 95, VOLCANO.height - 4, VOLCANO.z + Math.sin(a1) * 95],
      [VOLCANO.x + Math.cos(a2) * 95, VOLCANO.height - 4, VOLCANO.z + Math.sin(a2) * 95],
      hex(PALETTE.lava));
  }
  // Lava streams down the sun flank.
  for (let stream = 0; stream < 5; stream++) {
    const a = -2.5 + stream * 0.34;
    for (let t = 0; t < 0.95; t += 0.09) {
      const p = (tt, off) => {
        const r = VOLCANO.radius * Math.pow(tt, 1.15) * 0.97;
        return [VOLCANO.x + Math.cos(a + off) * r,
          VOLCANO.height * Math.pow(1 - tt, 1.25) + 14,
          VOLCANO.z + Math.sin(a + off) * r];
      };
      s.quad(p(t, -0.016), p(t, 0.016), p(t + 0.09, 0.016), p(t + 0.09, -0.016), hex(PALETTE.lava));
    }
  }
  // Plume: sculpted cauliflower spheres along the wind-bent axis.
  for (const puff of puffs) {
    const col = puff.heat > 0.45 ? hex('#dd7c42')
      : puff.side < 0.15 ? hex(PALETTE.plumeSun) : hex(PALETTE.plumeShadeSoft);
    s.sphere(puff.x, puff.y, puff.z, puff.radius * 1.18, col, 0.82, Math.floor(puff.wobble * 997) + 3);
  }
  // Runway strip, threshold, centreline, hangar, radar tower.
  const f = forwardOf(RUNWAY.headingDeg), r = rightOf(RUNWAY.headingDeg);
  const corner = (along, across, y = RUNWAY.elevation) => [
    RUNWAY.cx + f.x * along + r.x * across, y, RUNWAY.cz + f.z * along + r.z * across];
  const hl = RUNWAY.length / 2, hw = RUNWAY.width / 2;
  s.quad(corner(-hl - 30, -hw - 24, 10), corner(hl + 30, -hw - 24, 10),
    corner(hl + 30, hw + 24, 10), corner(-hl - 30, hw + 24, 10), hex('#8a6f4d'));
  s.quad(corner(-hl, -hw), corner(hl, -hw), corner(hl, hw), corner(-hl, hw), hex('#2c3138'));
  for (let a = -hl + 50; a < hl - 30; a += 56) {
    s.quad(corner(a, -1.8, 15), corner(a + 30, -1.8, 15),
      corner(a + 30, 1.8, 15), corner(a, 1.8, 15), hex('#f4f6f8'));
  }
  const hangar = corner(115, 112, 0);
  s.box(hangar[0], 28, hangar[2], 52, 16, 30, hex(PALETTE.cliff), RUNWAY.headingDeg);
  const tower = corner(230, 96, 0);
  s.box(tower[0], 30, tower[2], 7, 30, 7, hex('#dfe6ea'), RUNWAY.headingDeg);
  s.sphere(tower[0], 68, tower[2], 24, hex('#f4f6f8'), 0.72, 41);
  return s.data;
}

function buildDynamic(state, cameraMode) {
  const s = new Soup();
  // Sampling rings as real torus tubes facing the corridor heading.
  const f = forwardOf(65), r = rightOf(65);
  for (const ring of state.rings) {
    const col = ring.done ? hex('#7dffa8')
      : hex(ring.zone === 'core' ? PALETTE.ringCore
        : ring.zone === 'amber' ? PALETTE.ringAmber : PALETTE.ringTrace);
    const segs = 26, tube = 3.2;
    const pt = (i, inner) => {
      const a = i / segs * Math.PI * 2;
      const rad = ring.radius + (inner ? -tube : tube);
      return [ring.x + r.x * Math.cos(a) * rad,
        ring.y + Math.sin(a) * rad,
        ring.z + r.z * Math.cos(a) * rad];
    };
    for (let i = 0; i < segs; i++) {
      if (i % 4 === 3) continue; // segmented sensor frame
      s.quad(pt(i, false), pt(i + 1, false), pt(i + 1, true), pt(i, true), col);
    }
  }
  // Chase plane: white-orange high-wing research turboprop with probes.
  if (cameraMode === 'chase') {
    const yaw = state.headingDeg;
    const ff = forwardOf(yaw), rr = rightOf(yaw);
    const at = (along, across, up) => [
      state.x + ff.x * along + rr.x * across,
      state.y + up,
      state.z + ff.z * along + rr.z * across];
    const white = hex(PALETTE.planeWhite), orange = hex(PALETTE.planeOrange);
    const nose = at(11, 0, 0), tail = at(-11, 0, 1.6);
    // Fuselage as tapered boxes, orange cheatline, glass canopy.
    s.box(...at(2, 0, 0), 1.7, 1.7, 7.5, white, yaw);
    s.box(...at(-7.5, 0, 0.8), 1.15, 1.25, 3.6, white, yaw);
    s.box(...at(8.6, 0, -0.2), 1.25, 1.25, 2.4, orange, yaw);
    s.box(...at(4.4, 0, 1.55), 1.35, 0.85, 2.6, hex('#17394d'), yaw);
    s.box(...at(1.5, 0, 1.95), 11.5, 0.32, 1.9, white, yaw);       // high wing
    s.box(...at(1.5, -10.6, 1.95), 1.5, 0.36, 1.9, orange, yaw);  // left tip
    s.box(...at(1.5, 10.6, 1.95), 1.5, 0.36, 1.9, orange, yaw);   // right tip
    s.box(...at(-10.6, 0, 3.6), 0.3, 2.6, 1.7, orange, yaw);      // fin
    s.box(...at(-10.6, 0, 1.7), 4.6, 0.28, 1.25, white, yaw);     // tailplane
    // Sensor probes with glowing tips.
    for (const side of [-1, 1]) {
      s.box(...at(4.6, side * 9.4, 1.7), 0.22, 0.22, 3.4, hex('#33404d'), yaw);
      s.sphere(...at(7.8, side * 9.4, 1.7), 0.62,
        hex(side < 0 ? '#ff3b30' : '#35e065'), 1, side + 9);
    }
    void nose; void tail;
  }
  return s.data;
}

export class WorldGL {
  constructor(canvas) {
    this.gl = canvas.getContext('webgl2', { antialias: true });
    if (!this.gl) throw new Error('WebGL2 unavailable');
    const gl = this.gl;
    this.prog = program(gl, VS, FS);
    this.skyProg = program(gl, SKY_VS, SKY_FS);
    this.uMVP = gl.getUniformLocation(this.prog, 'uMVP');
    this.uSun = gl.getUniformLocation(this.prog, 'uSun');
    this.skyVao = gl.createVertexArray();
    gl.bindVertexArray(this.skyVao);
    const skyBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, skyBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.staticVao = null;
    this.staticCount = 0;
    this.dynVao = gl.createVertexArray();
    this.dynBuf = gl.createBuffer();
  }
  upload(vao, buf, data, dynamic) {
    const gl = this.gl;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data),
      dynamic ? gl.DYNAMIC_DRAW : gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 36, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 36, 12);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 3, gl.FLOAT, false, 36, 24);
    return data.length / 9;
  }
  setPuffs(puffs) {
    const gl = this.gl;
    if (!this.staticVao) {
      this.staticVao = gl.createVertexArray();
      this.staticBuf = gl.createBuffer();
    }
    this.staticCount = this.upload(this.staticVao, this.staticBuf, buildStaticWorld(puffs), false);
  }
  draw(state, cameraMode) {
    const gl = this.gl;
    gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.skyProg);
    gl.bindVertexArray(this.skyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.enable(gl.DEPTH_TEST);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const f = forwardOf(state.headingDeg);
    const cam = cameraMode === 'chase'
      ? { x: state.x - f.x * 40, y: state.y + 13, z: state.z - f.z * 40 }
      : { x: state.x, y: state.y, z: state.z };
    const pitch = cameraMode === 'chase' ? state.pitchDeg - 5 : state.pitchDeg;
    const mvp = multiply(
      perspective(66, gl.canvas.width / gl.canvas.height, 0.5, 9000),
      viewMatrix(cam, state.headingDeg, pitch, state.rollDeg));
    gl.useProgram(this.prog);
    gl.uniformMatrix4fv(this.uMVP, false, mvp);
    gl.uniform3f(this.uSun, -0.55, 0.42, 0.35);
    if (this.staticVao) {
      gl.bindVertexArray(this.staticVao);
      gl.drawArrays(gl.TRIANGLES, 0, this.staticCount);
    }
    const dynCount = this.upload(this.dynVao, this.dynBuf, buildDynamic(state, cameraMode), true);
    gl.bindVertexArray(this.dynVao);
    gl.drawArrays(gl.TRIANGLES, 0, dynCount);
  }
}
