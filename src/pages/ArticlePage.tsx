import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  Clock,
  Copy,
  Facebook,
  MessageCircle,
  Share2,
  User,
} from 'lucide-react';
import { AdSlot } from '../components/AdSlot';
import { EditorialImage } from '../components/EditorialImage';
import { CompactIndexRow, EditorialGridCard } from '../components/NewsCard';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO, buildArticleSchemas } from '../lib/seo';
import {
  calculateReadingTime,
  formatHindiDate,
  parseYouTubeEmbedUrl,
  sanitizeRichHtml,
} from '../lib/utils';
import type { Article } from '../types/news';

export const ArticlePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const {
    articles,
    getCategoryById,
    getReporterById,
    loading,
    isDemoMode,
    isStagingPreview,
    fetchFullArticleBySlug,
    trackArticleView,
  } = useNewsData();

  const [copied, setCopied] = useState(false);
  const [resolvedArticle, setResolvedArticle] = useState<Article | null>(null);
  const [fallbackLoading, setFallbackLoading] = useState(false);

  const cachedArticle = useMemo(
    () => articles.find((a) => a.slug === slug || a.id === slug),
    [articles, slug]
  );

  const hasCachedFullContent = Boolean(cachedArticle?.content && cachedArticle.content.trim().length > 0);

  // Fetch full article body on demand (1 Firestore read max, cached in session memory)
  useEffect(() => {
    let active = true;
    setResolvedArticle(null);
    if (!slug) {
      setFallbackLoading(false);
      return;
    }
    if (hasCachedFullContent && cachedArticle) {
      setResolvedArticle(cachedArticle);
      setFallbackLoading(false);
      return;
    }
    if (loading) {
      return;
    }
    setFallbackLoading(true);
    void (async () => {
      try {
        const fullArt = await fetchFullArticleBySlug(slug);
        if (active && fullArt) {
          setResolvedArticle(fullArt);
        }
      } finally {
        if (active) setFallbackLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [cachedArticle, fetchFullArticleBySlug, hasCachedFullContent, loading, slug]);

  const article = resolvedArticle || cachedArticle;

  const category = article ? getCategoryById(article.primaryCategoryId) : undefined;
  const reporter = article ? getReporterById(article.reporterId) : undefined;

  const relatedArticles = useMemo(() => {
    if (!article) return [];
    return articles
      .filter(
        (a) =>
          a.id !== article.id &&
          (a.primaryCategoryId === article.primaryCategoryId ||
            a.categoryIds.some((cid) => article.categoryIds.includes(cid)))
      )
      .slice(0, 4);
  }, [article, articles]);

  const latestSidebar = useMemo(
    () => articles.filter((a) => a.id !== article?.id).slice(0, 5),
    [article?.id, articles]
  );

  const mostReadSidebar = useMemo(
    () =>
      [...articles]
        .filter((a) => a.id !== article?.id)
        .sort((a, b) => (b.views || 0) - (a.views || 0))
        .slice(0, 5),
    [article?.id, articles]
  );

  useEffect(() => {
    if (!article) return;
    const catName = category?.nameHi || 'समाचार';
    applySEO({
      title: article.seoTitle || `${article.title} — BHARAT STATE`,
      description: article.seoDescription || article.excerpt,
      canonical: article.canonicalUrl || `${window.location.origin}/news/${article.slug}`,
      image: article.featuredImage,
      type: 'article',
      publishedTime: article.publishedAt?.toDate?.().toISOString(),
      modifiedTime: article.updatedAt?.toDate?.().toISOString(),
      authorName: reporter?.name || article.reporterName,
      section: catName,
      keywords: article.focusKeywords || (article.tags || []).join(', '),
      jsonLd: buildArticleSchemas(article, catName, reporter, category?.slug),
    });
    void trackArticleView(article);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [article, category?.nameHi, category?.slug, reporter, trackArticleView]);

  if (loading || fallbackLoading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="max-w-3xl space-y-4">
          <div className="h-8 w-40 bg-stone-200 animate-pulse" />
          <div className="h-14 w-full bg-stone-200 animate-pulse" />
          <div className="h-80 w-full bg-stone-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!article) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white border border-[#E5E1DA] p-10">
          <h1 className="font-editorial text-2xl font-bold text-[#191919] mb-2">
            यह समाचार उपलब्ध नहीं है
          </h1>
          <p className="text-sm text-stone-600 mb-6">
            यह लेख अप्रकाशित हो सकता है या हटाया जा चुका है।
          </p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 bg-[#B5121B] text-white text-sm font-bold hover:bg-[#650D18]"
          >
            होमपेज पर जाएँ
          </Link>
        </div>
      </div>
    );
  }

  const shareUrl = `${window.location.origin}/news/${article.slug}`;
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedTitle = encodeURIComponent(`${article.title} | BHARAT STATE`);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored
    }
  };

  const publishedMs = article.publishedAt?.toMillis?.() || article.createdAt?.toMillis?.() || 0;
  const updatedMs = article.updatedAt?.toMillis?.() || 0;
  const showUpdatedSeparately = updatedMs > publishedMs + 5 * 60 * 1000;
  const readingMinutes = article.readingTimeMinutes || calculateReadingTime(article.content);
  const embedVideoUrl = parseYouTubeEmbedUrl(article.videoUrl);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-stone-500 mb-5">
        <Link to="/" className="hover:text-[#B5121B]">
          होम
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        {category && (
          <>
            <Link to={`/category/${category.slug}`} className="hover:text-[#B5121B] font-medium">
              {category.nameHi}
            </Link>
            <ChevronRight className="w-3.5 h-3.5" />
          </>
        )}
        <span className="text-stone-700 truncate max-w-[260px] sm:max-w-md">{article.title}</span>
      </nav>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
        {/* Main Editorial Article Column */}
        <article className="lg:col-span-8">
          <div className="bg-white border border-[#E5E1DA] shadow-[0_2px_8px_rgba(25,25,25,0.05)] p-5 sm:p-8 lg:p-10">
            {isDemoMode && (
              <div className="mb-4 px-3.5 py-2 bg-[#FFF7E0] border border-[#F5B51B] text-xs font-semibold text-[#470810]">
                डेवलपमेंट प्रीव्यू लेख: यह प्रतीकात्मक डेमो सामग्री है, सत्यापित प्रकाशित समाचार नहीं।
              </div>
            )}
            {isStagingPreview && (
              <div className="mb-4 px-3.5 py-2 bg-[#FFF7E0] border border-[#F5B51B] text-xs font-semibold text-[#470810]">
                ब्लॉगर आर्काइव प्रीव्यू: यह मूल ऐतिहासिक लेख Firestore इम्पोर्ट के लिए तैयार है।
              </div>
            )}

            {/* Unboxed Metadata Kicker */}
            <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 mb-3">
              {category && (
                <Link
                  to={`/category/${category.slug}`}
                  className="font-bold text-[#B5121B] hover:underline"
                >
                  {category.nameHi}
                </Link>
              )}
              {article.district && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-semibold text-[#650D18]">{article.district}</span>
                </>
              )}
              {article.isExclusive && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-bold text-[#650D18]">भारत स्टेट एक्सक्लूसिव</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#B5121B]" />
                {readingMinutes} मिनट पठन समय
              </span>
            </div>

            {/* Headline */}
            <h1 className="font-editorial text-2xl sm:text-4xl font-bold text-[#191919] leading-snug">
              {article.title}
            </h1>

            {/* Short Description / Deck */}
            <p className="mt-4 text-base sm:text-lg text-stone-700 leading-relaxed font-medium">
              {article.excerpt}
            </p>

            {/* Reporter Byline, Dates & Social Sharing Bar */}
            <div className="mt-6 pt-5 pb-5 border-y border-stone-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {reporter?.photoURL || article.reporterPhoto ? (
                  <img
                    src={reporter?.photoURL || article.reporterPhoto}
                    alt={reporter?.name || article.reporterName || 'Reporter'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-stone-200 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-[#6B0F1A] text-white flex items-center justify-center shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                )}
                <div className="text-xs space-y-0.5">
                  <div className="font-bold text-[#141211] text-sm">
                    {reporter ? (
                      <Link to={`/reporter/${reporter.slug}`} className="hover:text-[#C41219]">
                        {reporter.name}
                      </Link>
                    ) : (
                      <span>{article.reporterName || 'भारत स्टेट डेस्क'}</span>
                    )}
                    {reporter?.designation && (
                      <span className="font-normal text-stone-500"> · {reporter.designation}</span>
                    )}
                  </div>
                  <p className="text-stone-500">
                    प्रकाशित: {formatHindiDate(article.publishedAt || article.createdAt, true)}
                  </p>
                  {showUpdatedSeparately && (
                    <p className="text-[#6B0F1A] font-medium">
                      अपडेटेड: {formatHindiDate(article.updatedAt, true)}
                    </p>
                  )}
                </div>
              </div>

              {/* Share Buttons */}
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`https://api.whatsapp.com/send?text=${encodedTitle}%20${encodedUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="WhatsApp पर साझा करें"
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#15803D] text-white hover:bg-[#166534] transition-colors"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">WhatsApp</span>
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook पर साझा करें"
                  className="inline-flex items-center justify-center w-9 h-9 border border-stone-200 text-stone-700 hover:border-[#1877F2] hover:text-[#1877F2] transition-colors"
                >
                  <Facebook className="w-4 h-4" />
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodedTitle}&url=${encodedUrl}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="X पर साझा करें"
                  className="inline-flex items-center justify-center w-9 h-9 border border-stone-200 text-stone-700 hover:border-[#141211] hover:text-[#141211] transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                </a>
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  aria-label="लिंक कॉपी करें"
                  className="inline-flex items-center gap-1 px-3 h-9 border border-stone-200 text-xs font-semibold text-stone-700 hover:border-[#C41219] hover:text-[#C41219] transition-colors cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      <span>कॉपी हुआ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">लिंक</span>
                    </>
                  )}
                </button>
              </div>
            </div>

            <AdSlot position="article_top" className="mt-6" />

            {/* Main Featured Photograph */}
            {article.featuredImage && (
              <figure className="mt-6">
                <EditorialImage
                  src={article.featuredImage}
                  alt={article.featuredImageAlt || article.title}
                  aspectClass="aspect-[16/9]"
                  priority
                />
                {article.featuredImageCaption && (
                  <figcaption className="text-xs text-stone-500 mt-2.5 pb-2 border-b border-stone-100">
                    {article.featuredImageCaption}
                  </figcaption>
                )}
              </figure>
            )}

            {/* Embedded Video Support */}
            {embedVideoUrl && (
              <div className="mt-7 aspect-video w-full bg-black border border-stone-200">
                <iframe
                  src={embedVideoUrl}
                  title={article.title}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              </div>
            )}

            {/* Complete News Content */}
            <div
              className="bs-article-prose mt-7 max-w-prose"
              dangerouslySetInnerHTML={{
                __html: (() => {
                  let html = sanitizeRichHtml(article.content);
                  // Avoid showing the exact same featuredImage twice right below the hero image
                  if (article.featuredImage) {
                    const escapedUrl = article.featuredImage.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                    html = html.replace(
                      new RegExp(`<figure[^>]*>\\s*<img[^>]*src=["']${escapedUrl}["'][^>]*>\\s*</figure>`, 'i'),
                      ''
                    );
                  }
                  return html;
                })(),
              }}
            />

            <AdSlot position="article_middle" className="my-8" />

            {/* Additional Article Gallery */}
            {article.gallery && article.gallery.length > 1 && (
              <section className="mt-8 pt-6 border-t border-stone-200">
                <h2 className="font-editorial text-xl font-bold text-[#141211] mb-4">
                  संबंधित तस्वीरें
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {article.gallery.map((imgUrl, idx) => (
                    <EditorialImage
                      key={`${imgUrl}-${idx}`}
                      src={imgUrl}
                      alt={`${article.title} — तस्वीर ${idx + 1}`}
                      aspectClass="aspect-video"
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Tags (Unboxed Editorial Keywords) */}
            {article.tags && article.tags.length > 0 && (
              <div className="mt-8 pt-5 border-t border-stone-200 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs">
                <span className="font-bold text-stone-500">विषय टैग्स:</span>
                {article.tags.map((tag, idx) => (
                  <React.Fragment key={tag}>
                    <Link
                      to={`/search?q=${encodeURIComponent(tag)}`}
                      className="font-semibold text-[#6B0F1A] hover:text-[#C41219] hover:underline"
                    >
                      #{tag}
                    </Link>
                    {idx < (article.tags?.length || 0) - 1 && (
                      <span className="text-stone-300" aria-hidden="true">
                        /
                      </span>
                    )}
                  </React.Fragment>
                ))}
              </div>
            )}

            <AdSlot position="article_bottom" className="mt-8" />
          </div>

          {/* Related News */}
          {relatedArticles.length > 0 && (
            <section className="mt-10">
              <h2 className="font-editorial text-2xl font-bold text-[#191919] pb-2 mb-5 border-b-2 border-[#B5121B]">
                संबंधित समाचार
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {relatedArticles.map((rel) => (
                  <EditorialGridCard key={rel.id} article={rel} />
                ))}
              </div>
            </section>
          )}
        </article>

        {/* Right Sidebar: Latest + Most Read + Ad */}
        <aside className="lg:col-span-4 space-y-8">
          <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] overflow-hidden">
            <div className="bg-[#650D18] text-white px-5 py-3 border-b-2 border-[#F5B51B]">
              <h2 className="font-editorial text-lg font-bold">ताज़ा खबरें</h2>
            </div>
            <div className="p-5 divide-y divide-stone-200">
              {latestSidebar.map((item) => (
                <CompactIndexRow key={item.id} article={item} />
              ))}
            </div>
          </div>

          <AdSlot position="sidebar" showHouseFallback />

          <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] overflow-hidden">
            <div className="bg-[#B5121B] text-white px-5 py-3 border-b-2 border-[#F5B51B]">
              <h2 className="font-editorial text-lg font-bold">सर्वाधिक पढ़ी गई</h2>
            </div>
            <div className="p-5 divide-y divide-stone-200">
              {mostReadSidebar.map((item, idx) => (
                <CompactIndexRow key={item.id} article={item} index={idx} />
              ))}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
};
