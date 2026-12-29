// Program/source playback for the browser monitor. Plays ORIGINAL sources clip by
// clip with two alternating <video> elements so cuts land close to the frame.
// Look, captions and titles are CSS approximations; the FFmpeg render is leading.
import { layout, insetBox, cameraAt, layerAt, volumeAt } from './edit-ops.js';
import { FxCanvas, stepsAt } from './fx.js';
import { keyPixels } from './chroma.js';
import { mapCaptions } from './captions.js';
import { t } from './i18n.js';

const LOOKS = {
  neutral: { contrast: 1, saturate: 1, brightness: 0, gray: 0, warm: 0 },
  cinema: { contrast: 1.06, saturate: 0.92, brightness: -0.012, gray: 0, warm: -0.6 },
  vivid: { contrast: 1.04, saturate: 1.14, brightness: 0, gray: 0, warm: 0.3 },
  noir: { contrast: 1.1, saturate: 0, brightness: -0.008, gray: 1, warm: 0 },
};
const CSS_BLEND = { screen: 'screen', addition: 'plus-lighter', lighten: 'lighten', multiply: 'multiply', darken: 'darken', overlay: 'overlay', softlight: 'soft-light', difference: 'difference' };
export function cssLook(options = {}, clip = {}) {
  const look = LOOKS[options.look] ?? LOOKS.neutral, s = Number(options.lookStrength ?? 0.7);
  const contrast = (1 + (look.contrast - 1) * s) * Number(clip.contrast ?? 1), saturate = (1 + (look.saturate - 1) * s) * Number(clip.saturation ?? 1);
  const brightness = 1 + (look.brightness * s + Number(options.exposure ?? 0) + Number(clip.brightness ?? 0)) * 2.2;
  const hue = look.warm * s * 4 - Number(clip.temperature ?? 0) * 12;
  const sepia = Math.max(0, Number(clip.temperature ?? 0)) * 0.25;
  return `contrast(${contrast.toFixed(3)}) saturate(${saturate.toFixed(3)}) brightness(${brightness.toFixed(3)})${look.gray ? ` grayscale(${s.toFixed(2)})` : ''}${hue ? ` hue-rotate(${hue.toFixed(1)}deg)` : ''}${sepia ? ` sepia(${sepia.toFixed(2)})` : ''}`;
}

export class Player {
  constructor({ videos, music, narration, stage, overlays, mediaUrl, onTime, onState, onClipChange }) {
    Object.assign(this, { videos, music, narration, stage, overlays, mediaUrl, onTime, onState, onClipChange });
    this.rows = []; this.options = {}; this.cues = [];
    this.mode = 'program'; this.time = 0; this.playing = false; this.rate = 1;
    this.active = 0; this.current = -1; this.liveLook = true; this.liveMusic = true;
    this.source = { index: 0, duration: 0 };
    this.loop = this.loop.bind(this);
    this.bg = stage.querySelector('#stage-bg');
    this.img = stage.querySelector('#stage-img');
    this.still = null; // { row, startedAt, base } while a still image is on screen
    videos.forEach(v => v.addEventListener('seeked', () => { const shot = this.mode === 'program' ? this.rows[this.current] : null; if (shot?.camera?.length && v === this.video) this.moveCamera(v, shot, v.currentTime); this.drawBg(); this.insets(); this.effects(this.time); }));
    stage.querySelector('#stage-layer')?.addEventListener('seeked', () => this.effects(this.time));
    this.img?.addEventListener('load', () => this.effects(this.time));
    videos.forEach(v => { v.muted = false; v.addEventListener('error', () => this.onState?.({ error: t('The browser cannot play this source format. A rendered preview (MP4) does work.') })); });
  }
  get video() { return this.videos[this.active]; }
  get standby() { return this.videos[1 - this.active]; }
  get duration() { return this.mode === 'program' ? (this.rows.at(-1)?.timelineEnd ?? 0) : this.source.duration; }

