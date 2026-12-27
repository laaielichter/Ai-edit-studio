# Benchmarks

Measured with `tools/benchmark.mjs`, which makes its own test footage, runs the real server and the real FFmpeg, and
reads the finished files back. Nothing here is estimated. What was not run is listed as not run.

```bash
node tools/benchmark.mjs                    # everything, about 5 minutes on 2 cores
node tools/benchmark.mjs --quick            # about 1 minute, without 4K and the long recording
node tools/benchmark.mjs --out result.json  # also write the numbers to a file
```

It works in its own temporary folder and does not touch your projects. Results from other machines are welcome: open an
issue with the `--out` file.

## Version 0.18.0 on a desktop with an RTX 5080, 27 December 2026

Machine: AMD Ryzen 9 7950X3D (16 cores, 32 threads), 64 GB RAM, NVIDIA GeForce RTX 5080 (driver 621.47), Windows,
Node 24.19, FFmpeg 9.0.1. No game was running. Everything was run twice, one after the other: once with the graphics
card encoding (NVENC, what the studio picks by itself) and once with `AI_EDIT_STUDIO_ENCODER=software` (libx264). Full data:
[NVENC](docs/benchmarks/2026-12-27-windows-rtx-5080-nvenc.json) and
[software](docs/benchmarks/2026-12-27-windows-rtx-5080-software.json).

| What | NVENC | Software |
| --- | --- | --- |
| **Render** — 1080p60 → 1080p60 (19.4 s of edit) | **6.3 s** (3.1× real time) | 15.6 s (1.2×) |
| **Render** — 4K60 → 2160p60 (7.4 s of edit) | **7.6 s** (0.98× real time) | 22.9 s (0.32×) |
| **Render** — 200 shots, 720p30 preview | 13.7 s (15× real time) | 15.3 s (13×) |
| **First preview** — 1080p60, from "create" to a finished file | 2.6 s | 2.5 s |
| **First preview** — 4K60 | 2.6 s | 2.4 s |
| **Analysis** — 1080p60 / 4K60 | 1.7 s / 3.2 s | 1.7 s / 3.2 s |
| **Long recording** — 60 minutes at 360p, full analysis | 12.7 s | 12.7 s |
| **Frame precision** — 200 cuts, frames that are not the planned source frame | **0 of 6197** | **0 of 6197** |
| **Sync** — sound against picture, median / p95 | 14.8 / 16.3 ms | 14.8 / 16.3 ms |
| **Tracking** — distance to the real middle, median / p95 | 1.7 / 4.1 px | 1.7 / 4.1 px |
| **Multicam** — two cameras of 5 minutes | 0.3 s, offset 0.02 s off | 0.3 s, offset 0.02 s off |
| **Editing** — 200 shots, one trim saved, median of 20 | 32 ms | 33 ms |
| **Start** — server ready, median of 5 | 90 ms (slowest 331 ms) | 102 ms |
| **Stop** — a running render, until the engine is free | 255 ms | 253 ms |

What this says, and what it does not:

- **Final renders are 2.5 times (1080p60) and 3 times (4K60) as fast with the card.** Each render was timed once. The two
  encoders use their own quality settings, and the picture quality of the two files was not compared.
- **Previews gain nothing from the card.** They are small, and encoding is not what takes the time there.
- **The card is mostly waiting.** During the NVENC run its encoder reached at most 51%, the rest of the card 8%, and its
  video decoder stayed at 0%: the studio decodes and builds the picture on the processor. That is where the next gain is.
- **Video memory** of the whole card, desktop included, went from 1268 to at most 2338 MiB.
- The footage is computer-made. Real camera files can be slower to read.

## Version 0.15.0 on a small cloud machine, 26 December 2026

Machine: 2 cores of an Intel Xeon at 2.30 GHz, 8 GB RAM, Linux, Node 22.24, FFmpeg 6.1.1, **software encoding**
(libx264). This is a small cloud machine, slower than a normal desktop. The full data is in
[docs/benchmarks](docs/benchmarks/2026-12-26-linux-2-core.json).

