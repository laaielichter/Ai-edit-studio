# What users of video editors run into, and what this studio does about it

Research of 26 December 2026. It exists to choose what to build, not to claim that one editor is better than another.
No other editor was installed or timed for it.

**How to read the sources**

- **[number]** links to a page that was read, listed at the bottom.
- **(site)** names a review site or forum where the complaint was read, without a link to the exact post. Treat these
  as weaker: one or a few people said it.
- **own test** means it was found by testing this studio.
- Reviews show that a problem exists. They do not show how often it happens. Vendor blogs have something to sell.

**Status:** ✅ the studio handles it · 🟡 partly · ❌ not yet · ★ new since 0.15

## 65 concrete problems

### Losing work and waiting

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 1 | Finished edits come back as raw recordings; support cannot restore them | Descript [1][2] | ✅ every change is a revision in a local file |
| 2 | A recording is lost in a cloud service | Descript [3] | ✅ originals are local and only read (the studio does not record) |
| 3 | No history to find out what happened to a project | Descript [2] | ✅ `studio_history`, `studio_diff`, `studio_restore`, with author |
| 4 | An export hangs or fails and has to start again | Descript, Premiere (Capterra, Adobe forum) | ★ `studio_queue {action:"resume"}` keeps finished formats and segments |
| 5 | A long render cannot be stopped cleanly | own test | ★ stop, within about 0.1 s in the benchmark |
| 6 | No idea how long a render still takes | own test | ★ time left, in the editor and for agents |
| 7 | The program crashes during a render of a large timeline | Kdenlive (KDE forum), CapCut (reviews) | ★ carries on after a crash |
| 8 | A small fix means rendering everything again | general | ✅ cached segments, `studio_render_range` |
| 9 | The editor lags with long projects | Descript [4] | ✅ paging and proxies; one trim in 200 shots took 19 ms |
| 10 | Changes of two people overwrite each other | Final Cut Pro has no collaboration (Larry Jordan, TechRadar) | ★ `studio_merge_edits` for copies; ❌ no live co-editing |
| 11 | An agent's change overwrites what the user just did | own test | ✅ revisions with `REVISION_CONFLICT`; ★ merging |

### Automatic editing that gets it wrong

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 12 | Clips stop in the middle of a sentence | OpusClip (G2, reviews) | ✅ sentence-aligned clips; `studio_watch` reports what is left |
| 13 | Automatic clips miss the strong moment or its context | OpusClip [5] | 🟡 ranked on words, sound and motion, not on meaning |
| 14 | A good part of the generated clips is thrown away | OpusClip (reviews: 20–40%) | 🟡 the ranking gives reasons; ★ an optional memory of what you keep |
| 15 | Reframing follows the wrong person | OpusClip (G2) | ★ point at the subject once with `studio_track_subject` |
| 16 | The automatic edit destroys a part that was right | general, own test | ★ protected shots |
| 17 | It is unclear why the AI made a choice | general | ★ per shot: who made it, the rule and the measurements |
| 18 | The AI assistant uses up credits while fixing its own mistakes | Descript [6] | ✅ no credits |
| 19 | The AI result cannot be edited afterwards | general | ✅ every result is an ordinary timeline |
| 20 | Several versions are the same cut with other music | general | ★ another order, pace or opening; too similar versions are not made |
| 21 | Repeated takes must be found by hand | general | ✅ `studio_retakes` |
| 22 | B-roll does not match what is said | Descript [7] | 🟡 matched on file name and label, not on the picture |
| 23 | An agent says "done" without having looked | own test | ✅ `studio_watch`, `studio_check` |

