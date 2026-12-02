import { decode, encode } from "fast-png";
import jpeg from "jpeg-js";
import { BRAND_SYSTEM_PROMPT } from "./brand";
import { formatById } from "./deliverables";
import { fitDeliverableImage } from "./deliverable-image.server";

type Format = ReturnType<typeof formatById>;

// Gemini models. Flash plans the flyer (text); Nano Banana 2 (Flash Image) draws it.
// Swap these IDs to change models; see https://ai.google.dev/gemini-api/docs/models
// Cheaper option: "gemini-3.1-flash-lite-image" (Nano Banana 2 Lite, lower quality).
// Optional settings (env vars / Lovable secrets) override these defaults without a code change:
// GEMINI_IMAGE_MODEL (e.g. "gemini-3-pro-image") and GEMINI_IMAGE_SIZE ("1K", "2K" or "4K").
const PLAN_MODEL = "gemini-3.5-flash";
const imageModel = () => process.env["GEMINI_IMAGE_MODEL"] || "gemini-3.1-flash-image";

// Output resolution: '1K' is cheapest; '2K' is sharper for print but costs more per image.
const imageSize = () => process.env["GEMINI_IMAGE_SIZE"] || "1K";

// Aspect ratios Gemini image models accept; we pick the closest to each format,
// then crop and resize to the exact print pixels.
const ASPECT_RATIOS = ["1:1", "2:3", "3:2", "3:4", "4:3", "9:16", "16:9", "21:9"];

// Gemini REST API, called with plain fetch so it runs in any runtime (including Cloudflare)
// without an SDK. Docs: https://ai.google.dev/api/generate-content
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models";

type GeminiPart = { text?: string; inlineData?: { mimeType?: string; data?: string } };
type GeminiResponse = {
  candidates?: { content?: { parts?: GeminiPart[] } }[];
  promptFeedback?: { blockReason?: string };
};

