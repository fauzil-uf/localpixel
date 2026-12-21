import {
  FileDown,
  FileImage,
  FilePlus2,
  Files,
  ImageDown,
  Maximize2,
  RefreshCw,
  UserSquare2,
  type LucideIcon,
} from 'lucide-react';
import type { ToolId } from '../../lib/localStore';

export interface ToolMeta {
  id: ToolId;
  path: string;
  nameKey: string;
  shortKey: string;
  railLabel: string;
  badge: string;
  category: 'pdf' | 'image';
  icon: LucideIcon;
  accentColor: string;
  accentBg: string;
}

export const TOOLS: ToolMeta[] = [
  {
    id: 'pdf_compress',
    path: '/compress-pdf',
    nameKey: 'tools.compressPdf.name',
    shortKey: 'tools.compressPdf.short',
    railLabel: 'Compress PDF',
    badge: '200 KB · 500 KB',
    category: 'pdf',
    icon: FileDown,
    accentColor: 'var(--accent-pdf)',
    accentBg: 'var(--accent-pdf-bg)',
  },
  {
    id: 'image_compress',
    path: '/compress-image',
    nameKey: 'tools.compressImage.name',
    shortKey: 'tools.compressImage.short',
    railLabel: 'Compress Image',
    badge: 'MozJPEG · WebP',
    category: 'image',
    icon: ImageDown,
    accentColor: 'var(--accent-img)',
    accentBg: 'var(--accent-img-bg)',
  },
  {
    id: 'image_background',
    path: '/background-photo',
    nameKey: 'tools.bgPhoto.name',
    shortKey: 'tools.bgPhoto.short',
    railLabel: 'ID / BG Photo',
    badge: 'Red · Blue · 3×4',
    category: 'image',
    icon: UserSquare2,
    accentColor: 'var(--accent-bg-edit)',
    accentBg: 'var(--accent-bg-edit-bg)',
  },
  {
    id: 'image_resize',
    path: '/resize-image',
    nameKey: 'tools.resizeImage.name',
    shortKey: 'tools.resizeImage.short',
    railLabel: 'Resize',
    badge: 'Lanczos3',
    category: 'image',
    icon: Maximize2,
    accentColor: 'var(--accent-resize)',
    accentBg: 'var(--accent-resize-bg)',
  },
  {
    id: 'image_convert',
    path: '/convert-image',
    nameKey: 'tools.convertImage.name',
    shortKey: 'tools.convertImage.short',
    railLabel: 'Convert',
    badge: 'JPG · PNG · WebP',
    category: 'image',
    icon: RefreshCw,
    accentColor: 'var(--accent-convert)',
    accentBg: 'var(--accent-convert-bg)',
  },
  {
    id: 'pdf_merge',
    path: '/merge-pdf',
    nameKey: 'tools.mergePdf.name',
    shortKey: 'tools.mergePdf.short',
    railLabel: 'Merge PDF',
    badge: 'Reorder · Rotate',
    category: 'pdf',
    icon: Files,
    accentColor: 'var(--accent-merge)',
    accentBg: 'var(--accent-merge-bg)',
  },
  {
    id: 'image_to_pdf',
    path: '/image-to-pdf',
    nameKey: 'tools.imageToPdf.name',
    shortKey: 'tools.imageToPdf.short',
    railLabel: 'Img → PDF',
    badge: 'A4 · Letter · Fit',
    category: 'pdf',
    icon: FilePlus2,
    accentColor: 'var(--accent-img2pdf)',
    accentBg: 'var(--accent-img2pdf-bg)',
  },
  {
    id: 'pdf_to_image',
    path: '/pdf-to-image',
    nameKey: 'tools.pdfToImage.name',
    shortKey: 'tools.pdfToImage.short',
    railLabel: 'PDF → Img',
    badge: '1× · 2× · 3×',
    category: 'pdf',
    icon: FileImage,
    accentColor: 'var(--accent-pdf2img)',
    accentBg: 'var(--accent-pdf2img-bg)',
  },
];
