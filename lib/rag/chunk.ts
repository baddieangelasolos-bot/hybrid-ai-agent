/** Splits text into overlapping chunks that follow paragraph breaks (about `size` characters). */
export function chunkText(text: string, opts: { size?: number; overlap?: number; max?: number } = {}): string[] {
  const size = opts.size ?? 900;
  const overlap = opts.overlap ?? 120;
  const max = opts.max ?? 300;
  const clean = text.replace(/\r\n?/g, '\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  if (!clean) return [];
  const pieces: string[] = [];
  for (const para of clean.split(/\n\s*\n/)) {
    let p = para.trim();
    while (p.length > size) {
      let cut = Math.max(p.lastIndexOf('. ', size), p.lastIndexOf('\n', size), p.lastIndexOf(' ', size));
      if (cut < size * 0.5) cut = size;
      const end = Math.min(cut + 1, size);
      pieces.push(p.slice(0, end).trim());
      p = p.slice(end).trim();
    }
    if (p) pieces.push(p);
  }
  const chunks: string[] = [];
  let cur = '';
  for (const piece of pieces) {
    if (cur && cur.length + piece.length + 2 > size) {
      chunks.push(cur);
      cur = cur.slice(Math.max(0, cur.length - overlap)).replace(/^\S*\s/, '') + '\n\n' + piece;
    } else cur = cur ? cur + '\n\n' + piece : piece;
  }
  if (cur) chunks.push(cur);
  return chunks.slice(0, max);
}
