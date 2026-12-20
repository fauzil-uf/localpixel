import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';

/**
 * Generates a realistic, textured 1440x960 studio sample photo PNG (~1.8–2.4 MB)
 * entirely in memory so users can test compression, resize, convert, and Compare Slider in 1 click.
 */
export async function generateSamplePhotoFile(name = 'studio-sample-photo.png'): Promise<File> {
  const width = 1440;
  const height = 960;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Rich atmospheric landscape backdrop (dusk coastal horizon)
  const sky = ctx.createLinearGradient(0, 0, 0, height * 0.65);
  sky.addColorStop(0, '#0f2942');
  sky.addColorStop(0.45, '#1e5b70');
  sky.addColorStop(0.82, '#e08e5a');
  sky.addColorStop(1, '#f4c78d');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  // Glowing sun disc
  const sun = ctx.createRadialGradient(width * 0.68, height * 0.44, 10, width * 0.68, height * 0.44, 240);
  sun.addColorStop(0, 'rgba(255, 248, 224, 0.96)');
  sun.addColorStop(0.25, 'rgba(253, 211, 138, 0.55)');
  sun.addColorStop(1, 'rgba(253, 211, 138, 0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, width, height);

  // Layered distant mountains
  const drawRidge = (yBase: number, amp: number, freq: number, phase: number, color: string) => {
    ctx.beginPath();
    ctx.moveTo(0, height);
    for (let x = 0; x <= width; x += 8) {
      const y =
        yBase -
        Math.sin(x * freq + phase) * amp -
        Math.cos(x * freq * 2.3 + phase) * (amp * 0.42) -
        Math.sin(x * freq * 5.1) * (amp * 0.14);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };

  drawRidge(height * 0.62, 95, 0.0042, 0.7, '#274c5e');
  drawRidge(height * 0.71, 75, 0.0056, 2.2, '#173747');
  drawRidge(height * 0.81, 55, 0.007, 4.1, '#0d222e');

  // Water reflection shimmer
  const water = ctx.createLinearGradient(0, height * 0.78, 0, height);
  water.addColorStop(0, '#102938');
  water.addColorStop(1, '#07141c');
  ctx.fillStyle = water;
  ctx.fillRect(0, height * 0.78, width, height * 0.22);

  for (let i = 0; i < 42; i++) {
    const y = height * 0.79 + i * 4.8;
    const spread = 50 + i * 7;
    ctx.fillStyle = `rgba(248, 206, 140, ${Math.max(0.05, 0.42 - i * 0.009)})`;
    ctx.fillRect(width * 0.68 - spread / 2 + Math.sin(i * 1.7) * 14, y, spread, 2);
  }

  // Fine photographic film grain so PNG stays rich/uncompressed (~1.8+ MB) and realistic to compress
  const imgData = ctx.getImageData(0, 0, width, height);
  const d = imgData.data;
  let seed = 1337;
  for (let i = 0; i < d.length; i += 4) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const grain = ((seed >>> 24) % 21) - 10;
    d[i] = Math.min(255, Math.max(0, d[i] + grain));
    d[i + 1] = Math.min(255, Math.max(0, d[i + 1] + grain));
    d[i + 2] = Math.min(255, Math.max(0, d[i + 2] + grain));
  }
  ctx.putImageData(imgData, 0, 0);

  // Crisp specimen caption in bottom-left so sharpness is clearly inspectable in Compare Slider
  ctx.fillStyle = 'rgba(255,255,255,0.88)';
  ctx.font = '600 28px system-ui, sans-serif';
  ctx.fillText('LOCALPIXEL SPECIMEN · 1440 × 960', 44, height - 48);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Sample generation failed'))), 'image/png');
  });
  canvas.width = 0;
  canvas.height = 0;
  return new File([blob], name, { type: 'image/png' });
}

/**
 * Generates a realistic 2-page PDF with selectable text + embedded high-res scan images (~1.5–2.2 MB)
 * so users can immediately test PDF compression, target size, Merge PDF, and PDF Compare.
 */
export async function generateSamplePdfFile(name = 'sample-report-2pages.pdf'): Promise<File> {
  const photo = await generateSamplePhotoFile('embedded.png');
  const pngBytes = new Uint8Array(await photo.arrayBuffer());

  const doc = await PDFDocument.create();
  doc.setTitle('LocalPixel Sample Report');
  doc.setAuthor('LocalPixel Studio');
  const fontBold = await doc.embedFont(StandardFonts.HelveticaBold);
  const fontReg = await doc.embedFont(StandardFonts.Helvetica);
  const embeddedImg = await doc.embedPng(pngBytes);

  for (let pageNum = 1; pageNum <= 2; pageNum++) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({
      x: 36,
      y: 745,
      width: 523.28,
      height: 58,
      color: rgb(0.95, 0.97, 0.97),
    });
    page.drawText(`LOCALPIXEL SAMPLE DOCUMENT — PAGE ${pageNum}`, {
      x: 52,
      y: 774,
      size: 16,
      font: fontBold,
      color: rgb(0.05, 0.46, 0.43),
    });
    page.drawText(
      'Selectable vector text stays crisp while embedded raster artwork is recompressed.',
      {
        x: 52,
        y: 755,
        size: 10.5,
        font: fontReg,
        color: rgb(0.28, 0.34, 0.42),
      },
    );

    page.drawImage(embeddedImg, {
      x: 36,
      y: 365,
      width: 523.28,
      height: 348.85,
    });

    page.drawText('Verification checklist:', {
      x: 36,
      y: 325,
      size: 12,
      font: fontBold,
      color: rgb(0.09, 0.12, 0.18),
    });
    const lines = [
      '1. Text remains selectable and searchable after standard PDF compression.',
      '2. Embedded high-resolution images are recompressed safely to shrink file size.',
      '3. Try Balanced preset or the 200 KB / 500 KB quick target chips to compare output.',
    ];
    lines.forEach((line, idx) => {
      page.drawText(line, {
        x: 36,
        y: 300 - idx * 20,
        size: 10.5,
        font: fontReg,
        color: rgb(0.25, 0.3, 0.38),
      });
    });
  }

  const pdfBytes = await doc.save({ useObjectStreams: false });
  const copy = new Uint8Array(pdfBytes.byteLength);
  copy.set(pdfBytes);
  return new File([copy.buffer], name, { type: 'application/pdf' });
}
