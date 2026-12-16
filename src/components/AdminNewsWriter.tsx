import React, { useRef, useState } from 'react';
import {
  Bold,
  Heading2,
  Image as ImageIcon,
  Italic,
  Link2,
  Monitor,
  Quote,
  Save,
  Send,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { ASSET_IMAGES } from '../data/starterData';
import type { TranslationMessages } from '../i18n';
import type { GameEntry, LocaleCode, NewsArticle, NewsCategory } from '../types';
import { SafeImage } from './SafeImage';

interface AdminNewsWriterProps {
  t: TranslationMessages;
  locale: LocaleCode;
  games: GameEntry[];
  articles: NewsArticle[];
  onSaveArticle: (article: NewsArticle) => Promise<void>;
  onDeleteArticle: (articleId: string) => Promise<void>;
}

const CATEGORIES: NewsCategory[] = [
  'Patch Notes',
  'Events',
  'Developer Logs',
  'Community',
  'Esports',
  'Announcements',
];

export const AdminNewsWriter: React.FC<AdminNewsWriterProps> = ({
  t,
  locale,
  games,
  articles,
  onSaveArticle,
  onDeleteArticle,
}) => {
  const isAr = locale === 'ar';
  const bodyArRef = useRef<HTMLTextAreaElement | null>(null);
  const bodyEnRef = useRef<HTMLTextAreaElement | null>(null);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [titleAr, setTitleAr] = useState('');
  const [titleEn, setTitleEn] = useState('');
  const [gameId, setGameId] = useState(games[0]?.id || 'aetheria_chronicles');
  const [category, setCategory] = useState<NewsCategory>('Patch Notes');
  const [languageMode, setLanguageMode] = useState<'ar' | 'en' | 'both'>('both');
  const [coverImage, setCoverImage] = useState<string>(ASSET_IMAGES.heroCitadel);
  const [bodyAr, setBodyAr] = useState('');
  const [bodyEn, setBodyEn] = useState('');
  const [featured, setFeatured] = useState(false);
  const [previewMode, setPreviewMode] = useState<'desktop' | 'mobile'>('desktop');
  const [activeEditorLang, setActiveEditorLang] = useState<'ar' | 'en'>(isAr ? 'ar' : 'en');
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleLoadForEdit = (art: NewsArticle) => {
    setEditingId(art.id);
    setTitleAr(art.title.ar);
    setTitleEn(art.title.en);
    setGameId(art.gameId);
    setCategory(art.category);
    setLanguageMode(art.languageMode);
    setCoverImage(art.coverImage);
    setBodyAr(art.body.ar);
    setBodyEn(art.body.en);
    setFeatured(art.featured);
  };

  const handleResetEditor = () => {
    setEditingId(null);
    setTitleAr('');
    setTitleEn('');
    setBodyAr('');
    setBodyEn('');
    setFeatured(false);
    setCoverImage(ASSET_IMAGES.heroCitadel);
  };

  const insertFormatSnippet = (token: 'bold' | 'italic' | 'link' | 'quote' | 'heading') => {
    const isEditingAr = activeEditorLang === 'ar';
    const current = isEditingAr ? bodyAr : bodyEn;
    const setter = isEditingAr ? setBodyAr : setBodyEn;
    const ref = isEditingAr ? bodyArRef.current : bodyEnRef.current;

    const snippetMap: Record<typeof token, string> = {
      bold: isEditingAr ? '**نص بارز**' : '**bold highlight**',
      italic: isEditingAr ? '*ملاحظة مائلة*' : '*italic note*',
      link: isEditingAr ? '[رابط مرجعي](https://example.com)' : '[Reference Link](https://example.com)',
      quote: isEditingAr
        ? '\n\n> اقتباس تحريري مميز يبرز جوهر التحديث.\n\n'
        : '\n\n> Featured editorial callout highlighting key field context.\n\n',
      heading: isEditingAr ? '\n\n## عنوان فرعي جديد\n' : '\n\n## Section Heading\n',
    };

    const insert = snippetMap[token];
    if (!ref) {
      setter(`${current}${insert}`);
      return;
    }

    const start = ref.selectionStart ?? current.length;
    const end = ref.selectionEnd ?? current.length;
    const next = current.slice(0, start) + insert + current.slice(end);
    setter(next);
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length < 140000) {
        setCoverImage(reader.result);
      } else {
        setFeedback(
          isAr
            ? 'يرجى اختيار صورة بحجم أقل من 100KB للمزامنة السحابية الفورية.'
            : 'Please select an image under 100KB for cloud sync compatibility.',
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const buildArticlePayload = (status: 'draft' | 'published'): NewsArticle | null => {
    const safeTitleAr = titleAr.trim();
    const safeTitleEn = titleEn.trim();
    if (!safeTitleAr && !safeTitleEn) {
      setFeedback(
        isAr ? 'يرجى إدخال عنوان المقال أولاً.' : 'Please enter an article title first.',
      );
      return null;
    }

    const cleanBodyAr = bodyAr.trim();
    const cleanBodyEn = bodyEn.trim();
    const fallbackExcerptAr = (cleanBodyAr || cleanBodyEn).replace(/[#>*]/g, '').slice(0, 160);
    const fallbackExcerptEn = (cleanBodyEn || cleanBodyAr).replace(/[#>*]/g, '').slice(0, 160);
    const wordCount = (cleanBodyAr || cleanBodyEn).split(/\s+/).filter(Boolean).length;

    return {
      id: editingId || `art_${Date.now()}`,
      gameId,
      category,
      languageMode,
      title: {
        ar: safeTitleAr || safeTitleEn,
        en: safeTitleEn || safeTitleAr,
      },
      author: 'Platform Owner',
      readTimeMin: Math.max(1, Math.ceil(wordCount / 180)),
      coverImage: coverImage.trim() || ASSET_IMAGES.heroCitadel,
      excerpt: {
        ar: fallbackExcerptAr || safeTitleAr,
        en: fallbackExcerptEn || safeTitleEn,
      },
      body: {
        ar: cleanBodyAr || cleanBodyEn || safeTitleAr,
        en: cleanBodyEn || cleanBodyAr || safeTitleEn,
      },
      featured,
      status,
      publishedAt: new Date().toISOString().slice(0, 10),
      updatedAt: Date.now(),
    };
  };

  const handleSubmitStatus = async (status: 'draft' | 'published') => {
    const payload = buildArticlePayload(status);
    if (!payload) return;
    await onSaveArticle(payload);
    setEditingId(payload.id);
    setFeedback(status === 'draft' ? t.admin.writer.draftSaved : t.admin.writer.publishedToast);
    setTimeout(() => setFeedback(null), 3500);
  };

  const previewTitle =
    activeEditorLang === 'ar'
      ? titleAr || titleEn || (isAr ? 'عنوان المقال التجريبي' : 'Article Title Preview')
      : titleEn || titleAr || 'Article Title Preview';
  const previewBody =
    activeEditorLang === 'ar'
      ? bodyAr || bodyEn || (isAr ? 'ابدأ كتابة نص المقال هنا لمعاينته مباشرة...' : 'Start writing manually...')
      : bodyEn || bodyAr || 'Start typing article paragraphs manually to inspect live formatting...';

  return (
    <div className="space-y-6">
      <div className="border-b border-[#D4AF37]/20 pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-bold text-[#F5F3EE]">
            {t.admin.writer.heading}
          </h2>
          <p className="text-xs sm:text-sm text-[#9CA3AF] mt-1">{t.admin.writer.subheading}</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => handleSubmitStatus('draft')}
            className="min-h-[44px] px-4 py-2 rounded-lg border border-[#D4AF37]/45 bg-[#151922] text-sm font-semibold text-[#F5F3EE] hover:border-[#D4AF37] flex items-center gap-2 whitespace-nowrap"
          >
            <Save className="w-4 h-4 text-[#D4AF37]" />
            <span>{t.admin.writer.saveDraft}</span>
          </button>
          <button
            type="button"
            onClick={() => handleSubmitStatus('published')}
            className="min-h-[44px] px-5 py-2 rounded-lg bg-[#D4AF37] text-[#0A0C10] text-sm font-bold hover:bg-[#e2be4b] flex items-center gap-2 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>{t.admin.writer.publish}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-xl bg-[#22C55E]/15 border border-[#22C55E]/50 text-xs sm:text-sm text-[#22C55E]">
          {feedback}
        </div>
      )}

      {/* Split Screen 11 Layout: Left Manual Composer / Right Live Preview */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Manual Article Composer */}
        <div className="xl:col-span-7 bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.articleTitleAr}</span>
              <input
                type="text"
                dir="rtl"
                value={titleAr}
                onChange={(e) => setTitleAr(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
              />
            </label>

            <label className="space-y-1.5 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.articleTitleEn}</span>
              <input
                type="text"
                dir="ltr"
                value={titleEn}
                onChange={(e) => setTitleEn(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <label className="space-y-1.5 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.selectGame}</span>
              <select
                value={gameId}
                onChange={(e) => setGameId(e.target.value)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
              >
                {games.map((g) => (
                  <option key={g.id} value={g.id}>
                    {isAr ? g.title.ar : g.title.en}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.category}</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as NewsCategory)}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {t.news.categories[c]}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-1.5 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.languageMode}</span>
              <select
                value={languageMode}
                onChange={(e) => setLanguageMode(e.target.value as 'ar' | 'en' | 'both')}
                className="w-full min-h-[44px] px-3 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE]"
              >
                <option value="both">{t.admin.writer.langModes.both}</option>
                <option value="ar">{t.admin.writer.langModes.ar}</option>
                <option value="en">{t.admin.writer.langModes.en}</option>
              </select>
            </label>
          </div>

          {/* Cover Upload & URL */}
          <div className="space-y-2">
            <span className="text-xs font-medium text-[#9CA3AF] block">
              {t.admin.writer.coverUpload}
            </span>
            <div className="flex flex-col sm:flex-row gap-3">
              <input
                type="text"
                value={coverImage}
                onChange={(e) => setCoverImage(e.target.value)}
                className="flex-1 min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 text-xs font-mono-telemetry text-[#F5F3EE]"
              />
              <label className="min-h-[44px] px-4 py-2 rounded-lg bg-[#151922] border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37] hover:border-[#D4AF37] cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap shrink-0">
                <ImageIcon className="w-4 h-4" />
                <span>{t.admin.writer.uploadButton}</span>
                <input type="file" accept="image/*" onChange={handleCoverUpload} className="sr-only" />
              </label>
            </div>
          </div>

          {/* Active Language Switcher for Formatting Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-y border-[#D4AF37]/20 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => insertFormatSnippet('bold')}
                title={t.admin.writer.toolbar.bold}
                className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[#F5F3EE] flex items-center gap-1.5 text-xs"
              >
                <Bold className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.admin.writer.toolbar.bold}</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('italic')}
                title={t.admin.writer.toolbar.italic}
                className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[#F5F3EE] flex items-center gap-1.5 text-xs"
              >
                <Italic className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.admin.writer.toolbar.italic}</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('link')}
                title={t.admin.writer.toolbar.link}
                className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[#F5F3EE] flex items-center gap-1.5 text-xs"
              >
                <Link2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.admin.writer.toolbar.link}</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('quote')}
                title={t.admin.writer.toolbar.quote}
                className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[#F5F3EE] flex items-center gap-1.5 text-xs"
              >
                <Quote className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.admin.writer.toolbar.quote}</span>
              </button>
              <button
                type="button"
                onClick={() => insertFormatSnippet('heading')}
                title={t.admin.writer.toolbar.heading}
                className="min-h-[44px] px-3 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/30 hover:border-[#D4AF37] text-[#F5F3EE] flex items-center gap-1.5 text-xs"
              >
                <Heading2 className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>{t.admin.writer.toolbar.heading}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              {(['ar', 'en'] as const).map((langKey) => (
                <button
                  key={langKey}
                  type="button"
                  onClick={() => setActiveEditorLang(langKey)}
                  className={`min-h-[44px] px-3.5 rounded-lg text-xs font-bold border ${
                    activeEditorLang === langKey
                      ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                      : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30'
                  }`}
                >
                  {langKey.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {activeEditorLang === 'ar' ? (
            <label className="block space-y-2 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.bodyAr}</span>
              <textarea
                ref={bodyArRef}
                dir="rtl"
                rows={10}
                value={bodyAr}
                onChange={(e) => setBodyAr(e.target.value)}
                className="w-full p-4 rounded-xl bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] leading-relaxed focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          ) : (
            <label className="block space-y-2 text-xs font-medium text-[#9CA3AF]">
              <span>{t.admin.writer.bodyEn}</span>
              <textarea
                ref={bodyEnRef}
                dir="ltr"
                rows={10}
                value={bodyEn}
                onChange={(e) => setBodyEn(e.target.value)}
                className="w-full p-4 rounded-xl bg-[#0A0C10] border border-[#D4AF37]/30 text-sm text-[#F5F3EE] leading-relaxed focus:outline-none focus:border-[#D4AF37]"
              />
            </label>
          )}
        </div>

        {/* Live Article Preview Pane (Desktop / Mobile Toggle) */}
        <div className="xl:col-span-5 bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 border-b border-[#D4AF37]/20 pb-3">
            <h3 className="font-display text-base font-bold text-[#F5F3EE]">
              {t.admin.writer.previewHeading}
            </h3>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPreviewMode('desktop')}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 ${
                  previewMode === 'desktop'
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" />
                <span>{t.admin.writer.desktop}</span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewMode('mobile')}
                className={`min-h-[44px] px-3 rounded-lg text-xs font-semibold border flex items-center gap-1.5 ${
                  previewMode === 'mobile'
                    ? 'bg-[#D4AF37] text-[#0A0C10] border-[#D4AF37]'
                    : 'bg-[#0A0C10] text-[#F5F3EE] border-[#D4AF37]/30'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span>{t.admin.writer.mobile}</span>
              </button>
            </div>
          </div>

          <div
            dir={activeEditorLang === 'ar' ? 'rtl' : 'ltr'}
            className={`mx-auto bg-[#0A0C10] border border-[#D4AF37]/30 rounded-xl p-5 space-y-4 transition-all ${
              previewMode === 'mobile' ? 'max-w-[350px]' : 'w-full'
            }`}
          >
            <div className="text-xs text-[#D4AF37] font-mono-telemetry">
              {t.news.categories[category]} · {new Date().toISOString().slice(0, 10)}
            </div>
            <h4 className="font-display text-lg sm:text-xl font-bold text-[#F5F3EE]">
              {previewTitle}
            </h4>
            <div className="aspect-[16/9] rounded-lg overflow-hidden border border-[#D4AF37]/20">
              <SafeImage src={coverImage} alt={previewTitle} className="w-full h-full object-cover" />
            </div>
            <div className="font-editorial text-sm text-[#F5F3EE]/90 space-y-3 leading-relaxed">
              {previewBody.split(/\n{2,}/).map((para, i) => {
                if (para.startsWith('## ')) {
                  return (
                    <h5 key={i} className="font-display text-base font-bold text-[#D4AF37]">
                      {para.replace(/^##\s+/, '')}
                    </h5>
                  );
                }
                if (para.startsWith('> ')) {
                  return (
                    <blockquote
                      key={i}
                      className="p-3 rounded-lg border border-[#D4AF37]/40 bg-[#11141B] italic text-center"
                    >
                      {para.replace(/^>\s+/, '')}
                    </blockquote>
                  );
                }
                return (
                  <p key={i} className={i === 0 ? 'editorial-dropcap' : ''}>
                    {para}
                  </p>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {/* Saved Drafts & Published Dispatches Manager */}
      <div className="bg-[#11141B] border border-[#D4AF37]/25 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-base font-bold text-[#F5F3EE]">
            {t.nav.news} ({articles.length})
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={handleResetEditor}
              className="min-h-[44px] px-4 rounded-lg border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37]"
            >
              + New
            </button>
          )}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {articles.map((art) => (
            <div
              key={art.id}
              className="p-3.5 rounded-lg bg-[#0A0C10] border border-[#D4AF37]/25 flex items-center justify-between gap-3"
            >
              <button
                type="button"
                onClick={() => handleLoadForEdit(art)}
                className="text-start min-w-0 flex-1"
              >
                <div className="text-[11px] font-mono-telemetry text-[#D4AF37]">
                  {art.status.toUpperCase()} · {art.publishedAt}
                </div>
                <div className="text-sm font-semibold text-[#F5F3EE] truncate">
                  {isAr ? art.title.ar : art.title.en}
                </div>
              </button>
              <button
                type="button"
                aria-label="Delete"
                onClick={() => onDeleteArticle(art.id)}
                className="min-h-[44px] min-w-[44px] rounded-lg border border-red-500/30 text-red-400 hover:bg-red-950/40 flex items-center justify-center shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
