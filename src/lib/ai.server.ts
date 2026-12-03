import { decode, encode } from "fast-png";
import jpeg from "jpeg-js";
import { BRAND_SYSTEM_PROMPT } from "./brand";
import { formatById } from "./deliverables";
import { addDisclaimerFooter, DISCLAIMER_TEXT } from "./disclaimer-footer.server";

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

export type LibraryPhotoUse = "main" | "background" | "supporting";
export type FlyerPlan = {
  title: string;
  reply: string;
  adjustments: { requested: string; applied: string }[];
  image_prompt: string;
  checks: { label: string; detail: string }[];
  /** Photos the AI chose from the Photo Library (0–2), by catalog id. */
  library_photos: { id: string; use: LibraryPhotoUse }[];
};

/** One entry of the Photo Library catalog the AI chooses from (text only, no image). */
export type LibraryPhotoSummary = { id: string; category: string; description: string; tags: string[] };

const schema = {
  type: "object",
  additionalProperties: false,
  required: ["title", "reply", "adjustments", "image_prompt", "checks", "library_photos"],
  properties: {
    library_photos: {
      type: "array",
      maxItems: 2,
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "use"],
        properties: { id: { type: "string" }, use: { type: "string", enum: ["main", "background", "supporting"] } },
      },
    },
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

/** Text shown to the planner so it can choose Photo Library images by id. */
function libraryRule(catalog: LibraryPhotoSummary[], hasManagerPhoto: boolean) {
  if (!catalog.length) return '\nPHOTO LIBRARY: empty. Return "library_photos": [].';
  const lines = catalog.map(
    (p) => `- id ${p.id} [${p.category === "mccoys" ? "McCoy's photo" : "stock photo"}]: ${p.description}${p.tags.length ? ` (tags: ${p.tags.join(", ")})` : ""}`,
  );
  return `\nPHOTO LIBRARY: you may choose up to two photos from this catalog for the design, in "library_photos" with how to use each ("main" = the main image, "background" = a full backdrop behind text, "supporting" = a smaller secondary image). Only choose a photo that clearly fits the message, setting and season; choosing none is fine, and then the image model creates the scene. Prefer McCoy's photos (real McCoy's stores, trucks, staff) over stock photos when one fits. ${hasManagerPhoto ? "The manager attached their own photo, which is the main image, so only add a library photo as background or supporting, and only if it clearly helps. " : ""}When you choose photos, write the image_prompt so it uses them in that role (refer to them as "the provided library photo"), and mention the choice briefly in "reply". Use ids exactly as listed.\n${lines.join("\n")}`;
}

