# PRD LocalPixel – Privacy-First Image and PDF Toolkit

**Version 0.3 · December 2026 · Status: Active Build**

**How to read this document.** Requirements use RFC 2119 wording: MUST is mandatory, SHOULD is strongly recommended, MAY is optional. Build priority in v0.3 is **functional-first**: ship rock-solid core image & PDF tools first, then layer privacy verification pages, strict CSP hardening, optional Supabase sync, and AI Upscale.

---

## 1. Product Overview

LocalPixel is a free website that compresses, resizes, converts, merges, and upscales images and PDFs entirely inside the user’s browser. No file is ever uploaded to a server.

| Item | Value |
| --- | --- |
| Product | LocalPixel, a client-side image and PDF toolkit (web app and PWA) |
| Mode | Mode A only: 100% client-side processing. Mode B (self-hosted server or GPU) is out of scope. |
| Tools | Compress PDF, Compress Image, Resize Image, Convert Image, Image to PDF, PDF to Image, Merge & Organize PDF, Upscale Image (Phase 4) |
| Local State & Optional Backend | Local-first presets & history (`IndexedDB`/`localStorage`); optional Supabase accounts & cloud library deferred to Phase 3 |
| Runtime and tooling | Node.js 22 LTS |
| Platforms | Current Chrome, Edge, Firefox, and Safari on desktop; Chrome and Safari on Android and iOS |
| Languages | English (default) and Indonesian |
| Price | Free, no ads, no watermarks, no file-count limits on core features |

**One-line positioning:** the image and PDF tools you already use, minus the upload.

---

## 2. Problem, Goals, Non-Goals

**Problem.** People routinely upload passports, ID cards, diplomas, contracts, and personal photos to free online tools just to shrink a file or change its format. Those tools receive the file, keep it for an unknown period, and rarely offer a verifiable deletion policy. Privacy-conscious users have no easy alternative.

### Goals

1. **Privacy by architecture.** File bytes MUST NOT leave the device in any flow except explicit, opt-in saving.
2. **Small output, good quality.** Reach the smallest file that still passes an objective quality check (SSIM guardrail, section 12).
3. **Fast and predictable.** The UI MUST stay responsive during heavy work, show progress, and allow cancel at all times.
4. **Free-tier friendly.** The product MUST run within Supabase free-tier limits at 1,000 monthly active users.
5. **Trustworthy and accessible.** WCAG 2.2 AA, fully keyboard operable, usable one-handed on a 360 px phone.

### Non-goals

- Server-side or GPU-backed processing (Mode B).
- A full image editor (crop, draw, filters, layers).
- PDF editing (merge, split, annotate, sign) in v1.
- Sharing links to processed files, or any content hosting.
- Social features or public galleries.

---

## 3. Users and Core Scenarios

| Persona | Real situation | What they need |
| --- | --- | --- |
| Job seeker | A portal accepts only a PDF under 500 KB or a photo under 200 KB | Target-size compression that never silently ruins the document |
| University applicant | Certificate scans are 15 MB each, the portal limit is 2 MB | Batch compress with one preset and a single ZIP download |
| Office worker | A contract or payslip must be emailed but cannot go to a random website | Proof that nothing is uploaded, plus reliable PDF compression |
| Seller or creator | PNG product photos are too heavy for a marketplace | Convert to WebP or JPG, resize to exact dimensions, keep quality |
| Privacy-conscious user | Wants a tool that works offline | PWA install and a verifiable no-upload guarantee |

**Primary scenario (must be flawless):** the user lands on the home page, drops a PDF, picks a preset or types a target size, sees the before and after size within seconds, and downloads the result. Three steps, no sign-in.

---

## 4. Key Product Decisions and Trade-offs

| Decision | Alternatives considered | Why this choice |
| --- | --- | --- |
| Process everything in the browser | Server-side processing with auto-delete | A promise of deletion is weaker than an architecture that never receives the file. It also removes the GPU and bandwidth cost that made Mode B unaffordable. |
| Static single-page app on a static host | Next.js with server rendering | No per-request server work is needed. Static hosting is free, fast, and keeps asset bandwidth off Supabase. Landing pages are prerendered at build time for SEO. |
| Supabase is optional and minimal | Supabase as the core data layer, or no backend at all | Core tools work without sign-in. Accounts add convenience (presets, history, opt-in saved results) without making the product depend on them. |
| WASM codecs (jSquash: mozjpeg, WebP, AVIF, oxipng) | Plain `canvas.toBlob` | WASM codecs give smaller files at equal quality and consistent behavior across browsers. Canvas encoders are the fallback only. |
| PDF: structure cleanup, then image recompression, rasterize only on request | Always rasterize pages to JPEG | Rasterizing destroys selectable text and bloats text-heavy PDFs. Image recompression keeps text sharp and searchable. |
| Quality guardrail based on SSIM | Fixed quality slider only | A fixed quality number behaves differently on every image. A measured score lets presets promise a consistent result. |
| Saved results are opt-in, tiny, and expire | Permanent cloud library | Keeps the privacy story honest and keeps Supabase storage and egress inside free-tier limits. |
| Self-hosted fonts, no third-party scripts | Google Fonts, CDN scripts, tag managers | Removes third-party requests, tightens the Content Security Policy, and strengthens the no-upload claim. |

---

## 5. Tech Stack and Architecture

### 5.1 Stack

| Layer | Choice |
| --- | --- |
| Runtime and tooling | Node.js 22 LTS, pnpm, TypeScript (strict mode) |
| Frontend | React 18, Vite, React Router |
| Styling | Tailwind CSS driven by CSS-variable design tokens; Radix UI primitives (shadcn/ui pattern) for accessible components |
| State | Zustand for the job queue and settings; TanStack Query only for Supabase data |
| Worker messaging | Web Workers with Comlink |
| PDF | `pdf-lib` (structure and image stream rewrite), `pdfjs-dist` (rendering, previews, optional raster mode) |
| Images | `@jsquash/jpeg`, `@jsquash/webp`, `@jsquash/avif`, `@jsquash/png`, `@jsquash/oxipng`, `@jsquash/resize`, `ssim.js` |
| Upscale | `onnxruntime-web` (WebGPU, with WASM fallback) running a compact 2x/4x super-resolution ONNX model |
| ZIP | `fflate` |
| i18n | `react-i18next`, JSON catalogs, `Intl.NumberFormat` for sizes |
| Backend | Supabase Auth, Postgres, Storage (optional features only) |
| Hosting | Static host with custom headers (Cloudflare Pages, Netlify, or Vercel) |
| Quality | Vitest, Playwright, axe-core, ESLint, Prettier, GitHub Actions |

**Role of Node.js.** Node.js runs the toolchain: build, tests, linting, Supabase CLI migrations, and scheduled maintenance scripts (the expired-file cleanup job). It MUST NOT process user files. A custom Node server (Fastify) MAY be added only if the chosen host cannot set the required security headers.

### 5.2 Repository Structure

```text
localpixel/
  src/
    app/                 # routes, layout, providers
    features/
      pdf-compress/      # UI + job definition for each tool
      image-compress/
      image-resize/
      image-convert/
      pdf-convert/
      image-upscale/
      account/           # sign-in, presets, history, saved results
    components/ui/       # design-system primitives (Button, Dialog, Slider...)
    components/shared/   # Dropzone, FileRow, CompareSlider, PrivacyBadge
    workers/             # pdf.worker.ts, image.worker.ts, upscale.worker.ts
    lib/                 # supabase client, quota, formatBytes, ssim, i18n
    styles/tokens.css    # all design tokens (section 7)
    locales/en.json, id.json
  supabase/migrations/   # SQL from section 11
  scripts/               # purge-expired.ts (Node.js)
  tests/e2e/             # Playwright specs from section 16
  public/_headers        # security headers (section 13)
```

### 5.3 Processing Data Flow

1. The user selects files. The main thread validates type (magic bytes), size, and count, then creates a job per file in the Zustand queue.
2. Each job is sent to a dedicated Worker as an `ArrayBuffer`, transferred rather than copied.
3. The Worker decodes, processes, and encodes, posting progress messages (0 to 100) at least every 250 ms.
4. The Worker returns a result `Blob` plus metrics (size before, size after, SSIM, elapsed ms).
5. The main thread creates an object URL for preview and download, and revokes it when the row is removed or the page is left.
6. No step performs a network request containing file bytes. A Playwright test enforces this (section 16).

