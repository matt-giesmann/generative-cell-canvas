/** `<name>.gcc.json` with anything unsafe for a file name replaced by "-"; "preset" when nothing usable is left. */
export function safeFileName(name: string | undefined): string {
  const base = (name ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60)
    .replace(/[-.]+$/g, "");
  // Windows refuses CON.anything, NUL.anything, COM1.anything and so on, whatever the extension.
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base);
  return `${base === "" ? "preset" : reserved ? `preset-${base}` : base}.gcc.json`;
}

/** Offer `text` as a file download through a temporary link. */
export function downloadText(filename: string, text: string, mime = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // give the browser time to start the download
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
