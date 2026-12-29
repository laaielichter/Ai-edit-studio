// Music engine entry for the studio: compose in a worker thread, on this computer.
import { Worker } from 'node:worker_threads';
import { StudioError } from '../paths.mjs';
import { styleList, MOODS, MUSIC_ENGINE_VERSION } from './engine.mjs';

export { styleList, MOODS, MUSIC_ENGINE_VERSION };

/** Compose + render in a worker; resolves with { file, report, stems }. */
export function composeToFile(spec, out, { timeoutMs = 10 * 60_000 } = {}) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./worker.mjs', import.meta.url), { workerData: { spec, out } });
    const timer = setTimeout(() => { worker.terminate(); reject(new StudioError('MUSIC_TIMEOUT', 'Composing took too long.')); }, timeoutMs);
    worker.once('message', m => { clearTimeout(timer); worker.terminate(); if (m.ok) resolve({ file: out, report: m.report, stems: m.stems }); else reject(new StudioError('MUSIC_FAILED', `Music could not be made: ${m.error}`)); });
    worker.once('error', e => { clearTimeout(timer); reject(new StudioError('MUSIC_FAILED', `Music could not be made: ${e.message}`)); });
  });
}