**Worker rules.** Limit concurrency to `min(navigator.hardwareConcurrency - 1, 3)` jobs, or 1 on devices with 4 GB of memory or less (`navigator.deviceMemory`). Jobs MUST be cancellable through `AbortController`, and a cancelled job MUST release its buffers immediately.

---

## 6. Functional Requirements

### 6.1 File Intake (all tools)

- Accept files by drag and drop onto the page, the file picker, and paste from the clipboard (`Ctrl` or `Cmd + V`).
- Validate by magic bytes, never by extension alone: PDF `%PDF-`, JPEG `FF D8 FF`, PNG `89 50 4E 47`, WebP `RIFF....WEBP`, AVIF `ftypavif`. HEIC input SHOULD be supported through a WASM decoder and converted to JPG or WebP.
- Limits: up to 20 files per batch; PDF up to 100 MB and 300 pages; images up to 50 MB and 50 megapixels. Show the exact limit in the dropzone helper text and reject larger files with the matching error message (section 9.6).
- Show a per-file status: queued, processing, done, failed. One failed file MUST NOT stop the others.
- Never modify the original file. Output names follow `<original-name>-compressed.<ext>`, `-resized`, `-converted`, `-upscaled`.

### 6.2 Compress PDF (P0)

**Inputs.** One or many PDFs. Controls: preset, optional target size, advanced options (section 9.2).

| Preset | Max image long edge | JPEG quality (start) | Minimum SSIM on images | Intent |
| --- | --- | --- | --- | --- |
| Light | 2300 px (about 200 DPI on A4) | 85 | 0.98 | Best quality, modest savings |
| Balanced (default) | 1750 px (about 150 DPI) | 72 | 0.95 | Great quality, strong savings |
| Strong | 1300 px (about 110 DPI) | 58 | 0.92 | Smallest size, visible softening on photos |

**Pipeline** (execute in this order and stop early when the target is met):

1. **Structure cleanup.** Re-save with object streams and cross-reference streams, drop unused objects, strip document metadata and thumbnails (when “Remove metadata” is on).
2. **Image recompression.** Enumerate image XObjects. For each image larger than the preset’s long-edge cap, downscale with Lanczos. Re-encode photos as JPEG (mozjpeg). Keep images that need lossless handling (line art, masks, soft masks) lossless and optimized. Replace the stream only if the new stream is smaller.
3. **Scanned-PDF path.** If a page is a single full-page image with no text, treat the page as an image and apply step 2 with a stricter cap.
4. **Font and duplicate cleanup.** De-duplicate identical image streams and embedded fonts where `pdf-lib` allows it safely.
5. **Raster mode (opt-in only).** Render pages with `pdfjs-dist`, encode as JPEG, rebuild the PDF. This destroys selectable text and MUST be labeled so in the UI.

**Target size mode.** When the user enters a target (for example 500 KB), run a bounded search (at most 6 iterations) over JPEG quality, then over the image long-edge cap, caching decoded images between iterations. Stop when the result is between 90% and 100% of the target. Quality MUST NOT fall below 35 and the long-edge cap MUST NOT fall below 900 px. If the target is unreachable, return the smallest valid result and show: “Smallest possible without rasterizing: {size}. Try Raster mode for a smaller file.”

**Edge cases.**

- Password-protected PDF: ask for the password in a dialog, decrypt in memory, and never store the password.
- Output not smaller than the input: keep the original bytes and show “This file is already well optimized. No smaller version was found.”
- Corrupt PDF: fail that file with error `PDF_UNREADABLE`.
- Forms, links, bookmarks, and tagged structure MUST be preserved outside Raster mode.

**Acceptance criteria**

- Given a 12 MB scanned PDF, when the user runs Balanced, then the result is at least 40% smaller, every page renders identically in page count and orientation, and processing finishes in under 20 s on a mid-range laptop.
- Given a text-only PDF, when compressed, then text stays selectable and searchable.
- Given a 500 KB target on a 5 MB PDF, when processing completes, then the result is 450 to 500 KB or the “smallest possible” message appears.
- Given any run, then no network request carries file bytes.

### 6.3 Compress Image (P0)

| Preset | JPEG and WebP quality (start) | AVIF quality (start) | Minimum SSIM |
| --- | --- | --- | --- |
| Light | 85 | 65 | 0.98 |
| Balanced (default) | 75 | 55 | 0.95 |
| Strong | 60 | 42 | 0.92 |

- Default output format is the input format. The user MAY choose JPEG, WebP, AVIF, or PNG.
- PNG uses `oxipng` (lossless). On Strong, offer an opt-in “Reduce colors” step (palette quantization, 256 colors) with a live preview.
- Compute SSIM on a copy downscaled to a 512 px long edge. If SSIM is below the preset floor, raise quality by 5 and retry, up to 4 times.
- Target size mode: binary search on quality (at most 7 iterations, floor 40). If still too large, downscale dimensions in 10% steps (at most 3 steps) and show the new dimensions in the result row.
- Apply EXIF orientation before processing. Strip EXIF, GPS, and ICC metadata by default; a toggle MAY keep the ICC profile.
- The preview MUST update within 400 ms of a control change for images up to 12 MP, using a latest-wins queue that cancels stale work.

**Acceptance criteria:** a 4 MB JPEG photo on Balanced produces a file at least 50% smaller with SSIM of 0.95 or higher; a 1 MB PNG screenshot stays pixel-identical in lossless mode.

### 6.4 Resize Image (P0)

- Modes: Dimensions (width and height, lock aspect ratio on by default), Percent (10 to 200), Long edge (chips: 640, 1080, 1920, 3840 px), Target file size.
- Enlarging is blocked by default. A toggle “Allow enlarging” enables it and shows a notice that enlarging does not add detail (link to the Upscale tool).
- Use Lanczos3 resampling. Show the output dimensions and estimated file size before the user runs the job.
- **Acceptance:** entering width 1200 on a 4000 x 3000 image sets height to 900 automatically.

### 6.5 Convert (P1)

- Image to image: JPEG, PNG, WebP, AVIF in any direction. When converting a transparent image to JPEG, show a background color picker (default white).
- Image to PDF: multiple images become one PDF. Options: page size (Fit to image, A4, Letter), margin (None, Small 10 mm, Medium 20 mm), orientation (Auto). Pages are reorderable by drag and by keyboard (`Alt + Arrow`).
- PDF to image: choose pages (All, range such as `1-3,5`), format (PNG, JPG, WebP), scale (1x, 2x, 3x). Output is a ZIP for more than one page.
- **Acceptance:** converting a PNG with transparency to JPG applies the chosen background and never produces black areas.

### 6.6 Upscale Image (P2)

- Scale: 2x or 4x. Input long edge is capped at 1500 px so the 4x output stays at or below 6000 px.
- Model: a compact super-resolution ONNX model (download budget 15 MB or less), fetched on first use, cached in Cache Storage, and loaded from cache afterwards.
- Process in 256 px tiles with 16 px overlap and feathered blending to avoid seams and memory spikes.
- Use WebGPU when available. Otherwise fall back to WASM with a visible notice: “Your device doesn’t support GPU acceleration. This may take a few minutes.” with an estimate based on the first tile’s timing.
- The user MUST be able to cancel at any time; cancelling frees all tensors.
- **Acceptance:** an 800 x 600 image upscaled 2x yields 1600 x 1200 with no visible tile seams.

### 6.7 Account, Presets, History, Saved Results (P1)

- Sign-in is optional (email magic link and Google). No core tool requires it.
- Presets: save the current settings of any tool under a name (up to 20 presets per user).
- History: keep the last 50 jobs as metadata only (tool, file name, size before, size after, date). History MUST NOT contain file bytes.
- Saved results: off by default. When the user taps “Save to my library”, show a one-time consent dialog stating that this is the only action that sends a file to the cloud. Saved files expire after 7 days (extendable) and count against a 25 MB per-user quota.
- Delete everything: one button in Settings removes presets, history, saved files, and the account.

---

## 7. UI/UX Specification: Design System

