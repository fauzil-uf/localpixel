import { Suspense, lazy } from 'react';
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom';
import { Footer } from '../components/shared/Footer';
import { Header } from '../components/shared/Header';
import { ToastStack } from '../components/ui/ToastStack';
import { HomePage } from '../features/home/HomePage';

const CompressPdfPage = lazy(() =>
  import('../features/pdf-compress/CompressPdfPage').then((m) => ({
    default: m.CompressPdfPage,
  })),
);
const CompressImagePage = lazy(() =>
  import('../features/image-compress/CompressImagePage').then((m) => ({
    default: m.CompressImagePage,
  })),
);
const ResizeImagePage = lazy(() =>
  import('../features/image-resize/ResizeImagePage').then((m) => ({
    default: m.ResizeImagePage,
  })),
);
const ConvertImagePage = lazy(() =>
  import('../features/image-convert/ConvertImagePage').then((m) => ({
    default: m.ConvertImagePage,
  })),
);
const ImageToPdfPage = lazy(() =>
  import('../features/pdf-convert/ImageToPdfPage').then((m) => ({
    default: m.ImageToPdfPage,
  })),
);
const PdfToImagePage = lazy(() =>
  import('../features/pdf-convert/PdfToImagePage').then((m) => ({
    default: m.PdfToImagePage,
  })),
);
const MergePdfPage = lazy(() =>
  import('../features/pdf-merge/MergePdfPage').then((m) => ({
    default: m.MergePdfPage,
  })),
);
const HistoryPage = lazy(() =>
  import('../features/history/HistoryPage').then((m) => ({
    default: m.HistoryPage,
  })),
);

function RouteFallback() {
  return (
    <div className="mx-auto max-w-[1200px] px-4 py-12 sm:px-6 lg:px-8">
      <div className="h-8 w-48 animate-pulse rounded bg-surface-2" />
      <div className="mt-4 h-64 animate-pulse rounded-[var(--radius-lg)] bg-surface-2" />
    </div>
  );
}

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-[600px] px-4 py-20 text-center">
      <h1 className="text-3xl font-semibold text-text">Page not found</h1>
      <p className="mt-2 text-sm text-text-muted">
        The tool or page you requested does not exist.
      </p>
      <Link
        to="/"
        className="mt-6 inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-primary px-5 text-sm font-medium text-on-primary no-underline hover:bg-primary-hover"
      >
        Back to Home
      </Link>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <div className="flex min-h-dvh flex-col bg-bg text-text">
        <Header />
        <main id="main-content" className="flex-1">
          <Suspense fallback={<RouteFallback />}>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/id" element={<HomePage />} />
              <Route path="/compress-pdf" element={<CompressPdfPage />} />
              <Route path="/id/compress-pdf" element={<CompressPdfPage />} />
              <Route path="/compress-image" element={<CompressImagePage />} />
              <Route path="/id/compress-image" element={<CompressImagePage />} />
              <Route path="/resize-image" element={<ResizeImagePage />} />
              <Route path="/id/resize-image" element={<ResizeImagePage />} />
              <Route path="/convert-image" element={<ConvertImagePage />} />
              <Route path="/id/convert-image" element={<ConvertImagePage />} />
              <Route path="/image-to-pdf" element={<ImageToPdfPage />} />
              <Route path="/id/image-to-pdf" element={<ImageToPdfPage />} />
              <Route path="/pdf-to-image" element={<PdfToImagePage />} />
              <Route path="/id/pdf-to-image" element={<PdfToImagePage />} />
              <Route path="/merge-pdf" element={<MergePdfPage />} />
              <Route path="/id/merge-pdf" element={<MergePdfPage />} />
              <Route path="/history" element={<HistoryPage />} />
              <Route path="/id/history" element={<HistoryPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </Suspense>
        </main>
        <Footer />
        <ToastStack />
      </div>
    </BrowserRouter>
  );
}
