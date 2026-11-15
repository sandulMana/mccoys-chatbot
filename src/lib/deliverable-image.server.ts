import { decode, encode } from 'fast-png';

/** Resize to the fixed template pixel dimensions without native dependencies. */
export function fitDeliverableImage(bytes: Uint8Array, width: number, height: number) {
  const png = decode(bytes);
  if (png.depth !== 8 || (png.channels !== 3 && png.channels !== 4)) throw new Error('The generated image must be an 8-bit RGB PNG.');
  if (png.width === width && png.height === height) return bytes;
  const data = new Uint8Array(width * height * png.channels);
  for (let y = 0; y < height; y++) {
    const sy = Math.max(0, Math.min(png.height - 1, (y + 0.5) * png.height / height - 0.5));
    const y0 = Math.floor(sy), y1 = Math.min(y0 + 1, png.height - 1), fy = sy - y0;
    for (let x = 0; x < width; x++) {
      const sx = Math.max(0, Math.min(png.width - 1, (x + 0.5) * png.width / width - 0.5));
      const x0 = Math.floor(sx), x1 = Math.min(x0 + 1, png.width - 1), fx = sx - x0;
      for (let c = 0; c < png.channels; c++) {
        const a = Number(png.data[(y0 * png.width + x0) * png.channels + c]);
        const b = Number(png.data[(y0 * png.width + x1) * png.channels + c]);
        const d = Number(png.data[(y1 * png.width + x0) * png.channels + c]);
        const e = Number(png.data[(y1 * png.width + x1) * png.channels + c]);
        data[(y * width + x) * png.channels + c] = Math.round((a * (1-fx) + b * fx) * (1-fy) + (d * (1-fx) + e * fx) * fy);
      }
    }
  }
  return encode({ width, height, data, depth: 8, channels: png.channels });
}