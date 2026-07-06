// gen-key-faces.mjs — build-time asset generator (one task: rasterize key-face PNGs).
//
// UlanziDeck key faces render on the physical LCD at 196x196 (verified against Ulanzi's
// own shipping plugins: every States[].Image is a 196x196 PNG). Our source art is small
// single-color `currentColor` SVGs. This script composes each face declared in
// scripts/key-faces.json into a full 196x196 key-face PNG (dark/coloured rounded key +
// centered recoloured glyph) so the static manifest States[] match what plugin/render.js
// draws live. Colours come from plugin/render.js PALETTE (single source of truth).
//
// Inputs  (data out of code):  scripts/key-faces.json  +  plugin/render.js PALETTE
// Outputs:                     assets/actions/<out>.png  (referenced by manifest States[].Image)
// Tools:                       rsvg-convert (SVG->PNG at exact size) + ImageMagick `magick`
// Run:                         npm run gen:faces   (or: node scripts/gen-key-faces.mjs)

import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'fs';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { tmpdir } from 'os';

const HERE = dirname(fileURLToPath(import.meta.url));
const PLUGIN = join(HERE, '..');
const ACTIONS = join(PLUGIN, 'assets', 'actions');

// --- palette: parse the exact hex map out of plugin/render.js so colours never drift ---
function loadPalette() {
  const src = readFileSync(join(PLUGIN, 'plugin', 'render.js'), 'utf8');
  const block = src.match(/export const PALETTE = \{([\s\S]*?)\};/);
  if (!block) throw new Error('PALETTE not found in plugin/render.js');
  const pal = {};
  for (const m of block[1].matchAll(/(\w+)\s*:\s*'(#[0-9A-Fa-f]{6})'/g)) pal[m[1]] = m[2];
  return pal;
}

function requireTool(bin) {
  try { execFileSync(bin, ['--version'], { stdio: 'ignore' }); }
  catch { throw new Error(`required tool '${bin}' not found on PATH`); }
}

function main() {
  requireTool('rsvg-convert');
  requireTool('magick');

  const palette = loadPalette();
  const spec = JSON.parse(readFileSync(join(HERE, 'key-faces.json'), 'utf8'));
  const { canvas, glyphPct, keyRadiusPct, faces } = spec;
  const glyphPx = Math.round((canvas * glyphPct) / 100);
  const radius = Math.round((canvas * keyRadiusPct) / 100);

  const tmp = mkdtempSync(join(tmpdir(), 'keyfaces-'));
  let n = 0;
  try {
    for (const f of faces) {
      const bg = palette[f.bg];
      const fg = palette[f.fg];
      if (!bg || !fg) throw new Error(`face ${f.out}: unknown palette name bg=${f.bg} fg=${f.fg}`);

      // 1. recolour the glyph SVG (currentColor -> fg hex) then rasterize at glyphPx.
      const svg = readFileSync(join(ACTIONS, `${f.glyph}.svg`), 'utf8').replaceAll('currentColor', fg);
      const svgTmp = join(tmp, `${f.out}.svg`);
      const glyphPng = join(tmp, `${f.out}.glyph.png`);
      writeFileSync(svgTmp, svg);
      execFileSync('rsvg-convert', ['-w', String(glyphPx), '-h', String(glyphPx), svgTmp, '-o', glyphPng]);

      // 2. compose: rounded key of colour bg (canvas x canvas), glyph centered on top.
      const out = join(ACTIONS, `${f.out}.png`);
      execFileSync('magick', [
        '-size', `${canvas}x${canvas}`, 'xc:none',
        '-fill', bg,
        '-draw', `roundrectangle 0,0 ${canvas - 1},${canvas - 1} ${radius},${radius}`,
        glyphPng, '-gravity', 'center', '-composite',
        out,
      ]);
      n++;
      console.log(`  ${f.out}.png  (${f.glyph} ${f.fg} on ${f.bg})`);
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
  console.log(`generated ${n} key-face PNGs at ${canvas}x${canvas} -> assets/actions/`);
}

main();