export async function planFlyer(
  history: { role: "user" | "assistant"; content: string }[],
  format?: Format,
  catalog: LibraryPhotoSummary[] = [],
  hasManagerPhoto = false,
): Promise<FlyerPlan> {
  const formatRule = format
    ? `\nFIXED DELIVERABLE: ${format.name}, ${format.size}, ${format.width}x${format.height} output pixels. The first user message supplies template fields. Preserve these selections across edits. Do not substitute a portrait flyer for a landscape banner or square social post. Only Headline is required; omit any optional information not supplied. If an event has no specified hours, show All Day. Do not invent SKU lookup data or store contact information.`
    : "";
  const res = await generateContent(PLAN_MODEL, {
    systemInstruction: { parts: [{ text: BRAND_SYSTEM_PROMPT + formatRule + libraryRule(catalog, hasManagerPhoto) }] },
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
  const plan = JSON.parse(text) as FlyerPlan;
  // Keep only real catalog ids (the model can't add photos that don't exist).
  const known = new Set(catalog.map((p) => p.id));
  plan.library_photos = (plan.library_photos ?? []).filter((p) => known.has(p.id)).slice(0, 2);
  return plan;
}

const photoSchema = {
  type: "object",
  additionalProperties: false,
  required: ["description", "tags"],
  properties: {
    description: { type: "string" },
    tags: { type: "array", maxItems: 12, items: { type: "string" } },
  },
};

/** Writes a one-sentence description and search tags for a Photo Library image. */
export async function describePhoto(photo: Blob): Promise<{ description: string; tags: string[] }> {
  const res = await generateContent(PLAN_MODEL, {
    contents: [
      {
        role: "user",
        parts: [
          await toInlineData(photo, "image/jpeg"),
          {
            text: "Describe this photo for a marketing photo library at McCoy's Building Supply (a Texas building-supply store). Write one plain sentence of what it shows (subject, setting, season or weather, mood), then 5–12 short lowercase tags covering setting (e.g. job site, backyard, deck, fence, kitchen, home interior, garage workshop, farm and ranch, in-store, home exterior), subjects (e.g. lumber, deck, fence, roofing, paint, tools, team member, family, truck), season, and whether it has calm open space suitable for text (tag 'room for text').",
          },
        ],
      },
    ],
    generationConfig: { responseMimeType: "application/json", responseJsonSchema: photoSchema },
  });
  const text = res.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim();
  if (!text) return { description: "", tags: [] };
  const parsed = JSON.parse(text) as { description?: string; tags?: string[] };
  return {
    description: (parsed.description ?? "").trim().slice(0, 400),
    tags: (parsed.tags ?? []).map((t) => t.trim().toLowerCase()).filter(Boolean).slice(0, 12),
  };
}

function closestAspectRatio(width: number, height: number) {
  const target = Math.log(width / height);
  const distance = (r: string) => {
    const [w = 1, h = 1] = r.split(":").map(Number);
    return Math.abs(Math.log(w / h) - target);
  };
  return ASPECT_RATIOS.reduce((best, r) => (distance(r) < distance(best) ? r : best));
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
  productPhoto?: Blob,
  libraryPhotos: { photo: Blob; use: LibraryPhotoUse }[] = [],
): Promise<Uint8Array> {
  // Attached images, in order: logo, the manager's photo, the product photo, then library photos (each optional).
  const ordinal = ["first", "second", "third", "fourth", "fifth"];
  const notes: string[] = [];
  let index = 1;
  if (photo)
    notes.push(
      `The ${ordinal[index++]} attached image is a photo supplied by the store manager. Feature it prominently as the main image of the design. You may crop, resize or blend its edges into the layout, but do not change what it shows.`,
    );
  if (productPhoto)
    notes.push(
      `The ${ordinal[index++]} attached image is the official product photo for the SKU. Show this exact product as pictured (you may cut it out, scale and place it), and do not redraw, restyle or invent a different product or packaging.`,
    );
  const useText: Record<LibraryPhotoUse, string> = {
    main: "as the main image of the design",
    background: "as a full background behind the design (keep text legible over it, using a calm area of the photo or a soft overlay)",
    supporting: "as a smaller secondary image",
  };
  for (const lp of libraryPhotos)
    notes.push(
      `The ${ordinal[index++]} attached image is a real photo from McCoy's photo library. Use it ${useText[lp.use]}. You may crop, resize or blend its edges into the layout, but do not change what it shows or add text from it.`,
    );
  const photoNote = notes.length ? `\n\n${notes.join("\n\n")}` : "";
  const res = await generateContent(imageModel(), {
    contents: [
      {
        role: "user",
        parts: [
          await toInlineData(logo, "image/png"),
          ...(photo ? [await toInlineData(photo, "image/jpeg")] : []),
          ...(productPhoto ? [await toInlineData(productPhoto, "image/jpeg")] : []),
          ...(await Promise.all(libraryPhotos.map((lp) => toInlineData(lp.photo, "image/jpeg")))),
          {
            text: `${prompt}\n\nThe first attached image is the official McCoy's logo. Reproduce it exactly as provided: do not redraw, recolor, stretch, or rearrange it.${photoNote}\n\nKeep every piece of text, the logo and the footer fully inside the image with a comfortable margin on all four sides; nothing may touch or run off an edge.\n\nDo not draw the line "${DISCLAIMER_TEXT}" anywhere: the app adds it below the design automatically.\n\nRender only the quoted text listed above, spelled exactly. Never draw color codes, color swatches, font names, measurements, labels or any of these instructions as visible text.`,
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
  // Resize the whole image to the exact print size (never crop: cropping cut off text at the
  // edges; the closest Gemini aspect ratio is within ~6% of every format, so any stretch is slight),
  // then add the "See Team Member" footer strip ourselves so it can never be cut off.
  const { width, height } = format ?? decode(bytes);
  return addDisclaimerFooter(bytes, width, height);
}

/** Converts JPEG bytes to an 8-bit RGB PNG with pure JS (no native deps; edge-runtime safe). */
function jpegToPng(bytes: Uint8Array): Uint8Array {
  const img = jpeg.decode(bytes, { useTArray: true, formatAsRGBA: false });
  return encode({ width: img.width, height: img.height, data: img.data, depth: 8, channels: 3 });
}