**Design direction.** Calm, utilitarian, and trustworthy. Light and airy surfaces, one accent color, generous whitespace, 1 px borders instead of shadows. Do NOT use gradients, glassmorphism, stock illustrations, or decorative animation. The privacy promise is a visible interface element, not a footnote.

### 7.1 Design Tokens

Implement every value below as a CSS custom property in `src/styles/tokens.css`. Components MUST reference tokens, never raw hex values. Verify every text and background pair with axe-core; body text needs at least 4.5:1 contrast and large text and UI boundaries at least 3:1.

```css
:root {
  --bg: #FAFAF9;           --surface: #FFFFFF;      --surface-2: #F5F5F4;
  --border: #E7E5E4;       --border-strong: #D6D3D1;
  --text: #1C1917;         --text-muted: #57534E;
  --primary: #0F766E;      --primary-hover: #115E59; --primary-active: #134E4A;
  --on-primary: #FFFFFF;   --primary-tint: rgb(15 118 110 / 0.08);
  --success: #15803D;      --success-bg: #DCFCE7;
  --warning: #B45309;      --warning-bg: #FEF3C7;
  --danger: #B91C1C;       --danger-bg: #FEE2E2;
  --focus: #0F766E;

  --radius-sm: 8px; --radius-md: 12px; --radius-lg: 16px; --radius-full: 999px;
  --space-1: 4px;  --space-2: 8px;  --space-3: 12px; --space-4: 16px;
  --space-5: 24px; --space-6: 32px; --space-7: 48px; --space-8: 64px;
  --dur-fast: 120ms; --dur-base: 200ms; --dur-slow: 320ms;
  --ease: cubic-bezier(0.2, 0, 0, 1);
  --shadow-overlay: 0 8px 24px rgb(0 0 0 / 0.12);
}

[data-theme="dark"] {
  --bg: #0C0A09;           --surface: #1C1917;      --surface-2: #292524;
  --border: #44403C;       --border-strong: #57534E;
  --text: #FAFAF9;         --text-muted: #A8A29E;
  --primary: #2DD4BF;      --primary-hover: #5EEAD4; --primary-active: #99F6E4;
  --on-primary: #042F2E;   --primary-tint: rgb(45 212 191 / 0.12);
  --success: #4ADE80;      --success-bg: #052E16;
  --warning: #FBBF24;      --warning-bg: #451A03;
  --danger: #F87171;       --danger-bg: #450A0A;
  --focus: #2DD4BF;
}
```

**Theme rules:** default to the system setting (`prefers-color-scheme`); the toggle cycles System, Light, Dark; the choice persists in `localStorage`. Set `data-theme` before first paint with a tiny script allowed by a CSP hash, so the page never flashes the wrong theme.

### 7.2 Typography

