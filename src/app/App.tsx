import { Component, useEffect, type ErrorInfo, type ReactNode } from 'react';
import {
  BrowserRouter,
  Link,
  MemoryRouter,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { AuthDialog } from '../components/shared/AuthDialog';
import { Footer } from '../components/shared/Footer';
import { Header } from '../components/shared/Header';
import { SaveToLibraryDialog } from '../components/shared/SaveToLibraryDialog';
import { ToastStack } from '../components/ui/ToastStack';
import { AccountPage } from '../features/account/AccountPage';
import { HistoryPage } from '../features/history/HistoryPage';
import { HomePage } from '../features/home/HomePage';
import { BackgroundPhotoPage } from '../features/image-background/BackgroundPhotoPage';
import { CompressImagePage } from '../features/image-compress/CompressImagePage';
import { ConvertImagePage } from '../features/image-convert/ConvertImagePage';
import { ResizeImagePage } from '../features/image-resize/ResizeImagePage';
import { CompressPdfPage } from '../features/pdf-compress/CompressPdfPage';
import { ImageToPdfPage } from '../features/pdf-convert/ImageToPdfPage';
import { PdfToImagePage } from '../features/pdf-convert/PdfToImagePage';
import { MergePdfPage } from '../features/pdf-merge/MergePdfPage';
import { useAuthStore } from '../store/authStore';

function shouldUseMemoryRouter(): boolean {
  try {
    if (typeof window === 'undefined') return true;
    if (window.self !== window.top) return true;
    if (window.origin === 'null') return true;
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
      return true;
    }
    if (!window.location.pathname.startsWith('/')) return true;
    window.history.replaceState(window.history.state, '', window.location.href);
    return false;
  } catch {
    return true;
  }
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

class RouteErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected rendering error' };
  }

  override componentDidCatch(_error: Error, _info: ErrorInfo) {
    // Handled via fallback UI
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="mx-auto max-w-[540px] px-4 py-16 text-center">
          <div className="studio-card rounded-[var(--radius-lg)] p-6">
            <h1 className="font-display text-xl font-bold text-text">Something went wrong</h1>
            <p className="mt-2 text-sm text-text-muted">{this.state.message}</p>
            <button
              type="button"
              onClick={() => {
                this.setState({ hasError: false, message: '' });
              }}
              className="mt-5 inline-flex h-10 items-center rounded-[var(--radius-sm)] bg-primary px-4 text-sm font-semibold text-on-primary hover:bg-primary-hover"
            >
              Try again
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function NotFoundPage() {
  return (
    <div className="mx-auto max-w-[540px] px-4 py-20 text-center">
      <div className="studio-card rounded-[var(--radius-lg)] p-8">
        <h1 className="font-display text-2xl font-bold text-text">Page not found</h1>
        <p className="mt-2 text-sm text-text-muted">
          The tool or page you requested does not exist.
        </p>
        <Link
          to="/"
          className="mt-6 inline-flex h-11 items-center rounded-[var(--radius-sm)] bg-primary px-5 text-sm font-semibold text-on-primary no-underline hover:bg-primary-hover"
        >
          Back to Home
        </Link>
      </div>
    </div>
  );
}

const USE_MEMORY_ROUTER = shouldUseMemoryRouter();

function AppShell() {
  const initAuthIfHinted = useAuthStore((s) => s.initAuthIfHinted);

  useEffect(() => {
    void initAuthIfHinted();
  }, [initAuthIfHinted]);

  return (
    <>
      <ScrollToTop />
      <div className="flex min-h-dvh flex-col bg-bg text-text">
        <Header />
        <main id="main-content" className="flex-1">
          <RouteErrorBoundary>
            <Routes>
              <Route path="/" element={<HomePage />} />
              <Route path="/id" element={<HomePage />} />
              <Route path="/compress-pdf" element={<CompressPdfPage />} />
              <Route path="/id/compress-pdf" element={<CompressPdfPage />} />
              <Route path="/compress-image" element={<CompressImagePage />} />
              <Route path="/id/compress-image" element={<CompressImagePage />} />
              <Route path="/background-photo" element={<BackgroundPhotoPage />} />
              <Route path="/id/background-photo" element={<BackgroundPhotoPage />} />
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
              <Route path="/account" element={<AccountPage />} />
              <Route path="/id/account" element={<AccountPage />} />
              <Route path="*" element={USE_MEMORY_ROUTER ? <HomePage /> : <NotFoundPage />} />
            </Routes>
          </RouteErrorBoundary>
        </main>
        <Footer />
        <ToastStack />
        <AuthDialog />
        <SaveToLibraryDialog />
      </div>
    </>
  );
}

export function App() {
  if (USE_MEMORY_ROUTER) {
    return (
      <MemoryRouter initialEntries={['/']}>
        <AppShell />
      </MemoryRouter>
    );
  }

  return (
    <BrowserRouter>
      <AppShell />
    </BrowserRouter>
  );
}
