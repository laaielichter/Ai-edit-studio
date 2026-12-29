<p align="center"><img src="docs/site/assets/icon.png" alt="AI Edit Studio icon" width="96" height="96"></p>

# AI Edit Studio — Director 0.19
<p align="center"><b>Your footage. Your story. Your studio.</b><br>A local-first video editor for creators and their AI agents.</p>
<p align="center"><a href="https://laaielichter.github.io/Ai-edit-studio/">Project website</a> · <a href="#install-and-start-windows-beta">Get started</a> · <a href="docs/INTEGRATIONS.md">Connect your agent</a> · <a href="CONTRIBUTING.md">Contribute</a></p>

[![Project website](https://img.shields.io/badge/Project_website-Visit-ff603d?style=flat-square)](https://laaielichter.github.io/Ai-edit-studio/) [![CI](https://github.com/laaielichter/Ai-edit-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/laaielichter/Ai-edit-studio/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/License-MIT-202220?style=flat-square)](LICENSE) [![GitHub stars](https://img.shields.io/github/stars/laaielichter/Ai-edit-studio?style=social)](https://github.com/laaielichter/Ai-edit-studio/stargazers)

<a href="https://laaielichter.github.io/Ai-edit-studio/"><img src="docs/site/assets/social-card.png" alt="AI Edit Studio — local-first editing for creators and their AI agents" width="1200"></a>

## One studio. Your final cut.

A **local-first video editor** for creators, game developers and their agents. One engine with a
pro timeline for people and the same 72 tools for agents (MCP, HTTP/OpenAPI, CLI). Your footage never
leaves your machine; originals are only read.

*Formerly Game Trailer Studio. Existing projects, storage paths, `GAME_TRAILER_STUDIO_*` settings and the
`Start-Game-Trailer-Studio.*` scripts keep working. The Dutch history of this README lives in
[docs/README.nl.md](docs/README.nl.md). Hindi quick start: [docs/README.hi.md](docs/README.hi.md).*

## What it does

**New in 0.19 — colour and effects**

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

**New in 0.18 — camera points**

- **Move and zoom freely inside a shot** — set points for zoom and place; the camera glides between them. They stay right
  after a trim, a split or a speed change, and hidden areas stay covered.

**New in 0.17 — craft**

- **Less room echo** — for a voice in a hollow room. Measured from the recording, taken out on this computer, same timing.
- **Finds the face cam, map or score** — what stands still while the game moves goes on top of your 9:16 crop in one click.
- **Cuts that flow** — the check of the render also looks at every cut: colour jumps, hops and movement that turns around.
- **Scopes** — a waveform and a vectorscope of the monitor, with a line for skin of every tone.
- **Editing memory, if you want it** — off by default. It learns what you keep changing after an auto-edit, shows it, and
  forgets it when you say so. Settings only, on this computer only.
- **AMD, Intel and Apple encoders** — on request, tried before they are used.

**New in 0.16 — evidence**

- **Why is this shot here?** — for every shot: who made it, the rule that picked it, and what was measured. In the Shot tab,
  or `studio_timeline {explain:true}`. What is not known is left out, not made up.
- **Versions that really differ** — auto-edit can make up to two more versions with another order, pace or opening, measured
  side by side in one table. Merge the one you like into your edit.
- **On top in 9:16** — show a face cam, map or score again above or below the vertical crop. Hidden areas stay hidden there.
- **Every text is checked** — `studio_watch` now measures all texts, the opening and end title, the label and up to 60
  captions, and says how much of the screen text it covered.

**New in 0.15 — in control**

- **Stop and resume** (`studio_queue`) — stop a render at any moment and continue later, also after a crash. Finished files
  and encoded parts are kept, and you see the time that is left.
- **Open an edit from another editor** (`studio_import_timeline`) — OTIO, FCPXML, Final Cut Pro XML (Premiere, Resolve) and
  EDL, with a list of everything that did not come along. Finish a cut elsewhere and bring it back as a new revision.
- **Follow a subject** (`studio_track_subject`) — point at a face, a licence plate or a car once; a blur, pixelation or box
  moves along, or the vertical crop keeps it in the picture. It reports where it is unsure.
- **Protected shots** — press **P** and no tool, automatic edit or agent cuts, moves or removes that shot.
- **Merge a copy** (`studio_merge_edits`) — let an agent try something in a copy while you edit, then bring it back.
  Conflicts are named, and you choose.
- **Frame-exact cuts, measured** — a third of all cut positions used to land one frame late. Now 0 of 6197 frames in the
  [benchmark](BENCHMARKS.md), which you can run yourself. Why these five: [COMPETITION.md](COMPETITION.md). What is next:
  [ROADMAP.md](ROADMAP.md).

**New in 0.14 — watch and fix**

- **The director's review of the finished render** (`studio_watch`) — an agent cannot see or hear its own result, so
  the studio watches and listens for it. Every text and a sample of the captions are drawn again exactly as the render
  draws them, at the render's own size, so their real place is known. It reports:
  - text and captions that are hard to read against the picture behind them (a measured contrast ratio);
  - text and captions under the interface of TikTok, Reels, Shorts and Stories (9:16 renders), text over captions,
    letters cut off at the edge and text that is on screen too briefly to read;
  - dead air in the final mix and a chopped-off ending;
  - with a transcript, a cut inside a spoken word and an ending in the middle of a sentence.

  Each issue has a time and, where one exists, a fix marked `safe` or `creative`. Everything `studio_check` reports is
  in the same answer, with one score and grade.
- **The finish loop** (`action:"fix"`) — a draft render, watch, the fixes of that pass as one revision, render and watch
  again, until nothing fixable is left (3 passes by default, at most 5). A pass that lowers the score is taken back and
  a fix is never tried twice. It ends with the final render, a before/after contact sheet and the `studio_restore`
  call that undoes the whole loop. `dryRun:true` shows the plan first.
- **Safe means safe** — on its own the loop removes no footage but measured silence, reorders nothing and moves no cut
  except out of a spoken word or to let the last sentence finish; it may move a text or the captions, put them on a
  box or keep a text up longer. Snapping cuts to
  the beat, deleting or trimming a shot for another reason, a fade-out, or a silence cut that a voice-over, a later
  text or layer, or another shot of the same footage depends on are creative: applied only with `apply:"all"`.
- **In the editor and the terminal** — the Check tab has **Watch the render** (*Watch the last render* with a *Go to*
  and a fix button per issue, and *Watch and fix*); `node cli.mjs studio watch --action fix --wait` follows the loop.
- **Limits** — measurements, not taste. Up to 60 captions per render, spread evenly; Shorts and Stories use a generic centred safe box, not the apps' own buttons.
  Guide: [docs/WATCH.md](docs/WATCH.md).

**New in 0.13 — retakes, censor, split screen, green screen and a ship gate**

- **Retakes** (`studio_retakes`) — repeated takes, false starts and stutters are found in the transcript and removed in
  one step; the last take stays (or the first). A dry run lists the pairs first.
- **Censor** (`studio_censor`) — words from a built-in list (English, Dutch) or your own are bleeped or muted, and
  starred in burned-in captions, SRT/VTT files and publish drafts. The ranges follow every later cut.
- **Hide part of the picture** (`studio_redact`) — blur, pixelate or box a face, a licence plate or a name for part
  of the edit. In the editor you drag and resize the area in the monitor. The area stays where you put it; to let it move along, see 0.15.
- **Split screen and green screen** — a layer can take the left, right, top or bottom half of the picture, or lose
  its green or blue background; the monitor shows the key live.
- **Sound as a waveform** — an audiogram for podcasts and voice clips, drawn in your accent colour (Audio tab).
- **Ship gate** (`studio_check`) — one check before you deliver: the edit review, the measured render and the rules
  of a platform (TikTok, Reels, Shorts, story, feed, YouTube, X, LinkedIn, WhatsApp, podcast: length, aspect, file
  size, loudness) give `pass`, a grade from AAA to C and a fix per issue.
- **Before and after the render** — `studio_estimate` predicts render time, file size and disk need per format;
  `studio_convert` makes a GIF, animated WebP, MP3, M4A, WAV or poster image from a render.
- **Finished video back into shots** (`studio_scenes`) — cut a pre-cut video at its measured scene changes.
- **Templates with variables** — `{{name}}` in a story, a list of up to 25 rows, one video per row.
  **Translated captions** (`studio_localize`) land in a copy of the project, replaced or bilingual.
- **Out-of-range values are refused or reported**, not quietly replaced: a transition longer than half the shorter
  neighbouring shot, a comment after the end of the edit, music drops outside the music, a camera listed twice.
- **For agents** — answers carry a compact project summary instead of the whole project, `AI_EDIT_STUDIO_TOOLS=core`
  gives a short MCP tool list, and reads no longer wait behind a long `studio_wait`.

**New in 0.12 — captions, chapters and a friendlier CLI**

- **SRT and VTT from the timeline** (`studio_export_timeline`) that follow cuts, speed changes and caption offsets;
  full renders embed MP4 chapters, and the chapters export warns when YouTube would ignore the list.
- **Exact frame rates** — 23.976, 29.97 and 59.94 fps keep their rate in EDL, FCPXML and OTIO (drop-frame timecode
  for 29.97 and 59.94).
- **CLI** — `node cli.mjs studio <tool> --help` lists a tool's arguments, each one a kebab-case flag.

**New in 0.11 — story documents**

- **One JSON document, one video** (`studio_apply`) — generated scenes (title, counter, bars, terminal, chips,
  end card) and your own footage, timed in beats at the music's BPM, with safe areas for Story, Reels, TikTok and
  Shorts. A dry run returns the beat schedule and warnings without rendering.
  Follow the [story tutorial](docs/STORY.md) to render one of three sample stories.

**New in 0.10 — music engine**

- **Compose music for your edit** (Audio tab → *Compose music*, or `studio_music`): an original track in one of six
  styles (pop drop, trap, house, lo-fi, synthwave, cinematic trailer), made on this computer from synthesised
  instruments — no samples, no internet, free to use. It is exactly as long as your edit, its drops land exactly on
  your cuts (or markers named *drop*) and it ends with a final hit on the last frame. Same seed = same track, *New
  variation* = a new melody and groove. The beat grid is exact, so *Snap cuts to beat* uses the real beats. Optional
  stems (drums, bass, music, effects).
- **Your own music** stays one click away (*Choose…*), including tracks you made with Suno, Udio and the like.
- **Online generation (optional)** with your own ElevenLabs key: only the text prompt and the length are sent.
- Fixes: a sound-effects track that could fill the disk, filter scripts FFmpeg 4.x could not read, stretched history
  cards, clipped right-panel tabs, the start screen's tool count, a review tip that ignored timeline texts.

**New in 0.9 — polish**

- **Look** — LUTs (six built-in looks or your own .cube, with strength), automatic colour and camera matching per
  shot, and stabilisation of shaky shots (two-pass vid.stab, measured once).
- **Sound** — music cut on bar lines so it ends exactly with your edit, repair of hum, clicks, clipping and noise,
  shots made equally loud, locally made sound effects (whoosh, hit, pop, riser…), stems for mixing, and pauses that
  play faster instead of being cut.
- **Talking heads** — zooms on emphasis or slow push-ins, B-roll placed where its name is said, a progress bar and
  subscribe/link pop-ups.
- **Workflows** — one action over many projects, and two versions side by side as one video.

**New in 0.8 — long edits**

- **Segmented, cached renders** — long edits render as finished segments; after a fix only the changed part is
  rendered again, and a short last pass mixes the sound. Render just one part (I/O range) to check a fix.
- **Frame-exact cuts** — fixed a drift that let cuts (and with them captions, voice and music) slip later in edits with
  many shots, and an in-point bug from 0.5–0.7 that could start shots slightly early. Re-render older exports.
- **Outline** — chapters anchored to shots: move, delete or grade a whole section; they become YouTube chapters.
- **Search the footage** — find what was said (typo tolerant), labels, markers and strongest moments; insert in one click.
- **Fit to length** — 45 → 30 min or 3:12 → 2:59: pauses, filler words, weakest sentences and shots go first.
- **Script → rough cut**, **audio sync + multicam** (picture follows who talks), **review notes** pinned to shots,
  **proxies** for heavy footage, and **hand-off** to Premiere/Resolve/Avid (EDL), Final Cut/Resolve (FCPXML), OTIO,
  CSV shot lists and YouTube chapters. All in the new **Long** tab and as agent tools.

**New in 0.7**

- **Animated captions** — karaoke, pop, highlight marker or one word at a time, word-accurate from the transcript,
  rendered with libass in your brand colours and font; live preview in the editor.
- **Clip finder** — long video → the best self-contained clips (sentence-aligned), one ready project per clip, renders queued.
- **Layers** — B-roll cutaways and picture-in-picture above the edit; the main sound keeps playing.
- **Sound & motion** — J/L cuts per shot, punch-in zooms on the beat, stepped speed ramps, freeze frames.
- **Pro audio** — voice enhance (de-noise, presence, de-ess) and a master loudness target (−14 LUFS by default).
- **For agents** — render QC (LUFS, peak, black/frozen, silence), a render queue, long-poll `studio_wait`, live SSE events
  and recipes (multi-step workflows in one call).

**New in 0.6**

- **✦ Director mode** — pick a platform (TikTok, Reels, Shorts, feed, YouTube, trailer, vlog, film) and get a finished
  edit: dead air and black removed, strongest hook chosen out of three, transitions, beat sync, captions from speech,
  automatic review fixes, vertical reframe and the platform renders. Optional A/B projects with the other hooks.
- **Edit by text** — local speech recognition (whisper.cpp, optional one-time install), then delete words, filler words
  and long pauses in the transcript, search phrases, or build a paper edit from selected passages. Captions follow.
- **Smart reframe** — for 9:16, 1:1 and 4:5 the crop follows the measured motion per shot and pans when it moves.
- **Publish pack** — thumbnails and covers from the sharpest high-energy frames with your title, clean stills,
  SRT/VTT, YouTube chapters and per-platform title/description/hashtag drafts. Tags that differ only by
  capitalisation share a slot and keep the first spelling. Never posts anything.
- **Brand kits** — logo (position/size/opacity), colours, font, intro and outro, CTA and hashtags; one click or one call.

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

The npm package can be a release behind GitHub: `npm view ai-edit-studio version` shows what npm serves. The
[latest release](https://github.com/laaielichter/Ai-edit-studio/releases/latest) and a source checkout are always current.

**From the download zip:** unzip, double-click `Install-AI-Edit-Studio.cmd` (macOS/Linux: `./install.sh`)
and follow [INSTALL.md](INSTALL.md). It sets up the data folder and connects Claude Code, OpenAI Codex, Claude Desktop
and Cursor in one go.

**From source:**

Requirements: **Node 20+** and an **FFmpeg** build with libx264 (tested with FFmpeg 9.0.1 on Windows and 6.1 on Linux; NVENC used when available).

```powershell
# double-click Start-Game-Trailer-Studio.vbs  (hidden server, opens the browser)
# or:
npm start
node cli.mjs doctor      # checks FFmpeg, encoder, storage and the (optional) speech engine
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
- SDR / H.264 output; 4K is Lanczos upscaling, not AI detail.
- Beta: not yet verified by many outside users. Bug reports are welcome as GitHub issues.

## Made in the open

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
