# What came in each version

The highlights per version, newest first. The [README](../README.md) has the newest one, and every change is in the
[CHANGELOG](../CHANGELOG.md).

## 0.22 — free, all of it, true colours and HDR10

- **No paid parts, no key, no account** — the paid online music is gone; composing on your own computer stays. Your agent can run on a
  free model on your own computer too.
- **HDR10 in 4K for TVs**, next to HLG, and 10 bit to the end for stabilised shots and nested edits.
- **True colours** — photos, phone clips and old footage get the same colours next to each other, with every FFmpeg, and the frames your
  agent looks at show the colours of the video.

## 0.21 — the app

- **A free app for Windows and Mac** — FFmpeg inside, nothing else to install. Your clips stay where they are.
- **An assistant next to the timeline** — on a free model on your computer, or the Claude Code or key you already have. Every
  answer that changes the edit can be undone with one click.
- **Your agents connected with one click** — Claude Code, Codex, Claude Desktop and Cursor.

## 0.20 — edits inside edits

- **Nested edits** — turn shots into one clip that is a project of its own, or put a whole project in another one. Change the inside and
  every video that uses it follows, framed again for 9:16.
- **HDR in and out** — footage of phones and cameras goes straight in; export in real 10-bit HDR when you want it.
- **Moving masks**, and thumbnails with the colour of the edit.

## 0.19 — colour and effects

- **Effect layers** — 21 effects and 17 looks on a shot, a stretch or the whole edit, with keys, fades and masks.
- **Pro colour** — curves, eight colour families and wheels per shot; save a grade as a .cube LUT.
- **Free layers and volume points** — place, turn, fade, move and blend layers; draw the sound of a shot louder and softer.
- **See it before you render** — live on the monitor, or the exact frame with `studio_frame {at}`.

## 0.18 — camera points

- **Move and zoom freely inside a shot** — set points for zoom and place; the camera glides between them. They stay right
  after a trim, a split or a speed change, and hidden areas stay covered.

## 0.17 — craft

- **Less room echo** — for a voice in a hollow room. Measured from the recording, taken out on this computer, same timing.
- **Finds the face cam, map or score** — what stands still while the game moves goes on top of your 9:16 crop in one click.
- **Cuts that flow** — the check of the render also looks at every cut: colour jumps, hops and movement that turns around.
- **Scopes** — a waveform and a vectorscope of the monitor, with a line for skin of every tone.
- **Editing memory, if you want it** — off by default. It learns what you keep changing after an auto-edit, shows it, and
  forgets it when you say so. Settings only, on this computer only.
- **AMD, Intel and Apple encoders** — on request, tried before they are used.

## 0.16 — evidence

- **Why is this shot here?** — for every shot: who made it, the rule that picked it, and what was measured. In the Shot tab,
  or `studio_timeline {explain:true}`. What is not known is left out, not made up.
- **Versions that really differ** — auto-edit can make up to two more versions with another order, pace or opening, measured
  side by side in one table. Merge the one you like into your edit.
- **On top in 9:16** — show a face cam, map or score again above or below the vertical crop. Hidden areas stay hidden there.
- **Every text is checked** — `studio_watch` now measures all texts, the opening and end title, the label and up to 60
  captions, and says how much of the screen text it covered.

## 0.15 — in control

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
  [benchmark](../BENCHMARKS.md), which you can run yourself. Why these five: [COMPETITION.md](../COMPETITION.md). What is next:
  [ROADMAP.md](../ROADMAP.md).

## 0.14 — watch and fix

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
  Guide: [docs/WATCH.md](WATCH.md).

## 0.13 — retakes, censor, split screen, green screen and a ship gate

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

## 0.12 — captions, chapters and a friendlier CLI

- **SRT and VTT from the timeline** (`studio_export_timeline`) that follow cuts, speed changes and caption offsets;
  full renders embed MP4 chapters, and the chapters export warns when YouTube would ignore the list.
- **Exact frame rates** — 23.976, 29.97 and 59.94 fps keep their rate in EDL, FCPXML and OTIO (drop-frame timecode
  for 29.97 and 59.94).
- **CLI** — `node cli.mjs studio <tool> --help` lists a tool's arguments, each one a kebab-case flag.

## 0.11 — story documents

- **One JSON document, one video** (`studio_apply`) — generated scenes (title, counter, bars, terminal, chips,
  end card) and your own footage, timed in beats at the music's BPM, with safe areas for Story, Reels, TikTok and
  Shorts. A dry run returns the beat schedule and warnings without rendering.
  Follow the [story tutorial](STORY.md) to render one of three sample stories.

## 0.10 — music engine

- **Compose music for your edit** (Audio tab → *Compose music*, or `studio_music`): an original track in one of six
  styles (pop drop, trap, house, lo-fi, synthwave, cinematic trailer), made on this computer from synthesised
  instruments — no samples, no internet, free to use. It is exactly as long as your edit, its drops land exactly on
  your cuts (or markers named *drop*) and it ends with a final hit on the last frame. Same seed = same track, *New
  variation* = a new melody and groove. The beat grid is exact, so *Snap cuts to beat* uses the real beats. Optional
  stems (drums, bass, music, effects).
- **Your own music** stays one click away (*Choose…*), including tracks you made with Suno, Udio and the like.
- Fixes: a sound-effects track that could fill the disk, filter scripts FFmpeg 4.x could not read, stretched history
  cards, clipped right-panel tabs, the start screen's tool count, a review tip that ignored timeline texts.

## 0.9 — polish

- **Look** — LUTs (six built-in looks or your own .cube, with strength), automatic colour and camera matching per
  shot, and stabilisation of shaky shots (two-pass vid.stab, measured once).
- **Sound** — music cut on bar lines so it ends exactly with your edit, repair of hum, clicks, clipping and noise,
  shots made equally loud, locally made sound effects (whoosh, hit, pop, riser…), stems for mixing, and pauses that
  play faster instead of being cut.
- **Talking heads** — zooms on emphasis or slow push-ins, B-roll placed where its name is said, a progress bar and
  subscribe/link pop-ups.
- **Workflows** — one action over many projects, and two versions side by side as one video.

## 0.8 — long edits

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

## 0.7

- **Animated captions** — karaoke, pop, highlight marker or one word at a time, word-accurate from the transcript,
  rendered with libass in your brand colours and font; live preview in the editor.
- **Clip finder** — long video → the best self-contained clips (sentence-aligned), one ready project per clip, renders queued.
- **Layers** — B-roll cutaways and picture-in-picture above the edit; the main sound keeps playing.
- **Sound & motion** — J/L cuts per shot, punch-in zooms on the beat, stepped speed ramps, freeze frames.
- **Pro audio** — voice enhance (de-noise, presence, de-ess) and a master loudness target (−14 LUFS by default).
- **For agents** — render QC (LUFS, peak, black/frozen, silence), a render queue, long-poll `studio_wait`, live SSE events
  and recipes (multi-step workflows in one call).

## 0.6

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