Use Inter (variable, Latin and Latin Extended subset), self-hosted as WOFF2 with `font-display: swap` and a preload for the regular weight. Fallback stack: `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. Apply `font-variant-numeric: tabular-nums` to every file size, percentage, and counter so digits do not jitter while values update.

| Style | Size / line height | Weight | Use |
| --- | --- | --- | --- |
| Display | 40 / 48 (30 / 38 below 640 px) | 600, tracking -0.02em | Home headline, savings total |
| Heading 1 | 28 / 36 | 600 | Tool page title |
| Heading 2 | 20 / 28 | 600 | Section and card titles |
| Body | 16 / 24 | 400 | Default text |
| Body small | 14 / 20 | 400 | Helper text, file metadata |
| Caption | 12 / 16 | 500 | Chips, badges. Never go below 12 px. |

Limit text lines to 65 characters (`max-width: 65ch`) for paragraphs. Use sentence case everywhere, no ALL CAPS, no exclamation marks.

### 7.3 Layout, Spacing, Elevation

- 4 px spacing grid; use only the `--space-*` tokens.
- Content container: `max-width: 1120px`, centered, horizontal padding 16 px (below 640), 24 px (640 to 1023), 32 px (1024 and up). Tool workspace container may widen to 1200 px.
- Vertical rhythm between page sections: 64 px desktop, 40 px mobile. Card padding: 20 px. Gap between cards: 16 px (mobile) or 24 px (desktop).
- Surfaces are flat: cards use `--surface` with a 1 px `--border` and `--radius-md`. The only shadow is `--shadow-overlay`, reserved for menus, popovers, dialogs, and toasts.
- Breakpoints: 360 (design baseline), 640, 768, 1024, 1280. Build mobile first.

### 7.4 Icons, Motion, Buttons

- **Icons:** Lucide, 20 px default, 1.75 stroke, `currentColor`. Decorative icons get `aria-hidden="true"`; icon-only buttons get an `aria-label` and a tooltip.
- **Motion:** animate only `opacity` and `transform`. Hover and focus 120 ms, panels and menus 200 ms, dialogs 320 ms, all with `--ease`. Progress bars use `transform: scaleX()`. Under `prefers-reduced-motion: reduce`, replace movement with instant or opacity-only changes.
- **Buttons:** heights 36 px (small, pointer devices only), 44 px (default), 52 px (primary call to action). Horizontal padding 16 px, `--radius-sm`, label 14 px (small) or 16 px weight 500.

| Variant | Style | Use |
| --- | --- | --- |
| Primary | `--primary` fill, `--on-primary` text | The single main action per region (Compress, Download all) |
| Secondary | `--surface` fill, 1 px `--border-strong` | Supporting actions |
| Ghost | Transparent, text `--text` | Tertiary actions, navigation |
| Destructive | `--danger` text on `--danger-bg` | Delete account, delete all data |

States for every variant: hover (use the `-hover` token), active (use the `-active` token), focus-visible (2 px `--focus` ring with 2 px offset, never removed), disabled (50% opacity, `aria-disabled`, `cursor: not-allowed`), loading (spinner replaces the icon, label stays, width stays fixed). Show at most one primary button per view region.

---

## 8. UI/UX Specification: Structure and Screens

### 8.1 Routes

| Route | Screen |
| --- | --- |
| `/` | Home with smart dropzone and tool grid |
| `/compress-pdf` | Compress PDF |
| `/compress-image` | Compress Image |
| `/resize-image` | Resize Image |
| `/convert-image` | Convert Image |
| `/image-to-pdf` and `/pdf-to-image` | Convert to and from PDF |
| `/upscale-image` | Upscale Image |
| `/how-it-works` | Privacy explanation and verification steps |
| `/privacy` | Plain-language privacy policy |
| `/account` | Presets, History, Saved files (signed-in only) |
| `/settings` | Language, theme, defaults, delete all data |

All routes exist in English and Indonesian (`/id/...`). Prerender the home page and every tool landing state at build time. Unknown routes show a 404 screen with a link home.

### 8.2 Global Shell

**Header** (sticky, 64 px tall, 56 px on mobile, 1 px bottom border, `--bg` background):

1. First focusable element: a “Skip to main content” link, visible on focus.
2. Left: wordmark “LocalPixel” with a 24 px logo mark built from a 3 x 3 pixel grid; links to home.
3. Center (desktop only): “Tools” menu (opens a panel listing all six tools, each with an icon and a one-line description), “How it works”, “Privacy”.
4. Right: language switch (EN or ID), theme toggle, and a ghost “Sign in” button (or an avatar menu when signed in).
5. Mobile: the center items move into a full-height sheet opened by a 44 x 44 hamburger button; focus is trapped in the sheet and Escape closes it.

**Footer:** three columns on desktop (Tools, Resources, Privacy), stacked on mobile. Include the line “No ads. No trackers. Files never leave your device.” and a link to the source code if the repository is public.

### 8.3 Home Page (top to bottom)

1. **Hero.** Display headline: “Image and PDF tools that never upload your files.” Subtext (18 px, muted, 56 ch max): “Compress, resize, convert, and upscale right in your browser. Your files stay on your device.” Below it, the smart dropzone (max width 720 px, minimum height 200 px) with the title “Drop a PDF or image here”, a secondary button “Choose files”, and the helper “or paste with Ctrl+V”. Below the dropzone, the Privacy badge (section 9.3).
   - Dropping one or more PDFs opens `/compress-pdf` with the files preloaded; dropping images opens `/compress-image`. A mixed drop opens a dialog titled “What would you like to do?” listing the matching tools for each file type.
2. **Tool grid.** Heading 2 “All tools”. Six cards: 3 columns (1024 and up), 2 columns (640 to 1023), 1 column below. Each card is one link containing: a 40 px icon tile with `--primary-tint` background, the tool name (18 px, weight 600), a two-line description (14 px, muted), and a caption chip “Runs on your device”. Hover changes the border to `--border-strong`; focus shows the standard ring. Do not lift or scale cards.
3. **How it stays private.** Heading 2 plus three numbered steps in a row (stacked on mobile): “1. You choose a file”, “2. Your browser does the work”, “3. You download the result”. Below: a text link “Verify it yourself” to `/how-it-works`.
4. **FAQ.** An accordion with five questions: “Is my file uploaded anywhere?”, “How can I check that?”, “What happens if I sign in?”, “Does it work offline?”, “What are the file limits?”. One panel open at a time; the first is closed by default.
5. **Footer.**

### 8.4 Tool Page Layout

- **Page header:** Heading 1 (tool name), a one-line subtitle, and the Privacy badge aligned right on desktop and below the subtitle on mobile.
- **Desktop (1024 and up):** two columns, `grid-template-columns: minmax(0, 1fr) 360px`, 24 px gap. Left column holds the Dropzone, then the File list, then the Compare view. The right column holds the Settings panel, sticky at `top: 88px`, containing the preset control, target size, advanced options, and the primary action button pinned at the panel’s bottom (full width, 52 px).
- **Below 1024:** one column in the order Dropzone, File list, Settings. The primary action moves into a sticky bottom action bar (72 px plus the safe-area inset) showing a summary (“3 files, 14.2 MB”) on the left and the primary button on the right.
- **Dropzone sizes:** minimum height 240 px desktop, 180 px mobile; 2 px dashed `--border-strong` border, `--radius-lg`. Once files exist, the Dropzone collapses to a 72 px strip (“Add more files”) above the list.
- **Empty state (no files):** the Settings panel stays visible but all controls are disabled and the primary button reads “Choose a file to start”.

### 8.5 Result State

When every file in the batch finishes:

1. Show a summary card at the top of the left column: the savings as Display text (“Saved 9.4 MB”) with a success chip (“-78%”), and the line “3 files, 14.2 MB to 4.8 MB”.
2. Buttons: “Download all (.zip)” (primary, shown only when more than one file), “Compress more files” (secondary), “Start over” (ghost).
3. Each row shows a Compare button (section 9.4) and its own Download button.
4. Move focus to the summary heading and announce the result through the live region (section 10.1).

### 8.6 Account Page

Three tabs: Presets, History, Saved files. A usage meter at the top shows “Library: 6.2 MB of 25 MB” (a 4 px progress bar, warning color above 80%). Saved file rows show the name, size, and “Expires in 5 days” with actions “Extend 7 days”, “Download”, “Delete”. Empty states: “No saved presets yet. Save your current settings from any tool.” and “Nothing saved. Files you save to your library appear here.”

### 8.7 How It Works Page

Explain the architecture in plain language, then give a numbered “Verify it yourself” procedure: (1) press F12 and open the Network tab, (2) enable “Preserve log”, (3) process a file, (4) confirm that no request carries your file and that only static assets load. Add a short note: “Turn off your internet after the page loads. The tools keep working.”

---

## 9. UI/UX Specification: Components and States

### 9.1 Dropzone

- Build it as one control: a `<label>` wrapping a visually hidden `<input type="file" multiple>` with the tool’s `accept` list, plus a visible “Choose files” button. The whole zone is clickable and operable with Enter and Space.
- Content (idle): a 32 px upload icon, a title (“Drop files here”), and a helper line per tool: PDF tools “PDF up to 100 MB. Nothing is uploaded.”; image tools “JPG, PNG, WebP, or AVIF up to 50 MB each. Nothing is uploaded.”
- Drag over the zone: border becomes solid `--primary`, background `--primary-tint`, title changes to “Release to add files”.
- Drag anywhere on the page: show a full-viewport overlay (inset 16 px dashed `--primary` border, centered text “Release to add files”) so users can drop anywhere. Remove it on drag leave or drop.
- Unsupported drag: if every dragged item has an unsupported type, use `--danger` border and the text “This file type isn’t supported”.
- After the first file is added, collapse the zone to a 72 px “Add more files” strip; keep it focusable and droppable.

### 9.2 Settings Panel Controls

#### Compress PDF

| Control | Spec |
| --- | --- |
| Preset | A radio group rendered as three stacked option cards. Selected card: 2 px `--primary` border, `--primary-tint` background, check icon. Labels and helpers: Light “Best quality. A modest size reduction.” / Balanced “Recommended. Big reduction, quality stays high.” / Strong “Smallest file. Photos may look softer.” Default: Balanced. |
| Set a target size | A switch, off by default. When on, reveal a number input (`inputmode="decimal"`, minimum 10) and a unit select (KB default, MB). Helper: “We’ll find the best quality that fits.” If the target is larger than the file: “This file is already smaller than your target.” |
| Advanced options | A disclosure button, collapsed by default, with `aria-expanded`. |
| Remove metadata | A switch inside Advanced, on by default. Helper: “Removes author, creation tool, and thumbnails.” |
| Maximum image resolution | A select inside Advanced: Preset default, 72, 110, 150, 200 DPI, Original. |
| Image quality | A slider (30 to 95) with a linked number input, inside Advanced. Moving it switches the preset display to “Custom”. |
| Raster mode | A switch inside Advanced, off by default, with a warning callout (`--warning-bg`): “Pages become images. Text can no longer be selected or searched.” |
| Primary button | “Compress {n} file(s)”. Disabled copy: “Choose a file to start”. While running: disabled “Compressing... {percent}%” plus a secondary “Cancel” button. |

- **Compress Image.** Output format select (Same as original, JPG, WebP, AVIF, PNG); the same three preset cards; quality slider with number input (1 to 100); target size switch; “Resize” disclosure reusing the Resize controls; “Remove metadata” switch (on); for PNG on Strong, a “Reduce colors” switch with a live preview.
- **Resize Image.** A segmented control (Dimensions, Percent, Long edge, Target size); width and height inputs with a lock-aspect toggle button (`aria-pressed`, on by default); chips for long-edge presets (640, 1080, 1920, 3840 px); “Allow enlarging” switch (off). Always show a live line “Output: 1200 x 900 px, about 380 KB”.
- **Convert.** Target format select; a background color picker shown only for transparent to JPG; Image to PDF adds page size, margin, and orientation selects and a reorderable page list; PDF to Image adds a page range input (placeholder `All pages, or 1-3, 5`), format, and scale (1x, 2x, 3x).
- **Upscale.** A segmented control (2x, 4x); an info line showing the output size (“Output: 1600 x 1200 px”); a status line for the model (“Model ready” or “Downloads once, about 12 MB”); a GPU status chip (“GPU accelerated” or “CPU mode, slower”).

All numeric inputs MUST validate on blur, show inline error text under the field (`aria-describedby`, `aria-invalid`), and never block typing.

### 9.3 Privacy Badge

- A pill, 32 px tall, `--primary-tint` background, `--primary` text, 16 px lock icon, text “Processed on your device”.
- It is a button. Click opens a non-modal popover (320 px wide) titled “Your files stay here” with three lines: “Your browser reads and processes the file.” / “Nothing is uploaded to LocalPixel or anyone else.” / “Check it yourself: open the Network tab while you work.” and a link “How to verify”.
- Show it in the tool page header, under the home dropzone, and inside the Settings panel of every tool. After the app’s offline cache finishes installing, add a second pill “Works offline”.

### 9.4 Compare View

- **Images.** Stack the original and the result in one container and reveal the result with a clip. Place a draggable divider with a 2 px line and a 40 px circular knob (arrows icon); the hit area is 44 px wide. Corner labels: “Original” (left) and “Compressed” (right), each with the file size. Controls: “Fit” and “100%” toggle; at 100%, drag or use arrow keys to pan; pinch to zoom on touch. The slider is `role="slider"` with `aria-label="Comparison position"`, `aria-valuemin="0"`, `aria-valuemax="100"`, and `aria-valuetext` such as “Showing 60% original”. Keys: Left and Right move 2%, Shift plus arrow moves 10%, Home and End jump to 0 and 100. Use previews capped at 2048 px on the long edge to save memory.
- **PDF.** Desktop: two panes side by side (Original, Compressed) with synchronized scrolling. Mobile: tabs “Original” and “Compressed”. Both have a page stepper (“Page 2 of 12”, previous and next buttons, direct page input) and render lazily with `pdfjs-dist` at 1.25 scale.
- Open the Compare view as a dialog on mobile (full screen) and as an inline panel below the file list on desktop. Escape closes the dialog and returns focus to the button that opened it.

### 9.5 File Row

Grid columns: thumbnail, details, status, actions. Row height 72 px (auto on mobile).

- **Thumbnail:** 48 px square, `--radius-sm`, `object-fit: cover`. PDFs show a lazily rendered first page.
- **Details:** file name (14 px, weight 500, truncated in the middle, full name in `title`); metadata line (caption, muted), for example “2.4 MB, PDF, 12 pages” or “4000 x 3000, JPG”.
- **Status by state:** Queued shows “Waiting”. Processing shows a 4 px progress bar and the percent (tabular numbers). Done shows “2.4 MB to 612 KB” and a success chip “-75%”. No savings shows a warning chip “Already optimized”. Failed shows the error message in `--danger` plus a ghost “Retry” button.
- **Actions:** Compare (eye icon), Download (download icon), Remove (x icon). Each is 44 x 44 px with an `aria-label` that includes the file name, for example “Download report-compressed.pdf”. On mobile, keep Download visible and move the rest into a “More” menu.
- Removing a file shows a toast with “Undo” for 5 seconds and frees the file’s memory only after the toast expires.

### 9.6 Error and Notice Catalog

Show errors in the file row or as an inline callout, never as `alert()`. Messages state what happened and what to do, without blame and without error codes in the visible text. Keep the code in a “Copy details” action that never includes file names or contents.

| Code | Trigger | Message | Action |
| --- | --- | --- | --- |
| `FILE_TYPE` | Unsupported type | “This file type isn’t supported. Use PDF, JPG, PNG, WebP, or AVIF.” | Dismiss |
| `FILE_TOO_LARGE` | Over size limit | “This file is {size}. The limit is {limit}. Try a smaller file.” | Dismiss |
| `TOO_MANY_FILES` | More than 20 files | “You can add up to 20 files at a time. The first 20 were added.” | Dismiss |
| `PDF_ENCRYPTED` | Password required | “This PDF is password-protected. Enter the password to continue.” | Password dialog |
| `PDF_UNREADABLE` | Parse failure | “This PDF is damaged and couldn’t be read. Open it in a PDF viewer and save a new copy.” | Remove |
| `IMAGE_DECODE` | Decode failure | “We couldn’t read this image. It may be damaged or in an unsupported format.” | Remove |
| `OUT_OF_MEMORY` | Allocation failure | “Your browser ran out of memory. Try fewer files or a lighter preset.” | Retry with one file |
| `TARGET_UNREACHABLE` | Target too small | “The smallest possible size is {size}. Raise your target or try Raster mode.” | Keep result |
| `NO_SAVINGS` | Output not smaller | “This file is already well optimized. No smaller version was found.” (warning, not error) | Download original |
| `MODEL_DOWNLOAD_FAILED` | Upscale model fetch | “The upscale model couldn’t be downloaded. Check your connection and try again.” | Retry |
| `QUOTA_EXCEEDED` | Library over 25 MB | “Your library is full (25 MB). Delete a saved file to make space.” | Open library |
| `OFFLINE_SAVE` | Save while offline | “You’re offline. Saving to your library needs an internet connection.” | Dismiss |
| `UNKNOWN` | Anything else | “Something went wrong. Your file wasn’t uploaded or lost. Try again.” | Retry, Copy details |

### 9.7 Progress, Toasts, Dialogs, System States

- **Progress:** per-file determinate bars. Show an estimated time remaining only after 3 seconds of work and only when the estimate is stable. First load of WASM modules shows an indeterminate bar with “Preparing tools...”.
- **Toasts:** bottom center on desktop, above the sticky action bar on mobile; `role="status"`; auto-dismiss after 5 seconds except errors, which persist until dismissed; stack at most three.
- **Dialogs:** built on Radix Dialog; maximum width 480 px; focus trap; Escape closes; primary action on the right. Destructive confirmations name the action (“Delete all my data”) and require typing `DELETE`.
- **Skeletons:** use skeleton rows for Account lists only. Do not use spinners except inside buttons.
- **Offline banner:** a slim info bar under the header: “You’re offline. Local tools still work.” It hides when the connection returns.

### 9.8 Microcopy Rules

- Buttons use verb plus object: “Compress 3 files”, “Download all”, never “Submit” or “OK”.
- Never show technical terms in the interface. Show “Quality check passed” instead of “SSIM 0.96”; show “Preset” instead of “profile”.
- Show sizes with `Intl.NumberFormat`: 1 KB = 1024 bytes, labeled KB and MB, one decimal from 1 MB upward (“2.4 MB”), no decimals below.
- Show savings as a percent with a minus sign and a success chip (“-75%”). Never invent savings numbers before a job has run.
- Tone: plain, calm, direct. No exclamation marks, no emoji, no marketing superlatives.

---

## 10. UI/UX Specification: Interaction, Accessibility, Responsive, Localization

### 10.1 Interaction Rules

| Situation | Required behavior |
| --- | --- |
| Any user action | Visible feedback within 100 ms (pressed state, spinner, or progress) |
| Files added | Add rows immediately, move focus to the file list heading, announce “3 files added” in the live region |
| Settings changed on an image | Debounce 300 ms, cancel stale work (latest wins), update the preview and the “Output” size line |
| Job started | Disable the primary button, show “Cancel”, keep settings editable only for jobs not yet started |
| Job cancelled | Stop within 500 ms, release memory, restore the row to its pre-run state |
| Job finished | Brief success tint on the row (600 ms; none under reduced motion), move focus to the summary heading, announce “Done. Saved 9.4 MB.” |
| Download | Trigger a normal browser download from an object URL. Never open a new tab. |
| Leaving with unfinished jobs | Show the browser’s `beforeunload` prompt only while a job is running |
| Sign-in prompt | Never block a tool. Mention the account only on the Account entry points and after a result (“Save presets with a free account”), dismissible and shown once per session. |

**Live region.** One visually hidden `aria-live="polite"` element announces progress at 25% steps, completion, and errors. Do not announce every percent.

**Keyboard shortcuts** (active when no text field is focused; list them in a “Keyboard shortcuts” dialog opened with `?`):

| Key | Action |
| --- | --- |
| `O` | Open the file picker |
| `Enter` | Run the primary action when enabled |
| `Esc` | Cancel the running job, or close the open dialog |
| `Ctrl/Cmd + S` | Download the result (all files as ZIP when more than one) |
| `Ctrl/Cmd + V` | Paste files or images from the clipboard |
| `?` | Show shortcuts |

### 10.2 Accessibility Requirements (WCAG 2.2 AA)

- Use semantic landmarks: one `<header>`, `<nav>`, `<main>`, `<footer>`; one `<h1>` per page; heading levels never skip.
- Every interactive element is reachable and operable by keyboard in a logical order; focus is always visible (2 px ring, 3:1 contrast against adjacent colors) and never trapped except inside open dialogs.
- Touch and pointer targets are at least 44 x 44 px (the WCAG 2.2 minimum is 24 px; this product uses the larger size).
- Never convey state by color alone: pair color with an icon or text (success chip has a check icon, errors have an alert icon).
- Form controls have visible labels, helper text linked through `aria-describedby`, and error text linked through `aria-errormessage`.
- The Compare slider, segmented controls, switches, and disclosures follow the WAI-ARIA Authoring Practices patterns. Use Radix primitives where possible.
- Support 200% text zoom and reflow at 320 px width without horizontal scrolling (except inside the zoomed image preview).
- Respect `prefers-reduced-motion` and `prefers-color-scheme`; support `forced-colors` mode by keeping borders and focus rings visible.
- Provide text alternatives: thumbnails use the file name as `alt` text; decorative icons are hidden from assistive technology.
- CI MUST run axe-core on every route and every key state (empty, files added, processing, done, error) and fail on any serious or critical violation. Manual screen-reader pass (VoiceOver and NVDA) before each release.

### 10.3 Responsive Behavior

| Breakpoint | Layout changes |
| --- | --- |
| 360 to 639 | Single column; hamburger navigation; tool grid 1 column; sticky bottom action bar; Compare opens as full-screen dialog; file row actions collapse into “More” |
| 640 to 1023 | Single column with wider gutters; tool grid 2 columns; header shows language and theme controls inline |
| 1024 to 1279 | Two-column tool workspace with a 360 px sticky Settings panel; header shows the Tools menu; tool grid 3 columns |
| 1280 and up | Same as above with the 1200 px workspace container |

Use `100dvh` (not `100vh`) for full-height sheets and dialogs, and pad fixed bars with `env(safe-area-inset-bottom)`. Test at 360 x 640, 390 x 844, 768 x 1024, 1440 x 900.

### 10.4 Localization

- Languages: English (default) and Indonesian. Put every user-facing string in `src/locales/{en,id}.json`; no hard-coded strings in components.
- Detect language in this order: URL prefix (`/id/`), stored choice, `navigator.language`, then English. The header switch changes the URL and remembers the choice.
- Allow 30% text expansion in layouts. Use `Intl.NumberFormat` for numbers and sizes (Indonesian uses a comma as the decimal separator) and `Intl.DateTimeFormat` for dates.
- Never embed text in images. Set `<html lang>` and `hreflang` alternates.

### 10.5 First-Run and Empty States

- First visit shows no tutorial, tour, or modal. The page itself explains the flow.
- Tool page empty state: the Dropzone plus, below it, a muted line “Tip: you can also paste an image with Ctrl+V.”
- After a result, show one dismissible inline suggestion for the logical next tool (for example, after compressing a photo: “Need exact dimensions? Resize this image”).

---

## 11. Supabase Data Model and Free-Tier Strategy

Supabase serves only the optional account features. Check the current free-tier limits on Supabase’s pricing page and in the project dashboard before launch, because they change; the design below stays well under them by keeping rows tiny and files rare.

### 11.1 Schema

```sql
create table public.presets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null check (tool in ('pdf_compress','image_compress','image_resize','image_convert','image_upscale')),
  name text not null check (char_length(name) between 1 and 40),
  settings jsonb not null check (pg_column_size(settings) < 2048),
  created_at timestamptz not null default now()
);

