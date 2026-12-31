/** Extracts the glyph outlines the hero needs from Fira Sans Extra Condensed (OFL) into typeface JSON. */
import { readFile, writeFile } from 'node:fs/promises';
import opentype from 'opentype.js';
import wawoff2 from 'wawoff2';
import { copy } from '../src/content/copy.ts';

const SETS = [
  { subsets: ['latin'], text: copy.en.name.upper },
  // Ө and Ү live in the extended file.
  { subsets: ['cyrillic', 'cyrillic-ext'], text: copy.mn.name.upper },
] as const;
const RESOLUTION = 1000;

interface Glyph { ha: number; o: string }
const glyphs: Record<string, Glyph> = {};

async function load(subset: string): Promise<opentype.Font> {
  const file = `node_modules/@fontsource/fira-sans-extra-condensed/files/fira-sans-extra-condensed-${subset}-800-normal.woff2`;
  const ttf = await wawoff2.decompress(await readFile(file));
  return opentype.parse(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength));
}

for (const { subsets, text } of SETS) {
  const fonts = await Promise.all(subsets.map(load));
  for (const char of new Set(text)) {
    const font = fonts.find((f) => f.charToGlyph(char).index !== 0);
    if (!font) throw new Error(`${char} is missing from ${subsets.join(' and ')}`);
    const glyph = font.charToGlyph(char);
    const k = RESOLUTION / font.unitsPerEm;
    const r = (n: number | undefined): number => Math.round((n ?? 0) * k);
    const o = glyph.path.commands.map((c: opentype.PathCommand) => {
      if (c.type === 'M') return `m ${r(c.x)} ${r(c.y)}`;
      if (c.type === 'L') return `l ${r(c.x)} ${r(c.y)}`;
      if (c.type === 'Q') return `q ${r(c.x)} ${r(c.y)} ${r(c.x1)} ${r(c.y1)}`;
      if (c.type === 'C') return `b ${r(c.x)} ${r(c.y)} ${r(c.x1)} ${r(c.y1)} ${r(c.x2)} ${r(c.y2)}`;
      return '';
    }).filter(Boolean).join(' ');
    glyphs[char] = { ha: r(glyph.advanceWidth), o };
  }
}
const typeface = {
  glyphs, familyName: 'Fira Sans Extra Condensed', resolution: RESOLUTION, ascender: 800, descender: -200, underlineThickness: 50,
  boundingBox: { xMin: 0, xMax: RESOLUTION, yMin: -200, yMax: 800 },
};
await writeFile('src/scene/letters.json', `${JSON.stringify(typeface)}\n`);
console.log(`${Object.keys(glyphs).length} glyphs written`);