### Tracking, reframing and privacy

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 24 | A blur must be moved by hand to stay on a face | general | ★ blur, pixelate or box that moves along |
| 25 | The tracker drifts off or crashes | Kdenlive [8] | ★ reports confidence and lost parts, shows check pictures; 🟡 look-alikes can still be swapped |
| 26 | AI tracking is only in the paid version | DaVinci Resolve Studio (CineD, RedShark) | ★ included |
| 27 | A thumbnail shows what the video hides | own test | ✅ since 0.14.1, ★ also for moving areas |
| 28 | A hidden area sits elsewhere in the vertical version | own test | ✅ since 0.14.1 |
| 29 | Footage must be uploaded to a company | CapCut terms (press), cloud editors | ✅ everything local |
| 30 | The game HUD falls outside the vertical crop | general | ★ found by itself, shown again on top of the crop |

### Moving a project to another editor

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 31 | Premiere crashes on XML from Resolve | [9][10] | ★ reads that XML itself |
| 32 | Dissolves arrive as plain cuts | Premiere to Resolve [11] | ★ dissolves in FCPXML and OTIO; 🟡 the EDL has cuts with a note |
| 33 | Speed changes come out wrong after OTIO | Premiere [12] | ★ fixed here too: our own export had this error |
| 34 | Position and scale are lost | Resolve to Premiere [13] | 🟡 kept between studios; reported as skipped for others |
| 35 | Missing media is not asked for | Kdenlive [14] | ★ searches `mediaFolder`, lists what is missing |
| 36 | Track order is turned around | Kdenlive to Resolve [14] | ★ tested with layers |
| 37 | There is no cut list out of or into a simple tool | LosslessCut [15] | ★ OTIO, FCPXML, Final Cut Pro XML and EDL |
| 38 | It is not said what was lost in the transfer | general | ★ a list of everything skipped or changed |
| 39 | The exported file is invalid | own test | ★ FCPXML with markers was invalid; now checked against Apple's DTD |
| 40 | No way to bring back an edit that was finished elsewhere | general | ★ import as a new revision of the same project |

### Precision and sound

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 41 | A cut lands one frame off | own test | ★ fixed: 0 of 6197 frames wrong, was a third |
| 42 | Cutting without re-encoding is not frame exact | LosslessCut [16][17] | ✅ frame exact, because it encodes; ❌ no lossless mode |
| 43 | Sound drifts away from the picture | Descript (reviews) | ✅ measured: 0.23 ms over the edit |
| 44 | Shots differ in loudness | general | ✅ `studio_audio_repair`, loudness target |
| 45 | Echo in a room | general | ★ `studio_audio_repair {echo}` |
| 46 | Music stops in the middle of a bar | general | ✅ `studio_music_fit`, `studio_music` |
| 47 | Text disappears under the buttons of the app | general | ✅ `studio_watch`, ★ all texts |
| 48 | The first and last title are not checked | own limit | ★ checked, with the coverage |

### Money, limits and ownership

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 49 | Features move behind a paywall | CapCut (Android Authority, Digital Camera World) | ✅ MIT, no paid part |
| 50 | Watermark or 720p in the free version | VEED (Capterra), Runway, OpusClip [18] | ✅ none |
| 51 | Credits run out halfway | Filmora, VEED, Descript (Capterra) [6] | ✅ none |
| 52 | Scripting is only in the paid version | Resolve 21.1 (CineD) | ✅ MCP, HTTP and CLI for everyone |
| 53 | The tool stops being developed | OpenCut classic, archived (GitHub) | 🟡 open source and documented, one maintainer |
| 54 | The renderer of an "open" tool is closed | OpenEdit (GitHub) | ✅ FFmpeg, all code here |
| 55 | Rendering through a browser is slow | Remotion [19] | ✅ FFmpeg directly |
| 56 | A program needs a heavy computer | Resolve (forums) | 🟡 works on 2 cores; 4K is slow without a graphics card ([measured](BENCHMARKS.md)) |

### Agents

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 57 | A long tool list fills the context | rivals with 85 to 205 tools (their READMEs) | 🟡 73 tools, 22k tokens; short list of 31 |
| 58 | After a broken connection the agent does not know what is done | own test | ★ job status `interrupted` or `stopped`, and resume |

