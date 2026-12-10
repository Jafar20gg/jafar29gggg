import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AdBannerPlacement, AdsConfig, AdSlotItem, PlatformLocale } from '../types';
import { getPlatformText, isRtlLocale } from '../i18n/platformI18n';
import { validateMarkerImageUrl } from '../services/mapImageService';
import { adsConfigToSlotList, resolveRelativeAssetUrl } from '../services/staticDataService';

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, unknown>>;
  }
}

interface AdBannerBarProps {
  ads?: AdSlotItem[];
  config?: AdsConfig;
  variant: AdBannerPlacement;
  lang: PlatformLocale;
  dismissed?: boolean;
  dismissedIds?: string[];
  onDismiss?: (adId?: string) => void;
}

const SingleAdRow: React.FC<{
  slot: AdSlotItem;
  variant: AdBannerPlacement;
  lang: PlatformLocale;
  onDismiss?: (adId: string) => void;
}> = ({ slot, variant, lang, onDismiss }) => {
  const isRtl = isRtlLocale(lang);
  const t = getPlatformText(lang);
  const [imgFailed, setImgFailed] = useState(false);

  const isAdSense =
    slot.mode === 'adsense' &&
    /^ca-pub-\d{8,20}$/.test(slot.adClient) &&
    /^\d{4,20}$/.test(slot.adSlot);

  const validImageSrc = React.useMemo(() => {
    if (!slot.imageUrl) return null;
    const check = validateMarkerImageUrl(slot.imageUrl);
    if (!check.valid || !check.normalized) return null;
    return check.normalized.startsWith('./')
      ? resolveRelativeAssetUrl(check.normalized)
      : check.normalized;
  }, [slot.imageUrl]);

  useEffect(() => {
    setImgFailed(false);
  }, [slot.imageUrl]);

  useEffect(() => {
    if (!slot.enabled || !isAdSense) return;
    try {
      const existingScript = document.querySelector(
        'script[data-adsense-client]',
      ) as HTMLScriptElement | null;
      if (!existingScript) {
        const script = document.createElement('script');
        script.async = true;
        script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(
          slot.adClient,
        )}`;
        script.crossOrigin = 'anonymous';
        script.dataset.adsenseClient = slot.adClient;
        document.head.appendChild(script);
      }
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    } catch {
      // Ignore AdSense blocked / adblocker exceptions cleanly
    }
  }, [slot.enabled, slot.adClient, slot.adSlot, isAdSense]);

  const isBoxed = variant === 'game_hub' || variant === 'landing';

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={
        isBoxed
          ? 'rounded-2xl bg-slate-900/80 border border-white/10 p-3 flex items-center justify-between gap-3'
          : 'w-full bg-[#090e16]/95 border-white/10 px-3 py-1.5 flex items-center justify-between gap-3 shrink-0 z-[1040] ' +
            (variant === 'top_strip' ? 'border-b' : 'border-t')
      }
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500 shrink-0">
          {t.adLabel}
        </span>

        {isAdSense ? (
          <div className="flex-1 min-w-0 max-h-[60px] overflow-hidden flex items-center">
            <ins
              className="adsbygoogle block w-full"
              style={{ display: 'block', minHeight: '44px', maxHeight: '60px' }}
              data-ad-client={slot.adClient}
              data-ad-slot={slot.adSlot}
              data-ad-format="horizontal"
              data-full-width-responsive="true"
            />
          </div>
        ) : (
          <div className="flex items-center gap-3 min-w-0 flex-1">
            {validImageSrc && !imgFailed && (
              <img
                src={validImageSrc}
                alt={slot.title || t.adSponsoredDefault}
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImgFailed(true)}
                className="h-9 sm:h-11 max-w-[180px] sm:max-w-[260px] object-cover rounded-lg border border-white/10 shrink-0"
              />
            )}
            <div className="min-w-0 flex-1">
              <span className="text-xs font-semibold text-slate-200 truncate block">
                {slot.title || t.adSponsoredDefault}
              </span>
            </div>
          </div>
        )}
      </div>

      {onDismiss && (
        <button
          type="button"
          onClick={() => onDismiss(slot.id)}
          aria-label={t.adDismissAria}
          className="min-w-[34px] min-h-[34px] rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
};

export const AdBannerBar: React.FC<AdBannerBarProps> = ({
  ads,
  config,
  variant,
  lang,
  dismissed = false,
  dismissedIds = [],
  onDismiss,
}) => {
  if (dismissed) return null;

  const list: AdSlotItem[] = ads
    ? ads
    : config
    ? adsConfigToSlotList(config)
    : [];

  const matching = list.filter(
    (item) => item.enabled && item.placement === variant && !dismissedIds.includes(item.id),
  );

  if (matching.length === 0) return null;

  if (matching.length === 1) {
    return (
      <SingleAdRow
        slot={matching[0]}
        variant={variant}
        lang={lang}
        onDismiss={onDismiss ? (id) => onDismiss(id) : undefined}
      />
    );
  }

  return (
    <div className={variant === 'landing' || variant === 'game_hub' ? 'space-y-2' : 'flex flex-col'}>
      {matching.map((slot) => (
        <SingleAdRow
          key={slot.id}
          slot={slot}
          variant={variant}
          lang={lang}
          onDismiss={onDismiss ? (id) => onDismiss(id) : undefined}
        />
      ))}
    </div>
  );
};
