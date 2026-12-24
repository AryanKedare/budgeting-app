/**
 * A small PDF writer: text in Helvetica, which every reader has, and filled boxes. Pages are A4, measured in points
 * from the top left. Helvetica only has western European letters, so accents outside those are dropped, and letters it
 * does not have at all become "?".
 */
export const page = { width: 595, height: 842, margin: 48 };
type Face = { size?: number; bold?: boolean; color?: string };

// How wide each character from space to ~ is, in thousandths of the text size.
const regular = [
  278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278,
  584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500,
  278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];
const bold = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333,
  584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944,
  667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556,
  333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/** The same for the few others whose width is far from a letter's: … ’ “ ” • — · and a space that does not break. */
const others: Record<number, number> = { 0x85: 1000, 0x91: 250, 0x92: 250, 0x93: 400, 0x94: 400, 0x95: 350, 0x97: 1000, 0xa0: 278, 0xb7: 278 };

/** The characters that PDF's western alphabet keeps where Unicode has none. */
const special: Record<string, number> = {
  '€': 0x80, '‚': 0x82, ƒ: 0x83, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, 'ˆ': 0x88, '‰': 0x89, Š: 0x8a, '‹': 0x8b, Œ: 0x8c, Ž: 0x8e,
  '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94, '•': 0x95, '–': 0x96, '—': 0x97, '˜': 0x98, '™': 0x99, š: 0x9a, '›': 0x9b, œ: 0x9c, ž: 0x9e, Ÿ: 0x9f,
};
/** Letters that are not a plain one with an accent, so they cannot be taken apart. */
const similar: Record<string, string> = { ł: 'l', Ł: 'L', đ: 'd', Đ: 'D', ı: 'i', '₹': 'INR ', '−': '-', '≈': '~' };

const codeOf = (c: string): number | undefined => {
  const code = c.codePointAt(0)!;
  return (code >= 32 && code < 127) || (code >= 160 && code < 256) ? code : special[c];
};
const encode = (text: string): number[] =>
  [...text.normalize('NFC').replace(/\s/g, ' ')].flatMap((c) => {
    const code = codeOf(c);
    if (code !== undefined) return [code];
    if (similar[c]) return encode(similar[c]);
    const plain = [...c.normalize('NFD').replace(/\p{M}/gu, '')].map(codeOf);
    return plain.length > 0 && plain.every((p) => p !== undefined) ? (plain as number[]) : /\p{M}/u.test(c) ? [] : [63];
  });

export function widthOf(text: string, { size = 11, bold: heavy }: Face = {}): number {
  const widths = heavy ? bold : regular;
  const units = [...text].flatMap((c) => {
    // An accent does not make a letter wider.
    const plain = c.normalize('NFD').replace(/\p{M}/gu, '') || c;
    return encode(plain).map((code) => others[code] ?? widths[code - 32] ?? 556);
  });
  return (units.reduce((sum, w) => sum + w, 0) / 1000) * size;
}

/** Cuts text into lines that fit. A single word that is too long is cut as well. */
export function wrap(text: string, width: number, face: Face = {}): string[] {
  const lines: string[] = [];
  let line = '';
  for (let word of text.split(/\s+/).filter(Boolean)) {
    if (line && widthOf(`${line} ${word}`, face) <= width) {
      line += ` ${word}`;
      continue;
    }
    if (line) lines.push(line);
    while (widthOf(word, face) > width) {
      let end = word.length - 1;
      while (end > 1 && widthOf(word.slice(0, end), face) > width) end--;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = word;
  }
  return line ? [...lines, line] : lines;
}

const shorten = (text: string, width: number, face: Face) => {
  if (widthOf(text, face) <= width) return text;
  let end = text.length;
  while (end > 0 && widthOf(`${text.slice(0, end)}…`, face) > width) end--;
  return `${text.slice(0, end).trimEnd()}…`;
};

const paint = (hex: string) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255).toFixed(3)).join(' ');
const n = (value: number) => value.toFixed(2);

export class Pdf {
  private pages: string[][] = [];

  addPage() {
    this.pages.push([]);
  }

  /** `y` is where the letters stand. With `right`, `x` is where the text ends. `fit` cuts it off with "…". */
  text(x: number, y: number, words: string, face: Face & { right?: boolean; fit?: number } = {}) {
    const { size = 11, bold: heavy, color = '#12191D', right, fit } = face;
    const shown = fit === undefined ? words : shorten(words, fit, face);
    const hex = encode(shown).map((code) => code.toString(16).padStart(2, '0')).join('');
    const start = right ? x - widthOf(shown, face) : x;
    this.draw(`BT ${paint(color)} rg /${heavy ? 'B' : 'R'} ${n(size)} Tf ${n(start)} ${n(page.height - y)} Td <${hex}> Tj ET`);
  }

  box(x: number, y: number, width: number, height: number, color: string) {
    this.draw(`${paint(color)} rg ${n(x)} ${n(page.height - y - height)} ${n(width)} ${n(height)} re f`);
  }

  private draw(command: string) {
    this.pages.at(-1)!.push(command);
  }

  /** The finished file. `foot` writes at the bottom of each page. */
  save(title: string, foot: (number: number, count: number) => string): Uint8Array<ArrayBuffer> {
    const all = this.pages;
    all.forEach((_, i) => {
      this.pages = [all[i]];
      this.text(page.width - page.margin, page.height - 28, foot(i + 1, all.length), { size: 9, color: '#4F5B63', right: true });
    });
    this.pages = all;

    const latin = (codes: number[]) => codes.map((code) => code.toString(16).padStart(2, '0')).join('');
    const objects = [
      '<< /Type /Catalog /Pages 2 0 R /Lang (en) >>',
      `<< /Type /Pages /Count ${all.length} /Kids [${all.map((_, i) => `${6 + i * 2} 0 R`).join(' ')}] >>`,
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
      `<< /Title <${latin(encode(title))}> /Producer (Household) >>`,
      ...all.flatMap((commands, i) => {
        const content = commands.join('\n');
        return [
          `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${page.width} ${page.height}] /Resources << /Font << /R 3 0 R /B 4 0 R >> >> /Contents ${7 + i * 2} 0 R >>`,
          `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
        ];
      }),
    ];
    // Everything written so far is plain ASCII, so characters and bytes are the same thing.
    let file = '%PDF-1.4\n';
    const places = objects.map((object, i) => {
      const place = file.length;
      file += `${i + 1} 0 obj\n${object}\nendobj\n`;
      return place;
    });
    const table = file.length;
    file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${places.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')}`;
    file += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${table}\n%%EOF\n`;
    return Uint8Array.from(file, (c) => c.charCodeAt(0));
  }
}
