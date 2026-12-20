import { zipSync } from 'fflate';

export function triggerBlobDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export async function downloadAsZip(
  items: Array<{ name: string; blob: Blob }>,
  zipFileName: string,
): Promise<void> {
  const entries: Record<string, Uint8Array> = {};
  const usedNames = new Set<string>();

  for (const item of items) {
    let uniqueName = item.name;
    let counter = 1;
    while (usedNames.has(uniqueName)) {
      const dot = item.name.lastIndexOf('.');
      if (dot > 0) {
        uniqueName = `${item.name.slice(0, dot)}-${counter}${item.name.slice(dot)}`;
      } else {
        uniqueName = `${item.name}-${counter}`;
      }
      counter++;
    }
    usedNames.add(uniqueName);
    const buf = await item.blob.arrayBuffer();
    entries[uniqueName] = new Uint8Array(buf);
  }

  // Store-level (level 0) for already compressed images/PDFs so zip creation is instant
  const zipped = zipSync(entries, { level: 0 });
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  const zipBlob = new Blob([copy.buffer], { type: 'application/zip' });
  triggerBlobDownload(zipBlob, zipFileName);
}