  setSequence(clips, options, sources) {
    const oldRows = this.rows;
    this.rows = layout(clips); this.clips = clips; this.options = options ?? {}; this.sources = sources ?? [];
    const was = oldRows[this.current], now = this.rows[this.current];
    const same = was && now && was.id === now.id && was.sourceIndex === now.sourceIndex && was.start === now.start && was.end === now.end && (was.speed ?? 1) === (now.speed ?? 1);
    // Same clip, same footage: keep playing and just refresh look, volume and framing.
    if (this.mode === 'program' && same) { this.video.volume = this.volumeFor(now); this.video.muted = this.volumeFor(now) === 0; this.transform(this.video, now); this.video.style.filter = this.liveLook ? cssLook(this.options, now) : 'none'; }
    this.cues = mapCaptions(this.options.captions ?? [], clips, Number(this.options.captionOffset) || 0);
    const musicUrl = this.options.music ? this.mediaUrl('music', 0) : '';
    if (musicUrl && !this.music.src.endsWith(musicUrl)) { this.music.src = musicUrl; this.music.loop = true; }
    if (!musicUrl && this.music.src) { this.music.pause(); this.music.removeAttribute('src'); this.music.load(); }
    const narrationUrl = this.options.narration ? this.mediaUrl('narration', 0) : '';
    if (narrationUrl && !this.narration.src.endsWith(narrationUrl)) this.narration.src = narrationUrl;
    if (!narrationUrl && this.narration.src) { this.narration.pause(); this.narration.removeAttribute('src'); this.narration.load(); }
    if (this.mode === 'program') {
      if (this.time > this.duration) this.time = Math.max(0, this.duration - 0.01);
      if (!this.playing) this.seek(this.time, { quiet: true });
      else if (!same) this.current = -1; // re-resolved on the next animation frame
    }
    this.applyLook();
  }

  applyLook() {
    const row = this.rows[this.current];
    const filter = this.liveLook && this.mode === 'program' ? cssLook(this.options, row ?? {}) : 'none';
    for (const v of this.videos) v.style.filter = filter;
  }

  setMode(mode, sourceIndex = this.source.index) {
    this.pause();
    this.mode = mode;
    if (mode === 'source') {
      const s = this.sources?.[sourceIndex];
      if (!s) return;
      this.source = { index: sourceIndex, duration: s?.duration ?? 0, time: this.source.index === sourceIndex ? this.source.time ?? 0 : 0 };
      if (s.still) {
        for (const v of this.videos) v.classList.add('hidden-video');
        if (this.img) { this.img.src = new URL(this.mediaUrl('source', sourceIndex), location.href).href; this.img.hidden = false; this.img.style.filter = 'none'; this.transform(this.img, null); }
        this.still = { row: null, startedAt: performance.now(), base: this.source.time };
      } else {
        this.still = null; if (this.img) this.img.hidden = true;
        this.load(this.video, this.mediaUrl('source', sourceIndex), this.source.time, null);
        this.standby.classList.add('hidden-video'); this.video.classList.remove('hidden-video');
      }
      this.transform(this.video, null); this.video.playbackRate = 1; this.video.volume = 1; this.video.muted = false;
      this.time = this.source.time;
    } else {
      this.current = -1; this.seek(this.time, { quiet: true });
    }
    this.applyLook(); this.overlay(this.time); this.drawBg();
    this.onTime?.(this.time);
  }

  /** Play any served MP4 (e.g. a finished export) in source mode. */
  openUrl(url, onReady) {
    this.pause(); this.mode = 'source'; this.still = null; if (this.img) this.img.hidden = true;
    this.source = { index: -1, duration: 0, time: 0, url };
    this.load(this.video, url, 0, () => { this.source.duration = this.video.duration || 0; onReady?.(); this.onTime?.(0); });
    this.standby.classList.add('hidden-video'); this.video.classList.remove('hidden-video');
    this.transform(this.video, null); this.video.playbackRate = 1; this.video.volume = 1; this.video.muted = false;
    for (const v of this.videos) v.style.opacity = '1';
    this.applyLook(); this.overlay(0); this.drawBg();
  }

  load(video, url, time, onReady) {
    const absolute = new URL(url, location.href).href;
    const seek = () => { try { video.currentTime = Math.max(0, time); } catch { /* not seekable yet */ } onReady?.(); };
    if (video.src !== absolute) {
      video.src = absolute; video.dataset.url = absolute;
      video.addEventListener('loadedmetadata', seek, { once: true });
    } else if (video.readyState >= 1) seek();
    else video.addEventListener('loadedmetadata', seek, { once: true });
  }

