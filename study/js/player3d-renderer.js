// Shared lightweight WebGL 3D renderer for AIMERS lessons.
// Shipped once, zero external dependencies, pooled geometries, soft Fresnel + glow sprites,
// DPR capped for student phones, and full stop-drawing when idle or off-screen.

const S3D = () => globalThis.AimersScene3D;

// ---------- compact 3D math ----------
const m4 = () => new Float32Array(16);
function m4Identity(o) {
  o.fill(0); o[0] = o[5] = o[10] = o[15] = 1; return o;
}
function m4Perspective(o, fovyRad, aspect, near, far) {
  const f = 1 / Math.tan(fovyRad * 0.5), nf = 1 / (near - far);
  o.fill(0);
  o[0] = f / Math.max(aspect, 0.25);
  o[5] = f;
  o[10] = (far + near) * nf;
  o[11] = -1;
  o[14] = 2 * far * near * nf;
  return o;
}
function m4LookAt(o, eye, target) {
  let zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
  let len = Math.hypot(zx, zy, zz) || 1; zx /= len; zy /= len; zz /= len;
  let xx = zy * 0 - zz * 1, xy = zz * 0 - zx * 0, xz = zx * 1 - zy * 0; // up=(0,1,0) -> up×z
  xx = zz; xy = 0; xz = -zx;
  len = Math.hypot(xx, xy, xz);
  if (len < 1e-4) { xx = 1; xy = 0; xz = 0; } else { xx /= len; xy /= len; xz /= len; }
  const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
  o[0] = xx; o[1] = yx; o[2] = zx; o[3] = 0;
  o[4] = xy; o[5] = yy; o[6] = zy; o[7] = 0;
  o[8] = xz; o[9] = yz; o[10] = zz; o[11] = 0;
  o[12] = -(xx * eye[0] + xy * eye[1] + xz * eye[2]);
  o[13] = -(yx * eye[0] + yy * eye[1] + yz * eye[2]);
  o[14] = -(zx * eye[0] + zy * eye[1] + zz * eye[2]);
  o[15] = 1;
  return o;
}
function m4Mul(o, a, b) {
  for (let c = 0; c < 4; c++) {
    const b0 = b[c * 4], b1 = b[c * 4 + 1], b2 = b[c * 4 + 2], b3 = b[c * 4 + 3];
    o[c * 4]     = a[0] * b0 + a[4] * b1 + a[8]  * b2 + a[12] * b3;
    o[c * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9]  * b2 + a[13] * b3;
    o[c * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    o[c * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return o;
}
function m4Compose(o, pos, rot, scale) {
  const [rx, ry, rz] = rot || [0, 0, 0];
  const [sx, sy, sz] = Array.isArray(scale) ? scale : [scale, scale, scale];
  const cx = Math.cos(rx), sxr = Math.sin(rx);
  const cy = Math.cos(ry), syr = Math.sin(ry);
  const cz = Math.cos(rz), szr = Math.sin(rz);
  // Rz * Ry * Rx
  const m00 = cy * cz, m01 = cz * sxr * syr - cx * szr, m02 = cx * cz * syr + sxr * szr;
  const m10 = cy * szr, m11 = cx * cz + sxr * syr * szr, m12 = cx * syr * szr - cz * sxr;
  const m20 = -syr, m21 = cy * sxr, m22 = cx * cy;
  o[0] = m00 * sx; o[1] = m10 * sx; o[2] = m20 * sx; o[3] = 0;
  o[4] = m01 * sy; o[5] = m11 * sy; o[6] = m21 * sy; o[7] = 0;
  o[8] = m02 * sz; o[9] = m12 * sz; o[10] = m22 * sz; o[11] = 0;
  o[12] = pos[0]; o[13] = pos[1]; o[14] = pos[2]; o[15] = 1;
  return o;
}
function m4AlignY(o, a, b, radius, lengthPad = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.max(0.001, Math.hypot(dx, dy, dz) + lengthPad);
  const ux = dx / len, uy = dy / len, uz = dz / len;
  // Choose orthonormal basis with Y = u.
  let rx = Math.abs(uy) < 0.9 ? 0 : 1, ry = Math.abs(uy) < 0.9 ? 1 : 0, rz = 0;
  let xx = ry * uz - rz * uy, xy = rz * ux - rx * uz, xz = rx * uy - ry * ux;
  const xl = Math.hypot(xx, xy, xz) || 1; xx /= xl; xy /= xl; xz /= xl;
  const zx = xx * uy - xy * ux, zy = xy * uz - xz * uy, zz = xz * ux - xx * uz;
  // wait: cross(x, u) for right-handed basis (x, y=u, z)
  const z0 = xy * uz - xz * uy, z1 = xz * ux - xx * uz, z2 = xx * uy - xy * ux;
  void zx; void zy; void zz;
  o[0] = xx * radius; o[1] = xy * radius; o[2] = xz * radius; o[3] = 0;
  o[4] = ux * len;    o[5] = uy * len;    o[6] = uz * len;    o[7] = 0;
  o[8] = z0 * radius; o[9] = z1 * radius; o[10] = z2 * radius; o[11] = 0;
  o[12] = (a[0] + b[0]) * 0.5; o[13] = (a[1] + b[1]) * 0.5; o[14] = (a[2] + b[2]) * 0.5; o[15] = 1;
  return o;
}
function projectPoint(vp, p, w, h) {
  const x = vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12];
  const y = vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13];
  const cw = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  if (cw <= 0.01) return { x: -9999, y: -9999, visible: false, depth: cw };
  return {
    x: ((x / cw) * 0.5 + 0.5) * w,
    y: (0.5 - (y / cw) * 0.5) * h,
    visible: true,
    depth: cw,
  };
}
const hexToRgb = (hex) => {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255];
};
const easeOutCubic = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
const lerp = (a, b, t) => a + (b - a) * t;

