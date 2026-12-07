import { unzipSync } from 'fflate';

/* Text extraction for Word, Excel and PowerPoint files (the zipped XML formats). No dependencies except fflate. */

export type OfficeKind = 'docx' | 'xlsx' | 'pptx';

export function officeKind(name: string): OfficeKind | null {
  const m = name.toLowerCase().match(/\.(docx|xlsx|pptx)$/);
  return m ? (m[1] as OfficeKind) : null;
}

const WANTED: Record<OfficeKind, RegExp> = {
  docx: /^word\/(document|footnotes|endnotes)\.xml$/,
  xlsx: /^xl\/(workbook\.xml|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/,
  pptx: /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/,
};
const MAX_PART = 12 * 1024 * 1024;
const MAX_ALL = 40 * 1024 * 1024;

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e: string) => {
    const k = e.toLowerCase();
    if (k === 'amp') return '&';
    if (k === 'lt') return '<';
    if (k === 'gt') return '>';
    if (k === 'quot') return '"';
    if (k === 'apos') return "'";
    const n = k.startsWith('#x') ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
    return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : '';
  });
}

const numeric = (a: string, b: string) => Number(a.match(/(\d+)\.xml$/)?.[1] ?? 0) - Number(b.match(/(\d+)\.xml$/)?.[1] ?? 0);

/** Text of a WordprocessingML or PresentationML part: paragraphs become lines, tabs and breaks are kept. */
function paragraphs(xml: string, ns: 'w' | 'a'): string {
  const re = ns === 'w' ? /<w:p[ >\/]|<\/w:p>|<\/w:tc>|<\/w:tr>|<w:tab\/>|<w:br\/>|<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g : /<a:p[ >\/]|<\/a:p>|<a:br\/>|<a:t(?: [^>]*)?>([^<]*)<\/a:t>/g;
  let out = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml))) {
    const t = m[0];
    if (m[1] !== undefined) out += decodeEntities(m[1]);
    else if (t === '</w:p>' || t === '</a:p>' || t === '<w:br/>' || t === '<a:br/>') out += '\n';
    else if (t === '</w:tc>') out = out.replace(/\n$/, '') + ' | ';
    else if (t === '</w:tr>') out = out.replace(/ \| $/, '') + '\n';
    else if (t === '<w:tab/>') out += '\t';
  }
  return out.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

const colIndex = (ref: string): number => {
  const letters = ref.match(/^[A-Z]+/i)?.[0].toUpperCase() ?? 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

function sharedStrings(xml: string): string[] {
  const out: string[] = [];
  const si = /<si\b[^>]*>([\s\S]*?)<\/si>/g;
  let m: RegExpExecArray | null;
  while ((m = si.exec(xml))) {
    let s = '';
    const t = /<t(?: [^>]*)?>([^<]*)<\/t>/g;
    let x: RegExpExecArray | null;
    while ((x = t.exec(m[1]))) s += decodeEntities(x[1]);
    out.push(s);
  }
  return out;
}

function sheetText(xml: string, strings: string[], maxRows: number): string {
  const rows: string[] = [];
  const re = /<row\b[^>]*>([\s\S]*?)<\/row>/g;
  let rm: RegExpExecArray | null;
  while ((rm = re.exec(xml)) && rows.length < maxRows) {
    const cells: string[] = [];
    const cre = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let cm: RegExpExecArray | null;
    while ((cm = cre.exec(rm[1]))) {
      const attrs = cm[1];
      const body = cm[2] ?? '';
      const ref = attrs.match(/\br="([A-Za-z]+\d+)"/)?.[1] ?? '';
      const type = attrs.match(/\bt="([a-zA-Z]+)"/)?.[1] ?? '';
      let v = '';
      if (type === 'inlineStr') {
        const t = /<t(?: [^>]*)?>([^<]*)<\/t>/g;
        let x: RegExpExecArray | null;
        while ((x = t.exec(body))) v += decodeEntities(x[1]);
      } else {
        const raw = body.match(/<v>([^<]*)<\/v>/)?.[1] ?? '';
        v = type === 's' ? (strings[Number(raw)] ?? '') : type === 'b' ? (raw === '1' ? 'TRUE' : 'FALSE') : decodeEntities(raw);
      }
      if (ref) {
        const i = colIndex(ref);
        if (i < 200) {
          while (cells.length < i) cells.push('');
          cells[i] = v;
        }
      } else cells.push(v);
    }
    while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
    if (cells.length > 0) rows.push(cells.join('\t'));
  }
  return rows.join('\n');
}

export function extractOffice(kind: OfficeKind, bytes: Uint8Array, maxChars = 120_000): string {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) throw new Error('This is not a valid ' + kind.toUpperCase() + ' file.');
  let total = 0;
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(bytes, {
      filter: (f) => {
        if (!WANTED[kind].test(f.name)) return false;
        if (f.originalSize > MAX_PART) throw new Error('The document has a part larger than ' + MAX_PART / 1048576 + ' MB.');
        total += f.originalSize;
        if (total > MAX_ALL) throw new Error('The document is too large to read here.');
        return true;
      },
    });
  } catch (e) {
    throw new Error(e instanceof Error && /larger|too large/.test(e.message) ? e.message : 'The ' + kind.toUpperCase() + ' file is damaged or password protected.');
  }
  const dec = new TextDecoder();
  const get = (name: string) => (parts[name] ? dec.decode(parts[name]) : '');
  const names = Object.keys(parts);
  let out = '';
  if (kind === 'docx') {
    out = paragraphs(get('word/document.xml'), 'w');
    const notes = [paragraphs(get('word/footnotes.xml'), 'w'), paragraphs(get('word/endnotes.xml'), 'w')].filter(Boolean).join('\n');
    if (notes) out += '\n\nNotes:\n' + notes;
  } else if (kind === 'pptx') {
    const slides = names.filter((n) => n.startsWith('ppt/slides/')).sort(numeric);
    const notes = names.filter((n) => n.startsWith('ppt/notesSlides/')).sort(numeric);
    out = slides.map((n, i) => '## Slide ' + (i + 1) + '\n' + paragraphs(get(n), 'a') + (notes[i] && paragraphs(get(notes[i]), 'a') ? '\nNotes: ' + paragraphs(get(notes[i]), 'a') : '')).join('\n\n');
  } else {
    const strings = sharedStrings(get('xl/sharedStrings.xml'));
    const sheetNames = [...get('xl/workbook.xml').matchAll(/<sheet\b[^>]*\bname="([^"]*)"/g)].map((m) => decodeEntities(m[1]));
    const sheets = names.filter((n) => n.startsWith('xl/worksheets/')).sort(numeric);
    out = sheets.map((n, i) => '## Sheet: ' + (sheetNames[i] ?? 'Sheet ' + (i + 1)) + '\n' + sheetText(get(n), strings, 3000)).join('\n\n');
  }
  out = out.trim();
  if (!out) throw new Error('No text was found in this ' + kind.toUpperCase() + ' file.');
  return out.length > maxChars ? out.slice(0, maxChars) : out;
}
