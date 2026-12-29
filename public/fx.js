// Effect layers, masks and pro colour live in the browser monitor (WebGL 2). The colours use the same functions as
// the render (public/effects.js); the other effects are close copies of what FFmpeg does. The render is leading.
import { colorFunction, effectsAt, lutTable, mapBox, maskBoxAt, resolveEffects, shotFraming, trackedBox } from './effects.js';

const KIND = { lut: 0, blur: 1, sharpen: 2, glow: 3, vignette: 4, grain: 5, vhs: 6, rgb: 7, glitch: 8, pixelate: 9, comic: 10, shake: 11, punch: 12, mirror: 13, letterbox: 14, trails: 15 };
const SHAPE = { all: 0, ellipse: 1, rect: 2, linear: 3, polygon: 4 };
const VERTEX = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv = p * 0.5 + 0.5; gl_Position = vec4(p, 0.0, 1.0); }`;
// uv runs from the bottom left; the picture is stored upside down, so y = 1 - uv.y is the distance from the top.
const FRAGMENT = `#version 300 es
precision highp float; precision highp sampler3D;
in vec2 uv; out vec4 color;
uniform sampler2D pic, old; uniform sampler3D lut; uniform vec2 size; uniform int kind, shape, count;
uniform float amount, time, feather, range, invert, useMask, useKey, useLuma; uniform vec4 box; uniform vec3 key; uniform vec2 lumas; uniform vec2 pts[40];
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
float rnd(float n){ return fract(abs(sin(n)) * 43758.5453); }
float noise(vec2 q){ return fract(sin(dot(q, vec2(12.9898, 78.233)) + time * 61.7) * 43758.5453) - 0.5; }
vec3 at(vec2 q){ return texture(pic, clamp(q, vec2(0.001), vec2(0.999))).rgb; }
vec3 soft(vec2 q, float sigma){ // sigma in pixels: a spiral of samples, each from a smaller copy of the picture
  float lod = max(0.0, log2(max(1.0, sigma * 0.55))); vec3 sum = vec3(0.0); float total = 0.0;
  for (int i = 0; i < 40; i++) { float r = sqrt((float(i) + 0.5) / 40.0) * 2.2, a = float(i) * 2.399963, w = exp(-0.5 * r * r); sum += textureLod(pic, clamp(q + vec2(cos(a), sin(a)) * r * sigma / size, 0.001, 0.999), lod).rgb * w; total += w; }
  return sum / total;
}
float edge(vec2 q){ vec2 d = 1.3 / size; float a = luma(at(q + vec2(-d.x, -d.y))), b = luma(at(q + vec2(0, -d.y))), c = luma(at(q + vec2(d.x, -d.y))), e = luma(at(q + vec2(-d.x, 0))), f = luma(at(q + vec2(d.x, 0))), g = luma(at(q + vec2(-d.x, d.y))), h = luma(at(q + vec2(0, d.y))), i = luma(at(q + d)); return length(vec2(c + 2.0 * f + i - a - 2.0 * e - g, g + 2.0 * h + i - a - 2.0 * b - c)); }
float mask(vec3 c){
  vec2 q = vec2(uv.x, 1.0 - uv.y); float m = 1.0; vec2 b = (q - box.xy) / box.zw;
  if (shape == 1) m = smoothstep(0.0, 1.0, (1.0 - length((b - 0.5) * 2.0)) / max(0.004, feather));
  else if (shape == 2) { vec2 d = min(b, 1.0 - b) * box.zw * size; m = smoothstep(0.0, 1.0, min(d.x, d.y) / max(0.6, feather * min(box.z * size.x, box.w * size.y) * 0.5)); }
  else if (shape == 3) m = b.x < 0.0 || b.x > 1.0 ? 0.0 : 1.0 - smoothstep(0.0, 1.0, b.y); // full above the box, gone below it
  else if (shape == 4) { bool inside = false; float near = 1e9; vec2 s = q * size;
    for (int i = 0; i < count; i++) { vec2 a = (box.xy + pts[i] * box.zw) * size, z = (box.xy + pts[(i + 1) % count] * box.zw) * size, e = z - a, w = s - a; near = min(near, length(w - e * clamp(dot(w, e) / max(dot(e, e), 1e-6), 0.0, 1.0))); if ((a.y > s.y) != (z.y > s.y) && s.x < (z.x - a.x) * (s.y - a.y) / (z.y - a.y) + a.x) inside = !inside; }
    float f = max(1.0, feather * min(size.x, size.y) * 0.12); m = smoothstep(-f, f, inside ? near : -near); }
  if (useKey > 0.5) { vec2 k = vec2(dot(key, vec3(-0.1687, -0.3313, 0.5)), dot(key, vec3(0.5, -0.4187, -0.0813))), v = vec2(dot(c, vec3(-0.1687, -0.3313, 0.5)), dot(c, vec3(0.5, -0.4187, -0.0813))); m *= 1.0 - clamp((distance(k, v) / 1.4142 - range) / max(0.02, range * 0.6), 0.0, 1.0); }
  if (useLuma > 0.5) { float y = dot(c, vec3(0.299, 0.587, 0.114)); m *= (lumas.x > 0.0 ? clamp((y - lumas.x) / 0.08, 0.0, 1.0) : 1.0) * (lumas.y < 1.0 ? clamp((lumas.y - y) / 0.08, 0.0, 1.0) : 1.0); }
  return invert > 0.5 ? 1.0 - m : m;
}
void main(){
  float u = min(size.x, size.y) / 1080.0, a = amount; vec2 px = 1.0 / size, q = uv; vec3 c = at(uv), o = c; float mixing = 1.0;
  if (kind == 0) { o = texture(lut, c * (32.0 / 33.0) + 0.5 / 33.0).rgb; mixing = a; }
  else if (kind == 1) o = soft(uv, max(0.01, a * 60.0 * u));
  else if (kind == 2) o = c + (c - soft(uv, 1.6)) * a * 2.2;
  else if (kind == 3) { vec3 g = soft(uv, max(4.0, 38.0 * u)); g = smoothstep(0.35, 1.0, g) * g; o = mix(c, 1.0 - (1.0 - c) * (1.0 - g), min(1.0, a * 1.1)); }
  else if (kind == 4) { float t = length((uv - 0.5) * size) / length(size * 0.5) * (0.15 + a * 0.95); float k = cos(t); o = c * k * k * k * k; }
  else if (kind == 5) o = c + noise(floor(uv * size)) * a * 0.36;
  else if (kind == 6) { float s = 9.0 * u * a + 1.0; vec3 y = vec3(luma(c)); vec3 l = at(uv - vec2(s, 0) * px), r = at(uv + vec2(s, 0) * px); o = vec3(mix(c.r, l.r, 0.8), c.g, mix(c.b, r.b, 0.8)); o = mix(vec3(luma(o)), o, 1.0 - 0.25 * a) * (1.0 - 0.08 * a) + 0.04 * a; if (mod(floor(uv.y * size.y), max(3.0, 4.0 * u)) < 1.0) o *= 1.0 - 0.22 * a; o += noise(floor(uv * size / 2.0)) * 0.16 * a; }
  else if (kind == 7) { vec2 d = vec2(26.0 * u * a, 0) * px; o = vec3(at(uv + d).r, c.g, at(uv - d).b); }
  else if (kind == 8) { float y = 1.0 - uv.y, dx = 0.0, n = floor(time * 11.0);
    for (int k = 1; k < 4; k++) { float h = k == 1 ? 0.05 : k == 2 ? 0.11 : 0.03, y0 = (1.0 - h) * rnd(floor(time * (11.0 + float(k))) * 12.9 + float(k) * 7.1); if (y > y0 && y < y0 + h && rnd(floor(time * 7.0) + float(k) * 9.0) > 0.35) dx = 0.22 * a * (rnd(n * 3.1 + float(k) * 5.0) - 0.5) * 2.0; }
    vec2 b = uv - vec2(dx, 0), d = vec2(18.0 * u * a, 0) * px; o = vec3(at(b + d).r, at(b).g, at(b - d).b); }
  else if (kind == 9) { vec2 cell = vec2(max(2.0, (6.0 + 90.0 * a) * u)) * px; o = textureLod(pic, (floor(uv / cell) + 0.5) * cell, max(0.0, log2(cell.x * size.x) - 1.0)).rgb; }
  else if (kind == 10) { o = smoothstep(0.0, 1.0, floor(c * 4.0 + 0.5) / 4.0); o = mix(vec3(luma(o)), o, 1.25) * (1.0 - smoothstep(0.35, 0.75, edge(uv))); mixing = a; }
  else if (kind == 11) { float z = 1.0 + 0.1 * a; vec2 w = vec2(0.6 * sin(31.4 * time) + 0.3 * sin(53.1 * time + 1.3) + 0.1 * sin(97.0 * time + 4.0), 0.6 * sin(37.7 * time) + 0.3 * sin(47.3 * time + 1.3) + 0.1 * sin(83.0 * time + 4.0)); vec2 room = vec2(0.5 - 0.5 / z); o = at(uv / z + room * (1.0 + w)); }
  else if (kind == 12) o = at((uv - 0.5) / (1.0 + a) + 0.5);
  else if (kind == 13) { o = at(vec2(uv.x < 0.5 ? uv.x : 1.0 - uv.x, uv.y)); mixing = a; }
  else if (kind == 14) { if (min(uv.y, 1.0 - uv.y) < 0.16 * a) o = vec3(0.0); }
  else if (kind == 15) o = max(c, texture(old, uv).rgb * (0.8 + 0.18 * a));
  color = vec4(clamp(mix(c, o, mixing * (useMask > 0.5 ? mask(c) : 1.0)), 0.0, 1.0), 1.0);
}`;

/** A WebGL canvas that shows a picture with effect layers on it. `ok` is false where WebGL 2 is missing. */
export class FxCanvas {
  constructor(canvas) {
    this.canvas = canvas; this.luts = new Map(); this.trail = null;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true });
    this.ok = Boolean(gl) && this.prepare();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.ok = false; });
    canvas.addEventListener('webglcontextrestored', () => { this.luts.clear(); this.trail = null; this.ok = this.prepare(); });
  }
  prepare() {
    const gl = this.gl, program = gl.createProgram();
    for (const [type, text] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type); gl.shaderSource(shader, text); gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) { console.warn('effects preview:', gl.getShaderInfoLog(shader)); return false; }
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program); if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.warn('effects preview:', gl.getProgramInfoLog(program)); return false; }
    gl.useProgram(program);
    this.at = new Proxy({}, { get: (seen, name) => (name in seen ? seen[name] : (seen[name] = gl.getUniformLocation(program, name))) });
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const p = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
    gl.uniform1i(this.at.pic, 0); gl.uniform1i(this.at.lut, 1); gl.uniform1i(this.at.old, 2);
    this.none = this.table(() => [0, 0, 0], 2);
    this.source = this.picture(); this.targets = [this.target(), this.target()]; this.trail = this.target();
    return true;
  }
  picture() {
    const gl = this.gl, texture = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  }
  target() { const gl = this.gl, texture = this.picture(), frame = gl.createFramebuffer(); return { texture, frame, w: 0, h: 0 }; }
  table(fn, size = 33) {
    const gl = this.gl, texture = gl.createTexture(), values = lutTable(fn, size), bytes = new Uint8Array(size ** 3 * 4);
    for (let i = 0, k = 0; i < values.length; i += 3, k += 4) { bytes[k] = values[i] * 255 + 0.5; bytes[k + 1] = values[i + 1] * 255 + 0.5; bytes[k + 2] = values[i + 2] * 255 + 0.5; bytes[k + 3] = 255; }
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, texture); gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, size, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, k, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return texture;
  }
  lut(effect) {
    const key = JSON.stringify([effect.type, effect.settings, effect.color, effect.color2]); let texture = this.luts.get(key);
    if (!texture) {
      texture = this.table(colorFunction(effect));
      if (this.luts.size > 40) { const [old] = this.luts; this.gl.deleteTexture(old[1]); this.luts.delete(old[0]); }
      this.luts.set(key, texture);
    }
    return texture;
  }
  /** `picture` (a canvas) with `steps` on it: [{ effect, amount, phase, box, points }]; box is the mask box in this frame. */
  draw(picture, steps) {
    const gl = this.gl, at = this.at, w = picture.width, h = picture.height;
    if (this.canvas.width !== w || this.canvas.height !== h) { this.canvas.width = w; this.canvas.height = h; }
    gl.viewport(0, 0, w, h); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.source); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    for (const t of [...this.targets, this.trail]) if (t.w !== w || t.h !== h) {
      gl.bindTexture(gl.TEXTURE_2D, t.texture); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t.texture, 0); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); t.w = w; t.h = h;
    }
    gl.uniform2f(at.size, w, h);
    let from = this.source; const list = steps.length ? steps : [{ effect: { type: 'punch' }, amount: 0, phase: 0 }];
    list.forEach((s, i) => {
      const e = s.effect, m = e.mask, color = colorFunction(e), last = i === list.length - 1, to = this.targets[i % 2];
      gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_3D, color ? this.lut(e) : this.none);
      gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.trail.texture); // sampled only by trails
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, from); if (['blur', 'sharpen', 'glow', 'pixelate'].includes(e.type)) gl.generateMipmap(gl.TEXTURE_2D); else gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      if (['blur', 'sharpen', 'glow', 'pixelate'].includes(e.type)) gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.uniform1i(at.kind, color ? 0 : KIND[e.type]); gl.uniform1f(at.amount, s.amount); gl.uniform1f(at.time, s.phase ?? 0);
      gl.uniform1f(at.useMask, m ? 1 : 0);
      if (m) {
        const b = s.box ?? { x: 0, y: 0, w: 1, h: 1 };
        gl.uniform1i(at.shape, SHAPE[m.shape] ?? 0); gl.uniform4f(at.box, b.x, b.y, Math.max(1e-4, b.w), Math.max(1e-4, b.h)); gl.uniform1f(at.feather, m.feather ?? 0.3); gl.uniform1f(at.invert, m.invert ? 1 : 0);
        gl.uniform1i(at.count, m.points?.length ?? 0); if (m.points) gl.uniform2fv(at.pts, new Float32Array(m.points.flat()));
        gl.uniform1f(at.useKey, m.color ? 1 : 0); if (m.color) { gl.uniform3f(at.key, ...[1, 3, 5].map(k => parseInt(m.color.slice(k, k + 2), 16) / 255)); gl.uniform1f(at.range, m.range ?? 0.15); }
        gl.uniform1f(at.useLuma, m.luma ? 1 : 0); if (m.luma) gl.uniform2f(at.lumas, m.luma[0], m.luma[1]);
      }
      const trail = e.type === 'trails';
      gl.bindFramebuffer(gl.FRAMEBUFFER, last && !trail ? null : to.frame); gl.drawArrays(gl.TRIANGLES, 0, 3); from = to.texture;
      if (trail) {
        // The result is also what the next frame trails behind.
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, to.frame); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.trail.frame); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
        if (last) { gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
        gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      }
    });
  }
}

/** The effect layers at timeline second t as steps for FxCanvas.draw, with every mask placed in a frame of `aspect`. */
export function stepsAt({ effects, clips, tracks = [], row, second, t, aspect, srcAspect, vertical }) {
  if (!effects?.length || !row) return [];
  const out = shotFraming(row, second, srcAspect, aspect), ref = shotFraming(row, second, srcAspect, 16 / 9), wide = Math.abs(aspect - 16 / 9) < 0.005;
  return effectsAt(resolveEffects(effects, clips), t).map(({ effect, amount }) => {
    const m = effect.mask?.keys ? { ...effect.mask, ...maskBoxAt(effect.mask, t, effect.ease) } : effect.mask; let box = null;
    if (m?.track) { box = trackedBox(m, tracks.find(k => k.id === m.track), row, second, out); if (!box) box = { x: -9, y: -9, w: 0.001, h: 0.001 }; }
    else if (m && m.shape !== 'all') {
      const base = m.shape === 'polygon' ? { x: 0, y: 0, w: 1, h: 1 } : m; box = wide ? base : mapBox(base, ref, out);
      if (!wide && ['rect', 'linear'].includes(m.shape)) { // an edge on the edge of the monitor stays on the edge
        const x0 = m.x <= 0.001 ? Math.min(0, box.x) : box.x, x1 = m.x + m.w >= 0.999 ? Math.max(1, box.x + box.w) : box.x + box.w, y0 = m.shape === 'rect' && m.y <= 0.001 ? Math.min(0, box.y) : box.y, y1 = m.y + m.h >= 0.999 ? Math.max(1, box.y + box.h) : box.y + box.h; box = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
      }
    }
    return { effect, amount, box, phase: t - effect.at };
  });
}
