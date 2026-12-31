<p align="center"><img src="docs/site/assets/icon.png" alt="AI Edit Studio icon" width="96" height="96"></p>

# AI Edit Studio — Director 0.23
<p align="center"><b>The video editor your AI agent can really use. And so can you.</b><br>73 editing tools for any agent, one timeline for people, everything on your own computer. Free, all of it.</p>
<p align="center"><a href="https://laaielichter.github.io/Ai-edit-studio/">Website</a> · <a href="#the-app">Download the app</a> · <a href="#quick-start">Quick start</a> · <a href="docs/INTEGRATIONS.md">Connect your agent</a> · <a href="docs/WHATS-NEW.md">What's new</a> · <a href="CONTRIBUTING.md">Contribute</a> · <a href="docs/GLOSSARY.md">Glossary</a></p>

<p align="center"><a href="https://www.npmjs.com/package/ai-edit-studio"><img src="https://img.shields.io/npm/v/ai-edit-studio?style=flat-square&color=ff603d" alt="npm version"></a> <a href="https://github.com/laaielichter/Ai-edit-studio/actions/workflows/ci.yml"><img src="https://github.com/laaielichter/Ai-edit-studio/actions/workflows/ci.yml/badge.svg" alt="CI"></a> <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-202220?style=flat-square" alt="License: MIT"></a> <a href="https://github.com/laaielichter/Ai-edit-studio/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22"><img src="https://img.shields.io/github/issues/laaielichter/Ai-edit-studio/good%20first%20issue?style=flat-square&label=good%20first%20issues&color=507553" alt="Good first issues"></a> <a href="https://github.com/laaielichter/Ai-edit-studio/stargazers"><img src="https://img.shields.io/github/stars/laaielichter/Ai-edit-studio?style=social" alt="GitHub stars"></a></p>

<a href="https://laaielichter.github.io/Ai-edit-studio/"><img src="docs/site/assets/editor.webp" alt="The editor: a monitor, a timeline with four shots, effect layers, titles and music, and the panel with looks" width="1200"></a>

A **local-first video editor** for AI agents and the people they work with. One engine, the same 73 tools over MCP, HTTP,
OpenAPI and the command line, and a pro timeline in your browser. Your footage never leaves your machine; originals are only read.

## The app

A free app for Windows and Mac. Drop your clips in, edit alone or tell the assistant what you want. FFmpeg is inside, so
there is nothing else to install. No account, no watermark, no subscription.