// ---------- procedural low-poly geometry builders ----------
function buildSphere(lat = 14, lon = 20) {
  const pos = [], norm = [], idx = [];
  for (let y = 0; y <= lat; y++) {
    const v = y / lat, phi = v * Math.PI;
    for (let x = 0; x <= lon; x++) {
      const u = x / lon, theta = u * Math.PI * 2;
      const nx = Math.sin(phi) * Math.cos(theta), ny = Math.cos(phi), nz = Math.sin(phi) * Math.sin(theta);
      pos.push(nx, ny, nz); norm.push(nx, ny, nz);
    }
  }
  const stride = lon + 1;
  for (let y = 0; y < lat; y++) {
    for (let x = 0; x < lon; x++) {
      const a = y * stride + x, b = a + stride;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildCylinder(seg = 12) {
  const pos = [], norm = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(c, -0.5, s, c, 0.5, s);
    norm.push(c, 0, s, c, 0, s);
  }
  for (let i = 0; i < seg; i++) {
    const a = i * 2;
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildCone(seg = 14) {
  const pos = [], norm = [], idx = [];
  const slope = 0.5;
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    const nl = Math.hypot(c, slope, s);
    pos.push(c, -0.5, s, 0, 0.5, 0);
    norm.push(c / nl, slope / nl, s / nl, c / nl, slope / nl, s / nl);
  }
  for (let i = 0; i < seg; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2);
  const centerIdx = pos.length / 3;
  pos.push(0, -0.5, 0); norm.push(0, -1, 0);
  for (let i = 0; i < seg; i++) {
    const a = (i / seg) * Math.PI * 2, b = ((i + 1) / seg) * Math.PI * 2;
    const i1 = pos.length / 3;
    pos.push(Math.cos(a), -0.5, Math.sin(a), Math.cos(b), -0.5, Math.sin(b));
    norm.push(0, -1, 0, 0, -1, 0);
    idx.push(centerIdx, i1 + 1, i1);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildBox() {
  const faces = [
    [[0, 0, 1],  [-0.5,-0.5, 0.5], [ 0.5,-0.5, 0.5], [ 0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]],
    [[0, 0,-1],  [ 0.5,-0.5,-0.5], [-0.5,-0.5,-0.5], [-0.5, 0.5,-0.5], [ 0.5, 0.5,-0.5]],
    [[0, 1, 0],  [-0.5, 0.5, 0.5], [ 0.5, 0.5, 0.5], [ 0.5, 0.5,-0.5], [-0.5, 0.5,-0.5]],
    [[0,-1, 0],  [-0.5,-0.5,-0.5], [ 0.5,-0.5,-0.5], [ 0.5,-0.5, 0.5], [-0.5,-0.5, 0.5]],
    [[1, 0, 0],  [ 0.5,-0.5, 0.5], [ 0.5,-0.5,-0.5], [ 0.5, 0.5,-0.5], [ 0.5, 0.5, 0.5]],
    [[-1,0, 0],  [-0.5,-0.5,-0.5], [-0.5,-0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5,-0.5]],
  ];
  const pos = [], norm = [], idx = [];
  faces.forEach(([n, a, b, c, d], fi) => {
    pos.push(...a, ...b, ...c, ...d);
    for (let k = 0; k < 4; k++) norm.push(...n);
    const o = fi * 4;
    idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
  });
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildTorus(R = 1, r = 0.045, uSeg = 32, vSeg = 8) {
  const pos = [], norm = [], idx = [];
  for (let u = 0; u <= uSeg; u++) {
    const tu = (u / uSeg) * Math.PI * 2, cu = Math.cos(tu), su = Math.sin(tu);
    for (let v = 0; v <= vSeg; v++) {
      const tv = (v / vSeg) * Math.PI * 2, cv = Math.cos(tv), sv = Math.sin(tv);
      pos.push((R + r * cv) * cu, (R + r * cv) * su, r * sv);
      norm.push(cv * cu, cv * su, sv);
    }
  }
  const st = vSeg + 1;
  for (let u = 0; u < uSeg; u++) {
    for (let v = 0; v < vSeg; v++) {
      const a = u * st + v, b = a + st;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildRing(inner = 0.88, outer = 1.0, seg = 40) {
  const pos = [], norm = [], idx = [];
  for (let i = 0; i <= seg; i++) {
    const a = (i / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    pos.push(c * inner, s * inner, 0, c * outer, s * outer, 0);
    norm.push(0, 0, 1, 0, 0, 1);
  }
  for (let i = 0; i < seg; i++) {
    const o = i * 2;
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildOctahedron() {
  const v = [[0,1,0],[1,0,0],[0,0,1],[-1,0,0],[0,0,-1],[0,-1,0]];
  const tris = [[0,2,1],[0,1,4],[0,4,3],[0,3,2],[5,1,2],[5,4,1],[5,3,4],[5,2,3]];
  const pos = [], norm = [], idx = [];
  tris.forEach(([ia, ib, ic], ti) => {
    const a = v[ia], b = v[ib], c = v[ic];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    pos.push(...a, ...b, ...c);
    norm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    idx.push(ti * 3, ti * 3 + 1, ti * 3 + 2);
  });
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}
function buildTube(points, radius = 0.065, radSeg = 8) {
  const n = points.length, pos = [], norm = [], idx = [];
  for (let i = 0; i < n; i++) {
    const prev = points[Math.max(0, i - 1)], next = points[Math.min(n - 1, i + 1)];
    let tx = next[0] - prev[0], ty = next[1] - prev[1], tz = next[2] - prev[2];
    const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
    // Reference Z forward so tube cross-section stays smooth along planar parabola.
    let bx = ty * 0 - tz * 1, by = tz * 0 - tx * 0, bz = tx * 1 - ty * 0;
    let nx = 0, ny = 0, nz = 1;
    // side vector = cross(tangent, refZ)
    let sx = ty * nz - tz * ny, sy = tz * nx - tx * nz, sz = tx * ny - ty * nx;
    const sl = Math.hypot(sx, sy, sz);
    if (sl < 1e-4) { sx = 1; sy = 0; sz = 0; } else { sx /= sl; sy /= sl; sz /= sl; }
    bx = ty * sz - tz * sy; by = tz * sx - tx * sz; bz = tx * sy - ty * sx;
    const p = points[i];
    for (let j = 0; j <= radSeg; j++) {
      const a = (j / radSeg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      const vnx = sx * c + bx * s, vny = sy * c + by * s, vnz = sz * c + bz * s;
      pos.push(p[0] + vnx * radius, p[1] + vny * radius, p[2] + vnz * radius);
      norm.push(vnx, vny, vnz);
    }
  }
  const st = radSeg + 1;
  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < radSeg; j++) {
      const a = i * st + j, b = a + st;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  return { pos: new Float32Array(pos), norm: new Float32Array(norm), idx: new Uint16Array(idx) };
}

function createProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      const msg = gl.getShaderInfoLog(sh) || "Shader compile failed";
      gl.deleteShader(sh);
      throw new Error(msg);
    }
    return sh;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram();
  gl.attachShader(prog, vs); gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs); gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    const msg = gl.getProgramInfoLog(prog) || "Program link failed";
    gl.deleteProgram(prog);
    throw new Error(msg);
  }
  return prog;
}

const SURFACE_VS = `
attribute vec3 aPos;
attribute vec3 aNorm;
uniform mat4 uModel;
uniform mat4 uVP;
varying vec3 vWorldPos;
varying vec3 vNormal;
void main() {
  vec4 wp = uModel * vec4(aPos, 1.0);
  vWorldPos = wp.xyz;
  vNormal = normalize(mat3(uModel) * aNorm);
  gl_Position = uVP * wp;
}`;

const SURFACE_FS = `
precision mediump float;
varying vec3 vWorldPos;
varying vec3 vNormal;
uniform vec3 uColor;
uniform vec3 uRimColor;
uniform vec3 uFogColor;
uniform vec3 uEye;
uniform float uAlpha;
uniform float uEmissive;
uniform float uSpec;
uniform float uFogDensity;
uniform float uFlash;
void main() {
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorldPos);
  if (!gl_FrontFacing) N = -N;
  vec3 keyDir = normalize(vec3(0.45, 0.72, 0.65));
  vec3 fillDir = normalize(vec3(-0.7, 0.25, 0.3));
  vec3 rimDir = normalize(vec3(-0.2, 0.4, -0.9));
  float hemi = N.y * 0.5 + 0.5;
  vec3 ambient = mix(vec3(0.06, 0.07, 0.09), vec3(0.28, 0.30, 0.33), hemi);
  float diffKey = max(dot(N, keyDir), 0.0);
  float diffFill = max(dot(N, fillDir), 0.0) * 0.32;
  vec3 H = normalize(keyDir + V);
  float spec = pow(max(dot(N, H), 0.0), 28.0) * uSpec;
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.6);
  float backRim = max(dot(N, rimDir), 0.0) * 0.28;
  vec3 lit = uColor * (ambient + diffKey * 0.85 + diffFill + uEmissive);
  lit += uRimColor * (fresnel * (0.48 + uFlash * 0.85) + backRim * 0.55);
  lit += vec3(0.96, 0.94, 0.90) * spec;
  lit += uRimColor * uFlash * 0.38;
  float dist = length(uEye - vWorldPos);
  float fog = clamp(1.0 - exp(-uFogDensity * uFogDensity * dist * dist), 0.0, 0.88);
  vec3 col = mix(lit, uFogColor, fog);
  gl_FragColor = vec4(col, uAlpha);
}`;

const LINE_VS = `
attribute vec3 aPos;
uniform mat4 uVP;
uniform mat4 uModel;
void main() {
  gl_Position = uVP * uModel * vec4(aPos, 1.0);
}`;

const LINE_FS = `
precision mediump float;
uniform vec3 uColor;
uniform float uAlpha;
void main() { gl_FragColor = vec4(uColor, uAlpha); }`;

const POINT_VS = `
attribute vec3 aPos;
attribute float aSize;
uniform mat4 uVP;
uniform float uScale;
uniform float uTime;
void main() {
  vec3 p = aPos;
  p.y += sin(uTime * 0.32 + aPos.x * 0.9 + aPos.z * 0.6) * 0.14;
  vec4 mv = uVP * vec4(p, 1.0);
  gl_Position = mv;
  gl_PointSize = clamp(aSize * uScale / max(mv.w, 1.5), 2.0, 18.0);
}`;

const POINT_FS = `
precision mediump float;
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  vec2 c = gl_PointCoord - vec2(0.5);
  float d = length(c) * 2.0;
  float glow = pow(max(0.0, 1.0 - d), 2.2);
  if (glow < 0.02) discard;
  gl_FragColor = vec4(uColor, glow * uAlpha);
}`;

const SPRITE_VS = `
attribute vec2 aCorner;
uniform vec3 uCenter;
uniform vec2 uSize;
uniform vec3 uRight;
uniform vec3 uUp;
uniform mat4 uVP;
varying vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  vec3 wp = uCenter + uRight * (aCorner.x * uSize.x) + uUp * (aCorner.y * uSize.y);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

const SPRITE_FS = `
precision mediump float;
varying vec2 vUv;
uniform vec3 uColor;
uniform float uAlpha;
void main() {
  float d = length(vUv - vec2(0.5)) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 2.4);
  if (a < 0.008) discard;
  gl_FragColor = vec4(uColor, a * uAlpha);
}`;

export function supportsWebGL() {
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl", { alpha: true, antialias: true }) || c.getContext("experimental-webgl");
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return true;
  } catch {
    return false;
  }
}

export function createWebGLRenderer(container, options = {}) {
  const canvas = document.createElement("canvas");
  canvas.className = "aimers3d-canvas";
  canvas.setAttribute("aria-hidden", "true");
  container.appendChild(canvas);

  const gl = canvas.getContext("webgl", {
    alpha: true,
    antialias: !options.lowPower,
    powerPreference: "low-power",
    preserveDrawingBuffer: false,
  }) || canvas.getContext("experimental-webgl");

  if (!gl) {
    canvas.remove();
    throw new Error("WebGL unavailable");
  }

  let lost = false;
  const onLost = (e) => {
    e.preventDefault();
    lost = true;
    stopLoop();
    options.onContextLost?.();
  };
  canvas.addEventListener("webglcontextlost", onLost);

  const progSurface = createProgram(gl, SURFACE_VS, SURFACE_FS);
  const progLine = createProgram(gl, LINE_VS, LINE_FS);
  const progPoint = createProgram(gl, POINT_VS, POINT_FS);
  const progSprite = createProgram(gl, SPRITE_VS, SPRITE_FS);

  const loc = (p, names) => Object.fromEntries(names.map((n) => [n, n[0] === "a" ? gl.getAttribLocation(p, n) : gl.getUniformLocation(p, n)]));
  const uS = loc(progSurface, ["aPos","aNorm","uModel","uVP","uColor","uRimColor","uFogColor","uEye","uAlpha","uEmissive","uSpec","uFogDensity","uFlash"]);
  const uL = loc(progLine, ["aPos","uVP","uModel","uColor","uAlpha"]);
  const uP = loc(progPoint, ["aPos","aSize","uVP","uScale","uTime","uColor","uAlpha"]);
  const uG = loc(progSprite, ["aCorner","uCenter","uSize","uRight","uUp","uVP","uColor","uAlpha"]);

  function uploadMesh(data) {
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.pos, gl.STATIC_DRAW);
    const normBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, normBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data.norm, gl.STATIC_DRAW);
    const idxBuf = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, idxBuf);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, data.idx, gl.STATIC_DRAW);
    return { posBuf, normBuf, idxBuf, count: data.idx.length };
  }
  function disposeMesh(m) {
    if (!m) return;
    gl.deleteBuffer(m.posBuf);
    gl.deleteBuffer(m.normBuf);
    gl.deleteBuffer(m.idxBuf);
  }

  const geo = {
    sphere: uploadMesh(buildSphere(14, 20)),
    cylinder: uploadMesh(buildCylinder(10)),
    cone: uploadMesh(buildCone(12)),
    box: uploadMesh(buildBox()),
    torus: uploadMesh(buildTorus(1, 0.048, 32, 8)),
    ring: uploadMesh(buildRing(0.87, 1.0, 42)),
    octahedron: uploadMesh(buildOctahedron()),
    icosahedron: uploadMesh(buildSphere(6, 10)),
  };

  const quadBuf = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1,-1, 1,-1, -1,1, 1,1]), gl.STATIC_DRAW);

  // Reusable dynamic buffers.
  const lineBuf = gl.createBuffer();
  const particlePosBuf = gl.createBuffer();
  const particleSizeBuf = gl.createBuffer();
  let particleCount = 0;
  let tubeMesh = null;
  let tubeKey = "";
  let shadowLineVerts = new Float32Array(0);
  let stageGridVerts = new Float32Array(0);
  let stageGridKey = "";

  // Camera & interactive state.
  let curEye = [0, 2.0, 10.8], targetEye = [0, 1.35, 8.6];
  let curTarget = [0, 0.1, 0], targetTarget = [0, 0.1, 0];
  let fovDeg = 40;
  let yawOffset = 0, pitchOffset = 0, targetYaw = 0, targetPitch = 0, zoomScale = 1, targetZoom = 1;
  let width = 360, height = 360, dpr = 1;
  let visible = true, disposed = false, rafId = 0, framesDrawn = 0;
  let lastTime = 0, clock = 0, idleTimer = 0;
  let reducedMotion = Boolean(options.reducedMotion);
  let lowPower = Boolean(options.lowPower);
  let scene = null, accentHex = "#6fd0c0", state = {}, accentInfo = S3D().ACCENTS.teal;
  let animObjects = new Map();
  let pulseEffects = [];
  let beadEffects = [];
  let globalFlash = 0;
  let forceAwakeUntil = 0;
  let lastHitTargets = [];
  let lastStageMetrics = null;

  // Labels callback renders crisp screen-projected HTML text overlays.
  const vpMat = m4(), projMat = m4(), viewMat = m4(), modelMat = m4(), identMat = m4Identity(m4());

  // Seeded subtle dust field.
  function rebuildParticles(spec) {
    const count = (reducedMotion || lowPower) ? 0 : Math.min(72, spec?.count ?? 40);
    const spread = spec?.spread ?? 13;
    const pos = new Float32Array(count * 3);
    const size = new Float32Array(count);
    let seed = 1337;
    const rand = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };
    for (let i = 0; i < count; i++) {
      pos[i * 3] = (rand() - 0.5) * spread * 1.4;
      pos[i * 3 + 1] = (rand() - 0.45) * spread * 0.72;
      pos[i * 3 + 2] = -2.2 - rand() * spread * 0.9;
      size[i] = 10 + rand() * 22;
    }
    particleCount = count;
    gl.bindBuffer(gl.ARRAY_BUFFER, particlePosBuf);
    gl.bufferData(gl.ARRAY_BUFFER, pos, gl.STATIC_DRAW);
    gl.bindBuffer(gl.ARRAY_BUFFER, particleSizeBuf);
    gl.bufferData(gl.ARRAY_BUFFER, size, gl.STATIC_DRAW);
  }

  function resize() {
    if (disposed || lost) return;
    const rect = container.getBoundingClientRect();
    width = Math.max(120, Math.round(rect.width || 360));
    height = Math.max(160, Math.round(rect.height || 300));
    const isPhone = width <= 640;
    const cap = lowPower ? 1.0 : (isPhone ? 1.5 : 2.0);
    dpr = Math.min(window.devicePixelRatio || 1, cap);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    wake(0.4);
  }

  function setScene(nextScene, accentName, nextState, opts = {}) {
    scene = nextScene;
    accentInfo = S3D().ACCENTS[accentName] || S3D().ACCENTS.teal;
    accentHex = accentInfo.hex;
    state = { ...(nextState || {}) };
    const cam = scene.camera || { pos: [0, 1.5, 8.6], target: [0, 0.1, 0], fov: 40 };
    fovDeg = cam.fov || 40;
    targetEye = cam.pos.slice();
    targetTarget = cam.target.slice();
    if (opts.resetCamera !== false) {
      targetYaw = 0; targetPitch = 0; targetZoom = 1;
      if (!reducedMotion && !lowPower && opts.reveal && cam.revealFrom) {
        curEye = cam.revealFrom.slice();
        yawOffset = 0; pitchOffset = 0; zoomScale = 1;
      } else if (reducedMotion || lowPower || !opts.animate) {
        curEye = targetEye.slice();
        curTarget = targetTarget.slice();
        yawOffset = 0; pitchOffset = 0; zoomScale = 1;
      }
    }
    rebuildParticles(scene.particles);
    tubeKey = "";
    stageGridKey = "";
    if (opts.clearEffects) { pulseEffects = []; beadEffects = []; globalFlash = 0; animObjects.clear(); }
    wake(opts.reveal ? 1.55 : 0.9);
  }

  function updateState(nextState) {
    state = { ...(nextState || {}) };
    wake(0.95);
  }

  function triggerPulse(kind = "balance", pos = [0, 0.15, 0]) {
    if (reducedMotion || lowPower) { wake(0.1); return; }
    const color = kind === "caution" ? [0.94, 0.49, 0.42] : accentInfo.rgb;
    pulseEffects.push({ pos: pos.slice(), age: 0, dur: kind === "balance" ? 1.05 : 0.68, maxScale: kind === "balance" ? 2.85 : 1.55, color });
    if (kind === "balance") {
      beadEffects.push({ from: [-2.6, 0.2, 0], to: [2.6, 0.2, 0], lift: 1.5, age: 0, dur: 0.95, color });
      globalFlash = 0.9;
    }
    wake(1.3);
  }

  function setOptions(opts = {}) {
    if (typeof opts.reducedMotion === "boolean") reducedMotion = opts.reducedMotion;
    if (typeof opts.lowPower === "boolean") lowPower = opts.lowPower;
    if (scene) rebuildParticles(scene.particles);
    resize();
    wake(0.2);
  }

  function getCameraState() {
    return { eye: curEye.slice(), target: curTarget.slice(), yawOffset, pitchOffset, zoomScale };
  }

  function resetView() {
    targetYaw = 0; targetPitch = 0; targetZoom = 1;
    wake(0.9);
  }

  let fogScale = 1.0;
  function drawMesh(mesh, model, color, opts = {}) {
    gl.useProgram(progSurface);
    gl.uniformMatrix4fv(uS.uVP, false, vpMat);
    gl.uniformMatrix4fv(uS.uModel, false, model);
    gl.uniform3fv(uS.uColor, color);
    gl.uniform3fv(uS.uRimColor, opts.rim || accentInfo.rgb);
    gl.uniform3fv(uS.uFogColor, hexToRgb(accentInfo.bgTint));
    gl.uniform3fv(uS.uEye, curEye);
    gl.uniform1f(uS.uAlpha, opts.alpha ?? 1.0);
    gl.uniform1f(uS.uEmissive, opts.emissive ?? 0.08);
    gl.uniform1f(uS.uSpec, opts.spec ?? 0.34);
    gl.uniform1f(uS.uFogDensity, (opts.fog ?? 0.042) * fogScale);
    gl.uniform1f(uS.uFlash, opts.flash ?? 0.0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.posBuf);
    gl.enableVertexAttribArray(uS.aPos);
    gl.vertexAttribPointer(uS.aPos, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, mesh.normBuf);
    gl.enableVertexAttribArray(uS.aNorm);
    gl.vertexAttribPointer(uS.aNorm, 3, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, mesh.idxBuf);
    if ((opts.alpha ?? 1) < 0.999) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
    } else {
      gl.disable(gl.BLEND);
      gl.depthMask(true);
    }
    gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, 0);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function drawLines(verts, color, alpha, model = identMat) {
    if (!verts || !verts.length) return;
    gl.useProgram(progLine);
    gl.uniformMatrix4fv(uL.uVP, false, vpMat);
    gl.uniformMatrix4fv(uL.uModel, false, model);
    gl.uniform3fv(uL.uColor, color);
    gl.uniform1f(uL.uAlpha, alpha);
    gl.bindBuffer(gl.ARRAY_BUFFER, lineBuf);
    gl.bufferData(gl.ARRAY_BUFFER, verts, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(uL.aPos);
    gl.vertexAttribPointer(uL.aPos, 3, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.LINES, 0, verts.length / 3);
    gl.disable(gl.BLEND);
  }

  function drawSprite(center, size, color, alpha, right, up) {
    if (alpha <= 0.005) return;
    gl.useProgram(progSprite);
    gl.uniformMatrix4fv(uG.uVP, false, vpMat);
    gl.uniform3fv(uG.uCenter, center);
    gl.uniform2f(uG.uSize, size, size);
    gl.uniform3fv(uG.uRight, right);
    gl.uniform3fv(uG.uUp, up);
    gl.uniform3fv(uG.uColor, color);
    gl.uniform1f(uG.uAlpha, alpha);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.enableVertexAttribArray(uG.aCorner);
    gl.vertexAttribPointer(uG.aCorner, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    gl.depthMask(false);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  function drawRoleColor(role) {
    switch (role) {
      case "accent":  return accentInfo.rgb;
      case "warm":    return [0.95, 0.90, 0.80];
      case "neutral": return [0.76, 0.78, 0.81];
      case "muted":   return [0.34, 0.37, 0.42];
      case "caution": return [0.94, 0.49, 0.42];
      case "good":    return [0.56, 0.83, 0.61];
      default:        return [0.88, 0.85, 0.78];
    }
  }

  function elementColor(el) {
    if (el === "H") return [0.92, 0.89, 0.82];
    if (el === "O") return accentInfo.rgb;
    if (el === "C") return [0.35, 0.38, 0.43];
    if (el === "N") return [0.58, 0.72, 0.92];
    if (el === "Mg" || el === "Fe" || el === "Al") return [0.72, 0.76, 0.81];
    return [0.78, 0.76, 0.72];
  }

  function smoothPos(key, target, dt) {
    const cur = animObjects.get(key);
    if (!cur || reducedMotion || lowPower) {
      animObjects.set(key, target.slice());
      return target;
    }
    const k = 1 - Math.exp(-dt * 9.5);
    const next = [lerp(cur[0], target[0], k), lerp(cur[1], target[1], k), lerp(cur[2], target[2], k)];
    animObjects.set(key, next);
    const dist = Math.hypot(next[0] - target[0], next[1] - target[1], next[2] - target[2]);
    if (dist > 0.008) idleTimer = 0;
    return next;
  }

  // ---------- scene drawers ----------
  function renderSideBySideCompare(dt, right, up, labels) {
    const core = S3D();
    const formulas = scene.compare?.formulas || ["H2O", "H2O2"];
    const baseG = new Float32Array([-3.8, -1.35, -1.4, 3.8, -1.35, -1.4, -3.8, -1.35, 1.0, 3.8, -1.35, 1.0]);
    drawLines(baseG, [0.40, 0.44, 0.48], 0.16);
    // Subtle vertical divider between water and peroxide
    drawLines(new Float32Array([0, -1.1, 0, 0, 1.4, 0]), [0.65, 0.65, 0.68], 0.25);

    const drawSideMol = (formula, cx, isRight) => {
      const tpl = core.moleculeTemplate(formula);
      const center = smoothPos("sbs:" + formula, [cx, 0.18, 0], dt);
      const worldAtoms = tpl.atoms.map((a) => ({
        element: a.element,
        r: a.r * 1.15,
        p: [center[0] + a.x * 1.32, center[1] + a.y * 1.32, center[2] + a.z * 1.32],
      }));
      tpl.bonds.forEach((b) => {
        m4AlignY(modelMat, worldAtoms[b.a].p, worldAtoms[b.b].p, 0.05);
        drawMesh(geo.cylinder, modelMat, [0.7, 0.72, 0.75], { emissive: 0.14, spec: 0.22 });
      });
      worldAtoms.forEach((a, ai) => {
        const isExtraO = isRight && a.element === "O" && ai === 1;
        const col = isExtraO ? [0.94, 0.49, 0.42] : elementColor(a.element);
        m4Compose(modelMat, a.p, [0, 0, 0], a.r);
        drawMesh(geo.sphere, modelMat, col, {
          emissive: isExtraO ? 0.42 : 0.16,
          spec: 0.55,
          rim: isExtraO ? col : accentInfo.rgb,
          flash: isExtraO ? 0.4 + Math.sin(clock * 4) * 0.15 : 0,
        });
        if (isExtraO) {
          drawSprite(a.p, 1.7, col, 0.36, right, up);
          m4Compose(modelMat, a.p, [0, 0, 0], a.r * 1.48);
          drawMesh(geo.ring, modelMat, col, { alpha: 0.72, emissive: 0.75, spec: 0, rim: col });
          const exLbl = projectPoint(vpMat, [a.p[0], a.p[1] + 0.68, a.p[2]], width, height);
          if (exLbl.visible) labels.push({ text: "extra O", x: exLbl.x, y: exLbl.y, role: "caution", kind: "root" });
        }
      });
      const pr = projectPoint(vpMat, [cx, -1.05, 0], width, height);
      if (pr.visible) {
        labels.push({
          text: isRight ? `${core.formatSubscripts(formula)} · Peroxide` : `${core.formatSubscripts(formula)} · Water`,
          x: pr.x, y: pr.y, role: isRight ? "caution" : "accent", kind: "formula",
        });
      }
    };
    drawSideMol(formulas[0], -1.6, false);
    drawSideMol(formulas[1], 1.6, true);
  }

  function renderEquationStage(dt, right, up, labels, hitTargets) {
    const core = S3D();
    if (state.compareSideBySide) {
      renderSideBySideCompare(dt, right, up, labels);
      return;
    }
    const reactants = scene.reactants;
    const products = scene.products;
    const total = reactants.length + products.length;
    const coeffs = Array.isArray(state.coeffs) && state.coeffs.length === total
      ? state.coeffs : (scene.initial || new Array(total).fill(1));
    const eq = core.equationState(reactants, products, coeffs);
    const isBalanced = eq.simplest;
    const isNarrow = width < 520;
    const tapEl = state.tapElement || null;
    const tappedIds = state.tappedIds instanceof Set ? state.tappedIds : new Set(state.tappedIds || []);

    const plinthKey = "eq:" + (isNarrow ? 1 : 0);
    if (stageGridKey !== plinthKey) {
      stageGridKey = plinthKey;
      const g = [];
      const xLim = isNarrow ? 3.8 : 4.8;
      for (let z = -2.2; z <= 1.8; z += 1.0) g.push(-xLim, -1.65, z, xLim, -1.65, z);
      for (let x = -4; x <= 4; x += 2) { if (Math.abs(x) <= xLim) g.push(x, -1.65, -2.2, x, -1.65, 1.8); }
      stageGridVerts = new Float32Array(g);
    }
    drawLines(stageGridVerts, [0.40, 0.44, 0.48], 0.16);

    drawSprite([-2.2, -1.55, 0], 4.2, accentInfo.rgb, isBalanced ? 0.15 : 0.06, right, up);
    drawSprite([2.2, -1.55, 0], 4.2, accentInfo.rgb, isBalanced ? 0.15 : 0.06, right, up);

    drawSprite([0, 0.15, -0.15], 1.8, accentInfo.rgb, isBalanced ? 0.25 : 0.11, right, up);
    m4AlignY(modelMat, [-0.55, 0.15, 0], [0.36, 0.15, 0], 0.052);
    drawMesh(geo.cylinder, modelMat, accentInfo.rgb, { emissive: 0.35, spec: 0.5, flash: globalFlash * 0.5 });
    m4AlignY(modelMat, [0.30, 0.15, 0], [0.68, 0.15, 0], 0.145);
    drawMesh(geo.cone, modelMat, accentInfo.rgb, { emissive: 0.45, spec: 0.5, flash: globalFlash * 0.7 });

    const drawCluster = (formula, count, sideSign, slotIdx, slotCount) => {
      const tpl = core.moleculeTemplate(formula);
      const baseX = sideSign * (slotCount === 1 ? 2.15 : (slotIdx === 0 ? (isNarrow ? 2.82 : 2.95) : (isNarrow ? 1.38 : 1.55)));
      const molScale = isBalanced ? 1.0 : 0.94;
      const spreadY = count > 2 ? 0.88 : 0.94;

      for (let i = 0; i < count; i++) {
        let ox = 0, oy = 0, oz = 0;
        if (count === 1) { ox = 0; oy = 0.22; oz = 0; }
        else if (count === 2) { ox = 0; oy = (i === 0 ? 0.72 : -0.42); oz = isBalanced ? 0 : (i === 0 ? 0.18 : -0.18); }
        else if (count === 3) { ox = (i - 1) * 0.35; oy = i === 1 ? 0.85 : -0.35; oz = (i - 1) * 0.25; }
        else { const col = i % 2, row = Math.floor(i / 2); ox = (col - 0.5) * 0.88; oy = (0.75 - row * spreadY); oz = (col - 0.5) * 0.24 - row * 0.15; }
        const center = smoothPos(`${sideSign}:${slotIdx}:${i}`, [baseX + ox, oy, oz], dt);
        const tilt = isBalanced ? 0 : (i % 2 === 0 ? 0.18 : -0.18);
        const ct = Math.cos(tilt), st = Math.sin(tilt);

        const worldAtoms = tpl.atoms.map((a, ai) => {
          const lx = a.x * ct - a.y * st;
          const ly = a.x * st + a.y * ct;
          return {
            id: `${sideSign < 0 ? "L" : "R"}_${slotIdx}_${i}_${ai}`,
            element: a.element,
            r: a.r * molScale,
            p: [center[0] + lx * molScale, center[1] + ly * molScale, center[2] + a.z * molScale],
          };
        });

        tpl.bonds.forEach((b) => {
          const a = worldAtoms[b.a].p, bt = worldAtoms[b.b].p;
          if (b.order === 2) {
            for (const off of [-0.075, 0.075]) {
              m4AlignY(modelMat, [a[0], a[1] + off, a[2]], [bt[0], bt[1] + off, bt[2]], 0.038);
              drawMesh(geo.cylinder, modelMat, [0.56, 0.62, 0.68], { emissive: 0.12, spec: 0.2 });
            }
          } else {
            m4AlignY(modelMat, a, bt, 0.046);
            drawMesh(geo.cylinder, modelMat, [0.68, 0.70, 0.74], { emissive: 0.12, spec: 0.22 });
          }
        });

        worldAtoms.forEach((a) => {
          const isAccentAtom = a.element === "O";
          const isTapped = tappedIds.has(a.id);
          const isTapTarget = tapEl && a.element === tapEl;
          const col = elementColor(a.element);
          const radius = a.r * (isTapped ? 1.15 : 1.0);
          m4Compose(modelMat, a.p, [0, 0, 0], radius);
          drawMesh(geo.sphere, modelMat, col, {
            emissive: isTapped ? 0.5 : (isAccentAtom ? (isBalanced ? 0.28 : 0.2) : 0.08),
            spec: isAccentAtom ? 0.58 : 0.42,
            rim: isTapped ? [0.98, 0.96, 0.90] : (isAccentAtom ? accentInfo.rgb : [0.95, 0.92, 0.85]),
            flash: globalFlash * (isAccentAtom ? 0.8 : 0.3) + (isTapped ? 0.32 : 0),
          });
          if (isAccentAtom) {
            drawSprite(a.p, radius * (isTapped ? 4.8 : 3.9), accentInfo.rgb, isTapped ? 0.36 : (isBalanced ? 0.22 : 0.12), right, up);
          }
          if (isTapTarget) {
            // Subtle guiding ring around untap / crisp gold-white ring around counted oxygen atoms!
            m4Compose(modelMat, a.p, [0, 0, 0], radius * (isTapped ? 1.42 : 1.28));
            drawMesh(geo.ring, modelMat, isTapped ? [0.56, 0.83, 0.61] : accentInfo.rgb, {
              alpha: isTapped ? 0.92 : 0.48, emissive: 0.85, spec: 0, rim: accentInfo.rgb,
            });
            const pr = projectPoint(vpMat, a.p, width, height);
            if (pr.visible) {
              hitTargets.push({
                id: a.id, kind: "atom", element: a.element, side: sideSign < 0 ? "left" : "right",
                formula: core.formatSubscripts(formula), x: pr.x, y: pr.y, r: Math.max(24, radius * 75),
                tapped: isTapped, label: `${a.element} atom in ${core.formatSubscripts(formula)} (${sideSign < 0 ? "reactants" : "products"})`,
              });
            }
          }
        });
      }

      const proj = projectPoint(vpMat, [baseX, -1.4, 0], width, height);
      if (proj.visible) {
        labels.push({ text: `${count} ${core.formatSubscripts(formula)}`, x: proj.x, y: proj.y, role: isBalanced ? "accent" : "primary", kind: "formula" });
      }
    };

    reactants.forEach((f, i) => drawCluster(f, coeffs[i], -1, i, reactants.length));
    products.forEach((f, i) => drawCluster(f, coeffs[reactants.length + i], 1, i, products.length));

    for (const [text, pos, role] of [["REACTANTS", [-2.12, 1.7, 0], "muted"], ["PRODUCTS", [2.12, 1.7, 0], "muted"]]) {
      const pr = projectPoint(vpMat, pos, width, height);
      if (pr.visible) labels.push({ text, x: pr.x, y: pr.y, role, kind: "side" });
    }
  }

  function renderFunctionStage(dt, right, up, labels, hitTargets) {
    const core = S3D();
    const expr = scene.expression;
    const a = Number(state.a ?? expr.a);
    const b = Number(state.b ?? expr.b);
    const c = Number(state.c ?? expr.c);
    const [xmin, xmax] = scene.xRange;
    const [ymin, ymax] = scene.yRange;
    const depth = scene.stageDepth ?? 0.7;
    const info = core.quadraticInfo(a, b, c);
    const W = 5.6, H = 3.8;
    const toWX = (x) => ((x - xmin) / (xmax - xmin) - 0.5) * W;
    const toWY = (y) => ((y - ymin) / (ymax - ymin) - 0.5) * H;
    lastStageMetrics = { xmin, xmax, ymin, ymax, W, H, toWX, toWY, unitsPerY: H / (ymax - ymin) };
    const yFloor = toWY(ymin), x0 = toWX(0), y0 = toWY(0);

    // Shallow recessed 3D stage deck & back frame.
    m4Compose(modelMat, [0, yFloor - 0.08, -depth * 0.25], [0, 0, 0], [W + 0.55, 0.14, depth * 2.1 + 0.65]);
    drawMesh(geo.box, modelMat, [0.10, 0.12, 0.15], { emissive: 0.04, spec: 0.18, rim: [0.35, 0.38, 0.42] });

    // Subtle translucent backing plate for clean graph reading depth.
    m4Compose(modelMat, [0, 0, -depth * 0.92], [0, 0, 0], [W + 0.3, H + 0.2, 0.06]);
    drawMesh(geo.box, modelMat, [0.09, 0.10, 0.13], { emissive: 0.05, spec: 0.08, alpha: 0.72, rim: [0.28, 0.31, 0.36] });

    // Stage coordinate grid lines.
    const gKey = `fn:${xmin},${xmax},${ymin},${ymax},${depth}`;
    if (stageGridKey !== gKey) {
      stageGridKey = gKey;
      const g = [];
      for (let x = Math.ceil(xmin); x <= Math.floor(xmax); x++) {
        const wx = toWX(x);
        g.push(wx, toWY(ymin), -depth * 0.85, wx, toWY(ymax), -depth * 0.85);
        g.push(wx, yFloor + 0.01, -depth * 0.85, wx, yFloor + 0.01, depth * 0.75);
      }
      for (let y = Math.ceil(ymin); y <= Math.floor(ymax); y += 2) {
        const wy = toWY(y);
        g.push(toWX(xmin), wy, -depth * 0.85, toWX(xmax), wy, -depth * 0.85);
      }
      stageGridVerts = new Float32Array(g);
    }
    drawLines(stageGridVerts, [0.46, 0.50, 0.54], 0.22);

    // Bold X and Y axes in front of the recessed backdrop.
    const axisVerts = new Float32Array([
      toWX(xmin) - 0.15, y0, 0, toWX(xmax) + 0.25, y0, 0,
      x0, toWY(ymin) - 0.1, 0, x0, toWY(ymax) + 0.22, 0,
    ]);
    drawLines(axisVerts, [0.90, 0.87, 0.80], 0.65);

    // Parabola curve points + cast shadow points on the shallow floor/back.
    const curveKey = `${a.toFixed(3)},${b.toFixed(3)},${c.toFixed(3)},${xmin},${xmax},${ymin},${ymax}`;
    if (tubeKey !== curveKey) {
      tubeKey = curveKey;
      disposeMesh(tubeMesh);
      const pts = [];
      const shadow = [];
      const steps = 68;
      for (let i = 0; i <= steps; i++) {
        const x = xmin + (xmax - xmin) * (i / steps);
        const y = a * x * x + b * x + c;
        if (y >= ymin - 0.45 && y <= ymax + 0.45) {
          const clampedY = Math.max(ymin - 0.2, Math.min(ymax + 0.2, y));
          pts.push([toWX(x), toWY(clampedY), 0.12]);
          shadow.push(toWX(x), toWY(clampedY), -depth * 0.82);
        }
      }
      if (pts.length >= 2) {
        tubeMesh = uploadMesh(buildTube(pts, 0.068, 8));
        const sv = [];
        for (let i = 0; i < shadow.length / 3 - 1; i++) {
          sv.push(shadow[i*3], shadow[i*3+1], shadow[i*3+2], shadow[(i+1)*3], shadow[(i+1)*3+1], shadow[(i+1)*3+2]);
        }
        shadowLineVerts = new Float32Array(sv);
      } else {
        tubeMesh = null;
        shadowLineVerts = new Float32Array(0);
      }
    }

    // Draw cast curve echo on the back stage plane + glowing 3D parabola ribbon tube.
    drawLines(shadowLineVerts, accentInfo.rgb, 0.24);
    if (tubeMesh) {
      drawMesh(tubeMesh, identMat, accentInfo.rgb, {
        emissive: 0.42, spec: 0.55, rim: accentInfo.rim ? hexToRgb(accentInfo.rim) : accentInfo.rgb, flash: globalFlash * 0.75,
      });
    }

    // Root markers on y = 0.
    if (scene.showRoots !== false && info.roots.length) {
      info.roots.forEach((rx, idx) => {
        if (rx < xmin - 0.2 || rx > xmax + 0.2) return;
        const pos = smoothPos("root:" + idx, [toWX(rx), y0, 0.15], dt);
        m4Compose(modelMat, pos, [0, 0, 0], 0.145);
        drawMesh(geo.sphere, modelMat, [0.96, 0.92, 0.84], { emissive: 0.55, spec: 0.7, rim: accentInfo.rgb, flash: globalFlash });
        drawSprite(pos, 1.05, accentInfo.rgb, 0.34, right, up);
        const labelOffY = state.tapContactMode && info.roots.length === 1 ? -1.08 : 0.38;
        const rp = projectPoint(vpMat, [pos[0], pos[1] + labelOffY, pos[2]], width, height);
        if (rp.visible) {
          labels.push({
            text: info.roots.length === 1 ? `x = ${core.formatNumber(rx)}` : core.formatNumber(rx),
            x: rp.x, y: rp.y, role: "accent", kind: "root",
          });
        }
      });
    }

    // Vertex marker, drag handle halo & vertical drop guide.
    if (scene.showVertex !== false && info.vertex) {
      const { x: vx, y: vy } = info.vertex;
      if (vy >= ymin - 0.35 && vy <= ymax + 0.35) {
        const vp = [toWX(vx), toWY(vy), 0.14];
        drawLines(new Float32Array([vp[0], y0, 0.04, vp[0], vp[1], 0.04]), accentInfo.rgb, 0.42);
        m4Compose(modelMat, vp, [0, 0, 0], scene.draggable ? 0.13 : 0.095);
        drawMesh(geo.octahedron, modelMat, accentInfo.rgb, { emissive: 0.55, spec: 0.55, flash: globalFlash });
        drawSprite(vp, scene.draggable ? 1.25 : 0.78, accentInfo.rgb, scene.draggable ? 0.32 : 0.22, right, up);
        if (scene.draggable) {
          m4Compose(modelMat, vp, [0, 0, 0], 0.27);
          drawMesh(geo.ring, modelMat, accentInfo.rgb, { alpha: 0.65, emissive: 0.75, spec: 0, rim: accentInfo.rgb });
        }
        const vpr = projectPoint(vpMat, vp, width, height);
        if (vpr.visible && scene.draggable && !state.tapContactMode) {
          hitTargets.push({ id: "vertex", kind: "drag_handle", x: vpr.x, y: vpr.y, r: 34, label: "Drag parabola vertically" });
        }
        if (info.roots.length !== 1 || Math.abs(vy) > 0.35) {
          const vl = projectPoint(vpMat, [vp[0], vp[1] - 0.42, vp[2]], width, height);
          if (vl.visible) labels.push({ text: `(${core.formatNumber(vx, 1)}, ${core.formatNumber(vy, 1)})`, x: vl.x, y: vl.y, role: "muted", kind: "vertex" });
        }
      }
    }

    // Contact point tap target when asking student to tap where roots meet!
    if (state.tapContactMode) {
      const cp = [x0, y0, 0.18];
      const hitDone = Boolean(state.contactTapped);
      m4Compose(modelMat, cp, [0, 0, 0], hitDone ? 0.28 : 0.24);
      drawMesh(geo.ring, modelMat, hitDone ? [0.56, 0.83, 0.61] : [0.96, 0.92, 0.84], {
        alpha: hitDone ? 0.95 : 0.85, emissive: 0.9, spec: 0, rim: hitDone ? [0.56, 0.83, 0.61] : accentInfo.rgb,
      });
      drawSprite(cp, hitDone ? 1.75 : 1.35, hitDone ? [0.56, 0.83, 0.61] : accentInfo.rgb, hitDone ? 0.5 : 0.42, right, up);
      const cp2d = projectPoint(vpMat, cp, width, height);
      if (cp2d.visible) {
        hitTargets.push({ id: "contact_0", kind: "tap_point", x: cp2d.x, y: cp2d.y, r: 34, world: [0, 0], label: "Tap where the roots meet (0, 0)", tapped: hitDone });
      }
    }

    // Steady minimal axis labels.
    for (const [text, p] of [
      ["x", [toWX(xmax) + 0.38, y0, 0]],
      ["y", [x0, toWY(ymax) + 0.38, 0]],
    ]) {
      const lp = projectPoint(vpMat, p, width, height);
      if (lp.visible) labels.push({ text, x: lp.x, y: lp.y, role: "muted", kind: "axis" });
    }
  }

  function renderTimelineStage(dt, right, up, labels, hitTargets) {
    const events = scene.events || [];
    const n = events.length;
    if (!n) return;

    // Optional Salt March / historical route map arc rendered right above the timeline rail.
    if (scene.route?.stops?.length >= 2) {
      const stops = scene.route.stops;
      const routeVerts = [];
      for (let i = 0; i < stops.length - 1; i++) {
        const a = stops[i], b = stops[i + 1];
        routeVerts.push(a.x, a.y, -0.05, b.x, b.y, -0.05);
      }
      // Faint subtle map reference grid plate behind route.
      drawLines(new Float32Array([
        -2.9, 1.55, -0.35, 2.9, 1.55, -0.35,
        -2.9, -0.1, -0.35, 2.9, -0.1, -0.35,
        -2.9, 1.55, -0.35, -2.9, -0.1, -0.35,
        2.9, 1.55, -0.35, 2.9, -0.1, -0.35,
      ]), [0.42, 0.50, 0.60], 0.18);
      drawLines(new Float32Array(routeVerts), accentInfo.rgb, 0.85);
      stops.forEach((st, idx) => {
        const isEnd = idx === 0 || idx === stops.length - 1;
        m4Compose(modelMat, [st.x, st.y, 0], [0, 0, 0], isEnd ? 0.11 : 0.065);
        drawMesh(geo.sphere, modelMat, isEnd ? [0.96, 0.92, 0.84] : accentInfo.rgb, { emissive: isEnd ? 0.55 : 0.35, rim: accentInfo.rgb });
        if (isEnd) drawSprite([st.x, st.y, 0], 0.95, accentInfo.rgb, 0.3, right, up);
        if (isEnd || width >= 460 || idx === Math.floor(stops.length / 2)) {
          const sp = projectPoint(vpMat, [st.x, st.y + (idx % 2 === 0 ? 0.28 : -0.26), 0], width, height);
          if (sp.visible) labels.push({ text: st.label, x: sp.x, y: sp.y, role: isEnd ? "accent" : "muted", kind: "item" });
        }
      });
    }

    const railY = scene.route?.stops?.length ? -0.92 : 0;
    const span = Math.min(5.2, n * 1.35);
    drawLines(new Float32Array([-span * 0.58, railY, 0, span * 0.58, railY, 0]), accentInfo.rgb, 0.58);
    const chosen = Array.isArray(state.sequence) ? state.sequence : [];
    for (let i = 0; i < n; i++) {
      const tx = -span * 0.5 + (n === 1 ? 0 : (i / (n - 1)) * span);
      const filled = i < chosen.length;
      m4Compose(modelMat, [tx, railY, 0], [0, 0, 0], filled ? 0.20 : 0.13);
      drawMesh(geo.octahedron, modelMat, filled ? accentInfo.rgb : [0.5, 0.53, 0.58], { emissive: filled ? 0.45 : 0.1, rim: accentInfo.rgb });
      if (filled) drawSprite([tx, railY, 0], 1.1, accentInfo.rgb, 0.28, right, up);
      const p2 = projectPoint(vpMat, [tx, railY - 0.5, 0], width, height);
      if (p2.visible) {
        const label = filled ? `${events[chosen[i]].year}` : String(i + 1);
        labels.push({ text: label, x: p2.x, y: p2.y, role: filled ? "accent" : "muted", kind: "formula" });
      }
      void hitTargets;
    }
    void dt;
  }

  function renderWatershedStage(dt, right, up, labels) {
    const core = S3D();
    const rain = Number(state.rainfall ?? scene.initialRainfall ?? 15);
    const soilColor = (soil) => soil === "clay" ? [0.34, 0.24, 0.20] : soil === "sandy" ? [0.39, 0.35, 0.26] : [0.23, 0.27, 0.24];

    if (scene.compareMode) {
      const leftCfg = { ...(scene.leftLandscape || { label: "Bare slope", vegetation: "barren", soil: "loam", slope: "moderate" }), ...(state.leftLandscape || {}) };
      const rightCfg = { ...(scene.rightLandscape || { label: "Vegetated slope", vegetation: "dense", soil: "loam", slope: "moderate" }), ...(state.rightLandscape || {}) };
      const drawHalf = (cx, cfg, key) => {
        const info = core.watershedCompareInfo(rain, cfg);
        const slopeAngle = cfg.slope === "steep" ? -0.46 : cfg.slope === "gentle" ? -0.22 : -0.34;
        // Hillside slab
        m4Compose(modelMat, [cx - 0.52, 0.18, 0], [0, 0, slopeAngle], [1.95, 0.22, 1.8]);
        drawMesh(geo.box, modelMat, soilColor(cfg.soil), { emissive: 0.08, spec: 0.1, rim: [0.46, 0.52, 0.48] });
        // Vegetation cones along the slope (barren=0, sparse=3, dense=6!)
        const trees = cfg.vegetation === "dense" ? 6 : cfg.vegetation === "sparse" ? 3 : 0;
        for (let t = 0; t < trees; t++) {
          const frac = (t + 0.5) / trees - 0.5;
          const lx = cx - 0.52 + frac * 1.45;
          const ly = 0.34 + frac * Math.tan(slopeAngle) * 1.45;
          const lz = (t % 2 === 0 ? 0.4 : -0.4);
          m4Compose(modelMat, [lx, ly, lz], [0, 0, 0], [0.16, 0.34, 0.16]);
          drawMesh(geo.cone, modelMat, [0.34, 0.68, 0.42], { emissive: 0.18, spec: 0.12, rim: accentInfo.rgb });
        }
        // Reservoir base
        m4Compose(modelMat, [cx + 0.85, -0.58, 0], [0, 0, 0], [1.18, 0.18, 1.8]);
        drawMesh(geo.box, modelMat, [0.15, 0.18, 0.22], { emissive: 0.06, spec: 0.1 });
        // Dynamic runoff stream flowing visibly across the top surface of the slope.
        const streamThick = 0.032 + info.waterLevel * 0.105;
        if (info.runoff > 0.2) {
          m4AlignY(modelMat, [cx - 1.25, 0.34 - Math.tan(slopeAngle) * 0.72, 0.08], [cx + 0.32, -0.14, 0.08], streamThick);
          drawMesh(geo.cylinder, modelMat, accentInfo.rgb, { emissive: 0.55, spec: 0.65, alpha: 0.88, rim: accentInfo.rgb });
        }
        // Rising water slab
        const waterH = 0.05 + info.waterLevel * 0.66;
        m4Compose(modelMat, [cx + 0.85, -0.49 + waterH * 0.5, 0], [0, 0, 0], [1.08, waterH, 1.66]);
        drawMesh(geo.box, modelMat, accentInfo.rgb, { emissive: 0.32, spec: 0.6, alpha: 0.76, rim: accentInfo.rgb });

        const topL = projectPoint(vpMat, [cx - 0.12, 1.15, 0], width, height);
        if (topL.visible) labels.push({ text: `${key}: ${cfg.label}`, x: topL.x, y: topL.y, role: "primary", kind: "item" });
        const runL = projectPoint(vpMat, [cx + 0.25, -1.06, 0], width, height);
        if (runL.visible) labels.push({ text: `${info.runoff} mm/hr`, x: runL.x, y: runL.y, role: info.runoff > 20 ? "caution" : "accent", kind: "root" });
      };
      // Subtle center divider line
      drawLines(new Float32Array([0, -0.9, 0, 0, 1.25, 0]), [0.58, 0.62, 0.60], 0.32);
      drawHalf(-1.72, leftCfg, "A");
      drawHalf(1.72, rightCfg, "B");
      // Shared rain curtain over BOTH landscapes identically!
      const drops = Math.round((rain / 120) * 26);
      if (drops > 0) {
        const rv = [];
        for (let i = 0; i < drops; i++) {
          const rx = -3.1 + ((i * 0.53) % 6.1);
          const phase = (clock * 2.2 + i * 0.31) % 1;
          const ry = 2.1 - phase * 2.2;
          rv.push(rx, ry, (i % 3 - 1) * 0.45, rx - 0.08, ry - 0.38, (i % 3 - 1) * 0.45);
        }
        drawLines(new Float32Array(rv), accentInfo.rgb, 0.38);
      }
      void dt;
      return;
    }

    const info = core.watershedInfo(rain);
    // Sloped hillside + recessed valley channel + reservoir pool.
    m4Compose(modelMat, [-1.4, 0.2, 0], [0, 0, -0.34], [3.6, 0.28, 2.5]);
    drawMesh(geo.box, modelMat, [0.22, 0.27, 0.25], { emissive: 0.08, spec: 0.12, rim: [0.45, 0.52, 0.48] });
    m4Compose(modelMat, [1.55, -0.65, 0], [0, 0, 0], [2.4, 0.22, 2.5]);
    drawMesh(geo.box, modelMat, [0.16, 0.19, 0.22], { emissive: 0.06, spec: 0.12, rim: [0.4, 0.46, 0.5] });

    // Dynamic runoff stream thickening with rainfall above soil infiltration.
    const streamThick = 0.03 + info.waterLevel * 0.14;
    if (info.runoff > 0.2) {
      m4AlignY(modelMat, [-2.5, 0.85, 0], [0.55, -0.32, 0], streamThick);
      drawMesh(geo.cylinder, modelMat, accentInfo.rgb, { emissive: 0.48, spec: 0.7, alpha: 0.85, rim: accentInfo.rgb });
      drawSprite([0.2, -0.22, 0], 1.8 + info.waterLevel * 1.4, accentInfo.rgb, 0.2 + info.waterLevel * 0.22, right, up);
    }
    // Reservoir water level rises with runoff.
    const waterH = 0.06 + info.waterLevel * 0.72;
    m4Compose(modelMat, [1.55, -0.54 + waterH * 0.5, 0], [0, 0, 0], [2.25, waterH, 2.35]);
    drawMesh(geo.box, modelMat, accentInfo.rgb, { emissive: 0.32, spec: 0.65, alpha: 0.72, rim: accentInfo.rgb });

    // Rain streaks scaled to rainfall intensity.
    const drops = Math.round((rain / 120) * 18);
    if (drops > 0) {
      const rv = [];
      for (let i = 0; i < drops; i++) {
        const rx = -2.8 + ((i * 0.61) % 5.0);
        const phase = (clock * 2.2 + i * 0.37) % 1;
        const ry = 2.4 - phase * 2.2;
        rv.push(rx, ry, (i % 3 - 1) * 0.55, rx - 0.1, ry - 0.45, (i % 3 - 1) * 0.55);
      }
      drawLines(new Float32Array(rv), accentInfo.rgb, 0.42);
    }
    const lp = projectPoint(vpMat, [1.35, 0.42, 0], width, height);
    if (lp.visible) labels.push({ text: `Runoff: ${info.runoff} mm/hr`, x: lp.x, y: lp.y, role: "accent", kind: "root" });
    void dt;
  }

  function renderObjectStage(dt, right, up, labels) {
    const core = S3D();
    if (scene.preset === "side_by_side_compare") {
      renderSideBySideCompare(dt, right, up, labels);
      return;
    }
    // Subtle stage line
    const baseG = new Float32Array([-3.8, -1.25, -1.6, 3.8, -1.25, -1.6, -3.8, -1.25, 1.2, 3.8, -1.25, 1.2]);
    drawLines(baseG, [0.40, 0.44, 0.48], 0.16);

    // Special clean molecule compare preset used by tutor mini-activity.
    if (scene.preset === "molecule_compare" && scene.compare?.formulas?.length >= 2) {
      const mode = Math.round(Number(state.mode ?? scene.variables?.mode ?? 0));
      const count = mode === 0 ? Math.max(1, Math.min(3, Math.round(Number(state.count ?? scene.variables?.count ?? 1)))) : 1;
      const formula = mode === 0 ? scene.compare.formulas[0] : scene.compare.formulas[1];
      const tpl = core.moleculeTemplate(formula);
      const spacing = count === 1 ? 0 : (count === 2 ? 2.1 : 1.75);
      for (let i = 0; i < count; i++) {
        const cx = (i - (count - 1) * 0.5) * spacing;
        const center = smoothPos("cmp:" + mode + ":" + i, [cx, 0.15, 0], dt);
        const worldAtoms = tpl.atoms.map((a) => ({
          element: a.element,
          r: a.r * 1.18,
          p: [center[0] + a.x * 1.28, center[1] + a.y * 1.28, center[2] + a.z * 1.28],
        }));
        tpl.bonds.forEach((b) => {
          m4AlignY(modelMat, worldAtoms[b.a].p, worldAtoms[b.b].p, 0.052);
          drawMesh(geo.cylinder, modelMat, [0.7, 0.72, 0.75], { emissive: 0.15, spec: 0.25 });
        });
        worldAtoms.forEach((a, ai) => {
          const isExtraO = mode === 1 && a.element === "O" && ai === 1;
          const col = isExtraO ? [0.94, 0.49, 0.42] : elementColor(a.element);
          m4Compose(modelMat, a.p, [0, 0, 0], a.r);
          drawMesh(geo.sphere, modelMat, col, { emissive: isExtraO ? 0.35 : 0.16, spec: 0.5, rim: isExtraO ? col : accentInfo.rgb });
          if (isExtraO) {
            drawSprite(a.p, 1.4, col, 0.30, right, up);
          }
        });
      }
      const lp = projectPoint(vpMat, [0, -1.05, 0], width, height);
      if (lp.visible) {
        labels.push({
          text: mode === 0
            ? `${count} × ${core.formatSubscripts(formula)} (still water)`
            : `${core.formatSubscripts(formula)} (new substance: peroxide)`,
          x: lp.x, y: lp.y, role: mode === 1 ? "caution" : "accent", kind: "formula",
        });
      }
      return;
    }

    const vars = { ...(scene.variables || {}), ...state };
    const evalCond = (cond) => {
      if (!cond) return true;
      const v = Number(vars[cond.var]);
      if (cond.op === "eq") return Math.abs(v - cond.value) < 1e-6;
      if (cond.op === "neq") return Math.abs(v - cond.value) >= 1e-6;
      if (cond.op === "gte") return v >= cond.value - 1e-6;
      return v <= cond.value + 1e-6;
    };

    for (let i = 0; i < (scene.objects || []).length; i++) {
      const obj = scene.objects[i];
      if (!evalCond(obj.visibleWhen)) continue;
      const reps = obj.repeat ? Math.max(0, Math.min(obj.repeat.max, Math.round(Number(vars[obj.repeat.var] ?? 1)))) : 1;
      for (let r = 0; r < reps; r++) {
        const pos = obj.repeat
          ? [obj.pos[0] + obj.repeat.step[0] * r, obj.pos[1] + obj.repeat.step[1] * r, obj.pos[2] + obj.repeat.step[2] * r]
          : obj.pos;
        const col = drawRoleColor(obj.role);
        if (obj.type === "line") {
          drawLines(new Float32Array([...pos, ...obj.to]), col, obj.opacity ?? 0.65);
          continue;
        }
        const mesh = geo[obj.type] || geo.sphere;
        const rot = (obj.rot || [0, 0, 0]).slice();
        if (obj.spin && !reducedMotion && !lowPower) rot[1] += clock * 0.45;
        m4Compose(modelMat, pos, rot, obj.scale ?? 0.5);
        drawMesh(mesh, modelMat, col, {
          emissive: obj.role === "accent" ? 0.28 : 0.1,
          alpha: obj.opacity ?? 1.0,
          rim: col,
          flash: globalFlash * 0.5,
        });
        if (obj.pulse || obj.role === "accent") {
          drawSprite(pos, (Array.isArray(obj.scale) ? obj.scale[0] : (obj.scale ?? 0.5)) * 3.4, col, 0.18, right, up);
        }
        if (obj.label && r === 0) {
          const pr = projectPoint(vpMat, [pos[0], pos[1] - 0.8, pos[2]], width, height);
          if (pr.visible) labels.push({ text: obj.label, x: pr.x, y: pr.y, role: obj.role || "primary", kind: "object" });
        }
      }
    }

    for (const arc of scene.arcs || []) {
      const mid = [(arc.from[0] + arc.to[0]) * 0.5, (arc.from[1] + arc.to[1]) * 0.5 + (arc.lift ?? 1.1), (arc.from[2] + arc.to[2]) * 0.5];
      const segs = 28;
      const verts = [];
      let prev = arc.from;
      for (let i = 1; i <= segs; i++) {
        const t = i / segs, u = 1 - t;
        const p = [
          u*u*arc.from[0] + 2*u*t*mid[0] + t*t*arc.to[0],
          u*u*arc.from[1] + 2*u*t*mid[1] + t*t*arc.to[1],
          u*u*arc.from[2] + 2*u*t*mid[2] + t*t*arc.to[2],
        ];
        verts.push(...prev, ...p);
        prev = p;
      }
      drawLines(new Float32Array(verts), drawRoleColor(arc.role || "accent"), 0.45);
    }
  }

  function renderFrame(now) {
    rafId = 0;
    if (disposed || lost || !visible || !scene) return;
    const dt = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 0.016;
    lastTime = now;
    clock += dt;

    // Camera settle interpolation.
    const camSpeed = reducedMotion || lowPower ? 1 : (1 - Math.exp(-dt * 4.2));
    curEye[0] = lerp(curEye[0], targetEye[0], camSpeed);
    curEye[1] = lerp(curEye[1], targetEye[1], camSpeed);
    curEye[2] = lerp(curEye[2], targetEye[2], camSpeed);
    curTarget[0] = lerp(curTarget[0], targetTarget[0], camSpeed);
    curTarget[1] = lerp(curTarget[1], targetTarget[1], camSpeed);
    curTarget[2] = lerp(curTarget[2], targetTarget[2], camSpeed);
    yawOffset = lerp(yawOffset, targetYaw, camSpeed);
    pitchOffset = lerp(pitchOffset, targetPitch, camSpeed);
    zoomScale = lerp(zoomScale, targetZoom, camSpeed);

    const dx = curEye[0] - curTarget[0], dy = curEye[1] - curTarget[1], dz = curEye[2] - curTarget[2];
    const aspect = width / Math.max(1, height);
    // Exact perspective horizontal-fit guarantee so portrait phones never crop molecules, graphs, rails, or runoff pools.
    const rawDist = Math.hypot(dx, dy, dz);
    const halfW = state.compareSideBySide || scene.preset === "side_by_side_compare" ? 3.15
      : scene.kind === "equation_stage" ? 3.65
      : scene.kind === "watershed_stage" ? 3.65
      : scene.kind === "timeline_stage" ? 3.25
      : scene.kind === "function_stage" ? 3.35
      : 3.1;
    const minDistForWidth = halfW / Math.max(0.08, Math.tan(fovDeg * Math.PI / 360) * aspect);
    const baseDist = Math.max(rawDist, minDistForWidth) * zoomScale;
    fogScale = Math.min(1.0, 9.0 / Math.max(1.0, baseDist));
    const baseYaw = Math.atan2(dx, dz) + yawOffset;
    const basePitch = Math.max(-0.55, Math.min(0.85, Math.asin(Math.max(-0.98, Math.min(0.98, dy / Math.max(0.01, Math.hypot(dx, dy, dz))))) + pitchOffset));
    const renderEye = [
      curTarget[0] + baseDist * Math.cos(basePitch) * Math.sin(baseYaw),
      curTarget[1] + baseDist * Math.sin(basePitch),
      curTarget[2] + baseDist * Math.cos(basePitch) * Math.cos(baseYaw),
    ];

    const right = [Math.cos(baseYaw), 0, -Math.sin(baseYaw)];
    const up = [0, 1, 0];

    m4Perspective(projMat, fovDeg * Math.PI / 180, width / Math.max(1, height), 0.1, 80);
    m4LookAt(viewMat, renderEye, curTarget);
    m4Mul(vpMat, projMat, viewMat);

    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);

    // Subtle multi-layer depth dust field.
    if (particleCount > 0) {
      gl.useProgram(progPoint);
      gl.uniformMatrix4fv(uP.uVP, false, vpMat);
      gl.uniform1f(uP.uScale, height * dpr * 0.45);
      gl.uniform1f(uP.uTime, clock);
      gl.uniform3fv(uP.uColor, [0.94, 0.90, 0.80]);
      gl.uniform1f(uP.uAlpha, 0.34);
      gl.bindBuffer(gl.ARRAY_BUFFER, particlePosBuf);
      gl.enableVertexAttribArray(uP.aPos);
      gl.vertexAttribPointer(uP.aPos, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ARRAY_BUFFER, particleSizeBuf);
      gl.enableVertexAttribArray(uP.aSize);
      gl.vertexAttribPointer(uP.aSize, 1, gl.FLOAT, false, 0, 0);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.depthMask(false);
      gl.drawArrays(gl.POINTS, 0, particleCount);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
    }

    globalFlash = Math.max(0, globalFlash - dt * 1.4);
    const labels = [];
    const hitTargets = [];

    if (scene.kind === "equation_stage") renderEquationStage(dt, right, up, labels, hitTargets);
    else if (scene.kind === "function_stage") renderFunctionStage(dt, right, up, labels, hitTargets);
    else if (scene.kind === "timeline_stage") renderTimelineStage(dt, right, up, labels, hitTargets);
    else if (scene.kind === "watershed_stage") renderWatershedStage(dt, right, up, labels);
    else renderObjectStage(dt, right, up, labels);

    // Expanding shockwave rings.
    for (let i = pulseEffects.length - 1; i >= 0; i--) {
      const fx = pulseEffects[i];
      fx.age += dt;
      const t = Math.min(1, fx.age / fx.dur);
      const s = 0.65 + easeOutCubic(t) * fx.maxScale;
      m4Compose(modelMat, fx.pos, [0, baseYaw, 0], s);
      drawMesh(geo.ring, modelMat, fx.color, { alpha: 0.88 * (1 - t), emissive: 0.85, spec: 0, rim: fx.color });
      if (t >= 1) pulseEffects.splice(i, 1);
    }

    // Traveling pulse bead along reaction arc.
    for (let i = beadEffects.length - 1; i >= 0; i--) {
      const b = beadEffects[i];
      b.age += dt;
      const t = Math.min(1, b.age / b.dur);
      const u = 1 - t;
      const mid = [(b.from[0] + b.to[0]) * 0.5, (b.from[1] + b.to[1]) * 0.5 + b.lift, 0];
      const pos = [u*u*b.from[0]+2*u*t*mid[0]+t*t*b.to[0], u*u*b.from[1]+2*u*t*mid[1]+t*t*b.to[1], 0];
      drawSprite(pos, 1.3, b.color, Math.sin(t * Math.PI) * 0.9, right, up);
      if (t >= 1) beadEffects.splice(i, 1);
    }

    framesDrawn++;
    lastHitTargets = hitTargets;
    options.onLabels?.(labels, hitTargets);

    // Determine whether scene has settled so we stop drawing and save student phone battery!
    const camMoving = Math.hypot(curEye[0]-targetEye[0], curEye[1]-targetEye[1], curEye[2]-targetEye[2]) > 0.015 ||
                      Math.abs(yawOffset - targetYaw) > 0.002 || Math.abs(pitchOffset - targetPitch) > 0.002 ||
                      Math.abs(zoomScale - targetZoom) > 0.003;
    const fxActive = pulseEffects.length > 0 || beadEffects.length > 0 || globalFlash > 0.01;
    const rainActive = scene.kind === "watershed_stage" && !reducedMotion && !lowPower && Number(state.rainfall ?? scene.initialRainfall ?? 0) > 0;
    const awake = now < forceAwakeUntil || camMoving || fxActive || rainActive;
    if (awake && !document.hidden) {
      idleTimer = 0;
      rafId = requestAnimationFrame(renderFrame);
    } else {
      idleTimer += dt;
      lastTime = 0;
    }
  }

  function wake(durationSec = 0.8) {
    if (disposed || lost || !visible || document.hidden) return;
    forceAwakeUntil = Math.max(forceAwakeUntil, performance.now() + (reducedMotion || lowPower ? 50 : durationSec * 1000));
    if (!rafId) {
      lastTime = 0;
      rafId = requestAnimationFrame(renderFrame);
    }
  }

  function stopLoop() {
    if (rafId) { cancelAnimationFrame(rafId); rafId = 0; }
    lastTime = 0;
  }

  // Gentle clamped drag orbit OR direct curve vertical drag when scene.draggable is active.
  let dragging = false, dragMode = "orbit", dragId = null, lastX = 0, lastY = 0;
  const onPointerDown = (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    dragging = true; dragId = e.pointerId; lastX = e.clientX; lastY = e.clientY;
    const rect = canvas.getBoundingClientRect();
    const lx = e.clientX - rect.left, ly = e.clientY - rect.top;
    const canDragCurve = scene?.kind === "function_stage" && scene.draggable && !state.tapContactMode && options.onCurveDrag;
    dragMode = canDragCurve ? "curve" : "orbit";
    if (canDragCurve) {
      // If user clicks near the bottom/edges away from parabola curve, still allow orbit? No, prioritize vertical drag on parabola stage!
      const vertexHit = lastHitTargets.find((t) => t.kind === "drag_handle");
      if (vertexHit && Math.hypot(lx - vertexHit.x, ly - vertexHit.y) > Math.max(width * 0.45, 160)) {
        dragMode = "orbit";
      }
    }
    canvas.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    if (!dragging || e.pointerId !== dragId) return;
    const dx = e.clientX - lastX, dy = e.clientY - lastY;
    lastX = e.clientX; lastY = e.clientY;
    if (dragMode === "curve" && lastStageMetrics) {
      // Map vertical pixel drag smoothly to math y / c change!
      const deltaC = (-dy / Math.max(height * 0.42, 120)) * (lastStageMetrics.ymax - lastStageMetrics.ymin) * 0.85;
      options.onCurveDrag?.(deltaC);
      return;
    }
    targetYaw = Math.max(-0.85, Math.min(0.85, targetYaw - dx * 0.0055));
    targetPitch = Math.max(-0.35, Math.min(0.55, targetPitch + dy * 0.0045));
    wake(0.7);
  };
  const onPointerUp = (e) => {
    if (e.pointerId !== dragId) return;
    dragging = false; dragId = null;
  };
  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);

  const ro = typeof ResizeObserver === "function" ? new ResizeObserver(resize) : null;
  ro?.observe(container);
  window.addEventListener("resize", resize);

  const io = typeof IntersectionObserver === "function"
    ? new IntersectionObserver((entries) => {
        visible = entries.some((entry) => entry.isIntersecting);
        if (!visible) stopLoop(); else wake(0.15);
      }, { threshold: 0.05 })
    : null;
  io?.observe(container);

  const onVisibility = () => { if (document.hidden) stopLoop(); else wake(0.15); };
  document.addEventListener("visibilitychange", onVisibility);

  resize();

  return {
    mode: "webgl",
    setScene,
    updateState,
    triggerPulse,
    setOptions,
    resetView,
    getCameraState,
    getMetrics: () => ({
      mode: "webgl",
      framesDrawn,
      isAnimating: rafId !== 0,
      dpr,
      width,
      height,
      particleCount,
      visible,
    }),
    dispose() {
      disposed = true;
      stopLoop();
      ro?.disconnect();
      io?.disconnect();
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      Object.values(geo).forEach(disposeMesh);
      disposeMesh(tubeMesh);
      gl.deleteBuffer(quadBuf);
      gl.deleteBuffer(lineBuf);
      gl.deleteBuffer(particlePosBuf);
      gl.deleteBuffer(particleSizeBuf);
      gl.deleteProgram(progSurface);
      gl.deleteProgram(progLine);
      gl.deleteProgram(progPoint);
      gl.deleteProgram(progSprite);
      canvas.remove();
    },
  };
}
