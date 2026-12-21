import {
  AlertCircle,
  ArrowLeftRight,
  Brush,
  Check,
  CloudUpload,
  Download,
  Eraser,
  Frame,
  ImageDown,
  Maximize2,
  Paintbrush,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Undo2,
  UserSquare2,
} from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { Dropzone } from '../../components/shared/Dropzone';
import { PresetBar } from '../../components/shared/PresetBar';
import { ToolLayout } from '../../components/shared/ToolLayout';
import { Button } from '../../components/ui/Button';
import { FileNameInput } from '../../components/ui/FileNameInput';
import { SegmentedControl } from '../../components/ui/SegmentedControl';
import { Select } from '../../components/ui/Select';
import { Slider } from '../../components/ui/Slider';
import { Switch } from '../../components/ui/Switch';
import {
  BgCutoutError,
  FORMAL_BG_PRESETS,
  PHOTO_FRAME_PRESETS,
  buildBackgroundOutputName,
  buildForegroundCanvas,
  computeAiCutoutAlpha,
  computeCoverDrawRect,
  computeFrameDimensions,
  computeSolidBackdropAlpha,
  decodeWorkingPortrait,
  exportCompositeBlob,
  renderCompositeToCanvas,
  renderOriginalFramedCanvas,
  type AiModelQuality,
  type BgOutputFormat,
  type CutoutMethod,
  type PhotoFrameId,
  type WorkingPortrait,
} from '../../lib/backgroundEngine';
import { triggerBlobDownload } from '../../lib/download';
import { validateFiles } from '../../lib/fileValidation';
import { formatBytes, resolveCustomFileName, splitFileName } from '../../lib/format';
import { generateSamplePortraitFile } from '../../lib/sampleGenerator';
import { useAppStore } from '../../store/appStore';
import { useAuthStore } from '../../store/authStore';

type StageViewMode = 'result' | 'compare' | 'original';
type BrushMode = 'off' | 'keep' | 'erase';

interface CutoutProgressState {
  stage: 'decode' | 'download' | 'infer';
  percent: number;
}

