import { Component, type ErrorInfo, type ReactNode } from 'react';
import { KUA_ASSETS } from '../data/kuaData';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let readable = 'Terjadi gangguan saat memuat data layanan.';
    try {
      const parsed = JSON.parse(error.message) as { error?: string };
      if (parsed?.error?.includes('Quota exceeded')) {
        readable = 'Kuota harian basis data sedang penuh. Silakan coba kembali esok hari.';
      } else if (parsed?.error?.includes('permission') || parsed?.error?.includes('PERMISSION_DENIED')) {
        readable = 'Akses data dibatasi. Pastikan Anda telah masuk dengan akun Google yang sesuai.';
      }
    } catch {
      if (error.message.includes('Quota exceeded')) {
        readable = 'Kuota harian basis data sedang penuh. Silakan coba kembali esok hari.';
      }
    }
    return { hasError: true, message: readable };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('Application ErrorBoundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FAF8F4] text-[#17211C] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#E2DCD0] p-8 text-center">
            <img
              src={KUA_ASSETS.logo}
              alt="Logo Kementerian Agama RI"
              className="h-14 w-14 mx-auto object-contain mb-5"
              referrerPolicy="no-referrer"
            />
            <h1 className="font-serif text-3xl font-semibold text-[#17211C] mb-3">
              Layanan Sedang Dipulihkan
            </h1>
            <p className="text-sm text-[#4F5A54] leading-relaxed mb-6">{this.state.message}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-6 py-2.5 text-sm font-medium bg-[#0F4C36] text-white hover:bg-[#0A3526] transition-colors whitespace-nowrap"
            >
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
