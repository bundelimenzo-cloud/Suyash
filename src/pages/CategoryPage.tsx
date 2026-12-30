import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { ChevronRight } from 'lucide-react';
import { AdSlot } from '../components/AdSlot';
import { CompactIndexRow, EditorialGridCard } from '../components/NewsCard';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO } from '../lib/seo';
import type { Article } from '../types/news';

const PAGE_SIZE = 12;

export const CategoryPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { categories, subcategories, articles, loading, fetchCategoryArticlesPage } = useNewsData();

  const [selectedSubId, setSelectedSubId] = useState<string>('all');
  const [pagedArticles, setPagedArticles] = useState<Article[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const category = useMemo(
    () => categories.find((c) => c.slug === slug || c.id === slug),
    [categories, slug]
  );

  const childSubcategories = useMemo(
    () => (category ? subcategories.filter((s) => s.categoryId === category.id) : []),
    [category, subcategories]
  );

  useEffect(() => {
    setSelectedSubId('all');
  }, [slug]);

  useEffect(() => {
    let active = true;
    if (!category || loading) return;
    setPageLoading(true);
    void (async () => {
      try {
        const res = await fetchCategoryArticlesPage(category.id, null, PAGE_SIZE);
        if (active) {
          setPagedArticles(res.articles);
          setCursor(res.lastDoc);
          setHasMore(res.hasMore);
        }
      } catch {
        if (active) {
          const fallback = articles.filter(
            (a) => a.primaryCategoryId === category.id || a.categoryIds.includes(category.id)
          );
          setPagedArticles(fallback);
          setCursor(null);
          setHasMore(false);
        }
      } finally {
        if (active) setPageLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [articles, category, fetchCategoryArticlesPage, loading]);

  const handleLoadMore = async () => {
    if (!category || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchCategoryArticlesPage(category.id, cursor, PAGE_SIZE);
      setPagedArticles((prev) => {
        const seen = new Set(prev.map((a) => a.id));
        const next = [...prev];
        for (const item of res.articles) {
          if (!seen.has(item.id)) {
            seen.add(item.id);
            next.push(item);
          }
        }
        return next;
      });
      setCursor(res.lastDoc);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  const filteredArticles = useMemo(() => {
    if (!category) return [];
    if (selectedSubId !== 'all') {
      return pagedArticles.filter((a) => a.subcategoryId === selectedSubId);
    }
    return pagedArticles;
  }, [category, pagedArticles, selectedSubId]);

  const mostRead = useMemo(
    () => [...articles].sort((a, b) => (b.views || 0) - (a.views || 0)).slice(0, 6),
    [articles]
  );

  useEffect(() => {
    if (category) {
      applySEO({
        title: `${category.nameHi} समाचार (${category.nameEn}) — BHARAT STATE`,
        description:
          category.description ||
          `${category.nameHi} की ताज़ा और विश्वसनीय हिंदी खबरें भारत स्टेट पर पढ़ें।`,
        image: category.imageUrl,
      });
    }
  }, [category]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-12 w-64 bg-stone-200 animate-pulse mb-6" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="h-64 bg-stone-200 animate-pulse" />
          <div className="h-64 bg-stone-200 animate-pulse" />
          <div className="h-64 bg-stone-200 animate-pulse" />
        </div>
      </div>
    );
  }

  if (!category) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white border border-stone-200 p-10">
          <h1 className="font-editorial text-2xl font-bold text-[#141211] mb-2">
            यह समाचार श्रेणी उपलब्ध नहीं है
          </h1>
          <p className="text-sm text-stone-600 mb-6">
            संभवतः यह श्रेणी हटा दी गई है या इसका URL बदल गया है।
          </p>
          <Link
            to="/"
            className="inline-block px-5 py-2.5 bg-[#C41219] text-white text-sm font-semibold hover:bg-[#9B0E14]"
          >
            होमपेज पर लौटें
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-stone-500 mb-4">
        <Link to="/" className="hover:text-[#C41219]">
          होम
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-stone-800 font-semibold">{category.nameHi}</span>
      </nav>

      {/* Category Masthead */}
      <div className="bg-white border border-[#E5E1DA] border-t-4 border-t-[#B5121B] shadow-[0_2px_8px_rgba(25,25,25,0.05)] p-6 sm:p-8 mb-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold text-[#B5121B] uppercase tracking-wider mb-1">
              {category.nameEn}
            </p>
            <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#191919]">
              {category.nameHi}
            </h1>
            {category.description && (
              <p className="text-sm text-stone-600 mt-2 max-w-2xl leading-relaxed">
                {category.description}
              </p>
            )}
          </div>
          <p className="text-xs text-stone-500 tabular-nums shrink-0">
            लोड की गई खबरें: <strong className="text-[#650D18]">{filteredArticles.length}{hasMore ? '+' : ''}</strong>
          </p>
        </div>

        {/* Dynamic Subcategory Filters */}
        {childSubcategories.length > 0 && (
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar mt-5 pt-4 border-t border-stone-100">
            <button
              type="button"
              onClick={() => setSelectedSubId('all')}
              className={`px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                selectedSubId === 'all'
                  ? 'bg-[#B5121B] text-white'
                  : 'bg-[#F7F6F3] text-[#191919] hover:bg-stone-200'
              }`}
            >
              सभी ({category.nameHi})
            </button>
            {childSubcategories.map((sub) => (
              <button
                key={sub.id}
                type="button"
                onClick={() => setSelectedSubId(sub.id)}
                className={`px-3.5 py-1.5 text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer ${
                  selectedSubId === sub.id
                    ? 'bg-[#B5121B] text-white'
                    : 'bg-[#F7F6F3] text-[#191919] hover:bg-stone-200'
                }`}
              >
                {sub.nameHi}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Main Listing + Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8">
          {pageLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="h-64 bg-stone-200 animate-pulse" />
              <div className="h-64 bg-stone-200 animate-pulse" />
              <div className="h-64 bg-stone-200 animate-pulse" />
              <div className="h-64 bg-stone-200 animate-pulse" />
            </div>
          ) : filteredArticles.length > 0 ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                {filteredArticles.map((art) => (
                  <EditorialGridCard key={art.id} article={art} />
                ))}
              </div>

              {hasMore && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    disabled={loadingMore}
                    onClick={() => void handleLoadMore()}
                    className="px-6 py-2.5 border border-[#E5E1DA] bg-white text-sm font-bold text-[#191919] hover:border-[#B5121B] hover:text-[#B5121B] disabled:opacity-50 cursor-pointer"
                  >
                    {loadingMore ? 'लोड हो रहा है...' : 'और खबरें लोड करें'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="bg-white border border-[#E5E1DA] p-10 text-center">
              <p className="text-sm text-stone-600">
                इस श्रेणी में अभी कोई प्रकाशित समाचार उपलब्ध नहीं है।
              </p>
            </div>
          )}
        </div>

        <aside className="lg:col-span-4 space-y-6">
          <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] overflow-hidden">
            <div className="bg-[#650D18] text-white px-5 py-3 border-b-2 border-[#F5B51B]">
              <h2 className="font-editorial text-lg font-bold">सर्वाधिक पढ़ी गई खबरें</h2>
            </div>
            <div className="p-5 divide-y divide-stone-200">
              {mostRead.map((art, i) => (
                <CompactIndexRow key={art.id} article={art} index={i} />
              ))}
            </div>
          </div>
          <AdSlot position="sidebar" showHouseFallback />
        </aside>
      </div>
    </div>
  );
};
