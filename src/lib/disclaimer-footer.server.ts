// Adds the required "See Team Member for more details" line in a thin footer strip.
// The image AI used to draw this line itself and sometimes put it on the very edge, where it was
// cut off. Drawing it here guarantees it is always whole and readable. The text is a pre-rendered
// grayscale mask bundled into the server (pure JS, no fonts or native deps; edge-runtime safe).
import { decode, encode } from "fast-png";
import maskDataUrl from "./disclaimer-text.png?inline";
import { fitDeliverableImage } from "./deliverable-image.server";

export const DISCLAIMER_TEXT = "See Team Member for more details";

let cachedMask: ReturnType<typeof decode> | undefined;
function getMask() {
  if (cachedMask) return cachedMask;
  const binary = atob(maskDataUrl.slice(maskDataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  cachedMask = decode(bytes);
  return cachedMask;
}

/** Shrinks the text mask to the given height by averaging source pixels (smooth, no jaggies). */
function scaleMask(targetHeight: number) {
  const m = getMask();
  const ch = m.channels;
  const scale = m.height / targetHeight;
  const w = Math.max(1, Math.round(m.width / scale));
  const out = new Float32Array(w * targetHeight);
  for (let y = 0; y < targetHeight; y++) {
    const y0 = Math.floor(y * scale), y1 = Math.max(y0 + 1, Math.floor((y + 1) * scale));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * scale), x1 = Math.max(x0 + 1, Math.floor((x + 1) * scale));
      let sum = 0, n = 0;
      for (let sy = y0; sy < Math.min(y1, m.height); sy++)
        for (let sx = x0; sx < Math.min(x1, m.width); sx++) { sum += Number(m.data[(sy * m.width + sx) * ch]); n++; }
      out[y * w + x] = n ? sum / n / 255 : 0;
    }
  }
  return { width: w, height: targetHeight, alpha: out };
}

/**
 * Returns a PNG of exactly width × height: the design fitted into the top part, plus a footer strip
 * along the bottom with the disclaimer centered in it. The strip takes the color of the design's
 * bottom edge so it reads as part of the layout; the text is white on dark colors, near-black on light.
 */
export function addDisclaimerFooter(bytes: Uint8Array, width: number, height: number): Uint8Array {
  const band = Math.max(24, Math.round(Math.min(width, height) * 0.035));
  const design = decode(fitDeliverableImage(bytes, width, height - band));
  const ch = design.channels;

  // Average color of the design's bottom rows becomes the strip color.
  const bg = [0, 0, 0];
  const rows = Math.min(4, design.height);
  for (let y = design.height - rows; y < design.height; y++)
    for (let x = 0; x < width; x++)
      for (let c = 0; c < 3; c++) bg[c]! += Number(design.data[(y * width + x) * ch + c]);
  for (let c = 0; c < 3; c++) bg[c] = Math.round(bg[c]! / (rows * width));
  const luminance = (0.2126 * bg[0]! + 0.7152 * bg[1]! + 0.0722 * bg[2]!) / 255;
  const fg = luminance > 0.55 ? [34, 34, 34] : [255, 255, 255];

  const data = new Uint8Array(width * height * ch);
  data.set(design.data.subarray(0, width * design.height * ch));
  for (let i = width * design.height; i < width * height; i++) {
    for (let c = 0; c < 3; c++) data[i * ch + c] = bg[c]!;
    if (ch === 4) data[i * ch + 3] = 255;
  }

  // Text fills ~45% of the strip height, centered; never wider than 90% of the design.
  let text = scaleMask(Math.max(8, Math.round(band * 0.45)));
  if (text.width > width * 0.9) text = scaleMask(Math.max(8, Math.floor(text.height * (width * 0.9) / text.width)));
  const left = Math.floor((width - text.width) / 2);
  const top = design.height + Math.floor((band - text.height) / 2);
  for (let y = 0; y < text.height; y++)
    for (let x = 0; x < text.width; x++) {
      const a = text.alpha[y * text.width + x]!;
      if (!a) continue;
      const i = ((top + y) * width + left + x) * ch;
      for (let c = 0; c < 3; c++) data[i + c] = Math.round(data[i + c]! * (1 - a) + fg[c]! * a);
    }
  return encode({ width, height, data, depth: 8, channels: ch });
}