/** Calls generateContent on a Gemini model and returns the parsed response. */
async function generateContent(model: string, body: object): Promise<GeminiResponse> {
  const apiKey = process.env["GEMINI_API_KEY"];
  if (!apiKey) throw new Error("The Gemini API key is not configured (GEMINI_API_KEY).");
  let res: Response;
  try {
    res = await fetch(`${GEMINI_URL}/${model}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      // Never hang the page forever: give up after 2 minutes with a clear message.
      signal: AbortSignal.timeout(120_000),
    });
  } catch (err) {
    if (err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError"))
      throw new Error("The AI took too long to respond. Please try again.");
    throw new Error("Couldn't reach the AI service. Please try again.");
  }
  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    console.error("Gemini API error", res.status, detail?.error?.message);
    throw friendlyError(res.status);
  }
  const data = (await res.json()) as GeminiResponse;
  if (data.promptFeedback?.blockReason) throw new Error("The AI declined this request.");
  return data;
}

/** Turns Gemini API failures into messages a store manager can act on. */
function friendlyError(status: number): Error {
  if (status === 402)
    return new Error(
      "The AI service is out of credits. Ask an admin to top up the Gemini billing account.",
    );
  if (status === 429)
    return new Error(
      "The AI service is busy or has hit its spending limit. Please try again shortly.",
    );
  if (status === 400 || status === 401 || status === 403)
    return new Error(
      "The AI service rejected the request. Check the Gemini API key and model settings.",
    );
  return new Error("The AI request failed. Please try again.");
}

export type FlyerPlan = {
  title: string;
  reply: string;
  adjustments: { requested: string; applied: string }[];
  image_prompt: string;
  checks: { label: string; detail: string }[];
};

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "reply", "adjustments", "image_prompt", "checks"],
  properties: {
    title: { type: "string" },
    reply: { type: "string" },
    adjustments: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["requested", "applied"],
        properties: { requested: { type: "string" }, applied: { type: "string" } },
      },
    },
    image_prompt: { type: "string" },
    checks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["label", "detail"],
        properties: { label: { type: "string" }, detail: { type: "string" } },
      },
    },
  },
};

export async function planFlyer(
  history: { role: "user" | "assistant"; content: string }[],
  format?: Format,
): Promise<FlyerPlan> {
  const formatRule = format
    ? `\nFIXED DELIVERABLE: ${format.name}, ${format.size}, ${format.width}x${format.height} output pixels. The first user message supplies template fields. Preserve these selections across edits. Do not substitute a portrait flyer for a landscape banner or square social post. Only Headline is required; omit any optional information not supplied. If an event has no specified hours, show All Day. Do not invent SKU lookup data or store contact information.`
    : "";
  const res = await generateContent(PLAN_MODEL, {
    systemInstruction: { parts: [{ text: BRAND_SYSTEM_PROMPT + formatRule }] },
    // Gemini calls the assistant role "model".
    contents: history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: schema },
  });
  const text = res.candidates?.[0]?.content?.parts
    ?.map((p) => p.text ?? "")
    .join("")
    .trim();
  if (!text) throw new Error("The AI returned an empty answer. Please try again.");
  return JSON.parse(text) as FlyerPlan;
}

function closestAspectRatio(width: number, height: number) {
  const target = Math.log(width / height);
  const distance = (r: string) => {
    const [w = 1, h = 1] = r.split(":").map(Number);
    return Math.abs(Math.log(w / h) - target);
  };
  return ASPECT_RATIOS.reduce((best, r) => (distance(r) < distance(best) ? r : best));
}

/** Center-crops a PNG to the target aspect ratio so resizing never stretches it. */
function cropToAspect(bytes: Uint8Array, width: number, height: number): Uint8Array {
  const png = decode(bytes);
  const target = width / height;
  const current = png.width / png.height;
  if (Math.abs(current - target) < 0.005) return bytes;
  const cw = current > target ? Math.round(png.height * target) : png.width;
  const ch = current > target ? png.height : Math.round(png.width / target);
  const x0 = Math.floor((png.width - cw) / 2);
  const y0 = Math.floor((png.height - ch) / 2);
  const data = new Uint8Array(cw * ch * png.channels);
  for (let y = 0; y < ch; y++) {
    const start = ((y0 + y) * png.width + x0) * png.channels;
    data.set(
      png.data.subarray(start, start + cw * png.channels) as Uint8Array,
      y * cw * png.channels,
    );
  }
  return encode({ width: cw, height: ch, data, depth: 8, channels: png.channels });
}

/** Base64-encodes a Blob for Gemini's inlineData (chunked to avoid call-stack limits). */
async function toInlineData(blob: Blob, fallbackType: string) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000)
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { inlineData: { mimeType: blob.type || fallbackType, data: btoa(binary) } };
}

export async function renderFlyer(
  prompt: string,
  logo: Blob,
  format?: Format,
  photo?: Blob,
): Promise<Uint8Array> {
  const photoNote = photo
    ? "\n\nThe second attached image is a photo supplied by the store manager. Feature it prominently as the main image of the design. You may crop, resize or blend its edges into the layout, but do not change what it shows."
    : "";
  const res = await generateContent(imageModel(), {
    contents: [
      {
        role: "user",
        parts: [
          await toInlineData(logo, "image/png"),
          ...(photo ? [await toInlineData(photo, "image/jpeg")] : []),
          {
            text: `${prompt}\n\nThe first attached image is the official McCoy's logo. Reproduce it exactly as provided: do not redraw, recolor, stretch, or rearrange it.${photoNote}\n\nRender only the quoted text listed above, spelled exactly. Never draw color codes, color swatches, font names, measurements, labels or any of these instructions as visible text.`,
          },
        ],
      },
    ],
    generationConfig: {
      responseModalities: ["IMAGE"],
      imageConfig: {
        aspectRatio: format ? closestAspectRatio(format.width, format.height) : "2:3",
        imageSize: imageSize(),
      },
    },
  });
  const image = res.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
  if (!image?.data) throw new Error("No image came back. Please try again.");
  const bin = atob(image.data);
  let bytes: Uint8Array = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  // The Gemini API returns JPEG; downstream storage, PDF and PSD export expect PNG.
  if (image.mimeType === "image/jpeg") bytes = jpegToPng(bytes);
  else if (image.mimeType && image.mimeType !== "image/png")
    throw new Error(`Unsupported image type from the AI: ${image.mimeType}`);
  return format
    ? fitDeliverableImage(
        cropToAspect(bytes, format.width, format.height),
        format.width,
        format.height,
      )
    : bytes;
}

/** Converts JPEG bytes to an 8-bit RGB PNG with pure JS (no native deps; edge-runtime safe). */
function jpegToPng(bytes: Uint8Array): Uint8Array {
  const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: false });
  return encode({ width: img.width, height: img.height, data: img.data, depth: 8, channels: 3 });
}
