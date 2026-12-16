import React, { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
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

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0C10] text-[#F5F3EE] flex items-center justify-center p-6">
          <div className="max-w-lg w-full bg-[#11141B] border border-[#D4AF37]/35 rounded-xl p-8 space-y-5 text-center">
            <h1 className="font-display text-2xl font-bold text-[#D4AF37]">
              Vanguard Chronicles
            </h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed break-words">
              {this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="min-h-[44px] px-6 py-2.5 bg-[#D4AF37] text-[#0A0C10] font-semibold text-sm rounded-lg hover:bg-[#e1be4d] transition-colors"
            >
              Reload Portal
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
