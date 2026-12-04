/**
 * `<name><extension>` (default `.gcc.json`) with anything unsafe for a file name replaced by "-"; `fallback`
 * (default "preset") when nothing usable is left, and as a prefix for names Windows reserves. Accented letters are
 * reduced to their plain ASCII letter first (NFKD, combining marks dropped: "café" becomes "cafe"); a name with no
 * ASCII letters or digits at all (for example "日本語") uses the fallback.
 */
export function safeFileName(name: string | undefined, extension = ".gcc.json", fallback = "preset"): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60)
    .replace(/[-.]+$/g, "");
  // Windows treats a name as the device when the part before the FIRST dot is reserved: CON, NUL.x, COM1.v2.
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(base);
  return `${base === "" ? fallback : reserved ? `${fallback}-${base}` : base}${extension}`;
}

/** Offer `blob` as a file download through a temporary link. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // give the browser time to start the download
}

/** Offer `text` as a file download through a temporary link. */
export function downloadText(filename: string, text: string, mime = "application/json"): void {
  downloadBlob(filename, new Blob([text], { type: mime }));
}

/** The text of a file or blob (FileReader, so it works in every browser and in jsdom). */
export function readFileText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}
