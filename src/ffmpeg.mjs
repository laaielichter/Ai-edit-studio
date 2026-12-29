import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { DATA_ROOT, PROJECT_ROOT, StudioError } from './paths.mjs';
import { runProcess } from './process.mjs';

function pathCandidates(name, envName) {
  const extension = process.platform === 'win32' ? '.exe' : '';
  const executable = `${name}${extension}`;
  const candidates = [
    process.env[envName],
    path.join(DATA_ROOT, 'tools', 'ffmpeg', 'bin', executable),
    path.join(PROJECT_ROOT, 'tools', 'ffmpeg', 'bin', executable),
    // Homebrew's complete build is keg-only (not on PATH); the plain "ffmpeg" formula has no text rendering.
    ...(process.platform === 'darwin' ? ['/opt/homebrew/opt/ffmpeg-full/bin', '/usr/local/opt/ffmpeg-full/bin'].map(dir => path.join(dir, executable)) : []),
  ].filter(Boolean);

  for (const directory of (process.env.PATH ?? '').split(path.delimiter)) {
    if (directory) candidates.push(path.join(directory, executable));
  }
  return [...new Set(candidates.map((candidate) => path.resolve(candidate)))];
}

/** How to get an FFmpeg build with everything the editor uses (libx264, drawtext, libass) on this OS. */
export function ffmpegInstallHint(platform = process.platform) {
  if (platform === 'darwin') return 'Install the complete build: brew install ffmpeg-full (the plain "ffmpeg" formula cannot draw text or captions).';
  if (platform === 'win32') return 'Install it: winget install Gyan.FFmpeg';
  return 'Install it with your package manager (e.g. sudo apt install ffmpeg).';
}

function findExecutable(name, envName) {
  for (const candidate of pathCandidates(name, envName)) {
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch {
      // Try the next fixed candidate.
    }
  }
  throw new StudioError(
    'DEPENDENCY_MISSING',
    `${name} was not found. ${ffmpegInstallHint()} Or put it in ${path.join(DATA_ROOT, 'tools', 'ffmpeg', 'bin')}.`,
  );
}

/** FFmpeg 7+ reads option values from files ("-/filter_complex file"); FFmpeg 9 removed -filter_complex_script. */
export const supportsFileOptions = versionText => { const m = String(versionText).match(/ffmpeg version n?(\d+)\./); return m ? Number(m[1]) >= 7 : true; };
const fileOptionCache = new Map();
/** Arguments that load a filter graph from a file, for this FFmpeg build (version checked once per binary). */
export function filterComplexFile(file, ffmpeg) {
  if (!fileOptionCache.has(ffmpeg)) {
    const r = spawnSync(ffmpeg, ['-hide_banner', '-version'], { encoding: 'utf8', windowsHide: true, timeout: 20_000 });
    fileOptionCache.set(ffmpeg, supportsFileOptions(`${r.stdout ?? ''}${r.stderr ?? ''}`));
  }
  return fileOptionCache.get(ffmpeg) ? ['-/filter_complex', file] : ['-filter_complex_script', file];
}

export function findFfmpegTools() {
  return {
    ffmpeg: findExecutable('ffmpeg', 'FFMPEG_PATH'),
    ffprobe: findExecutable('ffprobe', 'FFPROBE_PATH'),
  };
}

function firstLine(value) {
  return String(value ?? '').split(/\r?\n/, 1)[0];
}


