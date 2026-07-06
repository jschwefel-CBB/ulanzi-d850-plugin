// Key-face palette + geometry — the single source of truth shared by the live
// renderer and the build-time face generator (scripts/gen-key-faces.mjs parses
// PALETTE out of this file so static and live faces never drift).
//
// House style (verified against Ulanzi's shipping marketplace packs — see
// ulanzi-docs AUTHORING.md §6.1): idle keys are a dark slate #1E2A2E (NOT pure
// black) with an off-white / function-color glyph, so faces sit natively next to
// first-party plugins. An "active" key floods with the function color and draws a
// dark 'ink' glyph.
//
// This plugin ships only three faces (AF idle/active + the Focus encoder readout),
// so the two static PNGs per keypad state are pre-composed by gen-key-faces.mjs and
// referenced from manifest States[]. The encoder shows a text label, not a flooded
// tile, so it needs no active PNG.

// Physical key-face geometry (px). GLYPH_PX ~61% of KEY_PX matches the reference plugins.
export const KEY_PX = 196;        // standard square key
export const WIDE_PX = 392;       // double-wide LargeItem key (D200X 3_2) = 2 tiles (unused here)
export const GLYPH_PX = 120;      // centered glyph size on a KEY_PX face
export const KEY_RADIUS_PX = 27;  // ~14% rounded corner, matches gen-key-faces.mjs

// Palette. Function color for focus/AF is a calm cyan (a "focus/optics" cue); the
// idle background + glyph inks follow the Ulanzi house style.
export const PALETTE = {
  cyan: '#3A9BD4',   // focus / AF function color
  green: '#35C66B',  // (available; AF-locked affordance if wanted later)
  amber: '#E0902F',  // (available)
  red: '#E5484D',    // (available)
  slate: '#5A626E',  // offline / neutral glyph when the camera is disconnected
  white: '#FFFFFF',
  chalk: '#ECEFF1',  // off-white idle glyph on the slate key (house style)
  bg: '#1E2A2E',     // idle key background — Ulanzi house-style dark slate
  ink: '#101216',    // dark glyph on a color-flooded active key
};

export function colorByName(name, fallback) {
  const key = (name || '').trim().toLowerCase();
  return PALETTE[key] || fallback;
}
