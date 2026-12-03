// Builds a single-layer, 8-bit RGB+alpha Photoshop (PSD) file from PNG bytes.
// Pure JavaScript so it runs in the edge runtime — no canvas or native binaries.
import { decode, encode } from "fast-png";

class ByteWriter {
  private buf = new Uint8Array(4096);
  private len = 0;

  private ensure(n: number) {
    if (this.len + n <= this.buf.length) return;
    let cap = this.buf.length;
    while (cap < this.len + n) cap *= 2;
    const next = new Uint8Array(cap);
    next.set(this.buf.subarray(0, this.len));
    this.buf = next;
  }

  get length() {
    return this.len;
  }

  u8(v: number) {
    this.ensure(1);
    this.buf[this.len++] = v & 0xff;
  }

  u16(v: number) {
    this.ensure(2);
    this.buf[this.len++] = (v >>> 8) & 0xff;
    this.buf[this.len++] = v & 0xff;
  }

  i16(v: number) {
    this.u16(v & 0xffff);
  }

  u32(v: number) {
    this.ensure(4);
    for (let shift = 24; shift >= 0; shift -= 8) this.buf[this.len++] = (v >>> shift) & 0xff;
  }

  i32(v: number) {
    this.u32(v >>> 0);
  }

  ascii(s: string) {
    const bytes = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i) & 0xff;
    this.bytes(bytes);
  }

  bytes(b: Uint8Array) {
    this.ensure(b.length);
    this.buf.set(b, this.len);
    this.len += b.length;
  }

  /** Pascal string, padded so the writer position lands on a multiple of `align`. */
  pascal(s: string, align: number) {
    this.u8(s.length);
    this.ascii(s);
    this.padTo(align);
  }

  padTo(align: number) {
    while (this.len % align !== 0) this.u8(0);
  }

  result() {
    return this.buf.slice(0, this.len);
  }
}

/**
 * Converts a PNG to a Photoshop file that opens as one editable image (Photoshop's "Background";
 * double-click it to make it a normal layer).
 *
 * Kept small so it fits the server's memory and storage limits: the image is stored once (a
 * separate layer copy would double the size), PackBits (RLE) compressed, and without an alpha
 * channel when the design is fully opaque. A full-size flyer used to be ~70 MB; this is a fraction.
 * The whole file is written into one buffer, compressing straight from the decoded pixels.
 */
export function pngToPsd(png: Uint8Array): Uint8Array {
  const img = decode(png);
  const { width, height, channels: srcCh } = img;
  const px = img.data;
  const wide = px instanceof Uint16Array;
  const gray = srcCh < 3;
  const hasAlphaSrc = srcCh === 2 || srcCh === 4;
  const alphaAt = srcCh - 1;
  const sample = (i: number) => (wide ? (px[i] ?? 0) >>> 8 : px[i] ?? 0);
  let opaque = true;
  if (hasAlphaSrc) {
    for (let i = alphaAt; i < px.length; i += srcCh) if (sample(i) !== 255) { opaque = false; break; }
  }
  const outCh = opaque ? 3 : 4;
  /** Offset within a source pixel for output channel c (R, G, B, A). */
  const srcOffset = (c: number) => (c === 3 ? alphaAt : gray ? 0 : c);

  const resources = new ByteWriter();
  // ResolutionInfo (0x03ED): 300 ppi, matching the deliverable specs (e.g. 1500 px = 5 in).
  resources.ascii("8BIM");
  resources.u16(0x03ed);
  resources.pascal("", 2);
  resources.u32(16);
  for (const _unit of [0, 1]) {
    resources.u32(300 << 16); // fixed-point 300.0
    resources.u16(1);
    resources.u16(1);
  }

  const head = new ByteWriter();
  head.ascii("8BPS"); // signature
  head.u16(1); // version
  head.u16(0);
  head.u16(0);
  head.u16(0); // 6 reserved bytes
  head.u16(outCh); // channels
  head.u32(height);
  head.u32(width);
  head.u16(8); // depth
  head.u16(3); // RGB color mode
  head.u32(0); // color mode data: none
  head.u32(resources.length);
  head.bytes(resources.result());
  head.u32(0); // layer & mask info: none (the image data below is the document)
  head.u16(1); // image data: RLE (PackBits) compression
  const header = head.result();

  // One buffer sized for the worst case (PackBits adds at most 1 byte per 128); the row byte
  // counts are filled in after each row is compressed.
  const rows = height * outCh;
  const countsAt = header.length;
  let pos = countsAt + rows * 2;
  const out = new Uint8Array(pos + rows * (width + Math.ceil(width / 128)));
  out.set(header);
  const view = new DataView(out.buffer);
  const line = new Uint8Array(width);
  for (let c = 0; c < outCh; c++) {
    const off = srcOffset(c);
    for (let y = 0; y < height; y++) {
      const base = y * width * srcCh + off;
      for (let x = 0; x < width; x++) line[x] = sample(base + x * srcCh);
      const start = pos;
      pos = packBits(line, out, pos);
      view.setUint16(countsAt + (c * height + y) * 2, pos - start);
    }
  }
  return out.subarray(0, pos);
}