create table public.history (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tool text not null,
  file_label text not null check (char_length(file_label) <= 80),
  bytes_before bigint not null,
  bytes_after bigint not null,
  created_at timestamptz not null default now()
);

create table public.saved_files (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  path text not null unique,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 5242880),
  sha256 text not null,
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now(),
  unique (user_id, sha256)
);

alter table public.presets enable row level security;
alter table public.history enable row level security;
alter table public.saved_files enable row level security;

create policy "own presets" on public.presets for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own history" on public.history for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own saved files" on public.saved_files for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
```

Create a private Storage bucket named `results` with a policy that restricts every operation to the user’s own folder:

```sql
create policy "own folder" on storage.objects for all to authenticated
  using (bucket_id = 'results' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'results' and (storage.foldername(name))[1] = auth.uid()::text);
```

Object paths follow `{user_id}/{sha256}.{ext}`. Enforce the quotas below with database triggers so a modified client cannot bypass them:

- `presets`: at most 20 rows per user.
- `history`: keep the newest 50 rows per user; a trigger deletes older rows on insert.
- `saved_files`: at most 25 MB total per user (sum of `size_bytes`) and 5 MB per file; reserve the row first, then upload, and delete the row if the upload fails.

### 11.2 Free-Tier Cost Controls

1. **Default off.** Saving is opt-in, so most users never touch Storage.
2. **Compress before saving.** Saved results always pass the Balanced preset first, and the UI shows the final size before upload.
3. **Hard quotas** (above) enforced in the database, not only in the interface.
4. **Expiry.** Files expire after 7 days. A daily GitHub Actions job runs `scripts/purge-expired.ts` (Node.js, service-role key stored as an Actions secret) that calls the Storage API to remove expired objects and then deletes their rows. Do not delete from `storage.objects` with SQL; that leaves the stored data behind.
5. **Dedup.** Hash the file with SHA-256 in the browser; if `(user_id, sha256)` already exists, extend the expiry instead of uploading again.
6. **Metadata only for history.** Never store file names beyond an 80-character label, never store content.
7. **Egress control.** Downloads come from signed URLs valid for 60 seconds. Static assets, fonts, WASM, and the model are served by the static host, never by Supabase.
8. **Write batching.** Save history in one insert per completed batch. Debounce preset edits by 800 ms.
9. **Auth traffic.** Use magic link and Google sign-in only; keep sessions at the default refresh behavior and do not poll the session.
10. **Monitoring.** A weekly script reads storage and database usage; log a warning at 70% and set a feature flag that disables “Save to my library” at 90% of any limit.
11. **Abuse prevention.** Saving requires sign-in, a verified email, and passes the quotas; add Cloudflare Turnstile or Supabase’s built-in captcha on sign-up if abuse appears.

---

## 12. Quality Guardrails: Smaller Files Without Visible Damage

The goal is the smallest file that still passes an objective check. Implement the following in the Worker layer.

```ts
// Image compression loop (pseudo-code, per file)
async function compressImage(src: ImageData, opts: Opts): Promise<Result> {
  const ref = downscaleForMetrics(src, 512);              // long edge 512 px
  let q = opts.startQuality;                              // from the preset table
  for (let attempt = 0; attempt < 4; attempt++) {
    const out = await encode(src, opts.format, q);        // WASM codec
    const score = ssim(ref, downscaleForMetrics(await decode(out), 512));
    if (score >= opts.minSsim) return finalize(out, score);
    q = Math.min(q + 5, 95);                              // raise quality, retry
  }
  return finalize(await encode(src, opts.format, 95), null);
}
// Target-size mode wraps this in a binary search on q (max 7 iterations, floor 40).
```

### Rules

1. **Never return a larger file.** If the best result is not smaller than the input, return the original and the `NO_SAVINGS` notice.
2. **Verify every output.** Decode the encoded image and check dimensions match; reopen the rebuilt PDF with `pdf-lib` and check the page count and page sizes match. On any mismatch, fail safe by keeping the original bytes.
3. **Classify content before choosing a codec.** Count unique colors on a 128 px downsample. More than 2,000 unique colors means photographic content (lossy JPEG or WebP). Fewer means graphics, screenshots, or line art (keep lossless PNG, optimized, or palette-quantized when the user allows).
4. **Protect color.** When stripping an ICC profile, convert pixels to sRGB first so colors do not shift. Preserve alpha in every format that supports it.
5. **Protect text.** Outside Raster mode, text and vector content in PDFs MUST NOT be altered. Never downscale below the long-edge floor (900 px) automatically.
6. **Respect orientation.** Apply EXIF orientation to pixels, then remove the tag.
7. **Preview honesty.** The preview in Compare view is the real encoded output, not a simulation.
8. **Golden set.** Maintain 12 fixture files (photos, screenshots, line art, a scanned PDF, a text PDF, an image-heavy PDF, a transparent PNG, a large JPEG, a rotated JPEG) with recorded expected size ratios and minimum SSIM. A regression of more than 5% in size or any drop below the preset’s SSIM floor fails CI.

---

## 13. Security Requirements

### 13.1 Threat Model

| Threat | Mitigation |
| --- | --- |
| Malicious or malformed PDF or image (parser bugs, decompression bombs) | Magic-byte validation, size, page, and pixel limits, processing inside Web Workers, hard time and memory ceilings, fail-safe cancellation |
| Cross-site scripting | Strict CSP without `unsafe-inline` or `unsafe-eval`, React’s default escaping, no `dangerouslySetInnerHTML`, no third-party scripts, sanitized file names |
| Supply-chain attack on npm packages | Lockfile committed, exact versions for WASM and PDF libraries, `pnpm audit` and dependency review in CI, Dependabot or Renovate with human review, no postinstall scripts from untrusted packages, Subresource Integrity for any external asset |
| Silent data exfiltration | `connect-src` limited to the site and the Supabase project, a Playwright test that fails on any request carrying file bytes (section 16), no analytics payload containing file data |
| Account takeover | Supabase Auth with magic link and OAuth, secure session handling, rate-limited auth endpoints, email verification before saving files |
| Unauthorized access to saved files | Row Level Security on every table, private bucket with per-user folder policy, 60-second signed URLs, optional client-side AES-GCM encryption |
| Clickjacking | `frame-ancestors 'none'` |
| Abuse of storage | Database-enforced quotas, expiry, dedup, sign-in required to save |
| Leaked secrets | `service_role` key only in CI secrets, never in the client bundle; secret scanning enabled on the repository |

### 13.2 Required Headers

Set these in `public/_headers` (Cloudflare Pages or Netlify syntax) or the host’s equivalent. Replace `PROJECT_REF` and the theme-script hash.

```text
/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval' 'sha256-THEME_SCRIPT_HASH'; style-src 'self'; img-src 'self' blob: data:; font-src 'self'; connect-src 'self' https://PROJECT_REF.supabase.co; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests
  Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
  X-Content-Type-Options: nosniff
  Referrer-Policy: no-referrer
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Cross-Origin-Resource-Policy: same-origin
```

If multi-threaded WASM is adopted, add `Cross-Origin-Opener-Policy: same-origin` and `Cross-Origin-Embedder-Policy: require-corp` and use the redirect-based OAuth flow, because a cross-origin opener policy breaks OAuth popups. Serve WASM, the model, and fonts from the same origin.

### 13.3 File Handling

- Parse and encode only inside Workers. A parser crash MUST surface as a failed row, never a broken page.
- Enforce ceilings before decoding: reject images above 50 megapixels by reading the header first; reject PDFs above 300 pages; abort any job running longer than 120 seconds with an offer to retry with a lighter preset.
- Do not execute or render active PDF content (JavaScript, launch actions, embedded files). Strip them in Raster mode and ignore them elsewhere.
- Sanitize output file names: remove path separators and control characters, limit to 120 characters.
- Revoke object URLs and clear buffers when a row is removed or the page unloads. Never write file content to `localStorage`, `IndexedDB`, or logs.

### 13.4 Supabase and Privacy

- Row Level Security enabled on every table and bucket; verify with an automated test that user A cannot read or write user B’s rows or files.
- Use only the `anon` key in the client; keep sessions in Supabase’s default storage; sign out clears local state.
- Offer optional client-side encryption for saved files (AES-GCM through WebCrypto, key derived from a user passphrase with PBKDF2 or Argon2). State clearly that losing the passphrase makes the files unrecoverable.
- Publish a plain-language privacy policy that lists exactly what is stored (email, presets, history metadata, saved files) and offers one-click deletion of all data.
- Logs and error reports MUST NOT contain file names, file contents, or Supabase tokens. If an error tracker is used, scrub all payloads and disable session replay.

---

## 14. Performance, Compatibility, Offline

| Area | Requirement |
| --- | --- |
| Load | Largest Contentful Paint under 2.5 s on a mid-range phone over 4G; Cumulative Layout Shift under 0.1; Interaction to Next Paint under 200 ms |
| Bundle | Home route initial JavaScript at most 200 KB gzip; each tool is a lazy route chunk; WASM codecs and the upscale model load on first use only |
| Processing speed | 10 MB PDF on Balanced finishes under 15 s and a 12 MP image under 3 s on a mid-range laptop; the UI never blocks the main thread for more than 50 ms |
| Memory | Estimate peak memory before each job (`pixels x 4 bytes x copies`). If the estimate exceeds 60% of `navigator.deviceMemory`, warn and process one file at a time. Process PDFs page by page where possible |
| Browsers | Last two versions of Chrome, Edge, Firefox, Safari (desktop); Chrome and Safari on Android and iOS. Feature-detect WebGPU, AVIF encode, and `OffscreenCanvas`, and fall back gracefully |
| Offline | Register a service worker that precaches the app shell, fonts, and WASM modules; cache the upscale model on first use. Show the “Works offline” pill only when precaching has completed |
| Quality gates | Lighthouse scores of at least 90 for Performance, Accessibility, Best Practices, and SEO on the home and one tool route, enforced by Lighthouse CI |

---

## 15. Analytics and Success Metrics

**Analytics rules.** Use cookieless, privacy-friendly analytics (self-hosted Plausible or Umami). Allowed events: `tool_opened`, `job_completed`, `job_failed`, `account_created`, `library_save`. Allowed properties: tool name, preset, error code, and bucketed sizes (for example “1-5 MB”) and bucketed savings. Never send file names, exact sizes, file content, or IP-derived identifiers. Show a short analytics notice in the privacy policy.

| Metric | Target |
| --- | --- |
| Median PDF size reduction on Balanced for image-containing PDFs | At least 40% |
| Image quality check pass rate (output at or above the preset SSIM floor) | At least 98% |
| Jobs ending in a failure state | Under 2% |
| Requests carrying file bytes in flows without sign-in | 0 (verified by automated test) |
| Time from first drop to first download (median) | Under 30 s |
| Supabase usage at 1,000 monthly active users | Under 60% of every free-tier limit |
| Lighthouse (Performance, Accessibility, Best Practices, SEO) | At least 90 each |

---

## 16. Testing and Acceptance

| Layer | Tooling | Scope |
| --- | --- | --- |
| Unit | Vitest | `formatBytes`, target-size search, SSIM helper, page-range parser, quota math, i18n key coverage |
| Worker integration | Vitest with fixtures | Each pipeline against the golden set (section 12): size ratio, SSIM floor, page count, output validity |
| End to end | Playwright (Chromium, Firefox, WebKit) | Full flows for every tool at 390 x 844 and 1440 x 900 |
| Accessibility | axe-core in Playwright, manual VoiceOver and NVDA | Every route and every state in section 10.2 |
| Visual regression | Playwright screenshots | Key states in light and dark mode |
| Performance | Lighthouse CI | Budgets in section 14 |
| Security | `pnpm audit`, CSP evaluator, RLS tests | Headers, dependencies, cross-user access denial |

**Mandatory no-upload test.** In Playwright, register `page.on('request')` before any interaction. Run the full compress flow for each tool without signing in, then assert that every request is a `GET` to the site’s own origin (static assets), that no request has a body, and that no request goes to any other host. The test fails the build on any violation.

### Definition of done for each feature

1. Meets every acceptance criterion in section 6.
2. UI matches sections 7 to 10, including all states (empty, processing, done, error, offline).
3. Passes axe-core with no serious or critical issues and keyboard-only operation.
4. Strings exist in English and Indonesian.
5. Passes the no-upload test and keeps within the performance budget.
6. Works on the browser matrix in section 14.

---

## 17. Roadmap and Exit Criteria

1. **Phase 0, Foundation.** Repository, tooling, design tokens, shell, Home, file intake, job queue, Worker infrastructure, CI with the no-upload test. Exit: an image can be dropped, processed by a stub Worker, and downloaded, with axe and no-upload tests green.
2. **Phase 1, MVP.** Compress PDF, Compress Image, Resize Image, Compare view, English UI, privacy pages. Exit: all section 6.2 to 6.4 acceptance criteria pass; Lighthouse at least 90.
3. **Phase 2, Completeness.** Convert tools, target-size modes everywhere, ZIP download, Indonesian localization, PWA offline. Exit: full browser matrix passes; offline flow verified.
4. **Phase 3, Accounts.** Supabase auth, presets, history, opt-in saved results with quotas, expiry job, delete-all. Exit: RLS tests pass; usage projection under 60% of free tier at 1,000 monthly users.
5. **Phase 4, Upscale.** Model download and cache, tiled WebGPU and WASM paths, cancel. Exit: section 6.6 acceptance passes on a mid-range laptop and phone.
6. **Phase 5, Launch hardening.** Security review, dependency audit, accessibility audit with screen readers, performance tuning, portfolio write-up.

---

## 18. Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Low-memory devices crash on large files | Failed jobs, bad reviews | Pre-flight memory estimate, one-at-a-time processing, page-by-page PDF handling, clear `OUT_OF_MEMORY` recovery |
| PDF recompression in the browser is harder than image work | Weaker savings or broken files | Tiered pipeline with verification and fail-safe to the original; golden-set regression tests; Raster mode as an explicit fallback |
| Library licensing (some PDF engines are AGPL) | Legal constraints on a closed-source project | Prefer permissively licensed libraries (`pdf-lib`, `pdfjs-dist`, jSquash codecs); audit every dependency license before adding it; if an AGPL engine is ever used, publish the source |
| Upscale is slow without WebGPU | Poor experience on older devices | Tile progress with ETA, Lanczos fallback, 1500 px input cap, cancel at any time |
| Free-tier exhaustion | Account features pause | Quotas, expiry, dedup, monitoring at 70% and 90%, feature flag to disable saving |
| Users do not believe the privacy claim | Lower trust and adoption | Verify-it-yourself page, offline mode, open-source code, automated no-upload test shown in the README |
| Browser differences (Safari memory limits, AVIF encode support) | Inconsistent results | Feature detection, WebKit in the CI matrix, documented fallbacks |

---

## 19. Open Questions

- Which super-resolution model gives the best quality for the 15 MB download budget, and what is its license?
- Will the repository be public? Making it public strengthens the privacy claim and the portfolio value.
- Final product name and domain; trademark check for “LocalPixel”.
- Hosting choice (Cloudflare Pages, Netlify, or Vercel) based on header support and bandwidth terms.
- Analytics choice (self-hosted Plausible or Umami, or none).
- HEIC input in v1 or v2?

---

## 20. Prompt Pack for Building with an AI Coding Assistant

**How to use.** Start a new session, paste this whole document as context, then paste the master prompt, then run the step prompts one at a time. After each step, run the tests, read the summary, and only then continue.

### Master prompt

> You are a senior front-end engineer building LocalPixel, a privacy-first image and PDF toolkit. The attached PRD is the single source of truth. Rules: (1) Follow every MUST and SHOULD. (2) Never add any network request that carries file bytes. (3) Use only design tokens from section 7; no raw colors or sizes. (4) Use the repository structure in section 5.2. (5) Before coding each step, list the PRD sections you are implementing. (6) After coding, report what you built, how to run and test it, and any deviation from the PRD with a reason. (7) If the PRD is ambiguous, state your assumption and continue; do not stop to ask unless a decision would be expensive to reverse.

### Step prompts

1. **Scaffold.** “Set up the project exactly as in sections 5.1 and 5.2: Vite, React 18, TypeScript strict, pnpm, Tailwind, ESLint, Prettier, Vitest, Playwright, GitHub Actions. Add `public/_headers` from section 13.2. Done when `pnpm dev`, `pnpm test`, and `pnpm e2e` run on an empty page.”
2. **Design system.** “Implement `tokens.css`, the theme bootstrap, and the Button, Switch, Slider, Segmented control, Select, Dialog, Popover, Toast, Accordion, and Tooltip components per sections 7 and 9. Build a `/dev/styleguide` route showing every component in every state in light and dark mode. Done when axe reports no serious issues.”
3. **Shell and Home.** “Build the header, footer, routes, i18n scaffolding (English and Indonesian), and the Home page per sections 8.1 to 8.3, including the smart dropzone routing.”
4. **Intake and jobs.** “Implement file intake validation, the Zustand job queue, Comlink Worker infrastructure with progress and cancel, the Dropzone, and the File row per sections 5.3, 6.1, 9.1, and 9.5. Use a stub processor.”
5. **Compress Image.** “Implement section 6.3 with the settings panel from section 9.2, the live preview, the Compare slider from section 9.4, and the quality guardrail from section 12. Add golden-set tests.”
6. **Resize and Convert images.** “Implement sections 6.4 and the image-to-image part of 6.5 with their panels and acceptance tests.”
7. **Compress PDF.** “Implement the pipeline in section 6.2 step by step with verification and fail-safe from section 12, the PDF Compare view, the password dialog, and all PDF error states from section 9.6.”
8. **PDF conversions.** “Implement Image to PDF and PDF to Image from section 6.5 with reorderable pages and ZIP output.”
9. **Privacy and offline.** “Build the Privacy badge, the How it works page with the verification steps, the service worker and offline pill, and the mandatory no-upload Playwright test from section 16.”
10. **Accounts.** “Create the Supabase migrations from section 11.1 with triggers for the quotas, then implement auth, presets, history, saved results with consent dialog, the Account page, the expiry script, and RLS tests.”
11. **Upscale.** “Implement section 6.6 with tiled processing, WebGPU and WASM paths, model caching, and cancel.”
12. **Hardening.** “Run the full definition of done in section 16 on every feature. Fix all accessibility, performance, and security findings, and produce a short report.”

---

## 21. Portfolio Case-Study Highlights

Use this project to show product thinking and engineering depth:

- **Problem framing:** a real privacy problem, solved by architecture rather than policy (sections 2 and 4).
- **Trade-offs with reasons:** the decision table in section 4.
- **Measurable outcomes:** the metrics in section 15, backed by the golden-set results.
- **Hard engineering:** SSIM-guided adaptive compression, in-browser PDF stream rewriting, WASM and WebGPU in Web Workers, memory-aware job scheduling.
- **Design rigor:** a token-based design system, WCAG 2.2 AA, a documented error catalog and microcopy rules.
- **Security and cost discipline:** strict CSP, RLS with automated tests, database-enforced quotas that keep a real product inside a free tier.
- **Artifacts to capture for the write-up:** before and after samples with file sizes, a short screen recording of the Network tab showing zero uploads, the Lighthouse report, the axe report, and the architecture and data-flow description from section 5.


---

## 22. v0.3 Amendments (Functional-First & Engineering Refinements)

1. **Functional-First Execution Order:** Prioritize core working tools (Compress Image, Resize Image, Convert Image, Compress PDF, Image ↔ PDF, Merge & Organize PDF, Compare View, local presets/history, EN/ID) before privacy verification polish, strict CSP/COOP hardening, Supabase cloud sync, and AI Upscale.
2. **Quick Target Chips + Manual Fallback:** Target Size mode provides 1-click quick target chips (`200 KB`, `500 KB`, `1 MB`, `2 MB`) alongside full manual target input and manual quality/dimension sliders so users can switch to manual control whenever automated targeting isn't exact enough.
3. **Merge & Organize PDF (Added to Core Tools):** Reuses `pdf-lib` + `pdfjs-dist` to merge multiple PDFs, reorder pages (drag & keyboard `Alt + Arrow`), rotate, delete pages, and chain directly to Compress PDF in memory without re-downloading.
4. **In-Memory Tool Chaining:** Post-result next-step suggestions (e.g., Compress → Resize, Image to PDF → Compress PDF, Merge PDF → Compress PDF) transfer output `Blob`s directly in client memory via Zustand.
5. **Reliable Worker Cancellation:** Use `AbortSignal` checks between pages/tiles plus `worker.terminate()` and worker pool respawn when cancelling mid-WASM call to guarantee `< 500 ms` stop time.
6. **Safe PDF Compression Strategy:** Prefer safe image XObject recompression (`DCTDecode` JPEG and standard `FlateDecode` RGB/Gray streams) with strict verification & fail-safe fallback to original stream; drop fragile font deduplication from v1; support `qpdf-wasm` (Apache-2.0) when adding password decryption and deep object-stream cleanup.
7. **ISOBMFF Magic-Byte Detection & AVIF/Preview Performance:** Parse `ftyp` box at offset 4 (`avif`, `avis`, `mif1`, `heic`, `heix`); cache decoded `ImageData` in Worker for responsive slider previews; use interpolation/secant search for faster target-size convergence.
8. **Local-First Presets & History:** Persist user presets and lightweight metadata history locally (`localStorage`/`IndexedDB`) with zero sign-in and zero network calls; keep Supabase Auth/Storage lazy-loaded and optional for Phase 3.
9. **Schema & Cleanup Fixes (for Phase 3):** Add `'pdf_convert'` and `'pdf_merge'` to `presets.tool` check constraint; implement "Delete everything" via a Supabase Edge Function that purges Storage objects via Storage API before deleting `auth.users`.
10. **Resolved Open Questions:** Default hosting target is Cloudflare Pages; Upscale target model is `Real-ESRGAN general-x4v3` (~4–5 MB FP16 ONNX, BSD-3-Clause); HEIC decoding deferred to v2.