| What | Result |
| --- | --- |
| **Start** — server ready after launch, median of 5 | 96 ms |
| **Import** — 1080p60, 20 s, project with 3 shots | 86 ms |
| **Import** — 4K60, 8 s, project with 3 shots | 76 ms |
| **First preview** — 1080p60, from "create" to a finished file (19.4 s of edit) | 8.8 s |
| **First preview** — 4K60 (7.4 s of edit) | 6.2 s |
| **Analysis** — 1080p60: scenes, motion and sound | 4.3 s (4.7× real time) |
| **Analysis** — 4K60 | 7.0 s (1.1× real time) |
| **Render** — 1080p60 → 1080p60 | 22.7 s (0.85× real time) |
| **Render** — 4K60 → 2160p60 | 28.9 s (0.26× real time) |
| **Render** — 200 shots, 720p30 preview | 46.4 s (4.5× real time) |
| **Memory** — server and FFmpeg together, peak, 1080p60 render | 671 MiB |
| **Memory** — 4K60 render | 1507 MiB |
| **Frame precision** — 200 cuts, frames that are not the planned source frame | **0 of 6197** |
| **Frame precision** — length of the file against the plan | −0.07 frame |
| **Sync** — sound against picture at 206 flashes, median / p95 | 14.8 / 16.3 ms (one frame is 33.3 ms) |
| **Drift** — last third against first third of the edit | 0.23 ms |
| **Editing** — 200 shots, one trim saved as a revision, median of 20 | 19 ms |
| **Editing** — 200 shots, dry run with timeline and review, median of 20 | 8 ms |
| **Interchange** — 200 shots to FCPXML and back into a new project | 122 ms, 200 shots, same length |
| **Stop** — a running render, until the engine is free | 109 ms |
| **Recovery** — server killed during a render, until it renders again | 181 ms after the restart |
| **Tracking** — one subject through 10 s of 720p | 2.3 s |
| **Tracking** — distance to the real middle of the subject, median / p95 | 1.7 / 3.2 px at 1280 px wide |
| **Long recording** — 60 minutes at 360p, full analysis | 46 s, at most 189 MiB |
| **Multicam** — two cameras of 5 minutes, synchronised by sound | 1.4 s, offset exact to 0.01 s |
| **Agents** — full tool list (71 tools) | 89,247 bytes, about 22k tokens |
| **Agents** — short list (`AI_EDIT_STUDIO_TOOLS=core`, 30 tools) | 46,266 bytes, about 12k tokens |
| **Agents** — answer of `studio_edit` with 200 shots | 1.3 kB (the whole project is 110 kB) |
| **Agents** — calls from raw footage to a checked file | 4, plus one wait per 280 s of rendering |

Token counts are bytes divided by four, not a tokenizer.

### What the frame test found

The first run of this benchmark, on the code before this release, had 413 of 1239 frames that were **one frame late**:
a third of all frames, always by exactly one. Times are stored in milliseconds; frame 68 at 30 fps starts at 2.26667 s
and is stored as 2.267, and FFmpeg then skipped that frame. 0.15.0 seeks a little earlier.
`test/frame-accuracy.test.mjs` guards it.

### How to read the tracking number

The tracking test uses one clear drawn subject on a moving background. It shows that the arithmetic is right. It does
not predict faces in real footage: people turn, blur and walk behind things. Look at the check picture.

## Not run

| Test | Why |
| --- | --- |
| Decoding on the graphics card (NVDEC, CUDA) | The studio does not do that yet |
| AMD AMF, Intel Quick Sync and Apple VideoToolbox | Not timed. AMF passed the short test of `doctor` on this PC; the other two were not available |
| Picture quality of NVENC against libx264 | Not compared |
| Memory of the server and FFmpeg on Windows | The benchmark reads that on Linux only |
| 60 fps playback in the browser preview | Needs somebody at the screen; not part of this script |
| 8K footage | Not part of this script |
| Caption quality (word error rate) | Needs a speech model and a checked transcript |
| Files opened in Premiere Pro, DaVinci Resolve and Final Cut Pro | Not tried. FCPXML was checked against Apple's DTD, and OTIO with the reference library |
| The same tasks in other editors | Not run, so there is no speed comparison with other products here |

Other cards and computers are welcome: run `node tools/benchmark.mjs --out result.json` and open an issue with the file.