### Colour and effects (added 29 December 2026, for 0.19)

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 59 | The new colour panel misses precise curves and sliders of the old one | Premiere 27 [20] | ★ curves, sliders, colour families and wheels, on a shot or on a layer |
| 60 | The path of a mask does not move with keys | Premiere 27 [20] | ★ a mask follows a tracked subject, and an ellipse or rectangle moves with keys of its own |
| 61 | A tracked mask is lost on the way to the effects program | Premiere to After Effects [20] | ★ no second program: masks, effects and the edit are one timeline |
| 62 | The assistant in the editor cannot key, trim or set levels, and does not hear the sound | Premiere [21] | ★ agents have the same tools as people, including these; measurements of the sound, not hearing |
| 63 | Agents get at the editor later, or only in a preview | Premiere, local MCP announced for early 2027 [22] | ✅ MCP, HTTP and CLI now, for every kind of agent |
| 64 | Automating the editor needs the paid version | Resolve 21.1 [23] | ✅ free, MIT |
| 65 | An agent changes the look without having seen it | own test | ★ a dry run returns the picture; `studio_frame {at}` in about a second |

### Nested edits and HDR (added 29 December 2026, for 0.20)

| # | Problem | Seen at | In the studio |
| --- | --- | --- | --- |
| 66 | A nested sequence made for 16:9 is only cropped in a 9:16 version | own reasoning, not measured in other editors | ★ the shots inside are framed again for every format |
| 67 | An agent that tidies up a part must work in the whole timeline | own test | ★ a nested edit is a project: another agent can work on it, with its own history |
| 68 | HDR from a phone looks grey or is refused | own test (refused until 0.19) | ✅ HLG and PQ become SDR by themselves |
| 69 | HDR export: white titles that blind, colours that shift from the SDR version | own test | ✅ 10-bit HLG; texts and SDR footage keep the look of the normal export; 🟡 no PQ out |

## Matrix

From the pages read for this research and general knowledge of these products; versions change quickly, so check before
you rely on it. A `?` means: not found, not "no". No product in this table except ours was tested by us.

| | Local | Free | Edit by text | Tracking | OTIO / XML in | Agent access |
| --- | --- | --- | --- | --- | --- | --- |
| Premiere Pro | yes | no | yes | yes | yes | ? |
| DaVinci Resolve | yes | partly | yes | paid version | yes | scripting, paid since 21.1 |
| Final Cut Pro | yes | no | ? | yes | FCPXML | ? |
| CapCut | partly | partly | yes | yes | ? | ? |
| Descript | cloud | partly | yes | ? | ? | own assistant |
| OpusClip | cloud | partly | yes | automatic | ? | ? |
| Runway, VEED | cloud | partly | ? | ? | ? | ? |
| Filmora | yes | partly | yes | yes | ? | ? |
| Kdenlive | yes | yes | yes | yes | OTIO | ? |
| Shotcut | yes | yes | ? | yes | ? | ? |
| LosslessCut | yes | yes | no | no | requested [15] | CLI and HTTP |
| Auto-Editor | yes | yes | no | no | FCPXML | CLI |
| Remotion, MoviePy | yes | see licence | no | no | no | code |
| Kinocut | yes | yes | ? | ? | ? | MCP |
| SynthCut | yes | yes (GPL) | ? | yes | OTIO | MCP |
| **AI Edit Studio 0.20** | yes | yes (MIT) | yes | one subject, by pointing | OTIO, FCPXML, XML, EDL | MCP, HTTP, CLI |

Where others clearly do more: colour grading with nodes, HDR10 and Dolby Vision out (Resolve), automatic outlines of people,
thousands of plug-ins and 3D (Premiere, After Effects, Resolve, Final Cut), generated video (Runway), live collaboration (Resolve, Descript), recording (Descript),
lossless cutting (LosslessCut), and years of use by many people. Rushcut was on the list too; nothing reliable was found.

## What was chosen, and why

