import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Camera,
  Flame,
  Play,
  Shield,
  TrendingUp,
  X,
} from 'lucide-react';
import { AdSlot } from '../components/AdSlot';
import { EditorialImage } from '../components/EditorialImage';
import {
  CompactIndexRow,
  EditorialGridCard,
  HorizontalThumbCard,
  LeadHeroCard,
  SupportingHeroCard,
} from '../components/NewsCard';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO } from '../lib/seo';
import { formatRelativeHindiTime, UP_BUNDELKHAND_DISTRICTS } from '../lib/utils';
import type { Article } from '../types/news';
import { BRAND_LOGO_URL } from '../types/news';

interface SectionHeaderProps {
  title: string;
  eyebrow?: string;
  linkTo?: string;
  linkLabel?: string;
  variant?: 'red' | 'maroon';
}

const SectionHeader: React.FC<SectionHeaderProps> = ({
  title,
  eyebrow,
  linkTo,
  linkLabel = 'सभी देखें',
  variant = 'red',
}) => {
  const accentColor = variant === 'maroon' ? '#650D18' : '#B5121B';

  return (
    <div className="flex items-end justify-between gap-4 pb-3 mb-6 border-b-2 border-[#E5E1DA] relative">
      <div
        className="absolute left-0 -bottom-[2px] h-[3px] w-20"
        style={{ backgroundColor: accentColor }}
      />
      <div>
        {eyebrow && (
          <p className="text-[11px] font-bold tracking-wide text-[#B5121B] mb-0.5">
            {eyebrow}
          </p>
        )}
        <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[#191919] leading-tight">
          {title}
        </h2>
      </div>
      {linkTo && (
        <Link
          to={linkTo}
          className="inline-flex items-center gap-1 text-xs font-bold text-[#B5121B] hover:text-[#650D18] whitespace-nowrap shrink-0 transition-colors"
        >
          <span>{linkLabel}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      )}
    </div>
  );
};

export const HomePage: React.FC = () => {
  const {
    categories,
    articles,
    homepageSections,
    settings,
    loading,
    error,
    isDemoMode,
    refreshPublicData,
    getCategoryById,
  } = useNewsData();

  const [selectedDistrict, setSelectedDistrict] = useState<string>('सभी जिले');
  const [lightboxImage, setLightboxImage] = useState<{ url: string; caption: string } | null>(null);

  useEffect(() => {
    applySEO({
      title:
        settings.defaultSeoTitle ||
        'BHARAT STATE | भारत स्टेट — उत्तर प्रदेश, बुंदेलखंड और देश की ताज़ा खबरें',
      description:
        settings.defaultSeoDescription ||
        'भारत स्टेट पर पढ़ें उत्तर प्रदेश, बुंदेलखंड, देश, राजनीति, शिक्षा, रोजगार, व्यापार, खेल और दुनिया की सबसे सटीक हिंदी खबरें।',
      type: 'website',
    });
  }, [settings.defaultSeoDescription, settings.defaultSeoTitle]);

  const filterByCategorySlugs = (slugs: string[], count: number, excludeIds?: Set<string>): Article[] => {
    const catIds = new Set(
      categories.filter((c) => slugs.includes(c.slug)).map((c) => c.id)
    );
    const primaryMatches = articles.filter(
      (a) =>
        (!excludeIds || !excludeIds.has(a.id)) &&
        (catIds.has(a.primaryCategoryId) || a.categoryIds.some((cid) => catIds.has(cid)))
    );
    if (primaryMatches.length >= count) return primaryMatches.slice(0, count);
    // Pad gracefully if a small live DB only has a few articles
    const seen = new Set(primaryMatches.map((a) => a.id));
    const extras = articles
      .filter((a) => !seen.has(a.id) && (!excludeIds || !excludeIds.has(a.id)))
      .slice(0, Math.max(0, count - primaryMatches.length));
    return [...primaryMatches, ...extras];
  };

  // E. Hero Featured Articles (1 Lead + 3 Supporting)
  const featuredArticles = useMemo(() => {
    const flagged = articles
      .filter((a) => a.isFeatured)
      .sort((a, b) => (a.featuredOrder || 99) - (b.featuredOrder || 99));
    if (flagged.length >= 4) return flagged.slice(0, 4);
    const ids = new Set(flagged.map((f) => f.id));
    const fill = articles.filter((a) => !ids.has(a.id)).slice(0, 4 - flagged.length);
    return [...flagged, ...fill];
  }, [articles]);

  const leadArticle = featuredArticles[0];
  const supportingArticles = featuredArticles.slice(1, 4);

  // F. Latest News (at least 6 distinct cards after lead)
  const latestArticles = useMemo(() => {
    const leadId = leadArticle?.id;
    const pool = articles.filter((a) => a.id !== leadId);
    if (pool.length >= 6) return pool.slice(0, 6);
    return articles.slice(0, 6);
  }, [articles, leadArticle?.id]);

  // I. Sidebar: Trending, Popular, Most Read
  const trendingArticles = useMemo(() => {
    const flagged = articles.filter((a) => a.isTrending);
    const byViews = [...articles].sort((a, b) => (b.views || 0) - (a.views || 0));
    const merged: Article[] = [];
    const seen = new Set<string>();
    for (const item of [...flagged, ...byViews]) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        merged.push(item);
      }
      if (merged.length >= 5) break;
    }
    return merged;
  }, [articles]);

  const mostReadArticles = useMemo(
    () => [...articles].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 5),
    [articles]
  );

  const popularStories = useMemo(() => {
    const trendingIds = new Set(trendingArticles.slice(0, 2).map((a) => a.id));
    return [...articles]
      .filter((a) => !trendingIds.has(a.id))
      .sort((a, b) => (b.views || 0) - (a.views || 0))
      .slice(0, 4);
  }, [articles, trendingArticles]);

  // G. Regional Sections: Uttar Pradesh & Bundelkhand
  const upArticles = useMemo(() => {
    const upIds = new Set(categories.filter((c) => c.slug === 'uttar-pradesh').map((c) => c.id));
    return articles
      .filter((a) => upIds.has(a.primaryCategoryId) || a.categoryIds.some((cid) => upIds.has(cid)))
      .slice(0, 4);
  }, [articles, categories]);

  const bundelkhandArticles = useMemo(() => {
    const bkdIds = new Set(categories.filter((c) => c.slug === 'bundelkhand').map((c) => c.id));
    const pool = articles.filter(
      (a) =>
        bkdIds.has(a.primaryCategoryId) ||
        a.categoryIds.some((cid) => bkdIds.has(cid)) ||
        Boolean(a.district)
    );
    if (selectedDistrict === 'सभी जिले') {
      const strictBkd = articles.filter(
        (a) => bkdIds.has(a.primaryCategoryId) || a.categoryIds.some((cid) => bkdIds.has(cid))
      );
      return (strictBkd.length >= 3 ? strictBkd : pool).slice(0, 6);
    }
    return pool.filter((a) => a.district === selectedDistrict).slice(0, 6);
  }, [articles, categories, selectedDistrict]);

  // H. Other Dedicated Editorial Sections
  const nationalArticles = useMemo(
    () => filterByCategorySlugs(['desh'], 3),
    [articles, categories]
  );

  const politicsArticles = useMemo(
    () => filterByCategorySlugs(['rajneeti'], 3),
    [articles, categories]
  );

  const specialReports = useMemo(() => {
    const specIds = new Set(categories.filter((c) => c.slug === 'vishesh-report').map((c) => c.id));
    const pool = articles.filter(
      (a) => a.isExclusive || a.categoryIds.some((cid) => specIds.has(cid))
    );
    return (pool.length > 0 ? pool : articles).slice(0, 3);
  }, [articles, categories]);

  const eduJobsArticles = useMemo(
    () => filterByCategorySlugs(['shiksha', 'rojgar'], 4),
    [articles, categories]
  );

  const businessTechArticles = useMemo(
    () => filterByCategorySlugs(['vyapar', 'technology'], 4),
    [articles, categories]
  );

  const entertainmentArticles = useMemo(
    () => filterByCategorySlugs(['manoranjan'], 3),
    [articles, categories]
  );

  const sportsArticles = useMemo(
    () => filterByCategorySlugs(['khel'], 3),
    [articles, categories]
  );

  const worldArticles = useMemo(
    () => filterByCategorySlugs(['duniya', 'technology'], 3),
    [articles, categories]
  );

  const videoArticles = useMemo(() => {
    const vidIds = new Set(categories.filter((c) => c.slug === 'video').map((c) => c.id));
    const pool = articles.filter(
      (a) => Boolean(a.videoUrl) || a.categoryIds.some((cid) => vidIds.has(cid))
    );
    return (pool.length > 0 ? pool : articles.slice(0, 4)).slice(0, 4);
  }, [articles, categories]);

  const photoGallery = useMemo(() => {
    const items: { url: string; caption: string; slug: string }[] = [];
    const seen = new Set<string>();
    for (const a of articles) {
      if (a.featuredImage && !seen.has(a.featuredImage)) {
        seen.add(a.featuredImage);
        items.push({
          url: a.featuredImage,
          caption: a.featuredImageCaption || a.title,
          slug: a.slug,
        });
      }
      if (items.length >= 5) break;
    }
    return items;
  }, [articles]);

  const isSectionVisible = (key: string) => {
    if (homepageSections.length === 0) return true;
    const found = homepageSections.find((s) => s.key === key);
    return found ? found.isVisible : true;
  };

  // Loading Skeleton
  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 h-[460px] bg-stone-200 animate-pulse" />
          <div className="lg:col-span-5 space-y-4">
            <div className="h-36 bg-stone-200 animate-pulse" />
            <div className="h-36 bg-stone-200 animate-pulse" />
            <div className="h-36 bg-stone-200 animate-pulse" />
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-72 bg-stone-200 animate-pulse" />
          <div className="h-72 bg-stone-200 animate-pulse" />
          <div className="h-72 bg-stone-200 animate-pulse" />
        </div>
      </div>
    );
  }

  // Error State
  if (error) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16">
        <div className="bg-white border-t-4 border-[#B5121B] shadow-md p-8 text-center">
          <h1 className="font-editorial text-2xl font-bold text-[#191919] mb-2">
            समाचार लोड करने में अस्थायी समस्या
          </h1>
          <p className="text-sm text-stone-600 mb-6">{error}</p>
          <button
            type="button"
            onClick={() => void refreshPublicData()}
            className="px-6 py-2.5 bg-[#B5121B] text-white text-sm font-bold hover:bg-[#650D18] cursor-pointer"
          >
            पुनः प्रयास करें
          </button>
        </div>
      </div>
    );
  }

  // Production Empty State (only shown in non-dev production when DB genuinely has 0 published articles)
  if (articles.length === 0) {
    return (
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14">
        <div className="bg-white border-t-4 border-[#B5121B] shadow-md p-8 sm:p-12 text-center">
          <img
            src={BRAND_LOGO_URL}
            alt="BHARAT STATE"
            className="w-24 h-24 rounded-full mx-auto mb-5 object-cover ring-2 ring-[#B5121B]"
          />
          <p className="text-xs font-bold tracking-widest uppercase text-[#B5121B] mb-2">
            BHARAT STATE DIGITAL NEWSROOM
          </p>
          <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#191919] mb-3">
            भारत स्टेट न्यूज़ पोर्टल प्रकाशन के लिए तैयार है
          </h1>
          <p className="text-sm sm:text-base text-stone-600 max-w-2xl mx-auto leading-relaxed mb-8">
            अभी डेटाबेस में कोई प्रकाशित समाचार उपलब्ध नहीं है। संपादकीय टीम एडमिन डैशबोर्ड में साइन इन करके पहला संस्करण प्रकाशित कर सकती है।
          </p>
          <Link
            to="/admin"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#B5121B] text-white text-sm font-bold hover:bg-[#650D18] transition-colors"
          >
            <Shield className="w-4 h-4" />
            <span>एडमिन डैशबोर्ड खोलें</span>
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-12">
      {/* Top Banner Ad Slot (renders when active in CMS) */}
      <AdSlot position="homepage_top" />

      {/* E. MAIN HERO SECTION — 1 Large Featured Lead + 3 Supporting Stories */}
      {isSectionVisible('hero') && leadArticle && (
        <section aria-label="प्रमुख समाचार">
          <div className="flex items-center justify-between gap-3 mb-4">
            <div className="flex items-center gap-2.5">
              <span className="inline-block w-1.5 h-6 bg-[#B5121B]" />
              <h2 className="font-editorial text-xl sm:text-2xl font-bold text-[#191919]">
                आज की प्रमुख खबरें
              </h2>
              {isDemoMode && (
                <span className="text-[11px] font-bold text-[#650D18] bg-[#FFF7E0] border border-[#F5B51B] px-2 py-0.5">
                  प्रीव्यू संस्करण
                </span>
              )}
            </div>
            <Link
              to="/latest"
              className="inline-flex items-center gap-1 text-xs font-bold text-[#B5121B] hover:text-[#650D18] whitespace-nowrap"
            >
              <span>सभी मुख्य समाचार</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7">
              <LeadHeroCard article={leadArticle} priority />
            </div>
            <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
              {supportingArticles.map((art) => (
                <SupportingHeroCard key={art.id} article={art} />
              ))}
            </div>
          </div>
        </section>
      )}

      {/* F. LATEST NEWS (6 Cards) + I. SIDEBAR (Trending, Advertisement Space, Popular Stories) */}
      {isSectionVisible('latest') && (
        <section aria-label="ताज़ा खबरें" className="pt-4">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left: 6 Latest News Cards */}
            <div className="lg:col-span-8">
              <SectionHeader
                title="ताज़ा खबरें"
                eyebrow="LATEST NEWS DESK"
                linkTo="/latest"
                linkLabel="सभी ताज़ा खबरें"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {latestArticles.map((art) => (
                  <EditorialGridCard key={art.id} article={art} />
                ))}
              </div>
            </div>

            {/* Right Editorial Sidebar */}
            <aside className="lg:col-span-4 space-y-7">
              {/* Trending News Panel */}
              <div className="bg-white border border-[#E5E1DA] shadow-[0_2px_8px_rgba(25,25,25,0.05)] overflow-hidden">
                <div className="bg-[#650D18] text-white px-5 py-3.5 flex items-center justify-between border-b-[3px] border-[#F5B51B]">
                  <div className="flex items-center gap-2">
                    <Flame className="w-4 h-4 text-[#F5B51B]" />
                    <h2 className="font-editorial text-lg font-bold">ट्रेंडिंग न्यूज़</h2>
                  </div>
                  <Link
                    to="/trending"
                    className="text-xs font-bold text-[#F5B51B] hover:text-white transition-colors"
                  >
                    सभी देखें
                  </Link>
                </div>
                <div className="p-5 divide-y divide-stone-200">
                  {trendingArticles.map((art, i) => (
                    <CompactIndexRow key={art.id} article={art} index={i} />
                  ))}
                </div>
              </div>

              {/* Advertisement Space */}
              <AdSlot position="sidebar" showHouseFallback />

              {/* Popular Stories Panel */}
              <div className="bg-white border border-[#E5E1DA] shadow-[0_2px_8px_rgba(25,25,25,0.05)] overflow-hidden">
                <div className="bg-[#B5121B] text-white px-5 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#F5B51B]" />
                    <h2 className="font-editorial text-lg font-bold">लोकप्रिय खबरें</h2>
                  </div>
                  <Link
                    to="/most-read"
                    className="text-xs font-bold text-[#F5B51B] hover:text-white transition-colors"
                  >
                    और पढ़ें
                  </Link>
                </div>
                <div className="p-4 divide-y divide-stone-200">
                  {popularStories.map((art) => (
                    <HorizontalThumbCard key={art.id} article={art} />
                  ))}
                </div>
              </div>
            </aside>
          </div>
        </section>
      )}

      {/* Middle Homepage Ad Slot */}
      <AdSlot position="homepage_middle" />

      {/* G1. REGIONAL NEWS — उत्तर प्रदेश की बड़ी खबरें */}
      {isSectionVisible('regional') && upArticles.length > 0 && (
        <section aria-label="उत्तर प्रदेश की बड़ी खबरें" className="pt-2">
          <SectionHeader
            title="उत्तर प्रदेश की बड़ी खबरें"
            eyebrow="UTTAR PRADESH BUREAU"
            linkTo="/category/uttar-pradesh"
            linkLabel="उत्तर प्रदेश की सभी खबरें"
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* UP Lead Story */}
            <div className="lg:col-span-6">
              <EditorialGridCard article={upArticles[0]} />
            </div>

            {/* UP Supporting List */}
            <div className="lg:col-span-6 bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] p-5 flex flex-col justify-between divide-y divide-stone-200">
              {upArticles.slice(1).map((art) => (
                <HorizontalThumbCard key={art.id} article={art} />
              ))}
              {upArticles.length < 4 &&
                latestArticles.slice(0, 4 - upArticles.length).map((art) => (
                  <HorizontalThumbCard key={`up-fill-${art.id}`} article={art} />
                ))}
            </div>
          </div>
        </section>
      )}

      {/* G2. REGIONAL NEWS — बुंदेलखंड की बड़ी खबरें (with District Switcher) */}
      {isSectionVisible('regional') && (
        <section
          aria-label="बुंदेलखंड की बड़ी खबरें"
          className="bg-white border border-[#E5E1DA] border-t-4 border-t-[#650D18] shadow-[0_2px_10px_rgba(101,13,24,0.06)] p-5 sm:p-7"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 mb-5 border-b border-[#E5E1DA]">
            <div>
              <p className="text-xs font-bold text-[#B5121B] mb-0.5">
                बुंदेलखंड विशेष ब्यूरो · झाँसी · बांदा · चित्रकूट · महोबा
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-[#650D18]">
                बुंदेलखंड की बड़ी खबरें
              </h2>
            </div>
            <Link
              to="/category/bundelkhand"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#650D18] text-[#F5B51B] text-xs font-bold hover:bg-[#B5121B] hover:text-white transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
            >
              <span>बुंदेलखंड डेस्क देखें</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {/* Interactive District Filter Tabs */}
          <div
            role="tablist"
            aria-label="जिले के अनुसार समाचार चुनें"
            className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-4 mb-5"
          >
            {UP_BUNDELKHAND_DISTRICTS.map((dist) => {
              const active = selectedDistrict === dist.hi;
              return (
                <button
                  key={dist.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedDistrict(dist.hi)}
                  className={`px-3.5 py-2 text-xs font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#B5121B] text-white shadow-sm'
                      : 'bg-[#F7F6F3] border border-[#E5E1DA] text-[#191919] hover:border-[#B5121B] hover:text-[#B5121B]'
                  }`}
                >
                  {dist.hi}
                </button>
              );
            })}
          </div>

          {bundelkhandArticles.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {bundelkhandArticles.map((art) => (
                <EditorialGridCard key={art.id} article={art} />
              ))}
            </div>
          ) : (
            <div className="bg-[#F7F6F3] border border-[#E5E1DA] p-8 text-center">
              <p className="text-sm text-stone-700 mb-3">
                <strong>{selectedDistrict}</strong> जिले से इस समय कोई समाचार सूचीबद्ध नहीं है।
              </p>
              <button
                type="button"
                onClick={() => setSelectedDistrict('सभी जिले')}
                className="px-4 py-2 text-xs font-bold bg-[#650D18] text-white hover:bg-[#B5121B] cursor-pointer"
              >
                सभी जिलों की खबरें देखें
              </button>
            </div>
          )}
        </section>
      )}

      {/* H1. NATIONAL & POLITICS — Two-Column Editorial Split */}
      {isSectionVisible('national') && (
        <section aria-label="देश और राजनीति" className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          {/* देश की खबरें */}
          <div className="lg:col-span-6">
            <SectionHeader
              title="देश की खबरें"
              eyebrow="NATIONAL DESK"
              linkTo="/category/desh"
              linkLabel="सभी राष्ट्रीय खबरें"
            />
            {nationalArticles.length > 0 && (
              <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] p-4 sm:p-5 space-y-5">
                <Link to={`/news/${nationalArticles[0].slug}`} className="group block">
                  <EditorialImage
                    src={nationalArticles[0].featuredImage}
                    alt={nationalArticles[0].title}
                    aspectClass="aspect-video"
                  />
                  <div className="mt-3">
                    <p className="text-xs font-bold text-[#B5121B] mb-1">
                      देश · {formatRelativeHindiTime(nationalArticles[0].publishedAt || nationalArticles[0].createdAt)}
                    </p>
                    <h3 className="font-editorial text-xl font-bold text-[#191919] leading-snug group-hover:text-[#B5121B] transition-colors">
                      {nationalArticles[0].title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#44403C] mt-1.5 line-clamp-2">
                      {nationalArticles[0].excerpt}
                    </p>
                  </div>
                </Link>

                {nationalArticles.length > 1 && (
                  <div className="border-t border-[#E5E1DA] pt-4 divide-y divide-stone-200">
                    {nationalArticles.slice(1).map((art) => (
                      <HorizontalThumbCard key={art.id} article={art} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* राजनीति */}
          <div className="lg:col-span-6">
            <SectionHeader
              title="राजनीति"
              eyebrow="POLITICAL BUREAU"
              linkTo="/category/rajneeti"
              linkLabel="राजनीति की सभी खबरें"
              variant="maroon"
            />
            {politicsArticles.length > 0 && (
              <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] p-4 sm:p-5 space-y-5">
                <Link to={`/news/${politicsArticles[0].slug}`} className="group block">
                  <EditorialImage
                    src={politicsArticles[0].featuredImage}
                    alt={politicsArticles[0].title}
                    aspectClass="aspect-video"
                  />
                  <div className="mt-3">
                    <p className="text-xs font-bold text-[#650D18] mb-1">
                      राजनीति · {formatRelativeHindiTime(politicsArticles[0].publishedAt || politicsArticles[0].createdAt)}
                    </p>
                    <h3 className="font-editorial text-xl font-bold text-[#191919] leading-snug group-hover:text-[#B5121B] transition-colors">
                      {politicsArticles[0].title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[#44403C] mt-1.5 line-clamp-2">
                      {politicsArticles[0].excerpt}
                    </p>
                  </div>
                </Link>

                {politicsArticles.length > 1 && (
                  <div className="border-t border-[#E5E1DA] pt-4 divide-y divide-stone-200">
                    {politicsArticles.slice(1).map((art) => (
                      <HorizontalThumbCard key={art.id} article={art} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      {/* H2. SPECIAL REPORTS — Signature Dark Maroon Bharat State Spotlight */}
      {isSectionVisible('special') && specialReports.length > 0 && (
        <section
          aria-label="विशेष रिपोर्ट"
          className="bg-[#650D18] text-white p-6 sm:p-8 border-t-4 border-[#F5B51B] shadow-md"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6 pb-3 border-b border-white/20">
            <div>
              <p className="text-xs font-extrabold tracking-wider text-[#F5B51B] mb-1">
                BHARAT STATE EXCLUSIVE · ग्राउंड ज़ीरो
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-white">
                विशेष रिपोर्ट
              </h2>
            </div>
            <Link
              to="/category/vishesh-report"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F5B51B] hover:text-white whitespace-nowrap"
            >
              <span>सभी विशेष रिपोर्ट</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {specialReports.map((art) => (
              <article
                key={art.id}
                className="group bg-[#470810] border border-white/15 flex flex-col overflow-hidden hover:border-[#F5B51B]/70 transition-colors"
              >
                <Link to={`/news/${art.slug}`} className="block relative overflow-hidden">
                  <EditorialImage
                    src={art.featuredImage}
                    alt={art.featuredImageAlt || art.title}
                    aspectClass="aspect-video"
                  />
                  <span className="absolute top-3 left-3 bg-[#F5B51B] text-[#470810] text-[11px] font-extrabold px-2.5 py-0.5">
                    विशेष रिपोर्ट
                  </span>
                </Link>
                <div className="p-4 sm:p-5 flex-1 flex flex-col justify-between">
                  <div>
                    <p className="text-xs text-[#F5B51B] font-semibold mb-1.5">
                      {art.district || 'भारत स्टेट ब्यूरो'}
                    </p>
                    <Link to={`/news/${art.slug}`}>
                      <h3 className="font-editorial text-lg font-bold text-white leading-snug group-hover:text-[#F5B51B] transition-colors line-clamp-3">
                        {art.title}
                      </h3>
                    </Link>
                    <p className="text-xs text-white/75 mt-2 line-clamp-2 leading-relaxed">
                      {art.excerpt}
                    </p>
                  </div>
                  <p className="text-xs text-white/65 mt-4 pt-3 border-t border-white/10">
                    {art.reporterName || 'भारत स्टेट विशेष डेस्क'}
                  </p>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* H3. EDUCATION & JOBS + BUSINESS & TECH */}
      <section aria-label="शिक्षा, रोजगार और व्यापार" className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* शिक्षा और रोजगार */}
        <div className="lg:col-span-8">
          <SectionHeader
            title="शिक्षा और रोजगार"
            eyebrow="EDUCATION & CAREERS"
            linkTo="/category/shiksha"
            linkLabel="शिक्षा एवं रोजगार खबरें"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            {eduJobsArticles.slice(0, 4).map((art) => (
              <EditorialGridCard key={art.id} article={art} />
            ))}
          </div>
        </div>

        {/* व्यापार एवं टेक्नोलॉजी */}
        <div className="lg:col-span-4">
          <SectionHeader
            title="व्यापार"
            eyebrow="BUSINESS & TECH"
            linkTo="/category/vyapar"
            linkLabel="व्यापार समाचार"
            variant="maroon"
          />
          <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] p-5 space-y-4">
            {businessTechArticles[0] && (
              <Link to={`/news/${businessTechArticles[0].slug}`} className="group block">
                <EditorialImage
                  src={businessTechArticles[0].featuredImage}
                  alt={businessTechArticles[0].title}
                  aspectClass="aspect-video"
                />
                <p className="text-xs font-bold text-[#B5121B] mt-3 mb-1">
                  {getCategoryById(businessTechArticles[0].primaryCategoryId)?.nameHi || 'व्यापार'}
                </p>
                <h3 className="font-editorial text-lg font-bold text-[#191919] leading-snug group-hover:text-[#B5121B] transition-colors">
                  {businessTechArticles[0].title}
                </h3>
                <p className="text-xs text-[#44403C] mt-1.5 line-clamp-2">
                  {businessTechArticles[0].excerpt}
                </p>
              </Link>
            )}
            <div className="border-t border-[#E5E1DA] pt-3 divide-y divide-stone-200">
              {businessTechArticles.slice(1).map((art) => (
                <CompactIndexRow key={art.id} article={art} />
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* H4. ENTERTAINMENT, SPORTS & WORLD — 3-Column Magazine Shelf */}
      <section aria-label="मनोरंजन, खेल और दुनिया" className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {[
          { title: 'मनोरंजन', slug: 'manoranjan', items: entertainmentArticles },
          { title: 'खेल', slug: 'khel', items: sportsArticles },
          { title: 'दुनिया', slug: 'duniya', items: worldArticles },
        ].map((shelf) => (
          <div
            key={shelf.slug}
            className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-3 bg-[#650D18] text-white flex items-center justify-between border-b-2 border-[#F5B51B]">
              <h2 className="font-editorial text-xl font-bold">{shelf.title}</h2>
              <Link
                to={`/category/${shelf.slug}`}
                className="text-xs font-bold text-[#F5B51B] hover:text-white transition-colors"
              >
                सभी देखें
              </Link>
            </div>
            <div className="p-5 flex-1 flex flex-col">
              {shelf.items[0] && (
                <Link to={`/news/${shelf.items[0].slug}`} className="group block mb-4">
                  <EditorialImage
                    src={shelf.items[0].featuredImage}
                    alt={shelf.items[0].title}
                    aspectClass="aspect-video"
                  />
                  <h3 className="font-editorial text-lg font-bold text-[#191919] mt-3 leading-snug group-hover:text-[#B5121B] transition-colors line-clamp-2">
                    {shelf.items[0].title}
                  </h3>
                  <p className="text-xs text-[#44403C] mt-1.5 line-clamp-2">
                    {shelf.items[0].excerpt}
                  </p>
                </Link>
              )}

              {shelf.items.length > 1 && (
                <div className="border-t border-[#E5E1DA] pt-3 mt-auto divide-y divide-stone-200">
                  {shelf.items.slice(1).map((subArt) => (
                    <CompactIndexRow key={subArt.id} article={subArt} />
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
      </section>

      {/* H5. VIDEO NEWS — Dark Broadcast Studio Showcase */}
      {isSectionVisible('video') && videoArticles.length > 0 && (
        <section
          aria-label="वीडियो न्यूज़"
          className="bg-[#1B1012] text-white p-6 sm:p-8 border-t-4 border-[#B5121B] shadow-md"
        >
          <div className="flex items-end justify-between gap-4 pb-3 mb-6 border-b border-white/15">
            <div>
              <p className="text-xs font-bold text-[#F5B51B] tracking-wider mb-0.5">
                BHARAT STATE BROADCASTING
              </p>
              <h2 className="font-editorial text-2xl sm:text-3xl font-bold text-white">
                वीडियो न्यूज़
              </h2>
            </div>
            <Link
              to="/category/video"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#F5B51B] hover:text-white whitespace-nowrap"
            >
              <span>सभी वीडियो देखें</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Lead Video Feature */}
            <article className="lg:col-span-7 group bg-[#2A181B] border border-white/10 flex flex-col overflow-hidden">
              <Link to={`/news/${videoArticles[0].slug}`} className="block relative overflow-hidden">
                <EditorialImage
                  src={videoArticles[0].featuredImage}
                  alt={videoArticles[0].title}
                  aspectClass="aspect-video"
                />
                <span className="absolute inset-0 bg-black/30 group-hover:bg-black/45 transition-colors flex items-center justify-center">
                  <span className="w-16 h-16 rounded-full bg-[#B5121B] border-2 border-[#F5B51B] text-white flex items-center justify-center shadow-lg group-hover:scale-105 transition-transform">
                    <Play className="w-7 h-7 fill-current ml-0.5" />
                  </span>
                </span>
              </Link>
              <div className="p-5 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-bold text-[#F5B51B] mb-1.5">
                    वीडियो बुलेटिन · {videoArticles[0].district || 'भारत स्टेट'}
                  </p>
                  <Link to={`/news/${videoArticles[0].slug}`}>
                    <h3 className="font-editorial text-xl sm:text-2xl font-bold text-white leading-snug group-hover:text-[#F5B51B] transition-colors">
                      {videoArticles[0].title}
                    </h3>
                  </Link>
                  <p className="text-sm text-white/75 mt-2 line-clamp-2">
                    {videoArticles[0].excerpt}
                  </p>
                </div>
              </div>
            </article>

            {/* Right Video Playlist */}
            <div className="lg:col-span-5 flex flex-col gap-4 justify-between">
              {videoArticles.slice(1, 4).map((vid) => (
                <article
                  key={vid.id}
                  className="group bg-[#2A181B] border border-white/10 hover:border-[#F5B51B]/60 p-3.5 flex gap-3.5 items-center transition-colors flex-1"
                >
                  <Link
                    to={`/news/${vid.slug}`}
                    className="w-32 sm:w-36 shrink-0 block relative overflow-hidden"
                  >
                    <EditorialImage src={vid.featuredImage} alt={vid.title} aspectClass="aspect-video" />
                    <span className="absolute inset-0 bg-black/30 flex items-center justify-center">
                      <span className="w-9 h-9 rounded-full bg-[#B5121B] border border-[#F5B51B] text-white flex items-center justify-center">
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      </span>
                    </span>
                  </Link>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold text-[#F5B51B] mb-1">
                      {vid.district || 'वीडियो रिपोर्ट'}
                    </p>
                    <Link to={`/news/${vid.slug}`}>
                      <h3 className="font-editorial text-base font-bold text-white leading-snug line-clamp-2 group-hover:text-[#F5B51B] transition-colors">
                        {vid.title}
                      </h3>
                    </Link>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* H6. MOST READ STORIES (सबसे ज्यादा पढ़ी गई खबरें) + PHOTO GALLERY */}
      <section aria-label="सबसे ज्यादा पढ़ी गई खबरें और फोटो गैलरी" className="space-y-12">
        {/* सबसे ज्यादा पढ़ी गई खबरें */}
        <div>
          <SectionHeader
            title="सबसे ज्यादा पढ़ी गई खबरें"
            eyebrow="MOST READ ON BHARAT STATE"
            linkTo="/most-read"
            linkLabel="पूरी सूची देखें"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {mostReadArticles.map((art, idx) => (
              <article
                key={art.id}
                className="group bg-white border border-[#E5E1DA] shadow-[0_1px_3px_rgba(25,25,25,0.05)] hover:shadow-[0_6px_18px_rgba(101,13,24,0.10)] transition-shadow p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-mono tabular-nums text-2xl font-black text-[#B5121B]">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="text-[11px] font-bold text-[#650D18]">
                      {getCategoryById(art.primaryCategoryId)?.nameHi || 'समाचार'}
                    </span>
                  </div>
                  <Link to={`/news/${art.slug}`}>
                    <h3 className="font-editorial text-base font-bold text-[#191919] leading-snug line-clamp-3 group-hover:text-[#B5121B] transition-colors">
                      {art.title}
                    </h3>
                  </Link>
                </div>
                <p className="text-[11px] text-[#6B6661] mt-3 pt-2.5 border-t border-stone-100">
                  {formatRelativeHindiTime(art.publishedAt || art.createdAt)}
                </p>
              </article>
            ))}
          </div>
        </div>

        {/* फोटो गैलरी */}
        {photoGallery.length > 0 && (
          <div>
            <div className="flex items-end justify-between gap-4 pb-3 mb-6 border-b-2 border-[#E5E1DA] relative">
              <div className="absolute left-0 -bottom-[2px] h-[3px] w-20 bg-[#650D18]" />
              <div>
                <p className="text-[11px] font-bold tracking-wide text-[#B5121B] mb-0.5">
                  PHOTO JOURNALISM
                </p>
                <h2 className="font-editorial text-2xl sm:text-[26px] font-bold text-[#191919]">
                  फोटो गैलरी
                </h2>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#650D18]">
                <Camera className="w-4 h-4 text-[#B5121B]" />
                <span>तस्वीर बड़ी करने के लिए क्लिक करें</span>
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
              {photoGallery.map((photo, idx) => (
                <button
                  key={`${photo.slug}-${idx}`}
                  type="button"
                  onClick={() => setLightboxImage({ url: photo.url, caption: photo.caption })}
                  className="group text-left bg-white border border-[#E5E1DA] shadow-[0_1px_3px_rgba(25,25,25,0.05)] overflow-hidden cursor-pointer hover:border-[#B5121B] transition-colors"
                >
                  <EditorialImage src={photo.url} alt={photo.caption} aspectClass="aspect-[4/3]" />
                  <div className="p-2.5">
                    <p className="text-xs font-medium text-[#191919] line-clamp-2 leading-snug group-hover:text-[#B5121B]">
                      {photo.caption}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Photo Lightbox Modal */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setLightboxImage(null)}
        >
          <div
            className="max-w-4xl w-full bg-[#191919] border-t-4 border-[#F5B51B] p-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-end mb-2">
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Close photo"
                className="p-1.5 text-white/80 hover:text-[#F5B51B] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption}
              referrerPolicy="no-referrer"
              className="w-full max-h-[75vh] object-contain"
            />
            <p className="text-sm text-stone-200 mt-3 text-center">{lightboxImage.caption}</p>
          </div>
        </div>
      )}
    </div>
  );
};