/** PackBits-compresses one row into `out` at `pos`; returns the new end position. */
function packBits(row: Uint8Array, out: Uint8Array, pos: number): number {
  const n = row.length;
  let i = 0;
  while (i < n) {
    // A run of 3+ equal bytes (up to 128) is stored as 2 bytes.
    let run = 1;
    while (i + run < n && run < 128 && row[i + run] === row[i]) run++;
    if (run >= 3) {
      out[pos++] = 257 - run; // -(run - 1) as a signed byte
      out[pos++] = row[i]!;
      i += run;
      continue;
    }
    // Otherwise copy literal bytes until the next run of 3 (up to 128 literals).
    const start = i;
    while (i < n && i - start < 128) {
      if (i + 2 < n && row[i] === row[i + 1] && row[i] === row[i + 2]) break;
      i++;
    }
    const count = i - start;
    out[pos++] = count - 1;
    out.set(row.subarray(start, i), pos);
    pos += count;
  }
  return pos;
}

/** Reads the flattened composite image of an 8-bit RGB/grayscale PSD and returns PNG bytes. */
export function psdToPng(psd: Uint8Array): Uint8Array {
  const v = new DataView(psd.buffer, psd.byteOffset, psd.byteLength);
  if (v.getUint32(0) !== 0x38425053 || v.getUint16(4) !== 1) throw new Error("Select a valid PSD file.");
  const channels = v.getUint16(12), height = v.getUint32(14), width = v.getUint32(18);
  const depth = v.getUint16(22), mode = v.getUint16(24);
  if (depth !== 8 || (mode !== 3 && mode !== 1)) throw new Error("Photoshop file must be 8-bit RGB. Re-save it as 8-bit RGB.");
  let p = 26;
  p += 4 + v.getUint32(p); // color mode data
  p += 4 + v.getUint32(p); // image resources
  p += 4 + v.getUint32(p); // layer & mask info
  const compression = v.getUint16(p); p += 2;
  const plane = width * height;
  const planes = new Uint8Array(plane * channels);
  if (compression === 0) planes.set(psd.subarray(p, p + planes.length));
  else if (compression === 1) {
    const rows = height * channels; let q = p + rows * 2; let out = 0;
    for (let r = 0; r < rows; r++) {
      const end = q + v.getUint16(p + r * 2); const rowEnd = out + width;
      while (q < end && out < rowEnd) {
        const n = (psd[q++]! << 24) >> 24;
        if (n >= 0) { planes.set(psd.subarray(q, q + n + 1), out); q += n + 1; out += n + 1; }
        else if (n !== -128) { planes.fill(psd[q++]!, out, out + 1 - n); out += 1 - n; }
      }
      q = end; out = rowEnd;
    }
  } else throw new Error("This Photoshop file uses unsupported compression. Re-save it with Maximize Compatibility on.");
  const color = mode === 3 ? 3 : 1;
  const outCh = Math.min(channels, color + 1);
  const data = new Uint8Array(plane * outCh);
  for (let i = 0; i < plane; i++) for (let c = 0; c < outCh; c++) data[i * outCh + c] = planes[c * plane + i]!;
  return encode({ width, height, data, channels: outCh, depth: 8 });
}
