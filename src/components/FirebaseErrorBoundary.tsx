import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

import { PlatformLocale } from '../types';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  lang?: PlatformLocale;
  onFullReset?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class FirebaseErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let displayMsg = error.message || 'Unexpected error';
    try {
      const parsed = JSON.parse(error.message);
      if (parsed && typeof parsed.error === 'string') {
        displayMsg = parsed.error;
      }
    } catch {
      // keep raw message
    }
    return { hasError: true, message: displayMsg };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[App ErrorBoundary]', error, info.componentStack);
  }

  handleReset = () => {
    this.setState({ hasError: false, message: '' });
  };

  handleFullReset = () => {
    try {
      this.props.onFullReset?.();
    } catch {
      // ignore
    }
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (this.state.hasError) {
      const isAr = this.props.lang === 'ar';
      return (
        <div
          className="flex-1 flex items-center justify-center bg-slate-950 p-6 text-slate-200"
          dir={isAr ? 'rtl' : 'ltr'}
        >
          <div className="max-w-md w-full bg-slate-900 border border-red-500/40 rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-red-500/15 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-white">
                  {isAr ? 'حدث خطأ أثناء عرض الواجهة' : 'Something went wrong'}
                </h2>
                <p className="text-xs text-slate-400">
                  {isAr ? 'يمكنك إعادة المحاولة أو العودة للوضع الافتراضي بأمان.' : 'You can retry or safely return to default state.'}
                </p>
              </div>
            </div>
            <p className="text-xs text-red-300 bg-red-950/40 border border-red-900/50 rounded-lg p-3 break-words">
              {this.state.message}
            </p>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={this.handleReset}
                className="flex-1 min-h-[44px] rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{isAr ? 'إعادة المحاولة' : 'Try Again'}</span>
              </button>
              {this.props.onFullReset && (
                <button
                  type="button"
                  onClick={this.handleFullReset}
                  className="flex-1 min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
                >
                  <span>{isAr ? 'إعادة ضبط آمنة' : 'Safe Reset'}</span>
                </button>
              )}
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
