# Roadmap

What exists, what is partly there and what is next. It is written so that the next person or agent can start without
asking. Why these priorities: [COMPETITION.md](COMPETITION.md). Measurements: [BENCHMARKS.md](BENCHMARKS.md).

**✅ works and is tested · 🟡 works, with the gap named · ❌ not built.** ★ = new since 0.15

## Next, in this order

1. **Use more of the graphics card.** Measured on an RTX 5080: final renders are 2.5 to 3 times as fast, but the encoder is
   at most half busy and the decoder does nothing. Try hardware decoding for 4K, always with the software way as fallback,
   and keep it only if the benchmark gets faster with 0 wrong frames. AMD and Intel encoders still need timing.
2. **Search the picture.** Needs a local vision model as an optional install, like whisper.cpp now. Check licence,
   size and speed on a normal PC first. Without it, no claim of "understanding" the picture.
3. **HDR: the last steps.** Export in 10-bit HLG is in since 0.20, since 0.22 also for stabilised shots and nested edits. HDR10 (PQ) is in too. Still to do:
   hardware encoders for HEVC, and a preview in HDR.

Open issues for contributors are on [GitHub](https://github.com/laaielichter/Ai-edit-studio/issues). Do not take an
issue that somebody claimed.

## Product features

| # | Feature | Status | What there is, and the gap |
| --- | --- | --- | --- |
| 1 | AI director | 🟡 | `studio_auto_edit` per platform. Works on motion, sound and words, not on audience or story |
| 2 | Semantic video search | 🟡 | `studio_search`: speech, labels, markers, loud and busy moments. No objects or people |
| 3 | Narrative | 🟡 | Hook, sections, ends mid-sentence. No detection of missing context |
| 4 | Cinematic editing | 🟡 | Shot choice, rhythm, zooms. No composition or eyeline |
| 5 | Several versions | ✅★ | Other order, pace or opening, only when they differ; one table of measurements; merge to take one over |
| 6 | Continuity | ✅★ | Per cut of the render: colour jump, hop, turned movement. 🟡 no props, eyelines or clothes |
| 7 | Subject tracking | ✅★ | `studio_track_subject`: area, crop or the mask of an effect follows. 🟡 no outline of a person, no correcting of single keyframes |
| 8 | Reframing | ✅★ | Follows motion or the subject you point at; face cam, map or score on top (`insets`). a still HUD is found by itself |
| 9 | B-roll | 🟡 | By file name and calm stretches. Not by picture |
| 10 | Colour | ✅★ | Matching, LUTs in and out, white balance, scopes with a skin line, curves, eight colour families, wheels, masks, layers, HDR in and out (HLG and HDR10, 10 bit). 🟡 no nodes, normal exports 8 bit, no Dolby Vision out |
| 11 | Sound repair | ✅★ | Noise, hum, clicks, clipping, levels, room echo |
| 12 | Sound design | 🟡 | Local effects on cuts, titles and zooms. Not on what happens in the picture |
| 13 | Game trailers | 🟡 | Recipe, template, story documents. No recognition of game events |
| 14 | Long to shorts | ✅ | `studio_find_clips`, sentence-aligned |
| 15 | Multicam | 🟡 | Sync by sound, picture follows the speaker. No reaction shots |
| 16 | Motion graphics | ✅ | Story scenes, titles, callouts, templates with variables |
| 17 | Render inspection | ✅★ | `studio_watch`: every text, the fixed titles, up to 60 captions, with the coverage |
| 18 | Repair | ✅ | `studio_watch {action:"fix"}`, takes back what makes it worse |
| 19 | Editing memory | ✅★ | Off by default; settings and pace per platform, visible and removable |
| 20 | Versions | ✅★ | Revisions, diff, restore, copies, merge. 🟡 no visual diff in one step |
| 21 | Timeline | 🟡★ | Frame exact, ripple, snapping, protection, stop and resume, camera points, effect layers, keys for effects, masks, layers and volume, nested edits |
| 22 | Proxies | 🟡 | `studio_proxies`, on request. Not automatic, 8K not tested |
| 23 | Hardware | 🟡★ | NVENC by itself; AMD, Intel and Apple on request; always a fallback. NVENC measured on an RTX 5080. No hardware decoding; AMD, Intel and Apple not timed |
| 24 | Exchange | ✅★ | OTIO, FCPXML, XML and EDL in; OTIO, FCPXML, EDL, CSV, SRT and VTT out. Round trips tested; not opened in the real editors |
| 25 | One click | ✅ | `studio_auto_edit`, or a recipe |

## Agent tools

A new tool costs every agent context, so a wish is first added to an existing tool. The complete list must stay under
90,000 bytes (`test/pro.test.mjs`); 0.20 is at about 89,900, so **the next tool needs shorter descriptions elsewhere**.

| Wish | Where it is |
| --- | --- |
| understand_video, detect_events | 🟡 `studio_analyze`, `studio_highlights` |
| semantic_search | 🟡 `studio_search` |
| analyze_story | 🟡 `studio_review` |
| plan_storyboard | ✅ `studio_plan`, `studio_storyboard`, `studio_apply {dryRun:true}` |
| direct_edit | ✅ `studio_auto_edit` |
| generate_variants, compare_variants | ✅★ `studio_auto_edit {variants}`, `studio_compare` |
| explain_edit | ✅★ `studio_timeline {explain:true}` |
| predict_edit_impact | ✅ `studio_edit {dryRun:true}`, `studio_estimate` |
| track_subject | ✅★ `studio_track_subject` |
| detect_continuity_errors | ✅★ `studio_watch`, `studio_review` |
| match_color | ✅ `studio_color_match` |
| grade, effects, masks, keyframes | ✅★ `studio_effects`, `studio_edit {op:"set", grade}` |
| see_an_edit_before_saving | ✅★ `studio_effects {dryRun, image}`, `studio_frame {at}` |
| restore_audio | ✅ `studio_audio_repair` |
| find_broll | 🟡 `studio_auto_broll {dryRun}` |
| analyze_gameplay | 🟡 `studio_highlights` |
| optimize_pacing | ✅ `studio_fit_duration`, `studio_silence`, `studio_beats` |
| inspect_full_render | ✅★ `studio_watch`, `studio_check` |
| repair_pipeline | ✅ `studio_watch {action:"fix"}` |
| visual_diff | 🟡 `studio_diff` (text), `studio_compare` (video) |
| branch_project | ✅ `studio_duplicate` |
| merge_edits | ✅★ `studio_merge_edits` |
| resume_job | ✅★ `studio_queue {action:"resume"}` |
| benchmark | ✅★ `tools/benchmark.mjs`, for developers, so not an agent tool |
| deliver_project | ✅ `studio_check`, `studio_publish_pack`, recipes |

## Experimental systems

| System | Status | |
| --- | --- | --- |
| Self-critic director | ✅ | `studio_watch`: measurements, not taste |
| Editing tournament | 🟡★ | Versions on one list of measurements, best value per row. The version you take over is counted in the editing memory |
| Evidence-based editing | ✅★ | Per shot: author, rule, measurements |
| Recovery | ✅★ | Tested by killing the server during a render |
| Intent preservation | 🟡★ | Protected shots, merging without silent loss. Written instructions are not checked |

## Rules that do not change

Local first, no accounts, everything free (no paid parts, and nothing that needs a paid service), originals are only read, no runtime dependencies, MIT. No invented
numbers about viewers, virality or quality.