export function BackgroundPhotoPage() {
  const { t, i18n } = useTranslation();
  const isId = i18n.language.startsWith('id');
  const navigate = useNavigate();

  const consumePendingFiles = useAppStore((s) => s.consumePendingFiles);
  const setPendingFiles = useAppStore((s) => s.setPendingFiles);
  const pushToast = useAppStore((s) => s.pushToast);
  const syncRecordHistory = useAuthStore((s) => s.syncRecordHistory);
  const requestSaveToLibrary = useAuthStore((s) => s.requestSaveToLibrary);

  // Source photo + decoded working portrait
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [portrait, setPortrait] = useState<WorkingPortrait | null>(null);
  const [baseAlpha, setBaseAlpha] = useState<Uint8ClampedArray | null>(null);
  const [manualVersion, setManualVersion] = useState(0);
  const [undoCount, setUndoCount] = useState(0);

  // Cutout status
  const [cutoutMethod, setCutoutMethod] = useState<CutoutMethod>('ai');
  const [aiModel, setAiModel] = useState<AiModelQuality>('isnet_quint8');
  const [solidTolerance, setSolidTolerance] = useState(30);
  const [processing, setProcessing] = useState(false);
  const [progress, setProgress] = useState<CutoutProgressState | null>(null);
  const [cutoutError, setCutoutError] = useState<{
    code: 'MODEL_FETCH_FAILED' | 'DECODE_FAILED' | 'UNKNOWN';
    message: string;
  } | null>(null);
  const [sampleLoading, setSampleLoading] = useState(false);

  // Formal background color & framing controls
  const [bgColor, setBgColor] = useState<string | null>('#DB1514'); // Formal Red default
  const [customHex, setCustomHex] = useState('#DB1514');
  const [frame, setFrame] = useState<PhotoFrameId>('3x4');
  const [zoom, setZoom] = useState(1);
  const [offsetX, setOffsetX] = useState(0);
  const [offsetY, setOffsetY] = useState(0);

  // Edge refinement controls (clean studio cutout without halo)
  const [edgeShift, setEdgeShift] = useState(-0.5);
  const [edgeFeather, setEdgeFeather] = useState(1);
  const [defringe, setDefringe] = useState(true);

  // Output format, filename & quality
  const [outputFormat, setOutputFormat] = useState<BgOutputFormat>('jpeg');
  const [customFileName, setCustomFileName] = useState('');
  const [quality, setQuality] = useState(92);
  const [exporting, setExporting] = useState(false);

  // Stage preview interaction state
  const [viewMode, setViewMode] = useState<StageViewMode>('result');
  const [comparePos, setComparePos] = useState(50);
  const [showGuide, setShowGuide] = useState(true);
  const [brushMode, setBrushMode] = useState<BrushMode>('off');
  const [brushSize, setBrushSize] = useState(28);

  // Mutable refs for fast canvas drawing, brush undo stack, and job cancellation
  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const compareContainerRef = useRef<HTMLDivElement | null>(null);
  const fgCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const manualMaskRef = useRef<Uint8Array | null>(null);
  const undoStackRef = useRef<Uint8Array[]>([]);
  const paintingRef = useRef(false);
  const panningRef = useRef<{
    startX: number;
    startY: number;
    baseOffsetX: number;
    baseOffsetY: number;
  } | null>(null);
  const comparingRef = useRef(false);
  const runIdRef = useRef(0);

  const effectiveFormat: BgOutputFormat =
    bgColor === null && outputFormat === 'jpeg' ? 'png' : outputFormat;
  const outputExt = effectiveFormat === 'jpeg' ? 'jpg' : effectiveFormat;

  const defaultOutputName = useMemo(
    () =>
      buildBackgroundOutputName(
        sourceFile?.name ?? 'pas-foto.jpg',
        bgColor,
        frame,
        effectiveFormat,
      ),
    [sourceFile?.name, bgColor, frame, effectiveFormat],
  );

  const resolvedOutputName = useMemo(
    () => resolveCustomFileName(customFileName, defaultOutputName, outputExt),
    [customFileName, defaultOutputName, outputExt],
  );

  const outputDims = useMemo(() => {
    if (!portrait) return null;
    return computeFrameDimensions(portrait.width, portrait.height, frame);
  }, [portrait, frame]);

  const activeColorPreset = useMemo(
    () =>
      FORMAL_BG_PRESETS.find(
        (p) => (p.color?.toLowerCase() ?? null) === (bgColor?.toLowerCase() ?? null),
      ) ?? null,
    [bgColor],
  );

  const runSegmentation = useCallback(
    async (
      targetPortrait: WorkingPortrait,
      method: CutoutMethod,
      model: AiModelQuality,
      tolerance: number,
    ) => {
      const myRun = ++runIdRef.current;
      setProcessing(true);
      setCutoutError(null);
      setProgress({ stage: method === 'ai' ? 'download' : 'infer', percent: method === 'ai' ? 5 : 40 });

      try {
        let alpha: Uint8ClampedArray;
        if (method === 'solid') {
          // Yield a frame so UI updates cleanly before synchronous pixel pass
          await new Promise((r) => setTimeout(r, 16));
          if (runIdRef.current !== myRun) return;
          alpha = computeSolidBackdropAlpha(
            targetPortrait.rgba,
            targetPortrait.width,
            targetPortrait.height,
            tolerance,
          );
          setProgress({ stage: 'infer', percent: 100 });
        } else {
          alpha = await computeAiCutoutAlpha(targetPortrait, model, (stage, percent) => {
            if (runIdRef.current === myRun) {
              setProgress({ stage, percent });
            }
          });
        }

        if (runIdRef.current !== myRun) return;
        manualMaskRef.current = new Uint8Array(targetPortrait.width * targetPortrait.height);
        undoStackRef.current = [];
        setUndoCount(0);
        setManualVersion((v) => v + 1);
        setBaseAlpha(alpha);
      } catch (err) {
        if (runIdRef.current !== myRun) return;
        if (err instanceof BgCutoutError) {
          setCutoutError({ code: err.code, message: err.message });
        } else {
          setCutoutError({
            code: 'UNKNOWN',
            message: err instanceof Error ? err.message : 'Segmentation failed',
          });
        }
      } finally {
        if (runIdRef.current === myRun) {
          setProcessing(false);
        }
      }
    },
    [],
  );

  const loadPhotoFile = useCallback(
    async (incoming: File[], preferredMethod?: CutoutMethod) => {
      const { valid, rejected } = await validateFiles(incoming.slice(0, 1), 'image', 0);
      if (rejected.length > 0 && valid.length === 0) {
        pushToast({ message: t('errors.FILE_TYPE'), variant: 'error' });
        return;
      }
      const picked = valid[0]?.file;
      if (!picked) return;

      const myRun = ++runIdRef.current;
      setSourceFile(picked);
      setBaseAlpha(null);
      setCutoutError(null);
      setBrushMode('off');
      setViewMode('result');
      setZoom(1);
      setOffsetX(0);
      setOffsetY(0);
      setProcessing(true);
      setProgress({ stage: 'decode', percent: 10 });

      try {
        const decoded = await decodeWorkingPortrait(picked);
        if (runIdRef.current !== myRun) return;
        setPortrait(decoded);
        const methodToUse = preferredMethod ?? cutoutMethod;
        if (preferredMethod && preferredMethod !== cutoutMethod) {
          setCutoutMethod(preferredMethod);
        }
        await runSegmentation(decoded, methodToUse, aiModel, solidTolerance);
      } catch (err) {
        if (runIdRef.current !== myRun) return;
        setProcessing(false);
        setCutoutError({
          code: 'DECODE_FAILED',
          message: err instanceof Error ? err.message : t('errors.IMAGE_DECODE'),
        });
      }
    },
    [aiModel, cutoutMethod, pushToast, runSegmentation, solidTolerance, t],
  );

  // Pick up pending files handed off from Home dropzone or another tool
  useEffect(() => {
    const handoff = consumePendingFiles();
    if (handoff.length > 0) {
      queueMicrotask(() => {
        void loadPhotoFile(handoff);
      });
    }
    // Run only once on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Re-run instant solid backdrop cutout smoothly when tolerance slider moves in 'solid' mode
  useEffect(() => {
    if (!portrait || cutoutMethod !== 'solid' || processing) return;
    const timer = window.setTimeout(() => {
      const alpha = computeSolidBackdropAlpha(
        portrait.rgba,
        portrait.width,
        portrait.height,
        solidTolerance,
      );
      setBaseAlpha(alpha);
    }, 60);
    return () => window.clearTimeout(timer);
    // Intentionally excludes `processing` to avoid re-running when finishing initial decode
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [solidTolerance, cutoutMethod, portrait]);

  // Stage 1: Rebuild refined & defringed foreground canvas whenever alpha/edge/brush changes
  useEffect(() => {
    if (!portrait || !baseAlpha) {
      if (fgCanvasRef.current) {
        fgCanvasRef.current.width = 0;
        fgCanvasRef.current.height = 0;
        fgCanvasRef.current = null;
      }
      return;
    }

    const nextFg = buildForegroundCanvas(
      portrait.rgba,
      baseAlpha,
      portrait.width,
      portrait.height,
      { edgeShift, edgeFeather, defringe },
      manualMaskRef.current,
    );
    if (fgCanvasRef.current) {
      fgCanvasRef.current.width = 0;
      fgCanvasRef.current.height = 0;
    }
    fgCanvasRef.current = nextFg;

    if (previewCanvasRef.current) {
      renderCompositeToCanvas(previewCanvasRef.current, nextFg, {
        bgColor,
        frame,
        zoom,
        offsetX,
        offsetY,
      });
    }
    // bgColor/frame/zoom/offset handled separately by Stage 2 below for 60fps updates
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portrait, baseAlpha, edgeShift, edgeFeather, defringe, manualVersion]);

  // Stage 2: Render live 60fps framed composite & matched original canvas
  useEffect(() => {
    if (!portrait) return;
    const composeOpts = { bgColor, frame, zoom, offsetX, offsetY };

    if (previewCanvasRef.current && fgCanvasRef.current) {
      renderCompositeToCanvas(previewCanvasRef.current, fgCanvasRef.current, composeOpts);
    }

    if (originalCanvasRef.current) {
      const origFramed = renderOriginalFramedCanvas(
        portrait.rgba,
        portrait.width,
        portrait.height,
        composeOpts,
      );
      const target = originalCanvasRef.current;
      if (target.width !== origFramed.width) target.width = origFramed.width;
      if (target.height !== origFramed.height) target.height = origFramed.height;
      const ctx = target.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, target.width, target.height);
        ctx.drawImage(origFramed, 0, 0);
      }
      origFramed.width = 0;
      origFramed.height = 0;
    }
  }, [portrait, baseAlpha, bgColor, frame, zoom, offsetX, offsetY, viewMode]);

  // Global pointerup cleanup for drag pan / brush / compare split
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (comparingRef.current && compareContainerRef.current) {
        const rect = compareContainerRef.current.getBoundingClientRect();
        const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        setComparePos(Math.min(100, Math.max(0, pct)));
      } else if (panningRef.current && previewCanvasRef.current) {
        const rect = previewCanvasRef.current.getBoundingClientRect();
        const dxPct = ((e.clientX - panningRef.current.startX) / Math.max(1, rect.width)) * 100;
        const dyPct = ((e.clientY - panningRef.current.startY) / Math.max(1, rect.height)) * 100;
        setOffsetX(Math.max(-40, Math.min(40, Math.round(panningRef.current.baseOffsetX + dxPct))));
        setOffsetY(Math.max(-40, Math.min(40, Math.round(panningRef.current.baseOffsetY + dyPct))));
      }
    };
    const onUp = () => {
      comparingRef.current = false;
      paintingRef.current = false;
      panningRef.current = null;
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Brush stroke helper mapped accurately from displayed canvas coords -> source portrait coords
  const paintAtClientPoint = useCallback(
    (clientX: number, clientY: number) => {
      if (!portrait || !previewCanvasRef.current || !manualMaskRef.current || brushMode === 'off') {
        return;
      }
      const canvas = previewCanvasRef.current;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const cx = ((clientX - rect.left) / rect.width) * canvas.width;
      const cy = ((clientY - rect.top) / rect.height) * canvas.height;

      const { dx, dy, dw, dh } = computeCoverDrawRect(
        portrait.width,
        portrait.height,
        canvas.width,
        canvas.height,
        zoom,
        offsetX,
        offsetY,
      );

      const sx = ((cx - dx) / dw) * portrait.width;
      const sy = ((cy - dy) / dh) * portrait.height;
      const srcRadius = Math.max(2, (brushSize / 2) * (canvas.width / rect.width) * (portrait.width / dw));

      const mask = manualMaskRef.current;
      const val = brushMode === 'keep' ? 1 : 2;
      const r2 = srcRadius * srcRadius;
      const x0 = Math.max(0, Math.floor(sx - srcRadius));
      const x1 = Math.min(portrait.width - 1, Math.ceil(sx + srcRadius));
      const y0 = Math.max(0, Math.floor(sy - srcRadius));
      const y1 = Math.min(portrait.height - 1, Math.ceil(sy + srcRadius));

      let changed = false;
      for (let y = y0; y <= y1; y++) {
        const dyPx = y - sy;
        const rowOff = y * portrait.width;
        for (let x = x0; x <= x1; x++) {
          const dxPx = x - sx;
          if (dxPx * dxPx + dyPx * dyPx <= r2) {
            const idx = rowOff + x;
            if (mask[idx] !== val) {
              mask[idx] = val;
              changed = true;
            }
          }
        }
      }

      if (changed) {
        setManualVersion((v) => v + 1);
      }
    },
    [brushMode, brushSize, offsetX, offsetY, portrait, zoom],
  );

  const handleStagePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!portrait || !baseAlpha) return;

    if (brushMode !== 'off' && viewMode === 'result') {
      e.preventDefault();
      if (manualMaskRef.current) {
        undoStackRef.current.push(new Uint8Array(manualMaskRef.current));
        if (undoStackRef.current.length > 15) undoStackRef.current.shift();
        setUndoCount(undoStackRef.current.length);
      }
      paintingRef.current = true;
      paintAtClientPoint(e.clientX, e.clientY);
      return;
    }

    if (viewMode === 'result' && (frame !== 'original' || zoom > 1)) {
      e.preventDefault();
      panningRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        baseOffsetX: offsetX,
        baseOffsetY: offsetY,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (paintingRef.current) {
      paintAtClientPoint(e.clientX, e.clientY);
    }
  };

  const handleUndoBrush = () => {
    const prev = undoStackRef.current.pop();
    if (!prev) return;
    manualMaskRef.current = prev;
    setUndoCount(undoStackRef.current.length);
    setManualVersion((v) => v + 1);
  };

  const handleResetBrush = () => {
    if (!portrait) return;
    manualMaskRef.current = new Uint8Array(portrait.width * portrait.height);
    undoStackRef.current = [];
    setUndoCount(0);
    setManualVersion((v) => v + 1);
  };

  const handleSwitchMethod = (nextMethod: CutoutMethod) => {
    setCutoutMethod(nextMethod);
    if (portrait) {
      void runSegmentation(portrait, nextMethod, aiModel, solidTolerance);
    }
  };

  const handleSwitchAiModel = (nextModel: AiModelQuality) => {
    setAiModel(nextModel);
    if (portrait && cutoutMethod === 'ai') {
      void runSegmentation(portrait, 'ai', nextModel, solidTolerance);
    }
  };

  const handleTrySample = async () => {
    setSampleLoading(true);
    try {
      const sample = await generateSamplePortraitFile();
      // Sample portrait has a clean studio backdrop so Solid mode works instantaneously even offline,
      // while users can switch to AI mode with 1 click anytime.
      await loadPhotoFile([sample], 'solid');
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setSampleLoading(false);
    }
  };

  const buildFinalExport = async () => {
    if (!fgCanvasRef.current || !sourceFile) return null;
    const res = await exportCompositeBlob(
      fgCanvasRef.current,
      { bgColor, frame, zoom, offsetX, offsetY },
      effectiveFormat,
      quality,
    );
    return { ...res, fileName: resolvedOutputName };
  };

  const handleDownload = async () => {
    if (!sourceFile || !fgCanvasRef.current || exporting) return;
    setExporting(true);
    try {
      const exported = await buildFinalExport();
      if (!exported) return;
      triggerBlobDownload(exported.blob, exported.fileName);
      void syncRecordHistory([
        {
          tool: 'image_background',
          fileLabel: exported.fileName,
          bytesBefore: sourceFile.size,
          bytesAfter: exported.blob.size,
        },
      ]);
      pushToast({
        message: isId
          ? `Berhasil mengunduh ${exported.fileName} (${formatBytes(exported.blob.size, i18n.language)})`
          : `Downloaded ${exported.fileName} (${formatBytes(exported.blob.size, i18n.language)})`,
        variant: 'success',
      });
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const handleSaveToLibrary = async () => {
    if (!sourceFile || !fgCanvasRef.current || exporting) return;
    setExporting(true);
    try {
      const exported = await buildFinalExport();
      if (!exported) return;
      requestSaveToLibrary(exported.blob, exported.fileName);
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const handleChainToTool = async (targetRoute: '/compress-image' | '/resize-image') => {
    if (!sourceFile || !fgCanvasRef.current || exporting) return;
    setExporting(true);
    try {
      const exported = await buildFinalExport();
      if (!exported) return;
      const nextFile = new File([exported.blob], exported.fileName, { type: exported.mime });
      setPendingFiles([nextFile]);
      navigate(targetRoute);
    } catch {
      pushToast({ message: t('errors.UNKNOWN'), variant: 'error' });
    } finally {
      setExporting(false);
    }
  };

  const handleStartOver = () => {
    runIdRef.current++;
    setSourceFile(null);
    setPortrait(null);
    setBaseAlpha(null);
    setCutoutError(null);
    setProcessing(false);
    setProgress(null);
    setBrushMode('off');
    setCustomFileName('');
    manualMaskRef.current = null;
    undoStackRef.current = [];
    setUndoCount(0);
  };

  const isReady = Boolean(portrait && baseAlpha && !processing && !cutoutError);

  const actionButton = (
    <Button
      variant="primary"
      size="lg"
      fullWidth
      disabled={!isReady || exporting}
      loading={processing || exporting}
      icon={<Download className="h-4 w-4" aria-hidden="true" />}
      onClick={() => void handleDownload()}
    >
      {!sourceFile
        ? t('common.chooseToStart')
        : processing
          ? t('bgPhoto.processingShort')
          : t('bgPhoto.downloadAction', { ext: effectiveFormat === 'jpeg' ? 'JPG' : effectiveFormat.toUpperCase() })}
    </Button>
  );

  return (
    <ToolLayout
      title={t('tools.bgPhoto.name')}
      subtitle={t('bgPhoto.subtitle')}
      mobileSummary={
        outputDims
          ? `${outputDims.width} × ${outputDims.height} px · ${effectiveFormat === 'jpeg' ? 'JPG' : effectiveFormat.toUpperCase()}`
          : undefined
      }
      actionButton={actionButton}
      left={
        <>
          {!sourceFile ? (
            <>
              <Dropzone
                accept="image/jpeg,image/png,image/webp,image/avif"
                acceptedMimePrefixes={['image/']}
                formats={['JPG', 'PNG', 'WebP']}
                multiple={false}
                title={t('bgPhoto.dropTitle')}
                helperText={t('bgPhoto.dropHelper')}
                sampleLabel={t('bgPhoto.trySample')}
                sampleLoading={sampleLoading}
                onTrySample={() => void handleTrySample()}
                onFiles={(files) => void loadPhotoFile(files)}
              />

              {/* Restrained formal capability strip */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="studio-card rounded-[var(--radius-md)] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-text">
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#DB1514]" />
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-[#0B63CE]" />
                    <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-border-strong bg-white" />
                    <span className="ml-1">{t('bgPhoto.featureColorsTitle')}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
                    {t('bgPhoto.featureColorsDesc')}
                  </p>
                </div>

                <div className="studio-card rounded-[var(--radius-md)] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-text">
                    <Frame className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>{t('bgPhoto.featureSizeTitle')}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
                    {t('bgPhoto.featureSizeDesc')}
                  </p>
                </div>

                <div className="studio-card rounded-[var(--radius-md)] p-4">
                  <div className="flex items-center gap-2 text-xs font-semibold text-text">
                    <ShieldCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                    <span>{t('bgPhoto.featurePrivacyTitle')}</span>
                  </div>
                  <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
                    {t('bgPhoto.featurePrivacyDesc')}
                  </p>
                </div>
              </div>
            </>
          ) : (
            <section
              aria-label={t('tools.bgPhoto.name')}
              className="studio-card overflow-hidden rounded-[var(--radius-lg)]"
            >
              {/* Top studio stage toolbar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <UserSquare2 className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                    <span className="truncate text-sm font-semibold text-text" title={resolvedOutputName}>
                      {resolvedOutputName}
                    </span>
                  </div>
                  {outputDims && (
                    <p className="font-mono-num mt-0.5 text-[11px] text-text-muted">
                      {outputDims.width} × {outputDims.height} px ·{' '}
                      {activeColorPreset
                        ? isId
                          ? activeColorPreset.labelId
                          : activeColorPreset.labelEn
                        : bgColor?.toUpperCase()}{' '}
                      · {effectiveFormat === 'jpeg' ? 'JPG' : effectiveFormat.toUpperCase()}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {/* View mode tabs */}
                  <div
                    role="tablist"
                    aria-label="Preview view mode"
                    className="inline-flex items-center rounded-[var(--radius-sm)] border border-border bg-surface-2 p-0.5"
                  >
                    {(
                      [
                        { id: 'result', label: t('common.result') },
                        { id: 'compare', label: t('common.compare') },
                        { id: 'original', label: t('common.original') },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={viewMode === tab.id}
                        disabled={!isReady && tab.id !== 'original'}
                        onClick={() => {
                          setViewMode(tab.id);
                          if (tab.id !== 'result') setBrushMode('off');
                        }}
                        className={`h-7 rounded-[6px] px-2.5 text-xs font-medium transition-colors disabled:opacity-45 ${
                          viewMode === tab.id
                            ? 'bg-surface text-text shadow-xs'
                            : 'text-text-muted hover:text-text'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Subtle pas foto guide toggle */}
                  {frame !== 'original' && (
                    <button
                      type="button"
                      onClick={() => setShowGuide((g) => !g)}
                      aria-pressed={showGuide}
                      title={t('bgPhoto.guideToggle')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 text-xs font-medium transition-colors ${
                        showGuide
                          ? 'border-primary/40 bg-primary-tint text-primary'
                          : 'border-border bg-surface text-text-muted hover:text-text'
                      }`}
                    >
                      <Frame className="h-3.5 w-3.5" aria-hidden="true" />
                      <span className="hidden sm:inline">{t('bgPhoto.guideShort')}</span>
                    </button>
                  )}

                  {/* Manual mask touch-up toggle */}
                  <button
                    type="button"
                    disabled={!isReady}
                    aria-pressed={brushMode !== 'off'}
                    onClick={() => {
                      setViewMode('result');
                      setBrushMode((m) => (m === 'off' ? 'keep' : 'off'));
                    }}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 text-xs font-medium transition-colors disabled:opacity-45 ${
                      brushMode !== 'off'
                        ? 'border-primary/40 bg-primary-tint text-primary'
                        : 'border-border bg-surface text-text-muted hover:text-text'
                    }`}
                  >
                    <Brush className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="hidden sm:inline">{t('bgPhoto.manualRefine')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleStartOver}
                    className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 text-xs font-medium text-text-muted hover:border-border-strong hover:text-text"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{t('bgPhoto.changePhoto')}</span>
                  </button>
                </div>
              </div>

              {/* Optional inline manual brush bar */}
              {brushMode !== 'off' && isReady && (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-2/70 px-4 py-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBrushMode('keep')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 text-xs font-semibold ${
                        brushMode === 'keep'
                          ? 'border-primary bg-primary text-on-primary'
                          : 'border-border-strong bg-surface text-text'
                      }`}
                    >
                      <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('bgPhoto.brushKeep')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setBrushMode('erase')}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] border px-2.5 text-xs font-semibold ${
                        brushMode === 'erase'
                          ? 'border-danger bg-danger text-white'
                          : 'border-border-strong bg-surface text-text'
                      }`}
                    >
                      <Eraser className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('bgPhoto.brushErase')}</span>
                    </button>

                    <label className="ml-2 flex items-center gap-2 text-xs text-text-muted">
                      <span>{t('bgPhoto.brushSize')}</span>
                      <input
                        type="range"
                        min={10}
                        max={70}
                        value={brushSize}
                        onChange={(e) => setBrushSize(Number(e.target.value))}
                        className="w-24 accent-primary"
                      />
                      <span className="font-mono-num w-7 text-right text-text">{brushSize}</span>
                    </label>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={undoCount === 0}
                      onClick={handleUndoBrush}
                      className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-border-strong bg-surface px-2.5 text-xs font-medium text-text hover:bg-surface-2 disabled:opacity-40"
                    >
                      <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>{t('common.undo')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetBrush}
                      className="inline-flex h-8 items-center rounded-[var(--radius-sm)] border border-border bg-surface px-2.5 text-xs font-medium text-text-muted hover:text-text"
                    >
                      {t('bgPhoto.resetBrush')}
                    </button>
                  </div>
                </div>
              )}

              {/* Studio Preview Canvas Area */}
              <div className="relative flex min-h-[380px] items-center justify-center bg-surface-2/60 p-4 sm:min-h-[480px] sm:p-6">
                {/* Error / Offline Fallback state */}
                {cutoutError && !processing && (
                  <div className="max-w-md rounded-[var(--radius-md)] border border-border-strong bg-surface p-5 text-center shadow-card">
                    <AlertCircle className="mx-auto h-7 w-7 text-warning" aria-hidden="true" />
                    <h2 className="mt-2.5 font-display text-base font-semibold text-text">
                      {cutoutError.code === 'MODEL_FETCH_FAILED'
                        ? t('bgPhoto.aiOfflineTitle')
                        : t('bgPhoto.cutoutFailedTitle')}
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-text-muted">
                      {cutoutError.code === 'MODEL_FETCH_FAILED'
                        ? t('bgPhoto.aiOfflineDesc')
                        : cutoutError.message}
                    </p>
                    <div className="mt-4 flex flex-wrap justify-center gap-2">
                      {portrait && (
                        <Button
                          variant="primary"
                          size="sm"
                          onClick={() => handleSwitchMethod('solid')}
                        >
                          {t('bgPhoto.switchToSolid')}
                        </Button>
                      )}
                      {portrait && cutoutMethod === 'ai' && (
                        <Button
                          variant="secondary"
                          size="sm"
                          icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />}
                          onClick={() =>
                            void runSegmentation(portrait, 'ai', aiModel, solidTolerance)
                          }
                        >
                          {t('common.retry')}
                        </Button>
                      )}
                    </div>
                  </div>
                )}

                {/* Active Canvas Frame */}
                {!cutoutError && (
                  <div
                    ref={compareContainerRef}
                    onPointerDown={(e) => {
                      if (viewMode === 'compare' && compareContainerRef.current) {
                        comparingRef.current = true;
                        const rect = compareContainerRef.current.getBoundingClientRect();
                        const pct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
                        setComparePos(Math.min(100, Math.max(0, pct)));
                      }
                    }}
                    className={`relative overflow-hidden rounded-[var(--radius-sm)] border border-border-strong checkerboard-bg shadow-card ${
                      viewMode === 'compare' ? 'cursor-ew-resize select-none touch-none' : ''
                    }`}
                  >
                    {/* Live composited result canvas */}
                    <canvas
                      ref={previewCanvasRef}
                      onPointerDown={handleStagePointerDown}
                      onPointerMove={handleStagePointerMove}
                      className={`block max-h-[500px] w-auto max-w-full ${
                        viewMode === 'original' ? 'hidden' : ''
                      } ${
                        brushMode !== 'off' && viewMode === 'result'
                          ? 'cursor-crosshair touch-none'
                          : viewMode === 'result' && (frame !== 'original' || zoom > 1)
                            ? 'cursor-grab active:cursor-grabbing touch-none'
                            : ''
                      }`}
                    />

                    {/* Matched framed original canvas (shown in 'original' OR clipped in 'compare') */}
                    <div
                      className={
                        viewMode === 'original'
                          ? 'block'
                          : viewMode === 'compare'
                            ? 'pointer-events-none absolute inset-0 overflow-hidden'
                            : 'hidden'
                      }
                      style={
                        viewMode === 'compare'
                          ? { clipPath: `inset(0 ${100 - comparePos}% 0 0)` }
                          : undefined
                      }
                    >
                      <canvas
                        ref={originalCanvasRef}
                        className="block max-h-[500px] w-auto max-w-full"
                      />
                    </div>

                    {/* Compare split divider */}
                    {viewMode === 'compare' && isReady && (
                      <>
                        <span className="pointer-events-none absolute top-2.5 left-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white">
                          {t('common.original')}
                        </span>
                        <span className="pointer-events-none absolute top-2.5 right-2.5 rounded-full bg-black/70 px-2.5 py-0.5 text-[11px] font-medium text-white">
                          {t('common.result')}
                        </span>
                        <div
                          role="slider"
                          tabIndex={0}
                          aria-label="Before and after split"
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={Math.round(comparePos)}
                          onKeyDown={(e) => {
                            if (e.key === 'ArrowLeft') setComparePos((p) => Math.max(0, p - 4));
                            if (e.key === 'ArrowRight') setComparePos((p) => Math.min(100, p + 4));
                          }}
                          className="absolute inset-y-0 z-10 w-8 -translate-x-1/2 cursor-ew-resize"
                          style={{ left: `${comparePos}%` }}
                        >
                          <div className="mx-auto h-full w-0.5 bg-white shadow-[0_0_4px_rgba(0,0,0,0.65)]" />
                          <div className="absolute top-1/2 left-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-primary bg-surface text-primary shadow-overlay">
                            <ArrowLeftRight className="h-4 w-4" aria-hidden="true" />
                          </div>
                        </div>
                      </>
                    )}

                    {/* Subtle studio pas foto proportion guide (preview only, never exported) */}
                    {showGuide && frame !== 'original' && viewMode === 'result' && isReady && (
                      <svg
                        viewBox="0 0 300 400"
                        preserveAspectRatio="none"
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 h-full w-full"
                      >
                        {/* Top head margin line (10%) */}
                        <line
                          x1="24"
                          y1="40"
                          x2="276"
                          y2="40"
                          stroke="rgba(255,255,255,0.65)"
                          strokeWidth="1"
                          strokeDasharray="4 4"
                        />
                        {/* Eye-level guide line (40%) */}
                        <line
                          x1="24"
                          y1="160"
                          x2="276"
                          y2="160"
                          stroke="rgba(255,255,255,0.45)"
                          strokeWidth="1"
                          strokeDasharray="3 5"
                        />
                        {/* Center vertical axis */}
                        <line
                          x1="150"
                          y1="24"
                          x2="150"
                          y2="376"
                          stroke="rgba(255,255,255,0.3)"
                          strokeWidth="1"
                          strokeDasharray="3 6"
                        />
                        {/* Subtle head oval */}
                        <ellipse
                          cx="150"
                          cy="158"
                          rx="62"
                          ry="82"
                          fill="none"
                          stroke="rgba(255,255,255,0.55)"
                          strokeWidth="1.2"
                          strokeDasharray="5 5"
                        />
                      </svg>
                    )}

                    {/* Processing overlay */}
                    {processing && (
                      <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-bg/85 p-6 text-center backdrop-blur-xs">
                        <Sparkles className="h-6 w-6 animate-pulse text-primary" aria-hidden="true" />
                        <p className="mt-2.5 text-sm font-semibold text-text">
                          {progress?.stage === 'download'
                            ? t('bgPhoto.stageDownload', { percent: progress.percent })
                            : progress?.stage === 'decode'
                              ? t('bgPhoto.stageDecode')
                              : t('bgPhoto.stageInfer', { percent: progress?.percent ?? 50 })}
                        </p>
                        <div className="mt-3 h-1.5 w-52 overflow-hidden rounded-full bg-surface-2">
                          <div
                            className="h-full rounded-full bg-primary transition-all duration-200"
                            style={{ width: `${Math.max(8, progress?.percent ?? 15)}%` }}
                          />
                        </div>
                        {cutoutMethod === 'ai' && (
                          <button
                            type="button"
                            onClick={() => handleSwitchMethod('solid')}
                            className="mt-3 text-xs font-medium text-primary hover:underline"
                          >
                            {t('bgPhoto.useInstantInstead')}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Bottom quick actions & workflow handoff bar */}
              {isReady && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface px-4 py-3">
                  <p className="text-xs text-text-muted">
                    {frame !== 'original' || zoom > 1
                      ? t('bgPhoto.dragHint')
                      : t('bgPhoto.readyHint')}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={exporting}
                      icon={<CloudUpload className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleSaveToLibrary()}
                    >
                      {t('account.saveToLibrary')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={exporting}
                      icon={<ImageDown className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleChainToTool('/compress-image')}
                    >
                      {t('bgPhoto.chainCompress')}
                    </Button>
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={exporting}
                      icon={<Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />}
                      onClick={() => void handleChainToTool('/resize-image')}
                    >
                      {t('common.chainToResize')}
                    </Button>
                  </div>
                </div>
              )}
            </section>
          )}
        </>
      }
      settings={
        <>
          {/* 1. Formal Background Color Selector */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-text">{t('bgPhoto.bgColorLabel')}</span>
              <span className="font-mono-num text-[11px] font-medium text-text-muted">
                {bgColor ? bgColor.toUpperCase() : 'PNG'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {FORMAL_BG_PRESETS.map((preset) => {
                const active =
                  (preset.color?.toLowerCase() ?? null) === (bgColor?.toLowerCase() ?? null);
                const label = isId ? preset.labelId : preset.labelEn;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setBgColor(preset.color);
                      if (preset.color) setCustomHex(preset.color);
                    }}
                    className={`flex items-center gap-2.5 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-primary bg-primary-tint/60 text-text'
                        : 'border-border-strong bg-surface text-text hover:bg-surface-2'
                    }`}
                  >
                    <span
                      className={`relative inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border ${
                        preset.color === '#FFFFFF'
                          ? 'border-border-strong'
                          : 'border-black/15'
                      } ${preset.color === null ? 'checkerboard-bg' : ''}`}
                      style={preset.color ? { backgroundColor: preset.color } : undefined}
                    >
                      {active && (
                        <Check
                          className={`h-3.5 w-3.5 ${
                            preset.color === '#FFFFFF' ||
                            preset.color === '#E5E7EB' ||
                            preset.color === null
                              ? 'text-text'
                              : 'text-white'
                          }`}
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="min-w-0 truncate text-xs font-semibold">{label}</span>
                  </button>
                );
              })}
            </div>

            {/* Custom Hex color picker */}
            <div className="flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-border bg-surface-2/60 px-3 py-2">
              <label htmlFor="bg-custom-color" className="text-xs font-medium text-text-muted">
                {t('bgPhoto.customColor')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="bg-custom-color"
                  type="color"
                  value={customHex}
                  onChange={(e) => {
                    setCustomHex(e.target.value);
                    setBgColor(e.target.value);
                  }}
                  className="h-7 w-9 cursor-pointer rounded border border-border-strong bg-surface p-0.5"
                />
                <span className="font-mono-num text-xs font-semibold text-text">
                  {(bgColor ?? customHex).toUpperCase()}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Formal Photo Frame / Size */}
          <div className="space-y-2.5 border-t border-border pt-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-semibold text-text">{t('bgPhoto.frameLabel')}</span>
              {(zoom !== 1 || offsetX !== 0 || offsetY !== 0) && (
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffsetX(0);
                    setOffsetY(0);
                  }}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  {t('bgPhoto.resetFraming')}
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {PHOTO_FRAME_PRESETS.map((preset) => {
                const active = frame === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFrame(preset.id)}
                    className={`rounded-[var(--radius-sm)] border px-2 py-2 text-center transition-colors ${
                      active
                        ? 'border-primary bg-primary-tint text-primary'
                        : 'border-border-strong bg-surface text-text hover:bg-surface-2'
                    }`}
                  >
                    <div className="text-xs font-semibold">
                      {isId ? preset.labelId : preset.labelEn}
                    </div>
                    <div className="font-mono-num mt-0.5 text-[10px] text-text-muted">
                      {isId ? preset.hintId : preset.hintEn}
                    </div>
                  </button>
                );
              })}
            </div>

            {sourceFile && (
              <div className="space-y-3 pt-1">
                <Slider
                  label={t('bgPhoto.zoom')}
                  value={Math.round(zoom * 100)}
                  min={100}
                  max={200}
                  step={5}
                  unit="%"
                  onChange={(v) => setZoom(v / 100)}
                />
                {frame !== 'original' && (
                  <Slider
                    label={t('bgPhoto.verticalOffset')}
                    value={offsetY}
                    min={-35}
                    max={35}
                    step={1}
                    unit="%"
                    onChange={setOffsetY}
                  />
                )}
              </div>
            )}
          </div>

          {/* 3. Cutout Engine & Edge Refinement */}
          <div className="space-y-3 border-t border-border pt-4">
            <SegmentedControl<CutoutMethod>
              label={t('bgPhoto.methodLabel')}
              value={cutoutMethod}
              disabled={processing}
              onChange={handleSwitchMethod}
              options={[
                { value: 'ai', label: t('bgPhoto.methodAi') },
                { value: 'solid', label: t('bgPhoto.methodSolid') },
              ]}
            />

            {cutoutMethod === 'ai' ? (
              <Select<AiModelQuality>
                label={t('bgPhoto.aiModelLabel')}
                value={aiModel}
                disabled={processing}
                onChange={handleSwitchAiModel}
                helper={t('bgPhoto.aiModelHelper')}
                options={[
                  { value: 'isnet_quint8', label: t('bgPhoto.aiModelFast') },
                  { value: 'isnet_fp16', label: t('bgPhoto.aiModelFine') },
                ]}
              />
            ) : (
              <Slider
                label={t('bgPhoto.toleranceLabel')}
                value={solidTolerance}
                min={10}
                max={65}
                step={1}
                helper={t('bgPhoto.toleranceHelper')}
                onChange={setSolidTolerance}
              />
            )}

            <Switch
              label={t('bgPhoto.defringeLabel')}
              description={t('bgPhoto.defringeDesc')}
              checked={defringe}
              onCheckedChange={setDefringe}
            />

            <Slider
              label={t('bgPhoto.edgeShiftLabel')}
              value={edgeShift}
              min={-3}
              max={2}
              step={0.5}
              unit="px"
              helper={t('bgPhoto.edgeShiftHelper')}
              onChange={setEdgeShift}
            />

            <Slider
              label={t('bgPhoto.edgeFeatherLabel')}
              value={edgeFeather}
              min={0}
              max={3}
              step={0.5}
              unit="px"
              onChange={setEdgeFeather}
            />
          </div>

          {/* 4. Output Format & Saved Presets */}
          <div className="space-y-3 border-t border-border pt-4">
            <Select<BgOutputFormat>
              label={t('common.outputFormat')}
              value={effectiveFormat}
              onChange={(val) => setOutputFormat(val)}
              options={[
                { value: 'jpeg', label: isId ? 'JPG (Pas Foto / Portal)' : 'JPG (Formal / Portal)' },
                { value: 'png', label: isId ? 'PNG (Tanpa Kompresi / Transparan)' : 'PNG (Lossless / Transparent)' },
                { value: 'webp', label: isId ? 'WebP (Ringan)' : 'WebP (Compact)' },
              ]}
            />

            {effectiveFormat !== 'png' && (
              <Slider
                label={t('common.quality')}
                value={quality}
                min={60}
                max={100}
                step={1}
                unit="%"
                onChange={setQuality}
              />
            )}

            <FileNameInput
              label={t('common.outputFileName')}
              value={customFileName}
              placeholder={splitFileName(defaultOutputName).stem}
              extension={outputExt}
              helper={t('common.outputFileNameHelper')}
              disabled={processing}
              onChange={setCustomFileName}
            />

            <PresetBar
              tool="image_background"
              currentSettings={{
                bgColor,
                frame,
                cutoutMethod,
                edgeShift,
                edgeFeather,
                defringe,
                outputFormat: effectiveFormat,
                quality,
              }}
              onApply={(s) => {
                if (typeof s.bgColor === 'string' || s.bgColor === null) {
                  setBgColor(s.bgColor);
                  if (typeof s.bgColor === 'string') setCustomHex(s.bgColor);
                }
                if (typeof s.frame === 'string') setFrame(s.frame as PhotoFrameId);
                if (typeof s.edgeShift === 'number') setEdgeShift(s.edgeShift);
                if (typeof s.edgeFeather === 'number') setEdgeFeather(s.edgeFeather);
                if (typeof s.defringe === 'boolean') setDefringe(s.defringe);
                if (typeof s.outputFormat === 'string') {
                  setOutputFormat(s.outputFormat as BgOutputFormat);
                }
                if (typeof s.quality === 'number') setQuality(s.quality);
                if (s.cutoutMethod === 'ai' || s.cutoutMethod === 'solid') {
                  handleSwitchMethod(s.cutoutMethod);
                }
              }}
              disabled={processing}
            />
          </div>
        </>
      }
    />
  );
}
