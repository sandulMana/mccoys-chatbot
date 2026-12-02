// Looks up a product photo on mccoys.com from a SKU, using the product page's
// schema.org Product data (the same data search engines read). Plain fetch only,
// so it runs on Cloudflare. Returns null whenever no usable photo is found.

const PRODUCT_URL = "https://www.mccoys.com/shop/p/";
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const TIMEOUT_MS = 15_000;

type LdNode = { "@type"?: string | string[]; sku?: string; image?: string | string[]; "@graph"?: LdNode[] };

function isProduct(node: LdNode) {
  const type = node["@type"];
  return Array.isArray(type) ? type.includes("Product") : type === "Product";
}

/** Finds the first product image URL in a page's JSON-LD blocks, preferring an exact SKU match. */
export function findProductImage(html: string, sku: string): string | null {
  // mccoys.com writes the "+" HTML-encoded (type="application/ld&#x2B;json"), so accept every spelling.
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld(?:\+|&#x2B;|&#43;|&plus;)json["'][^>]*>([\s\S]*?)<\/script>/gi)];
  const products: LdNode[] = [];
  for (const [, json] of blocks) {
    try {
      const parsed = JSON.parse(json ?? "") as LdNode | LdNode[];
      for (const node of Array.isArray(parsed) ? parsed : [parsed, ...(parsed["@graph"] ?? [])]) {
        if (node && isProduct(node)) products.push(node);
      }
    } catch {
      // Ignore malformed blocks.
    }
  }
  const product = products.find((p) => String(p.sku ?? "").trim() === sku) ?? products[0];
  const image = Array.isArray(product?.image) ? product.image[0] : product?.image;
  if (!image) return null;
  try {
    // URLs on the site can contain raw spaces (e.g. ".../2x6 smooth.jpg").
    return new URL(image.trim().replace(/ /g, "%20"), PRODUCT_URL).href;
  } catch {
    return null;
  }
}

/** Returns the product photo for a SKU from mccoys.com, or null if the SKU or photo can't be found. */
export async function fetchProductPhoto(rawSku: string): Promise<Blob | null> {
  const sku = rawSku.trim();
  if (!/^[A-Za-z0-9-]{3,30}$/.test(sku)) return null;
  try {
    const page = await fetch(PRODUCT_URL + encodeURIComponent(sku), {
      headers: { Accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!page.ok) return null;
    const imageUrl = findProductImage(await page.text(), sku);
    if (!imageUrl) return null;
    const image = await fetch(imageUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = image.headers.get("content-type") ?? "";
    if (!image.ok || !/^image\/(jpeg|png|webp)/.test(type)) return null;
    const bytes = await image.arrayBuffer();
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) return null;
    return new Blob([bytes], { type: type.split(";")[0] ?? "image/jpeg" });
  } catch {
    return null;
  }
}
