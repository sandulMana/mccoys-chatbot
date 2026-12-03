import { describe, expect, it } from "vitest";
import { decode, encode as encodePng } from "fast-png";
import { pngToPsd, psdToPng } from "@/lib/psd.server";

function readHeader(psd: Uint8Array) {
  const dv = new DataView(psd.buffer, psd.byteOffset, psd.byteLength);
  return {
    signature: String.fromCharCode(psd[0]!, psd[1]!, psd[2]!, psd[3]!),
    channels: dv.getUint16(12),
    height: dv.getUint32(14),
    width: dv.getUint32(18),
    depth: dv.getUint16(22),
    colorMode: dv.getUint16(24),
  };
}

describe("pngToPsd", () => {
  const width = 3;
  const height = 2;
  const pixels = new Uint8Array([
    255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255,
    0, 0, 0, 0, 128, 128, 128, 255, 255, 255, 255, 128,
  ]);

  it("keeps an alpha channel when the PNG has transparency", () => {
    const psd = pngToPsd(encodePng({ width, height, data: pixels, depth: 8 }));
    expect(readHeader(psd)).toEqual({ signature: "8BPS", channels: 4, height, width, depth: 8, colorMode: 3 });
  });

  it("drops the alpha channel for fully opaque designs", () => {
    const opaque = pixels.map((v, i) => (i % 4 === 3 ? 255 : v));
    expect(readHeader(pngToPsd(encodePng({ width, height, data: opaque, depth: 8 }))).channels).toBe(3);
    const rgb = new Uint8Array(width * height * 3).fill(200);
    expect(readHeader(pngToPsd(encodePng({ width, height, data: rgb, channels: 3, depth: 8 }))).channels).toBe(3);
  });

  it("round-trips every pixel exactly through the compressed image data", () => {
    const w = 300, h = 7; // wider than 128 so long runs and long literal stretches both occur
    const data = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      data[i * 4] = x < 140 ? 10 : (i * 37) % 256; // a long run, then noise
      data[i * 4 + 1] = (x * 7) % 256;
      data[i * 4 + 2] = x % 3 === 0 ? 0 : 255;
      data[i * 4 + 3] = x === 5 ? 0 : 255;
    }
    const out = decode(psdToPng(pngToPsd(encodePng({ width: w, height: h, data, depth: 8 }))));
    expect([out.width, out.height, out.channels]).toEqual([w, h, 4]);
    expect(Array.from(out.data)).toEqual(Array.from(data));
  });

  it("keeps a full-size store flyer far below the old ~70 MB", () => {
    const w = 2625, h = 3375;
    const data = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      const y = Math.floor(i / w);
      // Top half flat brand colour, bottom half a smooth gradient (like a photo area).
      const v = y < h / 2 ? 88 : (i % w) % 256;
      data[i * 3] = v; data[i * 3 + 1] = v; data[i * 3 + 2] = 61;
    }
    const psd = pngToPsd(encodePng({ width: w, height: h, data, channels: 3, depth: 8 }));
    expect(psd.length).toBeLessThan(20 * 1024 * 1024);
  }, 60_000);
});
