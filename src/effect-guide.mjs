import { EFFECTS, EFFECT_PRESETS, GRADE_SLIDERS, COLOR_FAMILIES } from '../public/effects.js';

/** What an agent needs to write an effect layer, in one answer. */
export const EFFECT_GUIDE = Object.freeze({
  types: Object.fromEntries(Object.entries(EFFECTS).map(([k, e]) => [k, `${e.about}${e.frame ? '; whole frame, no mask' : ''} (amount ${e.amount})`])),
  presets: Object.fromEntries(Object.entries(EFFECT_PRESETS).map(([k, p]) => [k, `${p.about}${p.on ? ' — needs on or times' : ''}`])),
  effect: '{type, clip?, at?, end?, amount 0–1 | keys:[[second, amount]…], ease:"smooth"|"linear"|"hold", fadeIn?, fadeOut?, mask?, settings? (grade), color? color2? (fill, duotone), label?, off?}. Without clip all seconds are TIMELINE seconds. With clip (a shot id) they are SOURCE seconds and the layer stays on that shot through every later cut. The first layer lies closest to the picture; all lie under texts and captions.',
  mask: '{shape:"ellipse"|"rect" (x, y, w, h as fractions of the 16:9 frame, from the top-left), "linear" (gradient: full at the top edge of the box, gone at the bottom edge), "polygon" (points:[[x,y]…]), "all"; feather 0–1; invert; keys:[[second, x, y, w, h]…] instead of x, y, w, h moves an ellipse or rect (same seconds as at and end, with the ease of the layer); track:"<id of studio_track_subject>" follows the subject, w and h are then multiples of its box; color:"#rrggbb"|"skin" + range 0–1 only that colour; luma:[low, high] only that brightness}. Shape, colour and brightness multiply.',
  settings: `grade settings (also per shot: {op:"set", clip, grade:{…}}), 0 = no change: ${Object.entries(GRADE_SLIDERS).map(([k, x]) => `${k} ${x.min}…${x.max}`).join(', ')}; curves:{curve|red|green|blue:[[in 0–1, out 0–1]…]}; colors:{${Object.keys(COLOR_FAMILIES).join('|')}|skin:{hue, saturation, light −1…1}}; wheels:{shadows|mids|highlights:"#rrggbb", strength}.`,
});
