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

/**
 * Generates a clean 900x1200 studio portrait specimen (formal suit & collared shirt on neutral
 * studio wall) so users can test formal Red/Blue/White background replacement & 3x4/4x6 framing in 1 click.
 */
export async function generateSamplePortraitFile(
  name = 'sample-formal-portrait.png',
): Promise<File> {
  const width = 900;
  const height = 1200;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  // Neutral soft off-white / cool studio wall with gentle lighting falloff
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#dfe5ee');
  bg.addColorStop(0.5, '#e8edf4');
  bg.addColorStop(1, '#d3dce8');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle soft wall shadow halo behind shoulders (tests gradient tolerance)
  const glow = ctx.createRadialGradient(
    width * 0.5,
    height * 0.42,
    80,
    width * 0.5,
    height * 0.42,
    520,
  );
  glow.addColorStop(0, 'rgba(255,255,255,0.45)');
  glow.addColorStop(1, 'rgba(180,194,214,0.2)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  const cx = width * 0.5;

  // Formal dark navy blazer / shoulders
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - 330, height);
  ctx.quadraticCurveTo(cx - 320, 820, cx - 190, 764);
  ctx.lineTo(cx - 92, 718);
  ctx.lineTo(cx + 92, 718);
  ctx.lineTo(cx + 190, 764);
  ctx.quadraticCurveTo(cx + 320, 820, cx + 330, height);
  ctx.closePath();
  const suitGrad = ctx.createLinearGradient(cx - 300, 720, cx + 300, height);
  suitGrad.addColorStop(0, '#1e293b');
  suitGrad.addColorStop(0.5, '#172033');
  suitGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = suitGrad;
  ctx.fill();
  ctx.restore();

  // White formal dress shirt V-front (enclosed inside blazer — tests collar preservation!)
  ctx.beginPath();
  ctx.moveTo(cx - 78, 728);
  ctx.lineTo(cx, 990);
  ctx.lineTo(cx + 78, 728);
  ctx.closePath();
  ctx.fillStyle = '#f8fafc';
  ctx.fill();

  // Formal navy tie
  ctx.beginPath();
  ctx.moveTo(cx - 22, 765);
  ctx.lineTo(cx + 22, 765);
  ctx.lineTo(cx + 32, 965);
  ctx.lineTo(cx, 1005);
  ctx.lineTo(cx - 32, 965);
  ctx.closePath();
  ctx.fillStyle = '#1e3a5f';
  ctx.fill();

  // Tie knot
  ctx.beginPath();
  ctx.moveTo(cx - 26, 748);
  ctx.lineTo(cx + 26, 748);
  ctx.lineTo(cx + 18, 786);
  ctx.lineTo(cx - 18, 786);
  ctx.closePath();
  ctx.fillStyle = '#152c49';
  ctx.fill();

  // Shirt collar flaps seated cleanly inside blazer neckline
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#cbd5e1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx - 76, 728);
  ctx.lineTo(cx - 18, 764);
  ctx.lineTo(cx - 58, 822);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx + 76, 728);
  ctx.lineTo(cx + 18, 764);
  ctx.lineTo(cx + 58, 822);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Blazer lapels
  ctx.fillStyle = '#243247';
  ctx.beginPath();
  ctx.moveTo(cx - 94, 728);
  ctx.lineTo(cx - 165, 815);
  ctx.lineTo(cx - 122, 855);
  ctx.lineTo(cx - 148, 882);
  ctx.lineTo(cx - 4, 1020);
  ctx.lineTo(cx - 82, 740);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(cx + 94, 728);
  ctx.lineTo(cx + 165, 815);
  ctx.lineTo(cx + 122, 855);
  ctx.lineTo(cx + 148, 882);
  ctx.lineTo(cx + 4, 1020);
  ctx.lineTo(cx + 82, 740);
  ctx.closePath();
  ctx.fill();

  // Neck
  const neckGrad = ctx.createLinearGradient(cx - 65, 620, cx + 65, 750);
  neckGrad.addColorStop(0, '#c99372');
  neckGrad.addColorStop(0.5, '#dea987');
  neckGrad.addColorStop(1, '#c38c6b');
  ctx.fillStyle = neckGrad;
  ctx.beginPath();
  ctx.roundRect(cx - 64, 625, 128, 128, 28);
  ctx.fill();

  // Under-chin subtle shadow
  ctx.fillStyle = 'rgba(92, 52, 32, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, 650, 62, 24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Ears
  ctx.fillStyle = '#d59d7a';
  ctx.beginPath();
  ctx.ellipse(cx - 142, 476, 22, 42, -0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx + 142, 476, 22, 42, 0.08, 0, Math.PI * 2);
  ctx.fill();

  // Face oval
  const faceGrad = ctx.createRadialGradient(cx - 24, 420, 30, cx, 470, 210);
  faceGrad.addColorStop(0, '#f0c09e');
  faceGrad.addColorStop(0.65, '#dfa885');
  faceGrad.addColorStop(1, '#c78f6d');
  ctx.fillStyle = faceGrad;
  ctx.beginPath();
  ctx.ellipse(cx, 468, 140, 184, 0, 0, Math.PI * 2);
  ctx.fill();

  // Neat formal dark hair
  ctx.fillStyle = '#1b1918';
  ctx.beginPath();
  ctx.moveTo(cx - 144, 448);
  ctx.bezierCurveTo(cx - 166, 305, cx - 102, 232, cx + 8, 234);
  ctx.bezierCurveTo(cx + 128, 236, cx + 168, 320, cx + 142, 448);
  ctx.quadraticCurveTo(cx + 132, 376, cx + 106, 344);
  ctx.quadraticCurveTo(cx + 22, 314, cx - 78, 344);
  ctx.quadraticCurveTo(cx - 126, 366, cx - 144, 448);
  ctx.closePath();
  ctx.fill();

  // Subtle hair highlight
  ctx.strokeStyle = 'rgba(255,255,255,0.12)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(cx - 10, 355, 102, Math.PI * 1.18, Math.PI * 1.72);
  ctx.stroke();

  // Eyebrows
  ctx.strokeStyle = '#29221f';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(cx - 88, 426);
  ctx.quadraticCurveTo(cx - 54, 412, cx - 22, 424);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx + 22, 424);
  ctx.quadraticCurveTo(cx + 54, 412, cx + 88, 426);
  ctx.stroke();

  // Eyes
  const drawEye = (ex: number) => {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(ex, 456, 24, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#261c17';
    ctx.beginPath();
    ctx.arc(ex, 456, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(ex - 3, 452, 3, 0, Math.PI * 2);
    ctx.fill();
  };
  drawEye(cx - 54);
  drawEye(cx + 54);

  // Subtle nose bridge & tip
  ctx.strokeStyle = 'rgba(138, 88, 62, 0.45)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(cx, 456);
  ctx.lineTo(cx - 6, 514);
  ctx.quadraticCurveTo(cx, 524, cx + 10, 516);
  ctx.stroke();

  // Calm formal smile
  ctx.strokeStyle = '#9c5a4b';
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(cx - 42, 566);
  ctx.quadraticCurveTo(cx, 586, cx + 42, 566);
  ctx.stroke();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Portrait sample generation failed'))),
      'image/png',
    );
  });
  canvas.width = 0;
  canvas.height = 0;
  return new File([blob], name, { type: 'image/png' });
}
