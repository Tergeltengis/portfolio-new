declare module 'wawoff2' {
  const wawoff2: { decompress(input: Uint8Array): Promise<Uint8Array> };
  export default wawoff2;
}
declare module 'opentype.js' {
  namespace opentype {
    interface PathCommand { type: 'M' | 'L' | 'Q' | 'C' | 'Z'; x?: number; y?: number; x1?: number; y1?: number; x2?: number; y2?: number }
    interface Glyph { index: number; advanceWidth?: number; path: { commands: PathCommand[] } }
    interface Font { unitsPerEm: number; charToGlyph(char: string): Glyph }
  }
  const opentype: { parse(buffer: ArrayBufferLike): opentype.Font };
  export default opentype;
}