Impact is our judgement from the problems above. Feasible means: with Node and FFmpeg only, locally, without paid services.

| Improvement | Problems | Feasible | Impact | Priority |
| --- | --- | --- | --- | --- |
| Stop and resume jobs | 4–7, 58 | high | high | **1, built** |
| Bring a timeline in, and correct exports | 31–40 | high | high | **2, built** |
| Track a subject | 15, 24–27 | medium | high | **3, built** |
| Protect a shot | 16 | high | high | **4, built** |
| Merge copies | 10, 11 | medium | medium | **5, built** |
| Check every text, first and last title too | 47, 48 | high | medium | **6, built** |
| Say why each cut was made | 17 | medium | high | **7, built** |
| Variants that really differ, with one comparison | 14, 20 | medium | high | **8, built** |
| Search the picture by meaning | 13, 22 | low: needs a local vision model | high | 9 |
| HUD layout for vertical gameplay | 30 | medium | medium | **10, built** |

The full list with status is in [ROADMAP.md](ROADMAP.md).

## Sources

1. [Trustpilot, Descript](https://uk.trustpilot.com/review/descript.com?page=2)
2. [TrustRadius, Descript, January 2026](https://www.trustradius.com/reviews/descript-2026-01-20-10-27-28)
3. [Vidrush on Descript complaints](https://vidrush.ai/blog/descript-alternative) (a competitor's blog)
4. The same page, on lag and long episodes
5. [Descript on OpusClip alternatives](https://www.descript.com/blog/article/opus-clip-alternatives) (a competitor's blog)
6. [Trustpilot, Descript, page 8](https://uk.trustpilot.com/review/descript.com?page=8)
7. [Trustpilot, Descript (Sweden)](https://se.trustpilot.com/review/descript.com)
8. [KDE bug 469958](https://bugs.kde.org/show_bug.cgi?id=469958)
9. [Adobe: XML from Resolve crashes Premiere](https://community.adobe.com/t5/premiere-pro-bugs/random-xmls-from-davinci-crash-premiere-pro-at-import/idi-p/15584112)
10. [Adobe: cannot import my XML timeline back](https://community.adobe.com/bug-reports-728/p-cannot-import-my-xml-timeline-from-davinci-back-into-premiere-1331126/index4.html)
11. [Adobe: dissolves play as cuts in Resolve](https://community.adobe.com/bug-reports-728/premiere-xml-exports-semantically-suspicious-transition-ratio-values-for-ol-cross-dissolve-1556968)
12. [Adobe: OTIO import and export issues](https://community.adobe.com/bug-reports-733/otio-import-and-export-issues-906377)
13. [Adobe: motion properties disappeared](https://community.adobe.com/bug-reports-728/p-imported-xml-timeline-motion-properties-disappeared-1332074/index2.html)
14. [KDE bug 503692](https://bugs.kde.org/show_bug.cgi?id=503692)
15. [LosslessCut issue 2441](https://github.com/mifi/lossless-cut/issues/2441)
16. [LosslessCut issue 2494](https://github.com/mifi/lossless-cut/issues/2494)
17. [LosslessCut issue 939](https://github.com/mifi/lossless-cut/issues/939)
18. [OpusClip on its own plans](https://www.opus.pro/blog/descript-vs-capcut)
19. [Remotion on performance](https://www.remotion.dev/docs/performance)
20. [Adobe community: a list of bugs in Premiere 2027](https://community.adobe.com/bug-reports-728/adobe-premiere-2027-theres-no-way-to-be-brief-my-bug-list-i-have-encountered-so-far-1660059) (one user)
21. [ProVideo Coalition on the Premiere AI assistant](https://www.provideocoalition.com/premiere-ai-assistant/amp/)
22. [No Film School on Adobe's local MCP](https://nofilmschool.com/adobe-local-mcp-integrations)
23. [No Film School on DaVinci Resolve 21.1](https://nofilmschool.com/davinci-resolve-update-21-1)