| | Download | First start |
| --- | --- | --- |
| **Windows** 10 and 11 | [**AI-Edit-Studio-Windows.exe**](https://github.com/laaielichter/Ai-edit-studio/releases/latest/download/AI-Edit-Studio-Windows.exe) | “Windows protected your PC”: choose **More info → Run anyway** |
| **Mac** with an Apple chip (M1 and later) | [**AI-Edit-Studio-Mac-arm64.dmg**](https://github.com/laaielichter/Ai-edit-studio/releases/latest/download/AI-Edit-Studio-Mac-arm64.dmg) | Drag it to Applications and open it once. Then **System Settings → Privacy & Security → Open Anyway** |
| **Mac** with an Intel chip | [**AI-Edit-Studio-Mac-x64.dmg**](https://github.com/laaielichter/Ai-edit-studio/releases/latest/download/AI-Edit-Studio-Mac-x64.dmg) | The same |

The question on the first start is there because the app has no paid certificate from Microsoft or Apple. The installers are built
from this source by [GitHub Actions](.github/workflows/desktop.yml), and `SHA256SUMS.txt` in the
[release](https://github.com/laaielichter/Ai-edit-studio/releases/latest) has their checksums. The Mac app needs macOS 13 or later.

**The assistant** (💬, or the Agent tab) works in the same timeline you see. It runs free on your computer with Ollama or LM Studio. If you
already have Claude Code or a key for Claude, OpenAI or OpenRouter, it can use that instead. The editor needs none of them. Every answer that changes the edit has one
**Undo this**. Other agents on your computer connect with one click: *Connect the agent apps on this computer*.

## Quick start

The app has everything. For the command line and for agents without the app you need [Node.js 20+](https://nodejs.org) and [FFmpeg](https://ffmpeg.org/download.html).

**For an agent** (any MCP client; this line is for Claude Code, the others are in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)):

```bash
claude mcp add ai-edit-studio -- npx -y ai-edit-studio mcp
```

Then ask: *“Make a 30-second vertical cut of the clips in this folder. Golden hour on the first shot, a flash on every beat.”*

**For yourself:**

```bash
npm install -g ai-edit-studio
ai-edit-studio install      # data folder + connects Claude Code, Codex, Claude Desktop and Cursor
ai-edit-studio serve        # opens the editor on http://127.0.0.1:32146
```

No footage yet? [Try the studio without your own footage](docs/TRY-IT.md): make three short test clips and edit them.

More ways to install are [further down](#install-and-start-windows-beta).

## Why agents do well here

| An agent needs | What it gets |
| --- | --- |
| To see its work | `studio_frame`, `studio_storyboard` and `studio_effects` return pictures, also before anything is saved |
| To know if the result is good | `studio_watch` watches and listens to the finished render; `studio_check` gives a grade and a fix per issue |
| To make mistakes safely | every change is a revision with its name on it; dry runs, undo, protected shots, copies that merge back |
| To describe a whole video at once | [story documents](docs/STORY.md): one JSON file with scenes, footage, music and effects, timed in beats |
| Clear answers | stable error codes that say what to do next, long jobs that can be waited for, stopped and resumed |
| To fit any setup | MCP, HTTP, OpenAPI 3.1, CLI and OpenAI function format from one list; a short core list for small models |

## What it does

| | |
| --- | --- |
| **Cut** | ripple, blade, slip, J/L cuts, speed ramps, multicam, edit by transcript, retakes and pauses out |
| **Colour and effects** | 21 effects, 17 looks, curves, colour wheels, masks, subject tracking, LUTs in and out |
| **Layers** | picture-in-picture, split screen, green screen, blend modes, movement with keys |
| **Sound** | music composed on your computer to the length of the edit, beat sync, ducking, voice repair, loudness target |
| **Words** | animated captions, local speech recognition, translated captions, titles, chapters |
| **Privacy** | blur, pixelate or box a face or a plate that moves, bleep words |
| **Deliver** | 16:9, 9:16, 1:1 and 4:5 up to 4K, platform rules, thumbnails and post drafts, timelines from and to Premiere, Resolve and Final Cut Pro |

### New in 0.23: two looks and a first try without footage

- **Two new looks, `horror` and `security-cam`**, and a `shutter` sound for photo moments, by @PhysBY.
- **[Try the studio without your own footage](docs/TRY-IT.md)** — make three short test clips and edit them.

### Since 0.22: free, all of it

- **No paid parts, no key, no account** — music is composed on your own computer, and nothing in the studio asks for money.
- **Your agent can be free too** — connect a model on your own computer (Ollama, LM Studio) with
  [one command](docs/INTEGRATIONS.md#openai-api--responses-api-and-agents-sdk).
- **HDR in 10 bit to the end** — also for stabilised shots and edits inside edits, so skies stay smooth. New: HDR10 in 4K for TVs.
- **True colours** — photos, phone clips and old footage get the same colours next to each other, with every FFmpeg, and the frames
  your agent looks at show the colours of the video.

### Since 0.20: edits inside edits, and HDR in and out

- **An edit in an edit** — select shots, press "Nest selected shots", and they become one clip that you can open again. Or put a whole
  other project in: one intro for ten videos. Change the inside and the next render shows it.
- **Framed again for every format** — in 9:16 the shots inside keep their own 9:16 framing. It is not a crop of a wide picture.
- **HDR footage just works** — HLG and HDR10 from phones and cameras become a normal picture with natural highlights, in the
  editor, thumbnails and renders.
- **Export in real HDR** — 10-bit HLG for HDR screens and YouTube HDR, wide or 9:16. Your grades, effects, texts and logos keep the
  colours of the normal export; only the highlights of HDR footage shine brighter.
- **Masks that move** — give an ellipse or rectangle points in time, and the effect moves along.
- **Thumbnails look like your edit** — covers and stills now have its colour, effects and hidden areas.
- **The same for agents** — `studio_nest` nests, inserts, updates and takes apart; captions and words go along.

### Since 0.19: colour and effects

<p><img src="docs/site/assets/looks/golden-hour.webp" alt="Look: golden hour" width="32%"> <img src="docs/site/assets/looks/day-for-night.webp" alt="Look: day for night" width="32%"> <img src="docs/site/assets/looks/color-pop.webp" alt="Look: one colour" width="32%"></p>

- **Effect layers** — 21 effects (grade, glow, blur, grain, VHS, glitch, shake, punch zoom and more) on a shot, a stretch or the
  whole edit. A layer on a shot stays with it when you cut, move or re-time it. Strength moves with keys and fades.
- **Looks and hits in one click** — 17 presets, from teal and orange to one colour in black and white. Zooms, flashes and glitches
  land on the beats, the cuts or your markers.
- **Only a part of the picture** — draw a mask on the monitor, let it follow a subject, or choose one colour.
- **Pro colour** — highlights, shadows, curves, eight colour families and colour wheels per shot. Save a grade as a .cube LUT.
- **Free layers and volume points** — place, turn, fade and move a layer over the picture with blend modes; draw the sound of a
  shot louder and softer.
- **See it before you render** — the monitor shows it live, and one button (or `studio_frame {at}`) makes the exact frame.
- **The same for agents** — `studio_effects` tries a layer and returns the picture without saving, and story documents take
  `effects` in beats.

Earlier versions: [docs/WHATS-NEW.md](docs/WHATS-NEW.md). What other editors still do better, and what is next:
[COMPETITION.md](COMPETITION.md) and [ROADMAP.md](ROADMAP.md).

**For editors** (open `http://127.0.0.1:32146/`; interface in English or Dutch, switch top right)

- **Timeline** with markers, V1 (filmstrip thumbnails + energy bar), A1 (measured waveform), music (beat grid)
  and text tracks. Drag to reorder, drag edges to ripple-trim, Alt+drag to slip, blade tool, snapping.
- **NLE shortcuts**: Space, J/K/L, I/O, S (cut), Q/W (trim to playhead), Delete (ripple), Alt+←/→, M, N, V/B, Ctrl+Z/S, Ctrl+Enter, `?`.
- **Per shot**: speed, gain, crop/zoom/focus point, **Ken Burns** (zoom → zoom at end), mirror,
  **transitions** (dissolve, dip to black/white, wipes, slides, circle, pixelize, radial), **colour**
  (brightness, contrast, saturation, temperature, sharpen, denoise).
- **On-screen text**: title cards, lower thirds, big social text and notes with fades. Source-timed
  **captions** from your SRT that follow every cut. Three caption styles.
- **Music**: beat detection, snap cuts to the beat, music start offset, ducking under speech.
- **Layers and hidden areas**: B-roll, picture-in-picture, split screen and green screen layers; blurred, pixelated
  or boxed areas you drag in the monitor; sound as a waveform. None of them needs a selected shot.
- **Live quality check**: score, hook strength, jump cuts, flash shots, black frames, caption speed, off-beat cuts — with one-click fixes.
- **Templates** (Shorts hook, game trailer, YouTube teaser, devlog, cinematic, feed post) and **named styles** shared with your agent.
- **History** with author per revision, "what changed?" and non-destructive restore. Agent edits appear live.
- **Exports**: 1080p/1440p/4K, 9:16, 1:1, 4:5 (full frame on a blurred background or your crop) and a WhatsApp version ≤ 16 MiB.
- Long-form: up to **20 minutes**, 200 shots, 24 sources (2 h each). Still images (PNG/JPG/WebP) work as sources.

**For agents** — see **[AGENTS.md](AGENTS.md)**, setup for Claude, Cursor, OpenAI Codex, the OpenAI API, n8n and others in
**[docs/INTEGRATIONS.md](docs/INTEGRATIONS.md)**, and fixes in **[TROUBLESHOOTING.md](TROUBLESHOOTING.md)**.

| Door | Entry |
| --- | --- |
| Claude Code plugin | `/plugin marketplace add <this folder>` → `/plugin install ai-edit-studio@ai-edit-studio` (tools + workflow skills + `video-director` agent) |
| OpenAI Codex | `node cli.mjs codex-setup` (or the Codex plugin in `plugins/ai-edit-studio`) — tools + the same skills |
| OpenAI API | `examples/openai/` (Responses API, Agents SDK); `GET /api/agent/tools?format=openai` |
| MCP (stdio) | `claude mcp add ai-edit-studio -- node mcp.mjs` |
| HTTP | `GET /api/agent/tools`, `POST /api/agent/call`, `POST /api/agent/tools/{name}` |
| OpenAPI 3.1 | `GET /api/openapi.json` |
| CLI | `node cli.mjs studio <tool> --request file.json [--wait]` |

`node cli.mjs studio <tool> --help` lists the flags of one tool. They come from its schema (`--project-id`, `--dry-run`, `--timeout-seconds`, ...) and `--request` still takes the full JSON.

One call from footage to renders: `studio_auto_edit`. Text-based editing: `studio_transcribe`, `studio_transcript`,
`studio_text_edit`. Plus `studio_reframe`, `studio_publish_pack`, `studio_brand`. Atomic `studio_edit` batches on stable clip ids (with `dryRun`), `studio_timeline` + `studio_storyboard`
to see the edit, `studio_review` with machine-applicable fixes, beats, highlights, styles, caption
import, history/diff/restore, duplicate and render. Before delivery: `studio_check` (ship at `pass:true`), or `studio_watch {action:"fix"}` to have the render watched and repaired first.
Every agent change is a revision with the agent's name.

## Install and start (Windows beta)

**With npm** (Node 20+ and FFmpeg needed):

```bash
npm install -g ai-edit-studio
ai-edit-studio install      # data folder + connects Claude Code, Codex, Claude Desktop and Cursor
ai-edit-studio serve        # starts the editor on http://127.0.0.1:32146
```

As an MCP server for an agent, without installing anything first: `claude mcp add ai-edit-studio -- npx -y ai-edit-studio mcp`
(the same command works in Cursor, Claude Desktop and Codex configs). Registry name: `io.github.laaielichter/ai-edit-studio`.

`npm view ai-edit-studio version` shows the version on npm; the same versions are under
[releases](https://github.com/laaielichter/Ai-edit-studio/releases/latest).

**From the download zip:** unzip, double-click `Install-AI-Edit-Studio.cmd` (macOS/Linux: `./install.sh`)
and follow [INSTALL.md](INSTALL.md). It sets up the data folder and connects Claude Code, OpenAI Codex, Claude Desktop
and Cursor in one go.

**From source:**

Requirements: **Node 20+** and an **FFmpeg** build with libx264 (tested with FFmpeg 9.0.1 on Windows and 6.1 on Linux; NVENC used when available).

```powershell
# double-click Start-Game-Trailer-Studio.vbs  (hidden server, opens the browser)
# or:
npm start
node cli.mjs doctor      # checks Node, FFmpeg, encoder, storage and the (optional) speech engine; --json for every detail
node cli.mjs speech-setup --model base   # optional: local speech recognition (whisper.cpp + model, ~200 MB)
```

Use `node cli.mjs --version` (or `-v` or `version`) to print the installed version, or `node cli.mjs -h` for help.

FFmpeg/ffprobe are found on `PATH`, in `tools/ffmpeg/bin` under the app or data folder, or via `FFMPEG_PATH` / `FFPROBE_PATH`.

**Encoder.** NVIDIA NVENC is used by itself when it works, otherwise libx264. `AI_EDIT_STUDIO_ENCODER=amf`, `qsv` or
`videotoolbox` asks for AMD, Intel or Apple, and `software` for libx264. `node cli.mjs doctor` shows what works on your computer.

**Storage.** Projects and renders go to the data folder: the one you chose in the installer, otherwise
`Documents\AI Edit Studio` on Windows and `.studio-data` next to the app on macOS/Linux. To pick another folder:

```powershell
./Start-Game-Trailer-Studio.ps1 -DataRoot 'D:\AI-Edit-Studio'
# or set GAME_TRAILER_STUDIO_DATA_ROOT=<absolute folder>
```

The server binds to `127.0.0.1:32146` only (`GAME_TRAILER_STUDIO_PORT` to change). The old capture console is at `/legacy.html`.

## Honest limits

- Speech recognition only runs locally and needs the optional whisper.cpp install (or bring a transcript). No face
  recognition: reframe follows measured motion, or a subject you point at. The tracker compares pictures, so it can lose a
  subject or swap look-alikes; check the result when privacy depends on it. No generative video, no uploading or publishing.
- Energy, hook, highlights and Director mode use motion, loudness, scene changes, beats and words — not story or taste.
  Post texts in the publish pack are drafts built only from your own title, brief and call to action.
- The browser preview approximates look, colour, effects, text and transitions; the FFmpeg render is leading. **Exact picture**
  in the Effects tab shows one frame of it.
  Formats the browser cannot play (e.g. some MKV/HEVC) still edit fine; watch the rendered preview.
- Timelines from and to other editors were tested with reference libraries and Apple's DTD, not inside Premiere, Resolve or
  Final Cut Pro. Effects and grades of other editors do not come along.
- A graphics card only speeds up the encoding: on an RTX 5080 a final render was 2.5 to 3 times as fast as in software, a
  preview was not faster. AMD, Intel and Apple encoders were not timed ([BENCHMARKS.md](BENCHMARKS.md)).
- SDR / H.264 output, or HDR (HLG, 10-bit HEVC) with the software encoder; 4K is Lanczos upscaling, not AI detail.
- Beta: not yet verified by many outside users. Bug reports are welcome as GitHub issues.

## Made in the open

*Formerly Game Trailer Studio. Existing projects, storage paths, `GAME_TRAILER_STUDIO_*` settings and the
`Start-Game-Trailer-Studio.*` scripts keep working. In Dutch: [docs/README.nl.md](docs/README.nl.md). Hindi quick start:
[docs/README.hi.md](docs/README.hi.md).*

Built and maintained by [laaielichter](https://github.com/laaielichter). Contributions and real-world feedback are welcome.

If AI Edit Studio is useful to you, a ⭐ on [GitHub](https://github.com/laaielichter/Ai-edit-studio) helps other people find it.

Thanks to everyone who has contributed: [@17302513901yh-lang](https://github.com/17302513901yh-lang), [@DaniLlano](https://github.com/DaniLlano), [@Daiyuanranfeng](https://github.com/Daiyuanranfeng), [@rahul05ranjan](https://github.com/rahul05ranjan), [@tnalbant](https://github.com/tnalbant), [@wized2](https://github.com/wized2), [@matiasad](https://github.com/matiasad), [@Aaqibhafeezkhan](https://github.com/Aaqibhafeezkhan), [@versha-singh](https://github.com/versha-singh), [@RealBhupesh](https://github.com/RealBhupesh), [@khizzcr7](https://github.com/khizzcr7) and [@enidchen0125](https://github.com/enidchen0125).

## Development

```bash
node --test                                   # unit tests
node tools/benchmark.mjs --quick              # speed, frame precision and sync on your machine
node tools/verify-beta.mjs <new-dir-under-data-root>
node tools/verify-director.mjs <new-dir-under-data-root>
node tools/verify-director-ui.mjs <playwright/index.mjs> <chrome> <new-dir> <analysed-project-id>
node tools/verify-director06.mjs <new-dir-under-data-root> [port]
node tools/verify-director06-ui.mjs <playwright/index.mjs> <chrome> <new-dir> <analysed-project-id>
node tools/verify-director07.mjs <new-dir-under-data-root> [port]
node tools/verify-director07-ui.mjs <playwright/index.mjs> <chrome> <new-dir> <analysed-project-id>
```

## License

MIT — see [LICENSE](LICENSE). Issues and pull requests are welcome; run `node --test` before sending one.

[Changelog](CHANGELOG.md) · [Roadmap](ROADMAP.md) · [Benchmarks](BENCHMARKS.md) · [Research](COMPETITION.md) · [Privacy](PRIVACY.md) · [Third-party notices](THIRD-PARTY-NOTICES.md) · [Agent guide (EN)](docs/AGENT-GUIDE.en.md) · [Agent guide (NL)](AGENT-GUIDE.md)
