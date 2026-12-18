import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Share2 } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { LocaleCode, NewsArticle } from '../types';
import { SafeImage } from './SafeImage';

interface ArticleReaderViewProps {
  t: TranslationMessages;
  locale: LocaleCode;
  article: NewsArticle;
  onBack: () => void;
}

export const ArticleReaderView: React.FC<ArticleReaderViewProps> = ({
  t,
  locale,
  article,
  onBack,
}) => {
  const isAr = locale === 'ar';
  const [copied, setCopied] = useState(false);
  const BackIcon = isAr ? ArrowRight : ArrowLeft;

  const title = isAr
    ? article.title.ar || article.title.en
    : article.title.en || article.title.ar;
  const bodyRaw = isAr
    ? article.body.ar || article.body.en
    : article.body.en || article.body.ar;

  const blocks = bodyRaw
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const handleShare = async () => {
    try {
      await navigator.clipboard?.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  let renderedFirstParagraph = false;

  return (
    <article className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-8 pb-24 md:pb-16">
      {/* Top Action Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#11141B] border border-[#D4AF37]/35 text-sm font-medium text-[#F5F3EE] hover:border-[#D4AF37] transition-colors flex items-center gap-2"
        >
          <BackIcon className="w-4 h-4 text-[#D4AF37]" />
          <span>{t.news.backToNews}</span>
        </button>

        <button
          type="button"
          onClick={handleShare}
          className="min-h-[44px] px-4 py-2 rounded-lg bg-[#11141B] border border-[#D4AF37]/35 text-sm font-medium text-[#F5F3EE] hover:border-[#D4AF37] transition-colors flex items-center gap-2"
        >
          {copied ? (
            <Check className="w-4 h-4 text-[#22C55E]" />
          ) : (
            <Share2 className="w-4 h-4 text-[#D4AF37]" />
          )}
          <span>{copied ? t.news.copied : t.news.share}</span>
        </button>
      </div>

      {/* Article Header & Dot-Separated Metadata */}
      <header className="space-y-4 border-b border-[#D4AF37]/20 pb-6">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono-telemetry">
          <span className="text-[#D4AF37] font-semibold">
            {t.news.categories[article.category]}
          </span>
          <span aria-hidden="true">·</span>
          <span>{article.author}</span>
          <span aria-hidden="true">·</span>
          <span>{article.publishedAt}</span>
          <span aria-hidden="true">·</span>
          <span>
            {article.readTimeMin} {t.news.minRead}
          </span>
        </div>

        <h1 className="font-display text-2xl sm:text-4xl font-bold text-[#F5F3EE] leading-tight text-balance">
          {title}
        </h1>
      </header>

      {/* Hero Visual */}
      <div className="aspect-[16/9] rounded-2xl overflow-hidden border border-[#D4AF37]/30 bg-[#11141B]">
        <SafeImage src={article.coverImage} alt={title} className="w-full h-full object-cover" />
      </div>

      {/* Classic Editorial Prose */}
      <div className="font-editorial space-y-6 text-base sm:text-lg text-[#F5F3EE]/90 leading-[1.8]">
        {blocks.map((block, index) => {
          if (block.startsWith('## ')) {
            return (
              <h2
                key={index}
                className="font-display text-xl sm:text-2xl font-bold text-[#D4AF37] pt-3"
              >
                {block.replace(/^##\s+/, '')}
              </h2>
            );
          }

          if (block.startsWith('> ')) {
            return (
              <blockquote
                key={index}
                className="p-6 rounded-xl bg-[#11141B] border border-[#D4AF37]/40 text-base sm:text-lg italic text-[#F5F3EE] text-center"
              >
                “{block.replace(/^>\s+/, '')}”
              </blockquote>
            );
          }

          const isDropCap = !renderedFirstParagraph && !isAr;
          renderedFirstParagraph = true;
          return (
            <p key={index} className={isDropCap ? 'editorial-dropcap' : ''}>
              {block}
            </p>
          );
        })}
      </div>
    </article>
  );
};
