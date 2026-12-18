import React from 'react';
import { ArrowLeft, ArrowRight, CheckCircle2, Map, Newspaper } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { GameEntry, LocaleCode } from '../types';
import { SafeImage } from './SafeImage';

interface GameDetailsPageProps {
  t: TranslationMessages;
  locale: LocaleCode;
  game: GameEntry;
  onBack: () => void;
  onOpenTacticalMap: (gameId: string) => void;
  onViewGameNews: (gameId: string) => void;
}

export const GameDetailsPage: React.FC<GameDetailsPageProps> = ({
  t,
  locale,
  game,
  onBack,
  onOpenTacticalMap,
  onViewGameNews,
}) => {
  const isAr = locale === 'ar';
  const BackIcon = isAr ? ArrowRight : ArrowLeft;
  const features = isAr ? game.keyFeatures.ar : game.keyFeatures.en;

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-10 pb-24 md:pb-12">
      {/* Breadcrumb & Back */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#11141B] border border-[#D4AF37]/30 text-sm font-medium text-[#F5F3EE] hover:border-[#D4AF37] transition-colors flex items-center gap-2"
        >
          <BackIcon className="w-4 h-4 text-[#D4AF37]" />
          <span>{t.games.backToDirectory}</span>
        </button>

        <div className="text-xs text-[#9CA3AF] flex items-center gap-2 font-mono-telemetry">
          <span>{t.nav.home}</span>
          <span aria-hidden="true">/</span>
          <span>{t.nav.games}</span>
          <span aria-hidden="true">/</span>
          <span className="text-[#D4AF37]">{isAr ? game.title.ar : game.title.en}</span>
        </div>
      </div>

      {/* Hero Split Showcase */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#11141B] min-h-[280px] sm:min-h-[380px]">
          <SafeImage
            src={game.heroImage}
            alt={isAr ? game.title.ar : game.title.en}
            className="w-full h-full object-cover"
          />
        </div>

        <div className="lg:col-span-5 bg-[#11141B] border border-[#D4AF37]/25 rounded-2xl p-6 sm:p-8 flex flex-col justify-between gap-6">
          <div className="space-y-4">
            <div className="text-xs text-[#D4AF37] font-mono-telemetry">
              {isAr ? game.genreLabel.ar : game.genreLabel.en} · v{game.communityPulse.latestPatch}
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F3EE] text-balance">
              {isAr ? game.title.ar : game.title.en}
            </h1>
            <p className="text-sm text-[#9CA3AF] leading-relaxed">
              {isAr ? game.overview.ar : game.overview.en}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row lg:flex-col gap-3">
            <button
              type="button"
              onClick={() => onOpenTacticalMap(game.id)}
              className="min-h-[48px] px-5 py-3 rounded-lg bg-[#D4AF37] text-[#0A0C10] font-semibold text-sm hover:bg-[#e2be4b] transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Map className="w-4 h-4" />
              <span>{t.games.openTacticalMap}</span>
            </button>
            <button
              type="button"
              onClick={() => onViewGameNews(game.id)}
              className="min-h-[48px] px-5 py-3 rounded-lg border border-[#D4AF37]/50 bg-[#151922] text-[#F5F3EE] font-semibold text-sm hover:border-[#D4AF37] hover:text-[#D4AF37] transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              <Newspaper className="w-4 h-4 text-[#D4AF37]" />
              <span>{t.games.viewGameNews}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Gallery Strip */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-[#F5F3EE]">{t.games.galleryTitle}</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {game.gallery.map((imgUrl, idx) => (
            <div
              key={`${game.id}-gal-${idx}`}
              className="aspect-[16/10] rounded-xl overflow-hidden border border-[#D4AF37]/25 bg-[#11141B]"
            >
              <SafeImage
                src={imgUrl}
                alt={`${isAr ? game.title.ar : game.title.en} ${idx + 1}`}
                className="w-full h-full object-cover"
              />
            </div>
          ))}
        </div>
      </section>

      {/* Key Features & Community Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#F5F3EE]">
            {t.games.featuresTitle}
          </h2>
          <ul className="space-y-3">
            {features.map((feat, i) => (
              <li key={i} className="flex items-start gap-3 text-sm text-[#F5F3EE]/90">
                <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="lg:col-span-5 bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 space-y-4">
          <h2 className="font-display text-xl font-bold text-[#F5F3EE]">
            {t.games.communityTitle}
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 gap-4">
            <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-3">
              <span className="text-sm text-[#9CA3AF]">{t.games.activeExplorers}</span>
              <span className="font-mono-telemetry font-bold text-lg text-[#F5F3EE]" dir="ltr">
                {game.communityPulse.activeExplorers}
              </span>
            </div>
            <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-3">
              <span className="text-sm text-[#9CA3AF]">
                {game.communityPulse.totalLocations ? t.games.highlightedPins : t.games.mappedPins}
              </span>
              <span className="font-mono-telemetry font-bold text-lg text-[#D4AF37]" dir="ltr">
                {game.communityPulse.mappedPins}
              </span>
            </div>
            {game.communityPulse.totalLocations && (
              <div className="flex items-center justify-between border-b border-[#D4AF37]/15 pb-3">
                <span className="text-sm text-[#9CA3AF]">{t.games.totalLocations}</span>
                <span className="font-mono-telemetry font-bold text-lg text-[#F5F3EE]" dir="ltr">
                  {game.communityPulse.totalLocations.toLocaleString('en-US')}+
                </span>
              </div>
            )}
            <div className="flex items-center justify-between">
              <span className="text-sm text-[#9CA3AF]">{t.games.latestPatch}</span>
              <span className="font-mono-telemetry font-bold text-lg text-[#F5F3EE]" dir="ltr">
                v{game.communityPulse.latestPatch}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* System Requirements */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-bold text-[#F5F3EE]">{t.games.specsTitle}</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {[
            { label: t.games.minSpecs, spec: game.requirements.minimum },
            { label: t.games.recSpecs, spec: game.requirements.recommended },
          ].map((col) => (
            <div
              key={col.label}
              className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-6 space-y-3"
            >
              <h3 className="font-semibold text-base text-[#D4AF37] border-b border-[#D4AF37]/20 pb-2">
                {col.label}
              </h3>
              <dl className="space-y-2 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9CA3AF]">OS</dt>
                  <dd className="text-[#F5F3EE] font-mono-telemetry text-end">{col.spec.os}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9CA3AF]">CPU</dt>
                  <dd className="text-[#F5F3EE] font-mono-telemetry text-end">{col.spec.cpu}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9CA3AF]">RAM</dt>
                  <dd className="text-[#F5F3EE] font-mono-telemetry text-end">{col.spec.ram}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9CA3AF]">GPU</dt>
                  <dd className="text-[#F5F3EE] font-mono-telemetry text-end">{col.spec.gpu}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[#9CA3AF]">Storage</dt>
                  <dd className="text-[#F5F3EE] font-mono-telemetry text-end">{col.spec.storage}</dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
