// Sends email from a dedicated Gmail account through the Gmail API, using plain fetch so it runs
// in any runtime (including Cloudflare) with no SDK. Configure these Lovable Secrets:
//   GMAIL_CLIENT_ID, GMAIL_CLIENT_SECRET  - the Google Cloud OAuth client
//   GMAIL_REFRESH_TOKEN                   - from authorizing the Gmail account (gmail.send scope)
//   GMAIL_SENDER                          - the Gmail address itself, e.g. mccoys.brandstudio@gmail.com
// Docs: https://developers.google.com/gmail/api/reference/rest/v1/users.messages/send

export type Email = { to: string; subject: string; html: string; text: string; replyTo?: string };

/** True when all the Gmail secrets are set, so callers can skip email quietly otherwise. */
export function gmailConfigured() {
  return ["GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN", "GMAIL_SENDER"].every((k) => process.env[k]);
}

async function accessToken(): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env["GMAIL_CLIENT_ID"] ?? "",
      client_secret: process.env["GMAIL_CLIENT_SECRET"] ?? "",
      refresh_token: process.env["GMAIL_REFRESH_TOKEN"] ?? "",
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as { access_token?: string; error?: string } | null;
  if (!res.ok || !body?.access_token)
    throw new Error(`Gmail sign-in failed (${body?.error ?? res.status}). The Gmail refresh token may need to be renewed.`);
  return body.access_token;
}

/** UTF-8 → base64 (standard alphabet), chunked to avoid call-stack limits. */
function base64(s: string) {
  const bytes = new TextEncoder().encode(s);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

/** RFC 2047 encoding so subjects and names with ’, é, ® etc. survive. */
const encodeHeader = (s: string) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${base64(s)}?=`);
/** Header values may not contain line breaks (header injection). */
const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function buildMime(from: string, fromName: string, e: Email) {
  const boundary = `b${crypto.randomUUID().replace(/-/g, "")}`;
  return [
    `From: ${encodeHeader(oneLine(fromName))} <${oneLine(from)}>`,
    `To: ${oneLine(e.to)}`,
    ...(e.replyTo ? [`Reply-To: ${oneLine(e.replyTo)}`] : []),
    `Subject: ${encodeHeader(oneLine(e.subject))}`,
    "MIME-Version: 1.0",
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    "",
    `--${boundary}`,
    "Content-Type: text/plain; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64(e.text),
    `--${boundary}`,
    "Content-Type: text/html; charset=UTF-8",
    "Content-Transfer-Encoding: base64",
    "",
    base64(e.html),
    `--${boundary}--`,
    "",
  ].join("\r\n");
}

export async function sendGmail(e: Email) {
  if (!gmailConfigured()) throw new Error("Gmail is not configured.");
  const sender = process.env["GMAIL_SENDER"]!;
  const raw = base64(buildMime(sender, "McCoy's Brand Studio", e)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await accessToken()}` },
    body: JSON.stringify({ raw }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(`Email failed to send: ${body?.error?.message ?? res.statusText}`);
  }
}
