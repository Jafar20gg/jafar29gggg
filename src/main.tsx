import React from 'react';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {
  captureSelfHealingIncident,
  installGlobalSelfHealingInterceptor,
} from './services/selfHealingInterceptor.ts';

installGlobalSelfHealingInterceptor();

/** Shows the real error on screen instead of a blank page, so problems are easy to report. */
class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error, info: React.ErrorInfo) {
    captureSelfHealingIncident({
      category: 'runtime',
      source: 'React ErrorBoundary',
      message: error?.message || String(error),
      fileName: 'src/App.tsx',
      codeExcerpt: (info?.componentStack || error?.stack || '').slice(0, 450),
      targetChannel: 'auto_coding',
    });
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ padding: 20, color: '#fecaca', background: '#0f172a', minHeight: '100vh', fontFamily: 'sans-serif' }}>
        <h2 style={{ marginBottom: 8 }}>حدث خطأ / Something went wrong</h2>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 13 }}>{String(this.state.error?.message || this.state.error)}</pre>
        <div className="flex flex-wrap gap-2" style={{ marginTop: 14 }}>
          <button
            style={{ padding: '10px 16px', borderRadius: 8, background: '#0ea5e9', color: '#082f49', fontWeight: 700, border: 0, cursor: 'pointer' }}
            onClick={() => {
              try {
                localStorage.clear();
                if (window.location.hash) {
                  window.history.replaceState(null, '', window.location.pathname + window.location.search);
                }
              } catch {
                // ignore
              }
              this.setState({ error: null });
            }}
          >
            مسح البيانات وإعادة الضبط للوضع الافتراضي / Reset & Restore App
          </button>
        </div>
      </div>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);

if (typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  const hadController = Boolean(navigator.serviceWorker.controller);
  let reloadedForUpdate = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (hadController && !reloadedForUpdate) {
      reloadedForUpdate = true;
      window.location.reload();
    }
  });
  const checkSwUpdate = () => {
    navigator.serviceWorker.getRegistration().then((reg) => {
      reg?.update().catch(() => {});
    }).catch(() => {});
  };
  window.addEventListener('load', checkSwUpdate, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkSwUpdate();
  });
}