/** Last non-empty stderr line from ffprobe/ffmpeg, trimmed for agent messages. */
function probeFailReason(stderr, maxLen = 160) {
  const lines = String(stderr ?? '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
  const last = lines.at(-1) || 'unreadable media';
  return last.length > maxLen ? `${last.slice(0, maxLen - 1)}…` : last;
}

/** Turn a failed ffprobe run into UNSUPPORTED_MEDIA; leave timeout/dependency codes alone. */
function rethrowProbeFailure(error, file) {
  if (error instanceof StudioError) {
    if (error.code === 'PROCESS_TIMEOUT' || error.code === 'DEPENDENCY_MISSING' || error.code === 'PROCESS_SPAWN_FAILED') {
      throw error;
    }
    if (error.code === 'PROCESS_FAILED') {
      const reason = probeFailReason(error.details?.stderr);
      throw new StudioError('UNSUPPORTED_MEDIA', `Cannot read ${file}: ${reason}`, {
        cause: error,
        details: { file, stderr: error.details?.stderr },
      });
    }
  }
  throw error;
}

/**
 * H.264 encoders. NVENC is used by itself when it works. The other hardware encoders are only used when they are asked
 * for (AI_EDIT_STUDIO_ENCODER=amf|qsv|videotoolbox): they are fast, but need more bits than libx264 for the same picture.
 */
export const HARDWARE_ENCODERS = Object.freeze({
  nvenc: { codec: 'h264_nvenc', name: 'NVIDIA NVENC' }, amf: { codec: 'h264_amf', name: 'AMD AMF' },
  qsv: { codec: 'h264_qsv', name: 'Intel Quick Sync' }, videotoolbox: { codec: 'h264_videotoolbox', name: 'Apple VideoToolbox' },
});
/** Encoder options for one render: by quality, or with kbps by size. */
export function encoderOptions(id, { preview = false, kbps = null } = {}) {
  const bits = kbps ? ['-b:v', `${kbps}k`, '-maxrate', `${kbps}k`, '-bufsize', `${kbps * 2}k`] : null;
  if (id === 'nvenc') return bits ? ['-c:v', 'h264_nvenc', '-preset', 'p5', ...bits, '-profile:v', 'high'] : [
    '-c:v', 'h264_nvenc', '-preset', preview ? 'p4' : 'p7', '-tune', 'hq', '-rc', 'vbr', '-cq', preview ? '24' : '18', '-b:v', preview ? '8M' : '30M',
    '-maxrate', preview ? '16M' : '48M', '-bufsize', preview ? '32M' : '96M', '-spatial-aq', '1', '-temporal-aq', '1', '-profile:v', 'high'];
  if (id === 'amf') return ['-c:v', 'h264_amf', '-usage', 'transcoding', '-quality', preview ? 'speed' : 'quality', ...(bits ?? ['-rc', 'cqp', '-qp_i', preview ? '24' : '18', '-qp_p', preview ? '26' : '20']), '-profile:v', 'high'];
  if (id === 'qsv') return ['-c:v', 'h264_qsv', '-preset', preview ? 'veryfast' : 'slower', ...(bits ?? ['-global_quality', preview ? '25' : '19']), '-profile:v', 'high'];
  if (id === 'videotoolbox') return ['-c:v', 'h264_videotoolbox', ...(bits ?? ['-q:v', preview ? '55' : '70']), '-profile:v', 'high'];
  return bits ? ['-c:v', 'libx264', '-preset', 'fast', ...bits, '-profile:v', 'high'] : ['-c:v', 'libx264', '-preset', preview ? 'veryfast' : 'slow', '-crf', preview ? '24' : '18', '-profile:v', 'high'];
}
/** A few real frames with the options of a real render: being in the list of FFmpeg says nothing about the computer. */
export async function tryEncoder(id, tools = findFfmpegTools()) {
  try {
    await runProcess(tools.ffmpeg, ['-hide_banner', '-loglevel', 'error', '-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=60:d=0.2', '-frames:v', '10', ...encoderOptions(id), '-pix_fmt', 'yuv420p', '-f', 'null', '-'], { timeoutMs: 20_000 });
    return null;
  } catch (error) { return error.message; }
}
/** The encoder the person chose with AI_EDIT_STUDIO_ENCODER: auto (default), software, nvenc, amf, qsv or videotoolbox. */
export function encoderChoice(env = process.env) {
  const v = String(env.AI_EDIT_STUDIO_ENCODER ?? '').trim().toLowerCase();
  return v === 'software' || HARDWARE_ENCODERS[v] ? v : 'auto';
}
/** Every hardware encoder this FFmpeg lists, tried on this computer: [{id, name, works, error?}]. */
export async function hardwareEncoders(tools = findFfmpegTools()) {
  const listed = await runProcess(tools.ffmpeg, ['-hide_banner', '-encoders'], { timeoutMs: 30_000, maxOutputBytes: 8 * 1024 * 1024 }), rows = [];
  for (const [id, { codec, name }] of Object.entries(HARDWARE_ENCODERS)) if (`${listed.stdout}${listed.stderr}`.includes(` ${codec} `)) { const error = await tryEncoder(id, tools); rows.push({ id, name, works: !error, ...(error ? { error: firstLine(error) } : {}) }); }
  return rows;
}

export async function inspectFfmpeg({ smokeTest = true, tools = findFfmpegTools(), choice = encoderChoice() } = {}) {
  const inspectOptions = { timeoutMs: 30_000, maxOutputBytes: 8 * 1024 * 1024 };
  const [version, probeVersion, encoders, devices, filters] = await Promise.all([
    runProcess(tools.ffmpeg, ['-hide_banner', '-version'], inspectOptions),
    runProcess(tools.ffprobe, ['-hide_banner', '-version'], inspectOptions),
    runProcess(tools.ffmpeg, ['-hide_banner', '-encoders'], inspectOptions),
    runProcess(tools.ffmpeg, ['-hide_banner', '-devices'], inspectOptions),
    runProcess(tools.ffmpeg, ['-hide_banner', '-filters'], inspectOptions),
  ]);

  const allEncoders = `${encoders.stdout}\n${encoders.stderr}`;
  const allDevices = `${devices.stdout}\n${devices.stderr}`;
  const allFilters = `${filters.stdout}\n${filters.stderr}`;
  const capabilities = {
    h264Nvenc: /\bh264_nvenc\b/.test(allEncoders),
    av1Nvenc: /\bav1_nvenc\b/.test(allEncoders),
    libx264: /\blibx264\b/.test(allEncoders),
    libx265: /\blibx265\b/.test(allEncoders),
    gdigrab: /\bgdigrab\b/.test(allDevices),
    dshow: /\bdshow\b/.test(allDevices),
    drawtext: /\bdrawtext\b/.test(allFilters),
    xfade: /\bxfade\b/.test(allFilters),
    whisper: /\bwhisper\b/.test(allFilters),
    ass: /^\s*\S+\s+ass\s/m.test(allFilters),
    lut3d: /\blut3d\b/.test(allFilters), vidstab: /\bvidstabdetect\b/.test(allFilters) && /\bvidstabtransform\b/.test(allFilters),
    colortemperature: /\bcolortemperature\b/.test(allFilters), deshake: /\bdeshake\b/.test(allFilters),
    // FFmpeg 7+ reads option values from files with "-/option"; older builds need -filter_complex_script.
    fileOptions: supportsFileOptions(`${version.stdout}${version.stderr}`),
  };

  let nvencReady = false;
  let nvencError = null;
  if (smokeTest && capabilities.h264Nvenc) {
    try {
      await runProcess(tools.ffmpeg, [
        '-hide_banner', '-loglevel', 'error',
        '-f', 'lavfi', '-i', 'color=s=640x360:r=60:d=0.15',
        '-frames:v', '3', '-c:v', 'h264_nvenc', '-f', 'null', '-',
      ], { timeoutMs: 20_000 });
      nvencReady = true;
    } catch (error) {
      nvencError = error.message;
    }
  }

  // Which encoder a render uses, and why it is not the one that was asked for.
  let encoder = nvencReady && (choice === 'auto' || choice === 'nvenc') ? 'nvenc' : 'libx264', encoderNote = null;
  if (smokeTest && HARDWARE_ENCODERS[choice] && choice !== 'nvenc') {
    const { codec, name } = HARDWARE_ENCODERS[choice], error = new RegExp(`\\b${codec}\\b`).test(allEncoders) ? await tryEncoder(choice, tools) : `this FFmpeg has no ${codec}`;
    if (error) encoderNote = `${name} was chosen but does not work here; software encoder used. ${firstLine(error)}`; else encoder = choice;
  }

  return {
    tools,
    encoder, encoderNote,
    version: firstLine(version.stdout || version.stderr),
    probeVersion: firstLine(probeVersion.stdout || probeVersion.stderr),
    capabilities: { ...capabilities, nvencReady },
    nvencError,
  };
}

function parseRate(value) {
  if (!value || value === '0/0') return 0;
  const [numerator, denominator = '1'] = String(value).split('/').map(Number);
  return denominator ? numerator / denominator : 0;
}

/**
 * Seek position for the picture at source second `t`. Times are stored in milliseconds, and half of all frame times
 * round up (frame 68 at 30 fps is 2.26667 s → 2.267): FFmpeg then drops that frame and starts one late. Seeking a
 * little over half a millisecond earlier lands on the frame that was meant and never on the one before it.
 */
export const pictureSeek = t => Math.max(0, Number(t) - 0.0006).toFixed(4);

export async function probeMedia(file, tools = findFfmpegTools()) {
  let result;
  try {
    result = await runProcess(tools.ffprobe, [
      '-protocol_whitelist', 'file,pipe',
      '-v', 'error',
      '-of', 'json',
      '-show_format',
      '-show_streams',
      file,
    ], { timeoutMs: 60_000, maxOutputBytes: 4 * 1024 * 1024 });
  } catch (error) {
    rethrowProbeFailure(error, file);
  }

  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch (error) {
    throw new StudioError('PROBE_PARSE_FAILED', `ffprobe returned invalid JSON for ${file}.`, { cause: error });
  }

  const videos = (data.streams ?? []).filter(
    (stream) => stream.codec_type === 'video' && Number(stream.disposition?.attached_pic ?? 0) !== 1,
  );
  const video = videos.find((stream) => Number(stream.disposition?.default ?? 0) === 1) ?? videos[0];
  const audio = data.streams?.find((stream) => stream.codec_type === 'audio');
  const duration = Number(data.format?.duration ?? video?.duration ?? 0);
  if (!video || !Number.isFinite(duration) || duration <= 0) {
    throw new StudioError('UNSUPPORTED_MEDIA', `No usable video stream found in ${file}.`);
  }

  const dolby = video.side_data_list?.find(d => Number.isInteger(d.dv_profile));
  return {
    file: path.resolve(file),
    duration,
    size: Number(data.format?.size ?? 0),
    bitrate: Number(data.format?.bit_rate ?? 0),
    format: data.format?.format_name ?? '',
    video: {
      index: video.index,
      codec: video.codec_name ?? '',
      width: Number(video.width ?? 0),
      height: Number(video.height ?? 0),
      fps: parseRate(video.avg_frame_rate || video.r_frame_rate),
      pixelFormat: video.pix_fmt ?? '',
      colorTransfer: video.color_transfer ?? '',
      colorPrimaries: video.color_primaries ?? '', colorSpace: video.color_space ?? '',
      ...(dolby ? { dolbyVision: Number(dolby.dv_profile) } : {}),
    },
    audio: audio ? {
      index: audio.index,
      codec: audio.codec_name ?? '',
      sampleRate: Number(audio.sample_rate ?? 0),
      channels: Number(audio.channels ?? 0),
    } : null,
  };
}

/** A still image as a 60-second virtual source: width/height from ffprobe, no audio. */
export async function probeStill(file, tools = findFfmpegTools(), seconds = 60) {
  let result;
  try {
    result = await runProcess(tools.ffprobe, ['-protocol_whitelist', 'file,pipe', '-v', 'error', '-of', 'json', '-show_streams', file], { timeoutMs: 30_000, maxOutputBytes: 1024 * 1024 });
  } catch (error) {
    rethrowProbeFailure(error, file);
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch (error) {
    throw new StudioError('PROBE_PARSE_FAILED', `ffprobe returned invalid JSON for ${file}.`, { cause: error });
  }
  const video = data.streams?.find(s => s.codec_type === 'video');
  if (!video || !(Number(video.width) > 0) || !(Number(video.height) > 0)) throw new StudioError('UNSUPPORTED_MEDIA', `No usable image in ${file}.`);
  return { file: path.resolve(file), duration: seconds, still: true, size: 0, bitrate: 0, format: 'image',
    video: { index: video.index, codec: video.codec_name ?? '', width: Number(video.width), height: Number(video.height), fps: 0, pixelFormat: video.pix_fmt ?? '', colorTransfer: '', colorPrimaries: '', colorSpace: video.color_space ?? (/^(rgb|bgr|gbr|pal)/.test(video.pix_fmt ?? '') ? 'gbr' : '') }, audio: null };
}

export async function probeAudio(file, tools = findFfmpegTools()) {
  let result;
  try {
    result = await runProcess(tools.ffprobe, ['-v', 'error', '-protocol_whitelist', 'file,pipe', '-show_format', '-show_streams', '-of', 'json', file], { timeoutMs: 30000, maxOutputBytes: 1024 * 1024 });
  } catch (error) {
    rethrowProbeFailure(error, file);
  }
  let data;
  try {
    data = JSON.parse(result.stdout);
  } catch (error) {
    throw new StudioError('PROBE_PARSE_FAILED', `ffprobe returned invalid JSON for ${file}.`, { cause: error });
  }
  const stream = data.streams?.find(s => s.codec_type === 'audio');
  const duration = Number(data.format?.duration ?? stream?.duration);
  if (!stream || !Number.isFinite(duration) || duration <= 0) throw new StudioError('INVALID_AUDIO', `No usable audio found in ${file}.`);
  return { duration, channels: stream.channels };
}

export async function verifyVideo(file, tools = findFfmpegTools()) {
  const probe = await probeMedia(file, tools);
  await runProcess(tools.ffmpeg, [
    '-hide_banner', '-loglevel', 'error', '-xerror', '-protocol_whitelist', 'file,pipe', '-i', file,
    '-map', `0:${probe.video.index}`, '-map', '0:a?', '-f', 'null', '-',
  ], { timeoutMs: 30 * 60_000, maxOutputBytes: 4 * 1024 * 1024 });
  return probe;
}