  transform(video, clip) {
    if (!clip || clip.framing !== 'fill') { video.style.objectFit = 'contain'; video.style.transform = clip?.mirror ? 'scaleX(-1)' : ''; video.style.objectPosition = ''; video.style.transformOrigin = ''; return; }
    if (clip.camera?.length) { this.moveCamera(video, clip, video.readyState >= 1 ? video.currentTime : clip.start); return; }
    const fx = (clip.focusX ?? 0.5) * 100, fy = (clip.focusY ?? 0.5) * 100;
    video.style.objectFit = 'cover'; video.style.objectPosition = `${fx}% ${fy}%`;
    video.style.transformOrigin = `${fx}% ${fy}%`;
    const z0 = clip.zoom ?? 1, z1 = clip.zoomEnd ?? z0, flip = clip.mirror ? ' scaleX(-1)' : '';
    const ex = (clip.focusXEnd ?? clip.focusX ?? 0.5) * 100, ey = (clip.focusYEnd ?? clip.focusY ?? 0.5) * 100;
    video.style.transition = 'none';
    video.style.transform = `scale(${z0})${flip}`;
    const panning = ex !== fx || ey !== fy;
    if ((z1 !== z0 || panning) && this.playing) {
      const seconds = Math.max(0.05, ((clip.end - clip.start) / (clip.speed || 1)) / (this.rate || 1));
      // Smart-reframe pan: the crop eases from focus to focusEnd, like the render (smoothstep).
      requestAnimationFrame(() => {
        video.style.transition = `transform ${seconds.toFixed(2)}s linear, object-position ${seconds.toFixed(2)}s ease-in-out`;
        video.style.transform = `scale(${z1})${flip}`;
        if (panning) { video.style.objectPosition = `${ex}% ${ey}%`; video.style.transformOrigin = `${ex}% ${ey}%`; }
      });
    }
  }

  /** Camera points: the crop of this very frame, set again on every frame while the shot plays. */
  moveCamera(video, clip, second) {
    const c = cameraAt(clip, Math.max(clip.start, Math.min(clip.end, second))), place = `${(c.focusX * 100).toFixed(2)}% ${(c.focusY * 100).toFixed(2)}%`;
    Object.assign(video.style, { transition: 'none', objectFit: 'cover', objectPosition: place, transformOrigin: place, transform: `scale(${c.zoom})${clip.mirror ? ' scaleX(-1)' : ''}` });
  }

  clipIndexAt(t) {
    const rows = this.rows; if (!rows.length) return -1;
    const i = rows.findIndex(r => t >= r.visibleStart - 1e-4 && t < r.visibleEnd - 1e-4);
    return i < 0 ? rows.length - 1 : i;
  }

  volumeFor(row) {
    const own = row ? volumeAt(row, row.start + (this.time - row.timelineStart) * (row.speed || 1)) : 1;
    const gain = own * Number(this.options.gameGain ?? 1);
    return Math.max(0, Math.min(1, gain));
  }

  /** Show the frame at timeline (program) or source time without playing. */
  seek(t, { quiet = false } = {}) {
    if (this.mode === 'source') {
      this.time = Math.max(0, Math.min(t, this.source.duration - 0.01)); this.source.time = this.time;
      if (this.still) this.still = { ...this.still, startedAt: performance.now(), base: this.time };
      else { try { this.video.currentTime = this.time; } catch { /* metadata pending */ } }
      if (!quiet) this.onTime?.(this.time);
      return;
    }
    if (!this.rows.length) return;
    this.time = Math.max(0, Math.min(t, this.duration - 0.001));
    const i = this.clipIndexAt(this.time), row = this.rows[i];
    const sourceTime = row.start + (this.time - row.timelineStart) * (row.speed || 1);
    this.showClip(i, sourceTime);
    if (this.playing) this.syncAudio(true);
    this.overlay(this.time);
    if (!quiet) this.onTime?.(this.time);
  }

  showClip(i, sourceTime) {
    const row = this.rows[i];
    const url = new URL(this.mediaUrl('source', row.sourceIndex), location.href).href;
    if (this.sources?.[row.sourceIndex]?.still) {
      for (const v of this.videos) { v.pause(); v.classList.add('hidden-video'); }
      if (this.img) {
        if (this.img.src !== url) this.img.src = url;
        this.img.hidden = false; this.img.style.filter = this.liveLook ? cssLook(this.options, row) : 'none';
        this.transform(this.img, row);
      }
      this.still = { row, startedAt: performance.now(), base: sourceTime };
      if (this.current !== i) { this.current = i; this.onClipChange?.(i); }
      this.preload(i + 1);
      return;
    }
    this.still = null; if (this.img) this.img.hidden = true;
    let target = this.video;
    if (this.current !== i && this.standby.dataset.url === url && this.standby.dataset.clip === row.id) { this.active = 1 - this.active; target = this.video; }
    this.load(target, url, sourceTime, () => { if (this.playing && target === this.video) target.play().catch(() => {}); });
    target.dataset.clip = row.id ?? String(i);
    target.playbackRate = (row.speed || 1) * this.rate;
    target.volume = this.volumeFor(row); target.muted = this.volumeFor(row) === 0;
    this.transform(target, row);
    target.style.filter = this.liveLook ? cssLook(this.options, row) : 'none';
    target.classList.remove('hidden-video'); this.standby.classList.add('hidden-video');
    if (this.standby !== target) this.standby.pause();
    if (this.current !== i) { this.current = i; this.onClipChange?.(i); }
    this.preload(i + 1);
  }

