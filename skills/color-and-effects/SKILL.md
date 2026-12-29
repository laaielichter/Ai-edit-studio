---
name: color-and-effects
description: Colour-grade and add effects with AI Edit Studio — looks, curves, one colour at a time, masks, glow, blur, glitch, hits on the beat, moving layers, volume points. Use when the user wants a video to look better or more cinematic, asks for a grade, a LUT, an effect, an adjustment layer or keyframes, or wants the look of Premiere, After Effects or Resolve.
---

# Colour and effects you have looked at

Effects are layers over the edit. Nothing touches the original, every step is a revision, and one call can show the picture.

1. Look first: `studio_frame {projectId, at:<timeline second>}` shows the edit itself (grade, effects, layers, texts) at any
   second, without a render. Name what is wrong before you change it: too dark, a cast, flat, a distracting background.
2. What exists: `studio_guide {topic:"effects"}` (types, looks, masks, grade settings). Read it once.
3. Correct before you style. One shot: `studio_edit` with
   `{op:"set", clip:"<id>", grade:{exposure, contrast, highlights, shadows, temperature, curves, colors, wheels}}`.
   Shots that must match: `studio_color_match`. Start small: 0.1 to 0.3 is a lot.
4. Then one look, tried without saving:
   ```json
   {"projectId":"…","action":"preset","preset":"teal-orange","dryRun":true,"image":true}
   ```
   Look at the picture. Good: the same call with `revision` and without `dryRun`. Too strong: `amount:0.5`.
5. Only a part of the picture: `mask:{shape:"ellipse", x, y, w, h, feather}` (fractions of the 16:9 frame), `{track:"<id>"}`
   for a subject from `studio_track_subject {use:"follow"}`, `{color:"#2060c0"}` for one colour, `invert:true` for the rest.
6. On the music: `{action:"preset", preset:"beat-punch", on:"beats", every:4}`. `on:"cuts"` or `times:[…]` works too. Hits on
   every beat tire the eye; every fourth beat or only the drop is stronger.
7. Movement: `keys:[[second, amount], …]` on an effect, `mask.keys:[[second, x, y, w, h], …]` on an ellipse or rectangle, `keys:[[second, x, y, size, opacity], …]` on a picture-in-picture layer
   (`update_overlay`), `volume:[[source second, 0–2], …]` on a shot.
8. Check the strongest moment and one quiet moment, in 16:9 and with `previewFormat:"vertical"` when it is posted there. Then
   the quality gate.

- With `clip` a layer stays on that shot through every cut, and its seconds are SOURCE seconds. Without it they are TIMELINE seconds.
- Hide a face or a number with `studio_redact` or `studio_track_subject`, never with a pixelate effect: those are checked.
- Two or three layers look better than eight. Take a layer away with `{action:"remove", id}`, or switch it off with `off:true`.
- Another program needs the grade: `{action:"cube", clip:"<id>"}` writes a .cube file.
