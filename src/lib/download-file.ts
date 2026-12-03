export function saveBase64File(base64: string, filename: string, type: string) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Saves a file returned by downloadMarketing: either its bytes, or a link that downloads it directly. */
export function saveDownload(file: { base64: string | null; url: string | null; filename: string }, type: string) {
  if (file.url) {
    // The link is served as an attachment, so following it downloads without leaving the page.
    const anchor = document.createElement('a');
    anchor.href = file.url;
    anchor.download = file.filename;
    anchor.rel = 'noopener';
    anchor.click();
    return;
  }
  if (file.base64) saveBase64File(file.base64, file.filename, type);
}
