import React, { useEffect, useState } from 'react';
import { Download, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';
import { isRtlLocale } from '../i18n';
import { PlatformLocale } from '../types';

const INSTALL_LABELS: Record<PlatformLocale, { install: string; iosBtn: string; iosTitle: string; iosSteps: string; close: string }> = {
  ar: {
    install: 'تثبيت التطبيق',
    iosBtn: 'تثبيت على iOS',
    iosTitle: 'تثبيت على iPhone أو iPad',
    iosSteps: '1. اضغط على زر المشاركة في شريط Safari.\n2. اختر «إضافة إلى الشاشة الرئيسية».',
    close: 'إغلاق',
  },
  en: {
    install: 'Install App',
    iosBtn: 'Install on iOS',
    iosTitle: 'Install on iPhone / iPad',
    iosSteps: '1. Tap the Share icon in Safari.\n2. Tap "Add to Home Screen".',
    close: 'Close',
  },
  fr: {
    install: 'Installer l’app',
    iosBtn: 'Installer sur iOS',
    iosTitle: 'Installer sur iPhone / iPad',
    iosSteps: '1. Appuyez sur Partager dans Safari.\n2. Choisissez « Sur l’écran d’accueil ».',
    close: 'Fermer',
  },
  es: {
    install: 'Instalar app',
    iosBtn: 'Instalar en iOS',
    iosTitle: 'Instalar en iPhone / iPad',
    iosSteps: '1. Pulsa Compartir en Safari.\n2. Selecciona «Añadir a pantalla de inicio».',
    close: 'Cerrar',
  },
  tr: {
    install: 'Uygulamayı Kur',
    iosBtn: 'iOS’a Kur',
    iosTitle: 'iPhone / iPad’e Kur',
    iosSteps: '1. Safari’de Paylaş simgesine dokunun.\n2. «Ana Ekrana Ekle»yi seçin.',
    close: 'Kapat',
  },
  ru: {
    install: 'Установить приложение',
    iosBtn: 'Установить на iOS',
    iosTitle: 'Установка на iPhone / iPad',
    iosSteps: '1. Нажмите «Поделиться» в Safari.\n2. Выберите «На экран «Домой»».',
    close: 'Закрыть',
  },
};

const OFFLINE_LABELS: Record<PlatformLocale, string> = {
  ar: 'وضع عدم الاتصال — يتم استخدام النسخة المخبأة محلياً',
  en: 'Offline Mode — Using cached maps & guides',
  fr: 'Mode hors ligne — Données en cache actives',
  es: 'Sin conexión — Usando mapas y guías en caché',
  tr: 'Çevrimdışı Mod — Önbellekteki veriler kullanılıyor',
  ru: 'Автономный режим — используются сохранённые карты и гайды',
};

export const PWAInstallButton: React.FC<{ lang: PlatformLocale; accentColor?: string }> = ({
  lang,
  accentColor = '#38bdf8',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);
  const copy = INSTALL_LABELS[lang] || INSTALL_LABELS.en;
  const rtl = isRtlLocale(lang);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        style={{ borderColor: accentColor, color: accentColor }}
        className="min-h-[38px] px-3 rounded-lg bg-slate-900/90 hover:bg-slate-800 border text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{copy.install}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="min-h-[38px] px-3 rounded-lg bg-slate-900/80 hover:bg-slate-800 border border-white/15 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Smartphone className="w-3.5 h-3.5 shrink-0" />
          <span>{copy.iosBtn}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-[1300] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            dir={rtl ? 'rtl' : 'ltr'}
          >
            <div className="w-full max-w-sm rounded-xl bg-slate-950 border border-white/15 p-5 shadow-2xl space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-white">{copy.iosTitle}</h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
                  aria-label={copy.close}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs text-slate-300 whitespace-pre-line leading-relaxed">
                {copy.iosSteps}
              </p>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full min-h-[40px] rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
              >
                {copy.close}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ lang: PlatformLocale }> = ({ lang }) => {
  const isOnline = useOnlineStatus();
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (isOnline && dismissed) {
      setDismissed(false);
    }
  }, [isOnline, dismissed]);

  if (isOnline || dismissed) return null;

  return (
    <div
      role="status"
      dir={isRtlLocale(lang) ? 'rtl' : 'ltr'}
      className="fixed bottom-4 inset-x-0 z-[1250] flex justify-center px-3 pointer-events-none"
    >
      <div className="pointer-events-auto inline-flex items-center gap-2 rounded-xl bg-amber-500/95 backdrop-blur-md border border-amber-300/60 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-xl max-w-full">
        <WifiOff className="w-3.5 h-3.5 shrink-0" />
        <span className="truncate">{OFFLINE_LABELS[lang] || OFFLINE_LABELS.en}</span>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={INSTALL_LABELS[lang]?.close || 'Close'}
          className="p-0.5 rounded-md hover:bg-slate-950/15 text-slate-950/80 hover:text-slate-950 transition-colors cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
