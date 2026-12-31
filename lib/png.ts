import { deflateSync } from 'node:zlib';

/** Tiny dependency-free PNG encoder + procedural app icon (no binary files in the repo). */

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

export function encodePng(width: number, height: number, rgba: Uint8Array): Buffer {
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0;
    Buffer.from(rgba.buffer, rgba.byteOffset + y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

// Geometry in icon units (0.5 = icon edge). Matches lib/logo.ts.
const RING_R = 154 / 512;
const RING_W = 26 / 512;
const GAP_FROM = (-60 * Math.PI) / 180; // opening of the ring, in radians (y points down)
const GAP_TO = (-35 * Math.PI) / 180;
const DOT: [number, number] = [RING_R * Math.cos((-47.5 * Math.PI) / 180), RING_R * Math.sin((-47.5 * Math.PI) / 180)];

/**
 * App icon: graphite tile, an open amber aperture ring with an indicator dot at its opening, a thin inner ring and a glowing core.
 * `maskable` = full-bleed with a safe zone.
 */
export function renderIcon(size: number, maskable: boolean): Buffer {
  const px = new Uint8Array(size * size * 4);
  const cornerR = maskable ? 0 : size * 0.22;
  const scale = maskable ? 0.72 : 1;
  const SS = 2;
  const aa = 1.4 / (size * scale);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const fx = (x + (sx + 0.5) / SS) / size;
          const fy = (y + (sy + 0.5) / SS) / size;
          const dx = Math.max(Math.abs(fx - 0.5) * size - (size / 2 - cornerR), 0);
          const dy = Math.max(Math.abs(fy - 0.5) * size - (size / 2 - cornerR), 0);
          const inside = cornerR === 0 ? 1 : 1 - smooth(cornerR - 0.7, cornerR + 0.7, Math.hypot(dx, dy));
          if (inside <= 0) continue;

          // graphite radial background
          const k = smooth(0, 1, Math.hypot(fx - 0.5, fy - 0.4) / 0.8);
          let cr = mix(32, 7, k), cg = mix(38, 9, k), cb = mix(51, 12, k);

          const u = (fx - 0.5) / scale;
          const v = (fy - 0.5) / scale;
          const rad = Math.hypot(u, v);
          const ang = Math.atan2(v, u);
          const inGap = ang > GAP_FROM - 0.03 && ang < GAP_TO + 0.03;

          // ring (open): distance to the ring centreline, rounded ends via the gap edges
          const dRing = Math.abs(rad - RING_R);
          const t = Math.min(1, Math.max(0, 0.5 + (u + v) * 1.2));
          const [rr, rg, rb] = [mix(255, 255, t), mix(217, 122, t), mix(138, 46, t)];
          let ringA = 1 - smooth(RING_W / 2 - aa, RING_W / 2 + aa, dRing);
          const glowA = Math.exp(-Math.max(dRing - RING_W / 2, 0) / 0.03) * 0.42;
          if (inGap) {
            // fade the ring out across the opening
            const edge = Math.min(Math.abs(ang - GAP_FROM), Math.abs(ang - GAP_TO));
            const open = smooth(0.0, 0.05, ang > GAP_FROM && ang < GAP_TO ? 1 : 0) ;
            ringA *= open ? 0 : 1;
            void edge;
          }
          const gl = inGap ? 0 : glowA;
          cr = mix(cr, 255, gl * 0.55); cg = mix(cg, 154, gl * 0.55); cb = mix(cb, 58, gl * 0.55);
          cr = mix(cr, rr, ringA); cg = mix(cg, rg, ringA); cb = mix(cb, rb, ringA);

          // thin inner ring
          const inner = 1 - smooth(2.5 / 512 - aa, 2.5 / 512 + aa, Math.abs(rad - 104 / 512));
          cr = mix(cr, 255, inner * 0.28); cg = mix(cg, 255, inner * 0.28); cb = mix(cb, 255, inner * 0.28);

          // core glow + disc with an off-centre highlight
          const coreR = 52 / 512;
          const cglow = Math.exp(-Math.max(rad - coreR, 0) / 0.035) * 0.55;
          cr = mix(cr, 255, cglow); cg = mix(cg, 154, cglow); cb = mix(cb, 58, cglow);
          const disc = 1 - smooth(coreR - aa, coreR + aa, rad);
          const hd = Math.min(1, Math.hypot(u + 0.03, v + 0.04) / (coreR * 1.5));
          const hr = mix(255, 255, hd), hg = hd < 0.5 ? mix(244, 178, hd * 2) : mix(178, 122, (hd - 0.5) * 2), hb = hd < 0.5 ? mix(218, 62, hd * 2) : mix(62, 46, (hd - 0.5) * 2);
          cr = mix(cr, hr, disc); cg = mix(cg, hg, disc); cb = mix(cb, hb, disc);

          // indicator dot at the ring opening
          const dd = Math.hypot(u - DOT[0], v - DOT[1]);
          const dotA = 1 - smooth(13 / 512 - aa, 13 / 512 + aa, dd);
          const dotGlow = Math.exp(-Math.max(dd - 13 / 512, 0) / 0.02) * 0.5;
          cr = mix(cr, 255, dotGlow); cg = mix(cg, 190, dotGlow); cb = mix(cb, 110, dotGlow);
          cr = mix(cr, 255, dotA); cg = mix(cg, 244, dotA); cb = mix(cb, 218, dotA);

          r += cr * inside; g += cg * inside; b += cb * inside; a += inside;
        }
      }
      const i = (y * size + x) * 4;
      const n = SS * SS;
      px[i] = a > 0 ? r / a : 0;
      px[i + 1] = a > 0 ? g / a : 0;
      px[i + 2] = a > 0 ? b / a : 0;
      px[i + 3] = Math.round((a / n) * 255);
    }
  }
  return encodePng(size, size, px);
}