  preload(i) {
    const row = this.rows[i]; if (!row || this.sources?.[row.sourceIndex]?.still) return;
    const v = this.standby;
    this.load(v, this.mediaUrl('source', row.sourceIndex), row.start, null);
    v.dataset.clip = row.id ?? String(i);
  }

  play(rate = 1) {
    if (!this.duration) return;
    this.rate = rate;
    if (this.mode === 'program' && this.time >= this.duration - 0.05) this.seek(0, { quiet: true });
    this.playing = true;
    if (this.still) {
      const row = this.rows[this.current];
      const base = this.mode === 'source' ? this.source.time : row ? row.start + (this.time - row.timelineStart) * (row.speed || 1) : this.still.base;
      this.still = { ...this.still, startedAt: performance.now(), base };
    }
    const row = this.rows[this.current];
    this.video.playbackRate = (this.mode === 'program' ? (row?.speed || 1) : 1) * rate;
    if (!this.still) this.video.play().catch(() => {});
    if (this.mode === 'program') this.syncAudio(true);
    cancelAnimationFrame(this.raf); this.raf = requestAnimationFrame(this.loop);
    this.onState?.({ playing: true });
  }
  pause() {
    this.playing = false; cancelAnimationFrame(this.raf);
    for (const v of this.videos) v.pause();
    this.music.pause(); this.narration.pause();
    this.onState?.({ playing: false });
  }
  toggle() { if (this.playing) this.pause(); else this.play(1); }

  syncAudio(force = false) {
    const t = this.time, o = this.options;
    if (this.liveMusic && o.music && this.music.src && this.rate === 1) {
      const d = this.music.duration || Infinity;
      const want = (Number(o.musicTrimStart || 0) + t) % d;
      this.music.volume = Math.max(0, Math.min(1, Number(o.musicGain ?? 0.24) * 1.6));
      if (force || Math.abs(this.music.currentTime - want) > 0.18) { try { this.music.currentTime = want; } catch { /* pending */ } }
      if (this.music.paused) this.music.play().catch(() => {});
    } else this.music.pause();
    if (this.liveMusic && o.narration && this.narration.src && this.rate === 1 && t >= Number(o.narrationStart || 0)) {
      const want = Number(o.narrationTrimStart || 0) + t - Number(o.narrationStart || 0);
      this.narration.volume = Math.max(0, Math.min(1, Number(o.narrationGain ?? 1)));
      if (want < (this.narration.duration || Infinity)) {
        if (force || Math.abs(this.narration.currentTime - want) > 0.2) { try { this.narration.currentTime = want; } catch { /* pending */ } }
        if (this.narration.paused) this.narration.play().catch(() => {});
      } else this.narration.pause();
    } else this.narration.pause();
  }

