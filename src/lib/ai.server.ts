import { editImage, streamResponse } from '@lovable.dev/ai-gateway';
import { BRAND_SYSTEM_PROMPT } from './brand';
import { formatById } from './deliverables';
import { fitDeliverableImage } from './deliverable-image.server';

type Format = ReturnType<typeof formatById>;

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
    : '';
  const stream = await streamResponse({
    model: 'openai/gpt-6-astra',
    store: false,
    reasoning: { effort: 'low' },
    input: [{ role: 'system', content: BRAND_SYSTEM_PROMPT + formatRule }, ...history],
    text: { format: { type: 'json_schema', name: 'flyer_plan', strict: true, schema } },
  }, { maxRetries: 0 });
  let out = '';
  let done = '';
  for await (const event of stream) {
    if (event.type === 'response.output_text.delta') out += event.delta;
    else if (event.type === 'response.output_text.done') done = event.text;
    else if (event.type === 'response.refusal.done') throw new Error(event.refusal || 'The AI declined this request.');
  }
  const text = done || out;
  if (!text) throw new Error('The AI returned an empty answer. Please try again.');
  return JSON.parse(text) as FlyerPlan;
}

export async function renderFlyer(prompt: string, logo: Blob, format?: Format): Promise<Uint8Array> {
  const result = await editImage({
    model: 'openai/gpt-image-2.5-sunburst',
    prompt,
    size: format?.renderSize ?? '1024x1536',
    image: logo,
    output_format: 'png',
  }, { maxRetries: 0 });
  const b64 = result.data?.[0]?.b64_json;
  if (!b64) throw new Error('No image came back. Please try again.');
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return format ? fitDeliverableImage(bytes, format.width, format.height) : bytes;
}
