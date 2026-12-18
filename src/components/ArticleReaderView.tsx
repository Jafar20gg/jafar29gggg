import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Share2 } from 'lucide-react';
import type { TranslationMessages } from '../i18n';
import type { LocaleCode, NewsArticle } from '../types';
import { SafeImage } from './SafeImage';

interface ArticleReaderViewProps {
  t: TranslationMessages;
  locale: LocaleCode;
  article: NewsArticle;
  articles?: NewsArticle[];
  onBack: () => void;
  onOpenArticle?: (articleId: string) => void;
}

export const ArticleReaderView: React.FC<ArticleReaderViewProps> = ({
  t,
  locale,
  article,
  articles = [],
  onBack,
  onOpenArticle,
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

  const publishedOthers = useMemo(
    () => articles.filter((a) => a.status === 'published' && a.id !== article.id),
    [articles, article.id],
  );

  const relatedArticles = useMemo(() => {
    const scored = [...publishedOthers].sort((a, b) => {
      const scoreA =
        (a.gameId && article.gameId && a.gameId === article.gameId ? 2 : 0) +
        (a.category === article.category ? 1 : 0);
      const scoreB =
        (b.gameId && article.gameId && b.gameId === article.gameId ? 2 : 0) +
        (b.category === article.category ? 1 : 0);
      return scoreB - scoreA;
    });
    return scored.slice(0, 4);
  }, [publishedOthers, article.gameId, article.category]);

  const latestArticles = useMemo(
    () =>
      [...publishedOthers]
        .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt))
        .slice(0, 5),
    [publishedOthers],
  );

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

  const renderSidebarCard = (item: NewsArticle) => {
    const itemTitle = isAr
      ? item.title.ar || item.title.en
      : item.title.en || item.title.ar;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => {
          onOpenArticle?.(item.id);
          if (typeof window !== 'undefined') {
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }
        }}
        className="w-full text-start p-2.5 rounded-xl bg-[#0A0C10]/80 border border-[#D4AF37]/20 hover:border-[#D4AF37] transition-colors flex items-center gap-3"
      >
        <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-[#11141B] border border-[#D4AF37]/20">
          <SafeImage src={item.coverImage} alt={itemTitle} compact className="w-full h-full object-cover" />
        </div>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-[10.5px] font-semibold text-[#D4AF37] truncate">
            {t.news.categories[item.category]}
          </div>
          <h3 className="text-xs font-bold text-[#F5F3EE] line-clamp-2 leading-snug">
            {itemTitle}
          </h3>
          <div className="text-[10px] text-[#9CA3AF] font-mono-telemetry" dir="ltr">
            {item.publishedAt}
          </div>
        </div>
      </button>
    );
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6 pb-24 md:pb-16">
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

      {/* 3-Column Desktop Editorial Layout (Image 05): Related | Main Article | Latest News */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Related Articles Column (Desktop side column, stacks below on mobile) */}
        <aside
          aria-label={isAr ? 'مقالات ذات صلة' : 'Related Articles'}
          className="order-2 lg:order-1 lg:col-span-3 bg-[#11141B] border border-[#D4AF37]/25 rounded-2xl p-4 space-y-3"
        >
          <div className="border-b border-[#D4AF37]/20 pb-2.5">
            <h2 className="font-display text-sm font-bold text-[#D4AF37]">
              {isAr ? 'مقالات ذات صلة' : 'Related Articles'}
            </h2>
          </div>
          {relatedArticles.length === 0 ? (
            <p className="text-xs text-[#9CA3AF] py-3">
              {isAr ? 'لا توجد مقالات ذات صلة أخرى حالياً.' : 'No additional related dispatches yet.'}
            </p>
          ) : (
            <div className="space-y-2.5">{relatedArticles.map(renderSidebarCard)}</div>
          )}
        </aside>

        {/* Main Article Prose Column */}
        <article className="order-1 lg:order-2 lg:col-span-6 bg-[#11141B]/65 border border-[#D4AF37]/20 rounded-2xl p-5 sm:p-7 space-y-7">
          <header className="space-y-4 border-b border-[#D4AF37]/20 pb-6">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#9CA3AF] font-mono-telemetry">
              <span className="text-[#D4AF37] font-semibold">
                {t.news.categories[article.category]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{article.author}</span>
              <span aria-hidden="true">·</span>
              <span dir="ltr">{article.publishedAt}</span>
              <span aria-hidden="true">·</span>
              <span>
                {article.readTimeMin} {t.news.minRead}
              </span>
            </div>

            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F5F3EE] leading-tight text-balance">
              {title}
            </h1>
          </header>

          {/* Hero Visual */}
          <div className="aspect-[16/9] rounded-xl overflow-hidden border border-[#D4AF37]/30 bg-[#0A0C10]">
            <SafeImage src={article.coverImage} alt={title} className="w-full h-full object-cover" />
          </div>

          {/* Classic Editorial Prose (Strictly NO drop-cap on Arabic RTL) */}
          <div className="font-editorial space-y-5 text-base sm:text-lg text-[#F5F3EE]/90 leading-[1.85]">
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
                    className="p-5 rounded-xl bg-[#0A0C10] border border-[#D4AF37]/35 text-base sm:text-lg italic text-[#F5F3EE] text-center"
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

        {/* Latest News Column (Desktop right/end column, stacks below on mobile) */}
        <aside
          aria-label={isAr ? 'آخر الأخبار' : 'Latest News'}
          className="order-3 lg:col-span-3 bg-[#11141B] border border-[#D4AF37]/25 rounded-2xl p-4 space-y-3"
        >
          <div className="border-b border-[#D4AF37]/20 pb-2.5">
            <h2 className="font-display text-sm font-bold text-[#D4AF37]">
              {isAr ? 'آخر الأخبار' : 'Latest News'}
            </h2>
          </div>
          {latestArticles.length === 0 ? (
            <p className="text-xs text-[#9CA3AF] py-3">
              {isAr ? 'لا توجد أخبار أخرى حالياً.' : 'No other news items available.'}
            </p>
          ) : (
            <div className="space-y-2.5">{latestArticles.map(renderSidebarCard)}</div>
          )}
        </aside>
      </div>
    </div>
  );
};