  loop() {
    if (!this.playing) return;
    const v = this.video;
    if (this.mode === 'source' && this.still) {
      this.time = Math.min(this.source.duration, this.still.base + (performance.now() - this.still.startedAt) / 1000 * this.rate); this.source.time = this.time;
      if ((this.sourceStop != null && this.time >= this.sourceStop) || this.time >= this.source.duration) { this.pause(); this.sourceStop = null; }
      this.onTime?.(this.time);
    } else if (this.mode === 'source') {
      this.time = v.currentTime; this.source.time = this.time;
      if (this.sourceStop != null && this.time >= this.sourceStop) { this.pause(); this.sourceStop = null; }
      if (v.ended) this.pause();
      this.onTime?.(this.time);
    } else if (this.still) {
      const row = this.rows[this.current];
      const elapsed = (performance.now() - this.still.startedAt) / 1000 * this.rate;
      const sourceTime = this.still.base + elapsed * (row.speed || 1);
      const switchAt = row.end - (row.overlapOut / 2) * (row.speed || 1);
      if (sourceTime >= switchAt) {
        if (this.current + 1 >= this.rows.length) { this.time = this.duration; this.pause(); this.onTime?.(this.time); return; }
        const next = this.rows[this.current + 1];
        this.time = next.visibleStart;
        this.showClip(this.current + 1, next.start + (next.overlapIn / 2) * (next.speed || 1));
        if (!this.still) this.video.play().catch(() => {});
      } else this.time = row.timelineStart + (sourceTime - row.start) / (row.speed || 1);
      this.syncAudio(false); this.overlay(this.time); this.onTime?.(this.time);
    } else {
      const row = this.rows[this.current];
      if (!row) {
        const i = this.clipIndexAt(this.time);
        if (i < 0 || this.time >= this.duration - 0.01) { this.pause(); return; }
        const r = this.rows[i];
        this.showClip(i, r.start + (this.time - r.timelineStart) * (r.speed || 1));
        if (!this.still) this.video.play().catch(() => {});
        this.raf = requestAnimationFrame(this.loop);
        return;
      }
      const t = row.timelineStart + Math.max(0, v.currentTime - row.start) / (row.speed || 1);
      const switchAt = row.end - (row.overlapOut / 2) * (row.speed || 1);
      if (v.currentTime >= switchAt - 0.012 || v.ended) {
        if (this.current + 1 >= this.rows.length) { this.time = this.duration; this.pause(); this.onTime?.(this.time); return; }
        const next = this.rows[this.current + 1];
        this.time = next.visibleStart;
        this.showClip(this.current + 1, next.start + (next.overlapIn / 2) * (next.speed || 1));
        if (!this.still) this.video.play().catch(() => {});
      } else this.time = Math.min(t, row.timelineEnd);
      const now = this.rows[this.current]; if (now?.volume?.length && !this.still) { const v = this.volumeFor(now); this.video.volume = v; this.video.muted = v === 0; }
      this.syncAudio(false);
      this.overlay(this.time);
      if ((this.frameCount = (this.frameCount ?? 0) + 1) % 3 === 0) this.drawBg();
      this.onTime?.(this.time);
    }
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Blurred fill behind 'fit' shots, as the vertical/social renders do. */
  drawBg() {
    const c = this.bg; if (!c) return;
    const v = this.video, row = this.mode === 'program' ? this.rows[this.current] : null;
    const want = this.mode === 'program' && row && row.framing !== 'fill' && v.videoWidth && Math.abs(c.clientWidth / Math.max(1, c.clientHeight) - v.videoWidth / v.videoHeight) > 0.05;
    c.hidden = !want; if (!want) return;
    if (c.width !== 64) { c.width = 64; c.height = Math.round(64 * c.clientHeight / Math.max(1, c.clientWidth)) || 36; }
    const ctx = c.getContext('2d'); const scale = Math.max(c.width / v.videoWidth, c.height / v.videoHeight);
    const w = v.videoWidth * scale, h = v.videoHeight * scale;
    try { ctx.drawImage(v, (c.width - w) / 2, (c.height - h) / 2, w, h); } catch { /* frame not ready */ }
  }
  resizeBg() { if (this.bg) { this.bg.width = 0; this.drawBg(); } this.insets(); }

  /** B-roll / picture-in-picture preview: one muted video element that follows the timeline. */
  layer(t) {
    const el = this.layerEl ??= this.stage.querySelector('#stage-layer');
    if (!el) return;
    const program = this.mode === 'program' && this.rows.length;
    const o = program ? (this.options.overlays ?? []).find(x => t >= x.at && t < x.at + (x.end - x.start)) : null;
    if (!o) { if (!el.hidden) { el.hidden = true; el.pause(); } this.keyLayer(null, el); return; }
    const url = new URL(this.mediaUrl('source', o.sourceIndex), location.href).href;
    if (el.src !== url) el.src = url;
    el.className = `stage-layer ${o.mode} ${o.position}${o.key ? ' keyed-source' : ''}`;
    this.keyLayer(o, el); this.placeLayer(el, o, t); if (this.keyEl && o.key) this.placeLayer(this.keyEl, o, t);
    el.style.setProperty('--layer-size', `${Math.round((o.size ?? 0.32) * 100)}%`);
    el.style.filter = this.liveLook ? cssLook(this.options, {}) : 'none';
    el.hidden = false;
    const want = o.start + (t - o.at);
    if (el.readyState >= 1 && Math.abs(el.currentTime - want) > (this.playing ? 0.3 : 0.04)) { try { el.currentTime = want; } catch { /* not seekable yet */ } }
    if (this.playing && el.paused) el.play().catch(() => {}); else if (!this.playing && !el.paused) el.pause();
  }

  /** Strength, mixing and free place of a layer, as in the render. */
  placeLayer(el, o, t) {
    const l = layerAt(o, t - o.at), free = o.mode === 'pip' && l.x !== null, wide = this.stage.clientHeight > this.stage.clientWidth ? 1.6 : 1;
    Object.assign(el.style, { opacity: el === this.layerEl && o.key ? '' : String(l.opacity), mixBlendMode: CSS_BLEND[o.blend] ?? '',
      left: free ? `${l.x * 100}%` : '', top: free ? `${l.y * 100}%` : '', right: free ? 'auto' : '', bottom: free ? 'auto' : '', width: free ? `${Math.min(2, l.size * wide) * 100}%` : '',
      transform: free ? `translate(-50%, -50%)${o.rotate ? ` rotate(${o.rotate}deg)` : ''}` : o.rotate ? `rotate(${o.rotate}deg)` : '' });
  }

  /** Effect layers and the pro colour of the shot: the picture of the monitor drawn again on a canvas, with them on it. */
  effects(t) {
    const canvas = this.fxEl ??= this.stage.querySelector('#stage-fx'); if (!canvas) return;
    const row = this.mode === 'program' && this.liveLook ? this.rows[this.current] : null, W = this.stage.clientWidth, H = this.stage.clientHeight;
    const media = this.still ? this.img : this.video, mw = media?.videoWidth || media?.naturalWidth, mh = media?.videoHeight || media?.naturalHeight;
    const wanted = row && W && (row.grade || (this.options.effects?.length && !this.bypass));
    if (!wanted) { if (!canvas.hidden) canvas.hidden = true; return; }
    if (!mw || (!this.still && media.readyState < 2)) return; // keep the last picture while the next frame loads
    const second = this.still ? row.start + (t - row.timelineStart) * (row.speed || 1) : media.currentTime;
    const steps = this.bypass ? [] : stepsAt({ effects: this.options.effects, clips: this.clips, tracks: this.options.tracks, row, second, t, aspect: W / H, srcAspect: mw / mh });
    if (!steps.length && (!row.grade || this.bypass)) { if (!canvas.hidden) canvas.hidden = true; return; }
    const fx = this.fxView ??= new FxCanvas(canvas); if (!fx.ok) { canvas.hidden = true; return; }
    const k = Math.min(1.5, window.devicePixelRatio || 1, 1280 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), c = this.compEl ??= document.createElement('canvas');
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
    const g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.filter = 'none'; g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    try {
      if (this.bg && !this.bg.hidden) { g.filter = `blur(${Math.round(w / 60)}px) brightness(.72)`; g.drawImage(this.bg, -w * 0.04, -h * 0.04, w * 1.08, h * 1.08); }
      // The crop, zoom and pan of this very moment, read from the styles the monitor uses (they may be in transition).
      const css = getComputedStyle(media), at = css.objectPosition.split(' ').map(v => (v.endsWith('%') ? parseFloat(v) / 100 : 0.5)), [ox, oy] = css.transformOrigin.split(' ').map(parseFloat), m = new DOMMatrix(css.transform === 'none' ? '' : css.transform);
      const s = css.objectFit === 'cover' ? Math.max(W / mw, H / mh) : Math.min(W / mw, H / mh), dw = mw * s, dh = mh * s;
      g.filter = css.filter && css.filter !== 'none' ? css.filter : 'none';
      g.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0]).translate(ox, oy).multiply(m).translate(-ox, -oy));
      g.drawImage(media, (W - dw) * at[0], (H - dh) * (at[1] ?? 0.5), dw, dh);
      g.setTransform(k, 0, 0, k, 0, 0); g.filter = 'none';
      const layer = this.layerEl && !this.layerEl.hidden ? (this.keyEl && !this.keyEl.hidden ? this.keyEl : this.layerEl) : null;
      const gradeStep = row.grade && !this.bypass ? [{ effect: { type: 'grade', settings: row.grade }, amount: 1, phase: 0 }] : [];
      if (layer && gradeStep.length) { fx.draw(c, gradeStep); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(canvas, 0, 0); g.setTransform(k, 0, 0, k, 0, 0); gradeStep.length = 0; }
      if (layer) this.drawLayer(g, layer, W, H);
      fx.draw(c, [...gradeStep, ...steps]);
    } catch { return; /* frame not ready */ }
    canvas.style.opacity = this.video.style.opacity || '1'; canvas.hidden = false;
  }
  drawLayer(g, el, W, H) {
    const lw = el.videoWidth || el.width, lh = el.videoHeight || el.height; if (!lw) return;
    const css = getComputedStyle(el), w = el.offsetWidth, h = el.offsetHeight, m = new DOMMatrix(css.transform === 'none' ? '' : css.transform), s = Math.max(w / lw, h / lh), blend = css.mixBlendMode;
    g.save(); g.globalAlpha = Number(css.opacity); g.globalCompositeOperation = blend === 'normal' ? 'source-over' : blend === 'plus-lighter' ? 'lighter' : blend;
    g.translate(el.offsetLeft + w / 2, el.offsetTop + h / 2); g.transform(m.a, m.b, m.c, m.d, m.e, m.f); g.beginPath(); g.rect(-w / 2, -h / 2, w, h); g.clip();
    g.filter = css.filter && css.filter !== 'none' ? css.filter : 'none'; g.drawImage(el, -lw * s / 2, -lh * s / 2, lw * s, lh * s); g.filter = 'none';
    if (parseFloat(css.borderTopWidth) > 0) { g.strokeStyle = '#ffffffdd'; g.lineWidth = 4; g.strokeRect(-w / 2, -h / 2, w, h); }
    g.restore();
  }

  /**
   * Green screen in the monitor: the layer is drawn on a canvas with its key colour made transparent, the way the
   * render's chromakey does it (distance in the colour plane; `keySimilarity` is fully clear, `keyBlend` the soft edge).
   */
  keyLayer(o, video) {
    const canvas = this.keyEl ??= this.stage.querySelector('#stage-key');
    if (!canvas) return;
    if (!o?.key) { if (!canvas.hidden) canvas.hidden = true; cancelAnimationFrame(this.keyFrame); this.keyFrame = 0; return; }
    canvas.className = `stage-layer ${o.mode} ${o.position} keyed`;
    canvas.style.setProperty('--layer-size', `${Math.round((o.size ?? 0.32) * 100)}%`);
    canvas.style.filter = video.style.filter;
    canvas.hidden = false;
    this.keyOf = o;
    if (!this.keyFrame) { const loop = () => { this.keyFrame = canvas.hidden ? 0 : requestAnimationFrame(loop); this.drawKey(canvas, video); }; this.keyFrame = requestAnimationFrame(loop); }
  }
  drawKey(canvas, video) {
    const o = this.keyOf;
    if (!o || !video.videoWidth || video.readyState < 2) return;
    // A small picture is enough for a preview and keeps the per-pixel loop cheap.
    const w = Math.min(480, video.videoWidth), h = Math.max(2, Math.round(w * video.videoHeight / video.videoWidth));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let image;
    try { ctx.clearRect(0, 0, w, h); ctx.drawImage(video, 0, 0, w, h); image = ctx.getImageData(0, 0, w, h); } catch { return; }
    keyPixels(image.data, o.key, o.keySimilarity ?? 0.3, o.keyBlend ?? 0.08);
    ctx.putImageData(image, 0, 0);
  }

  /** Outlines of the hidden areas (blur, pixelate, box) that are active at this time. */
  regions(t) {
    const root = this.regionEl ??= this.stage.querySelector('#stage-regions');
    if (!root) return;
    const active = this.mode === 'program' && this.rows.length ? (this.options.regions ?? []).filter(g => t >= (g.start ?? 0) && (g.end == null || t < g.end)) : [];
    const key = active.map(g => `${g.x}|${g.y}|${g.w}|${g.h}|${g.mode}|${g.color}`).join(';');
    if (root.dataset.key === key) return;
    root.dataset.key = key;
    root.replaceChildren(...active.map(g => {
      const box = document.createElement('i'); box.className = g.mode ?? 'blur'; box.dataset.index = String((this.options.regions ?? []).indexOf(g)); box.append(document.createElement('b'));
      Object.assign(box.style, { left: `${g.x * 100}%`, top: `${g.y * 100}%`, width: `${g.w * 100}%`, height: `${g.h * 100}%` });
      if (g.mode === 'box') box.style.background = g.color || '#000000';
      return box;
    }));
  }

  /** Insets of an upright frame (face cam, map, score): the same part of the picture the render shows on top of the crop. */
  insets() {
    const root = this.insetEl ??= this.stage.querySelector('#stage-insets'); if (!root) return;
    const row = this.mode === 'program' ? this.rows[this.current] : null, W = root.clientWidth, H = root.clientHeight, v = this.video;
    const list = row && H > W * 1.1 && v.videoWidth ? (this.options.insets ?? []).filter(g => g.sourceIndex === undefined || g.sourceIndex === row.sourceIndex) : [];
    while (root.childElementCount > list.length) root.lastChild.remove();
    while (root.childElementCount < list.length) root.append(document.createElement('canvas'));
    list.forEach((g, k) => {
      const c = root.children[k], b = insetBox(g, v.videoWidth / v.videoHeight, W, H), w = Math.max(2, Math.round(b.w * W)), h = Math.max(2, Math.round(b.h * H));
      if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      Object.assign(c.style, { left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%`, transform: row.mirror ? 'scaleX(-1)' : '', filter: v.style.filter });
      // The canvas is flipped as a whole for a mirrored shot, so the part is read from the footage as it was filmed.
      try { c.getContext('2d').drawImage(v, g.x * v.videoWidth, g.y * v.videoHeight, g.w * v.videoWidth, g.h * v.videoHeight, 0, 0, w, h); } catch { /* frame not ready */ }
    });
  }

  overlay(t) {
    const shot = this.mode === 'program' ? this.rows[this.current] : null; if (shot?.camera?.length && this.video.readyState >= 1) this.moveCamera(this.video, shot, this.video.currentTime);
    this.layer(t); this.regions(t); this.insets();
    const { title, caption, end, texts } = this.overlays, o = this.options;
    if (texts) {
      const program = this.mode === 'program' && this.liveLook && this.rows.length;
      const active = program ? (o.texts ?? []).filter(x => t >= x.start && t < x.end) : [];
      const key = active.map(x => `${x.start}|${x.text}|${x.style}|${x.position}`).join('\n');
      if (texts.dataset.key !== key) {
        texts.dataset.key = key;
        texts.replaceChildren(...active.map(x => { const n = document.createElement('div'); n.className = `ovtext ${x.style} ${x.position}`; n.textContent = x.text; return n; }));
      }
    }
    const program = this.mode === 'program' && this.liveLook && this.rows.length;
    title.hidden = !(program && o.title && t < 3); if (!title.hidden) title.textContent = o.title;
    const total = this.duration;
    end.hidden = !(program && o.endTitle && t >= Math.max(3, total - 3)); if (!end.hidden) end.textContent = o.endTitle;
    // Progress bar preview (rendered as an accent bar growing over the programme).
    const host = texts?.parentElement;
    if (host) {
      let bar = host.querySelector(':scope > .progressbar');
      if (program && (o.progressBar === 'bottom' || o.progressBar === 'top')) {
        if (!bar) { bar = document.createElement('div'); bar.className = 'progressbar'; host.append(bar); }
        bar.style.width = `${Math.min(100, 100 * t / Math.max(0.1, total))}%`;
        bar.style.top = o.progressBar === 'top' ? '0' : ''; bar.style.bottom = o.progressBar === 'top' ? '' : '0';
      } else bar?.remove();
    }
    const cue = program ? this.cues.find(c => t >= c.start && t < c.end) : null;
    caption.hidden = !cue;
    if (cue) {
      const anim = o.captionAnimation && o.captionAnimation !== 'none' ? o.captionAnimation : '';
      caption.className = `overlay-caption ${o.captionStyle || 'box'} ${o.captionPosition || 'low'}${anim ? ` anim ${anim}` : ''}${o.captionCase === 'upper' ? ' upper' : ''}`;
      if (!anim) {
        if (caption.dataset.text !== cue.text) { caption.replaceChildren(Object.assign(document.createElement('span'), { textContent: cue.text })); caption.dataset.text = cue.text; }
      } else {
        // Word-by-word preview, like the libass render: karaoke/highlight show the line, pop 2–3 words, words one.
        const words = cue.words?.length ? cue.words : [{ start: cue.start, end: cue.end, text: cue.text }];
        let active = words.findIndex((w, i) => t >= w.start && t < (words[i + 1]?.start ?? cue.end)); if (active < 0) active = 0;
        let shown = words.map((w, i) => i);
        if (anim === 'words') shown = [active];
        else if (anim === 'pop') { const size = this.vertical ? 2 : 3; const first = Math.floor(active / size) * size; shown = shown.slice(first, first + size); }
        const key = `${cue.start}|${anim}|${shown.join(',')}|${active}`;
        if (caption.dataset.text !== key) {
          caption.dataset.text = key;
          const line = document.createElement('span');
          for (const i of shown) { const w = document.createElement('b'); w.textContent = words[i].text; if (i === active) w.className = 'on'; line.append(w, ' '); }
          if (anim === 'pop' || anim === 'words') { line.classList.add('pop'); line.style.animation = 'none'; void line.offsetWidth; line.style.animation = ''; }
          caption.replaceChildren(line);
        }
      }
    }
    // Fades: approximate with opacity over the black stage.
    let alpha = 1;
    if (program) {
      const fi = Number(o.fadeIn || 0), fo = Number(o.fadeOut || 0);
      if (fi > 0 && t < fi) alpha = Math.min(alpha, t / fi);
      if (fo > 0 && t > total - fo) alpha = Math.min(alpha, Math.max(0, (total - t) / fo));
    }
    for (const v of this.videos) v.style.opacity = String(alpha);
    this.effects(t);
  }
}
