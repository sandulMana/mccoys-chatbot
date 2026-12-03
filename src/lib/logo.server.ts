// The McCoy's logo, built into the server bundle as a data URL. Loading it this way (instead
// of fetching /mccoys-logo.png from the site's own address) works everywhere, including
// Lovable's private Preview, where a server-side request to its own URL is refused.
import logoDataUrl from "../../public/mccoys-logo.png?inline";

let cached: Blob | undefined;

/** Returns the official McCoy's logo as a PNG Blob. */
export function getLogo(): Blob {
  if (cached) return cached;
  const base64 = logoDataUrl.slice(logoDataUrl.indexOf(",") + 1);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  cached = new Blob([bytes], { type: "image/png" });
  return cached;
}
