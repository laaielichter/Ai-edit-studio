# Make a video from one story file

An `aes.story/1` document describes the scenes, timing and music for a video.
`studio apply` checks the story or builds it into an editable project.
`studio render` then exports the MP4. The [sample stories](../examples/stories/)
use generated scenes and locally composed music.

## Build and render the four-scene short

Run these commands from the repository root with Node 20 or newer and FFmpeg
with libass. Run `node cli.mjs doctor` to check your setup. The format reference
and the dry run are useful when you want to change a sample.

```sh
node cli.mjs studio guide --topic story
node cli.mjs studio apply --request examples/stories/dry-run-tip.json --dry-run true
```

The request file wraps the document in a top-level `story` key. In this
sample, `hook` is a title, `plan` is a staged terminal, `review` shows three
chips and `end` is an end card. The terminal scene displays the command and
output you provide as text. It does not execute the command.

The dry run returns `duration`, the scene schedule, named `events`, `drops`,
`warnings` and `renderFormat`. The sample is 24 seconds long and has no
warnings. Omit `--dry-run` to build it.

```sh
node cli.mjs studio apply --request examples/stories/dry-run-tip.json
node cli.mjs studio apply --action status --build-id BUILD_ID
```

Replace `BUILD_ID` with the `buildId` from the first response. Repeat the
status command until `status` is `done`. If it is `failed`, read `error`
before trying again. Build status is kept while the local Studio process runs.

Replace the three placeholders below with `projectId`, `revision` and
`renderFormat` from the completed build's `result`. For this sample,
`renderFormat` is `vertical720`; the landscape sample returns `hd`.

```sh
node cli.mjs studio render --project-id PROJECT_ID --revision REVISION --formats RENDER_FORMAT --wait
```

Open the MP4 at `project.exports[].output` in the render response. Watch it
with sound to check the cuts, text and mix before sharing.

## Time scenes to beats

`music.bpm` sets the tempo. At 120 BPM, one beat takes 0.5 seconds. Four
beats make a bar, so the sample's durations of 8, 16, 16 and 8 beats add up
to 12 bars, or 24 seconds. Set `music.style` to compose a soundtrack on
your machine, with no music file to supply.

The dry run's `events` map shows when a moment happens. `review.in` is the
start of the chips scene at beat 24. `hook.l1` is the first title line and
`end.cta` is the end card's call to action when you include a `cta`. A drop can
use `{ "event": "review.in" }` or `{ "beat": 24 }`. Use an event if it
should move with the scene, then check that it still sits on a bar line.
For sound effects, set `sfx[].at` to an event or beat reference. Text overlays use
the same references in `texts[].at`, plus a duration in `beats` or an end in
`until`.

`effects` puts looks and hits over the picture, under the texts:

```json
"effects": [
  { "preset": "teal-orange" },
  { "preset": "dream", "scene": "review" },
  { "preset": "beat-punch", "on": "beats", "every": 4 },
  { "type": "blur", "at": { "beat": 8 }, "beats": 2, "keys": [[0, 0.6], [2, 0]] }
]
```

Without a scene or a time an effect covers the whole video. `on` takes `"beats"`,
`"cuts"`, `"drops"` or a list of moments. Keys count in beats from the start of
the layer. `studio_guide {topic:"effects"}` lists the types, looks and masks.

## Read the warnings

| Warning | What to change |
| --- | --- |
| `READ_TIME` | Give the scene more beats or bring the text or last value in earlier. |
| `SHORT_SHOT` | Lengthen the scene. It lasts less than 0.8 seconds. |
| `DROP_OFF_BAR` | Move the drop to a multiple of four beats. |
| `PARTIAL_BAR` | Adjust the total beat count to end on a whole bar. |
| `TEXT_DISSOLVE` | Use a cut or `fadeblack` between generated text scenes to avoid showing both sets of words at once. |

## Add your own footage

Replace a generated scene with a footage scene. This example uses six
seconds starting at source second 2 at the sample's 120 BPM. Replace the
path with the absolute path to your own clip. On Windows, escape backslashes
in JSON or use forward slashes in the path.

```json
{
  "id": "demo",
  "kind": "footage",
  "source": "/absolute/path/to/demo.mp4",
  "start": 2,
  "beats": 12
}
```

Run the dry run again. It checks that the file exists and the range fits
the clip. Update any references to the old scene ID. Footage has no generated
title or CTA events, so use a beat reference for a moment inside the clip.
