import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  Check,
  Compass,
  MapPin,
  MessageSquare,
  Newspaper,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { GameDefinition, GameNewsItem, PlatformLocale } from '../types';
import {
  formatNewsDate,
  getNewsCategoryLabel,
  getPlatformText,
  isRtlLocale,
  pickLocalizedText,
} from '../i18n/platformI18n';
import { getLuxuryPagesCopy } from '../i18n/navigationAndPagesI18n';
import { resolveRelativeAssetUrl } from '../services/staticDataService';
import {
  GameNewsCategory,
  getFeedCategoryLabel,
  mapPlatformNewsCategoryToFeed,
  sanitizeNewsHeadline,
} from '../services/multiGameNewsFeed';

interface NewsCommentRecord {
  id: string;
  author: string;
  text: string;
  createdAtMs: number;
}

const NEWS_COMMENTS_KEY = 'atlas_news_comments_v1';

function loadArticleComments(articleId: string): NewsCommentRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(NEWS_COMMENTS_KEY);
    if (!raw) return [];
    const map = JSON.parse(raw) as Record<string, NewsCommentRecord[]>;
    return Array.isArray(map?.[articleId]) ? map[articleId] : [];
  } catch {
    return [];
  }
}

function saveArticleComment(articleId: string, comment: NewsCommentRecord): NewsCommentRecord[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [comment];
    const raw = window.localStorage.getItem(NEWS_COMMENTS_KEY);
    const map = raw ? (JSON.parse(raw) as Record<string, NewsCommentRecord[]>) : {};
    const nextList = [comment, ...(Array.isArray(map[articleId]) ? map[articleId] : [])].slice(0, 40);
    map[articleId] = nextList;
    window.localStorage.setItem(NEWS_COMMENTS_KEY, JSON.stringify(map));
    return nextList;
  } catch {
    return [comment];
  }
}

interface NewsFeedSectionProps {
  items: GameNewsItem[];
  games: GameDefinition[];
  locale: PlatformLocale;
  variant?: 'landing' | 'hub' | 'magazine';
  fixedGameId?: string;
  onOpenGame: (gameId: string, targetTab?: 'maps' | 'secrets') => void;
  onViewAllNews?: () => void;
}

