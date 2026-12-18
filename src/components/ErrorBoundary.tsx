import React, { Component, type ErrorInfo, type ReactNode } from 'react';
import type { LocaleCode } from '../types';

interface Props {
  children: ReactNode;
  inline?: boolean;
  locale?: LocaleCode;
  title?: string;
  onRetry?: () => void;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'Unexpected rendering error',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Portal ErrorBoundary caught:', error, info);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, message: '' });
    if (this.props.onRetry) {
      this.props.onRetry();
    } else if (!this.props.inline && typeof window !== 'undefined') {
      window.location.reload();
    }
  };

  render() {
    if (this.state.hasError) {
      const isAr = (this.props.locale ?? 'ar') === 'ar';
      const heading = this.props.title || 'Atlas GameNews';

      if (this.props.inline) {
        return (
          <div
            data-testid="map-error-fallback"
            className="w-full h-full min-h-[380px] rounded-xl border border-[#D4AF37]/35 bg-[#11141B] text-[#F5F3EE] flex items-center justify-center p-6"
          >
            <div className="max-w-md w-full bg-[#0A0C10] border border-[#D4AF37]/30 rounded-xl p-6 space-y-4 text-center">
              <h2 className="font-display text-lg font-bold text-[#D4AF37]">{heading}</h2>
              <p className="text-xs text-[#9CA3AF] leading-relaxed break-words">
                {isAr
                  ? 'تعذر تحميل هذه الخريطة التفاعلية بشكل مستقل دون التأثير على بقية الموقع.'
                  : 'This map frame encountered an isolated rendering error without affecting the portal.'}
              </p>
              <button
                type="button"
                data-testid="map-error-retry-btn"
                onClick={this.handleRetry}
                className="min-h-[44px] px-5 py-2 bg-[#D4AF37] text-[#0A0C10] font-bold text-xs rounded-lg hover:bg-[#e2be4b] transition-colors"
              >
                {isAr ? 'إعادة المحاولة' : 'Retry'}
              </button>
            </div>
          </div>
        );
      }

      return (
        <div className="min-h-screen bg-[#0A0C10] text-[#F5F3EE] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#11141B] border border-[#D4AF37]/35 rounded-xl p-8 space-y-5 text-center">
            <h1 className="font-display text-2xl font-bold text-[#D4AF37]">{heading}</h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[44px] px-6 py-2.5 bg-[#D4AF37] text-[#0A0C10] font-semibold text-sm rounded-lg hover:bg-[#e1be4d] transition-colors"
            >
              {isAr ? 'إعادة تحميل البوابة' : 'Reload Portal'}
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