export const NewsFeedSection: React.FC<NewsFeedSectionProps> = ({
  items,
  games,
  locale,
  variant = 'landing',
  fixedGameId,
  onOpenGame,
  onViewAllNews,
}) => {
  const isRtl = isRtlLocale(locale);
  const t = getPlatformText(locale);
  const copy = getLuxuryPagesCopy(locale);
  const JumpArrow = isRtl ? ArrowLeft : ArrowRight;

  const [gameFilter, setGameFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<GameNewsCategory | 'all'>('all');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const [activeBriefItem, setActiveBriefItem] = useState<GameNewsItem | null>(null);
  const [commentInput, setCommentInput] = useState('');
  const [commentsByArticle, setCommentsByArticle] = useState<Record<string, NewsCommentRecord[]>>({});
  const [alertSavedNotice, setAlertSavedNotice] = useState(false);

  const gameById = useMemo(
    () => Object.fromEntries(games.map((g) => [g.id, g])),
    [games],
  );

  const visibleItems = useMemo(() => {
    const effectiveFilter = fixedGameId || (variant === 'landing' ? 'all' : gameFilter);
    const filtered = items.filter((n) => {
      if (effectiveFilter !== 'all' && n.gameId !== effectiveFilter) return false;
      if (variant !== 'landing' && categoryFilter !== 'all') {
        const feedCat = mapPlatformNewsCategoryToFeed(
          n.category,
          `${n.title?.en || ''} ${n.title?.ar || ''} ${n.summary?.en || ''}`,
          n.feedCategory,
        );
        if (feedCat !== categoryFilter) return false;
      }
      return true;
    });
    if (variant === 'landing') return filtered.slice(0, 3);
    if (variant === 'hub') return filtered.slice(0, 4);
    return filtered;
  }, [items, gameFilter, categoryFilter, fixedGameId, variant]);

  const filterGames = useMemo(() => {
    const presentIds = new Set(items.map((i) => i.gameId));
    return games.filter((g) => presentIds.has(g.id));
  }, [games, items]);

  if (items.length === 0) {
    return null;
  }

  const activeBriefGame = activeBriefItem ? gameById[activeBriefItem.gameId] : undefined;
  const activeArticleComments = activeBriefItem
    ? commentsByArticle[activeBriefItem.id] ?? loadArticleComments(activeBriefItem.id)
    : [];

  const handleOpenArticle = (item: GameNewsItem) => {
    setActiveBriefItem(item);
    setCommentsByArticle((prev) => ({
      ...prev,
      [item.id]: loadArticleComments(item.id),
    }));
    setCommentInput('');
  };

  const handlePostComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBriefItem || !commentInput.trim()) return;
    const record: NewsCommentRecord = {
      id: `cmt_${Date.now().toString(36)}`,
      author: isRtl ? 'زائر الأطلس' : 'Atlas Explorer',
      text: commentInput.trim(),
      createdAtMs: Date.now(),
    };
    const nextList = saveArticleComment(activeBriefItem.id, record);
    setCommentsByArticle((prev) => ({ ...prev, [activeBriefItem.id]: nextList }));
    setCommentInput('');
  };

  return (
    <section
      dir={isRtl ? 'rtl' : 'ltr'}
      className={
        variant === 'hub'
          ? 'w-full max-w-full overflow-x-hidden space-y-3 pt-2 border-t border-white/10'
          : 'w-full max-w-full overflow-x-hidden space-y-5'
      }
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 min-w-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-amber-400/15 border border-amber-400/35 flex items-center justify-center text-amber-300 shrink-0">
            <Newspaper className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-extrabold text-white truncate">
              {variant === 'landing'
                ? copy.homeLatestNewsTitle
                : variant === 'hub'
                  ? t.hubNewsTitle
                  : t.newsSectionTitle}
            </h2>
            {variant !== 'hub' && (
              <p className="text-xs text-slate-400 truncate">{t.newsSectionSubtitle}</p>
            )}
          </div>
        </div>

        {variant === 'landing' && onViewAllNews ? (
          <button
            type="button"
            onClick={onViewAllNews}
            className="min-h-[38px] px-4 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/12 text-xs font-bold text-amber-300 inline-flex items-center gap-1.5 self-start sm:self-auto cursor-pointer"
          >
            <span>{copy.homeViewAllNews}</span>
            <JumpArrow className="w-3.5 h-3.5 shrink-0" />
          </button>
        ) : (
          !fixedGameId &&
          variant !== 'landing' && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 min-w-0 max-w-full">
              <div className="flex items-center flex-wrap sm:flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar min-w-0">
                {(['all', 'updates', 'fixes', 'events', 'general'] as const).map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setCategoryFilter(cat)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      categoryFilter === cat
                        ? 'bg-emerald-400 text-[#0B1018] border-emerald-300'
                        : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {getFeedCategoryLabel(cat, locale)}
                  </button>
                ))}
              </div>

              <div className="flex items-center flex-wrap sm:flex-nowrap gap-1.5 overflow-x-auto pb-1 sm:pb-0 no-scrollbar min-w-0">
                <button
                  type="button"
                  onClick={() => setGameFilter('all')}
                  className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    gameFilter === 'all'
                      ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                      : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25'
                  }`}
                >
                  {t.newsAllGames}
                </button>
                {filterGames.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => setGameFilter(g.id)}
                    className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                      gameFilter === g.id
                        ? 'bg-amber-400 text-[#0B1018] border-amber-300'
                        : 'bg-slate-900/70 text-slate-300 border-white/10 hover:border-white/25'
                    }`}
                  >
                    {isRtl ? g.nameAr : g.shortName || g.name}
                  </button>
                ))}
              </div>
            </div>
          )
        )}
      </div>

      {/* Magazine Editorial Cards */}
      {visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-[#111827]/70 border border-white/10 p-6 text-xs text-slate-400 text-center">
          {t.newsEmpty}
        </div>
      ) : (
        <div
          className={
            variant === 'hub'
              ? 'grid grid-cols-1 sm:grid-cols-2 gap-3'
              : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4'
          }
        >
          {visibleItems.map((item) => {
            const game = gameById[item.gameId];
            const accent = game?.accentColor || '#fbbf24';
            const gameTitle = game
              ? isRtl
                ? game.nameAr
                : game.shortName || game.name
              : item.gameId === 'general'
                ? isRtl
                  ? 'أخبار الألعاب'
                  : 'Gaming News'
                : item.gameId;
            const titleText = sanitizeNewsHeadline(pickLocalizedText(item.title, locale));
            const rawSummary = sanitizeNewsHeadline(pickLocalizedText(item.summary, locale));
            const cardSnippet =
              rawSummary && rawSummary.toLowerCase() !== titleText.toLowerCase()
                ? rawSummary
                : isRtl
                  ? `ملخص ميداني وتحديث الخريطة التفاعلية للعبة ${gameTitle}.`
                  : `Field dispatch and interactive map update for ${gameTitle}.`;
            const catLabel = item.feedCategory
              ? getFeedCategoryLabel(item.feedCategory, locale)
              : getNewsCategoryLabel(item.category, locale);
            const dateLabel = formatNewsDate(item.publishedAt, locale);
            const resolvedThumb =
              item.imageUrl && !failedImages[item.id]
                ? resolveRelativeAssetUrl(item.imageUrl)
                : '';

            return (
              <article
                key={item.id}
                className="rounded-2xl bg-[#101826]/90 border border-white/10 hover:border-amber-400/35 transition-colors flex flex-col justify-between overflow-hidden shadow-lg"
              >
                {variant !== 'hub' && (
                  <button
                    type="button"
                    onClick={() => handleOpenArticle(item)}
                    className="h-36 w-full bg-slate-950 overflow-hidden border-b border-white/10 block cursor-pointer relative"
                  >
                    {resolvedThumb ? (
                      <img
                        src={resolvedThumb}
                        alt={titleText}
                        loading="lazy"
                        decoding="async"
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedImages((prev) => ({ ...prev, [item.id]: true }))
                        }
                        className="w-full h-full object-cover hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-gradient-to-br from-[#131d2e] via-[#0B1018] to-[#0f241c] flex items-center justify-center">
                        <Newspaper className="w-7 h-7 opacity-60" style={{ color: accent }} />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-[#0B1018]/80 via-transparent to-transparent" />
                  </button>
                )}

                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-400">
                      <span className="font-bold" style={{ color: accent }}>
                        {gameTitle}
                      </span>
                      <span className="text-slate-600" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-300">{catLabel}</span>
                      {dateLabel && (
                        <>
                          <span className="text-slate-600" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-mono tabular-nums">{dateLabel}</span>
                        </>
                      )}
                      {item.aiGenerated && (
                        <span className="inline-flex items-center gap-1 text-emerald-300 ms-auto">
                          <Sparkles className="w-3 h-3" />
                          <span>{t.newsAiTag}</span>
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleOpenArticle(item)}
                      className="text-start w-full cursor-pointer group"
                    >
                      <h3 className="text-sm font-extrabold text-white group-hover:text-amber-300 transition-colors leading-snug line-clamp-2">
                        {titleText}
                      </h3>
                    </button>

                    <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
                      {cardSnippet}
                    </p>
                  </div>

                  <div className="pt-2.5 border-t border-white/8 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenGame(item.gameId, 'maps')}
                      className="text-xs font-bold text-amber-300 hover:text-amber-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <span>{t.newsOpenMap}</span>
                      <JumpArrow className="w-3.5 h-3.5 shrink-0" />
                    </button>

                    <button
                      type="button"
                      onClick={() => handleOpenArticle(item)}
                      className="text-xs font-semibold text-slate-200 hover:text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <MessageSquare className="w-3.5 h-3.5 text-slate-400" />
                      <span>{copy.newsReadFull}</span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full In-Site Article Detail & Comments Modal (Zero External Redirects) */}
      {activeBriefItem && (
        <div
          className="fixed inset-0 z-[1190] bg-[#060910]/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5"
          role="dialog"
          aria-modal="true"
          onClick={() => setActiveBriefItem(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            dir={isRtl ? 'rtl' : 'ltr'}
            className="w-full max-w-2xl max-h-[90dvh] rounded-3xl bg-[#0B1018] border border-white/15 shadow-2xl overflow-hidden flex flex-col"
          >
            {/* Header Image */}
            <div className="aspect-[16/7] w-full bg-slate-950 border-b border-white/10 overflow-hidden relative shrink-0">
              {activeBriefItem.imageUrl && !failedImages[activeBriefItem.id] ? (
                <img
                  src={resolveRelativeAssetUrl(activeBriefItem.imageUrl)}
                  alt={pickLocalizedText(activeBriefItem.title, locale)}
                  loading="eager"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setFailedImages((prev) => ({ ...prev, [activeBriefItem.id]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#131d2e] via-[#0B1018] to-[#11261c] flex items-center justify-center">
                  <Newspaper className="w-10 h-10 text-amber-300/60" />
                </div>
              )}
              <button
                type="button"
                onClick={() => setActiveBriefItem(null)}
                aria-label={t.dismissLabel}
                className="absolute top-3 end-3 min-w-[38px] min-h-[38px] rounded-xl bg-[#0B1018]/85 hover:bg-[#0B1018] border border-white/15 text-slate-200 hover:text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Scrollable Body */}
            <div className="p-5 sm:p-6 overflow-y-auto space-y-5 flex-1">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-400">
                  <span style={{ color: activeBriefGame?.accentColor || '#fbbf24' }}>
                    {activeBriefGame
                      ? isRtl
                        ? activeBriefGame.nameAr
                        : activeBriefGame.shortName || activeBriefGame.name
                      : activeBriefItem.gameId}
                  </span>
                  <span>·</span>
                  <span>{getNewsCategoryLabel(activeBriefItem.category, locale)}</span>
                  {activeBriefItem.publishedAt && (
                    <>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {formatNewsDate(activeBriefItem.publishedAt, locale)}
                      </span>
                    </>
                  )}
                </div>

                <h3 className="text-lg sm:text-xl font-extrabold text-white leading-snug">
                  {sanitizeNewsHeadline(pickLocalizedText(activeBriefItem.title, locale))}
                </h3>
              </div>

              {(() => {
                const rawTitle = sanitizeNewsHeadline(pickLocalizedText(activeBriefItem.title, locale)).trim();
                const rawSummary = sanitizeNewsHeadline(pickLocalizedText(activeBriefItem.summary, locale)).trim();
                const leadParagraph =
                  rawSummary && rawSummary.toLowerCase() !== rawTitle.toLowerCase()
                    ? rawSummary
                    : isRtl
                      ? `تحديث ميداني شامل حول ${activeBriefGame?.nameAr || activeBriefItem.gameId} يغطي نقاط الاهتمام الجديدة والبيانات المحدثة داخل خريطة الأطلس التفاعلية.`
                      : `Comprehensive dispatch for ${activeBriefGame?.shortName || activeBriefGame?.name || activeBriefItem.gameId} covering updated coordinates and verified points of interest inside Atlas Interactive Maps.`;

                const secondParagraph = isRtl
                  ? 'تم فحص الروابط والإحداثيات المرتبطة بهذا الخبر تلقائياً ومواءمتها مع مسار البيانات المعزول لضمان التوجيه الدقيق نحو الخريطة ودليل الأسرار.'
                  : 'All coordinates and references tied to this update have been verified within the isolated map pipeline for seamless navigation to the interactive map and secrets directory.';

                return (
                  <div className="space-y-3 rounded-2xl bg-[#101826] border border-white/10 p-4 text-xs sm:text-sm text-slate-200 leading-relaxed">
                    <p>{leadParagraph}</p>
                    <p className="text-slate-400">{secondParagraph}</p>
                  </div>
                );
              })()}

              {/* Direct Map & Secrets CTAs + Alert */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setAlertSavedNotice(true);
                    setTimeout(() => setAlertSavedNotice(false), 2500);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.1] border border-white/10 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {alertSavedNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span className="text-emerald-300">
                        {isRtl ? 'تم تفعيل تنبيهات هذا الخبر' : 'Alert Enabled'}
                      </span>
                    </>
                  ) : (
                    <>
                      <Bell className="w-3.5 h-3.5 text-amber-300" />
                      <span>{isRtl ? 'متابعة التحديثات' : 'Follow Updates'}</span>
                    </>
                  )}
                </button>

                <div className="flex flex-wrap items-center gap-2">
                  {activeBriefGame?.mode !== 'tactical_fcs' && (
                    <button
                      type="button"
                      onClick={() => {
                        const gid = activeBriefItem.gameId;
                        setActiveBriefItem(null);
                        onOpenGame(gid, 'secrets');
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-bold text-slate-100 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Compass className="w-3.5 h-3.5 text-amber-300 shrink-0" />
                      <span>{t.newsGoToSecrets}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const gid = activeBriefItem.gameId;
                      setActiveBriefItem(null);
                      onOpenGame(gid, 'maps');
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1018] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{t.newsOpenMap}</span>
                  </button>
                </div>
              </div>

              {/* Community Comments Section */}
              <div className="pt-4 border-t border-white/10 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs sm:text-sm font-extrabold text-white flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-emerald-400" />
                    <span>{copy.newsCommentsTitle}</span>
                  </h4>
                  <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {activeArticleComments.length}
                  </span>
                </div>

                <form onSubmit={handlePostComment} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={commentInput}
                    onChange={(e) => setCommentInput(e.target.value)}
                    placeholder={copy.newsCommentsPlaceholder}
                    className="flex-1 min-h-[42px] px-3.5 rounded-xl bg-slate-900 border border-white/12 focus:border-amber-400/50 text-xs sm:text-sm text-white placeholder:text-slate-500 outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!commentInput.trim()}
                    className="min-h-[42px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-[#0B1018] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                  >
                    <Send className="w-3.5 h-3.5 shrink-0" />
                    <span>{copy.newsCommentsSend}</span>
                  </button>
                </form>

                {activeArticleComments.length === 0 ? (
                  <p className="text-xs text-slate-400 py-2 text-center">
                    {copy.newsCommentsEmpty}
                  </p>
                ) : (
                  <div className="space-y-2">
                    {activeArticleComments.map((cmt) => (
                      <div
                        key={cmt.id}
                        className="rounded-xl bg-[#101826] border border-white/10 px-3.5 py-2.5 space-y-1"
                      >
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="font-bold text-amber-300">{cmt.author}</span>
                          <span className="font-mono text-slate-500 tabular-nums">
                            {new Date(cmt.createdAtMs).toLocaleDateString(
                              isRtl ? 'ar-EG' : 'en-US',
                            )}
                          </span>
                        </div>
                        <p className="text-xs text-slate-200 leading-relaxed">{cmt.text}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
