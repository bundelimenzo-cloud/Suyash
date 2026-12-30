import React, { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search, X } from 'lucide-react';
import { EditorialGridCard } from '../components/NewsCard';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO } from '../lib/seo';

const PAGE_SIZE = 9;

export const SearchPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    articles,
    categories,
    reporters,
    hasMoreHomepageArticles,
    loadMoreArchiveArticles,
  } = useNewsData();

  const initialQ = searchParams.get('q') || '';
  const [queryText, setQueryText] = useState(initialQ);
  const [categoryId, setCategoryId] = useState('all');
  const [reporterId, setReporterId] = useState('all');
  const [dateRange, setDateRange] = useState<'all' | '24h' | '7d' | '30d'>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingArchive, setLoadingArchive] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem('bs_recent_searches') || '[]') as string[];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    setQueryText(searchParams.get('q') || '');
  }, [searchParams]);

  useEffect(() => {
    applySEO({
      title: queryText ? `"${queryText}" खोज परिणाम — BHARAT STATE` : 'समाचार खोजें — BHARAT STATE',
      description: 'भारत स्टेट पर शीर्षक, कीवर्ड, श्रेणी, जिले या रिपोर्टर के अनुसार हिंदी खबरें खोजें।',
    });
  }, [queryText]);

  const results = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const now = Date.now();
    const maxAgeMs =
      dateRange === '24h'
        ? 24 * 60 * 60 * 1000
        : dateRange === '7d'
        ? 7 * 24 * 60 * 60 * 1000
        : dateRange === '30d'
        ? 30 * 24 * 60 * 60 * 1000
        : Infinity;

    return articles.filter((a) => {
      if (categoryId !== 'all' && a.primaryCategoryId !== categoryId && !a.categoryIds.includes(categoryId)) {
        return false;
      }
      if (reporterId !== 'all' && a.reporterId !== reporterId) {
        return false;
      }
      if (maxAgeMs !== Infinity) {
        const ts = a.publishedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
        if (now - ts > maxAgeMs) return false;
      }
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        a.excerpt.toLowerCase().includes(q) ||
        (a.content || '').toLowerCase().includes(q) ||
        (a.district || '').toLowerCase().includes(q) ||
        (a.reporterName || '').toLowerCase().includes(q) ||
        (a.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [articles, categoryId, dateRange, queryText, reporterId]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = queryText.trim();
    setSearchParams(trimmed ? { q: trimmed } : {});
    if (trimmed) {
      const next = [trimmed, ...recentSearches.filter((r) => r !== trimmed)].slice(0, 6);
      setRecentSearches(next);
      try {
        localStorage.setItem('bs_recent_searches', JSON.stringify(next));
      } catch {
        // ignore
      }
    }
    setVisibleCount(PAGE_SIZE);
  };

  const handleLoadMoreArchive = async () => {
    if (loadingArchive) return;
    setLoadingArchive(true);
    try {
      await loadMoreArchiveArticles(48);
    } finally {
      setLoadingArchive(false);
    }
  };

  const clearRecent = () => {
    setRecentSearches([]);
    localStorage.removeItem('bs_recent_searches');
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="bg-white border border-[#E5E1DA] border-t-4 border-t-[#B5121B] shadow-[0_2px_8px_rgba(25,25,25,0.05)] p-6 sm:p-8 mb-8">
        <h1 className="font-editorial text-3xl font-bold text-[#191919] mb-4">
          समाचार खोजें
        </h1>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="शीर्षक, कीवर्ड, जिला या टैग लिखें..."
                className="w-full h-11 pl-10 pr-4 text-sm border border-[#E5E1DA] bg-[#F7F6F3] focus:bg-white focus:outline-none focus:border-[#B5121B]"
              />
            </div>
            <button
              type="submit"
              className="h-11 px-6 bg-[#B5121B] text-white text-sm font-bold hover:bg-[#650D18] whitespace-nowrap cursor-pointer"
            >
              खोजें
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              aria-label="श्रेणी चुनें"
              className="h-10 px-3 text-xs font-medium border border-stone-300 bg-white focus:outline-none focus:border-[#C41219]"
            >
              <option value="all">सभी श्रेणियां</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nameHi}
                </option>
              ))}
            </select>

            <select
              value={reporterId}
              onChange={(e) => setReporterId(e.target.value)}
              aria-label="संवाददाता चुनें"
              className="h-10 px-3 text-xs font-medium border border-stone-300 bg-white focus:outline-none focus:border-[#C41219]"
            >
              <option value="all">सभी संवाददाता</option>
              {reporters.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>

            <select
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value as 'all' | '24h' | '7d' | '30d')}
              aria-label="समय अवधि चुनें"
              className="h-10 px-3 text-xs font-medium border border-stone-300 bg-white focus:outline-none focus:border-[#C41219]"
            >
              <option value="all">किसी भी समय</option>
              <option value="24h">पिछले 24 घंटे</option>
              <option value="7d">पिछले 7 दिन</option>
              <option value="30d">पिछले 30 दिन</option>
            </select>
          </div>
        </form>

        {recentSearches.length > 0 && (
          <div className="mt-4 pt-4 border-t border-stone-100 flex flex-wrap items-center gap-3 text-xs">
            <span className="text-stone-500 font-semibold">हाल की खोजें:</span>
            {recentSearches.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setQueryText(term);
                  setSearchParams({ q: term });
                }}
                className="text-[#6B0F1A] hover:text-[#C41219] underline underline-offset-2 cursor-pointer"
              >
                {term}
              </button>
            ))}
            <button
              type="button"
              onClick={clearRecent}
              className="inline-flex items-center gap-1 text-stone-400 hover:text-stone-700 ml-auto cursor-pointer"
            >
              <X className="w-3 h-3" />
              <span>हटाएं</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 text-sm text-stone-600">
        <p className="tabular-nums">
          कुल परिणाम: <strong className="text-[#141211]">{results.length}</strong>{' '}
          <span className="text-xs text-stone-500">({articles.length} लोड किए गए समाचारों में)</span>
        </p>
        {hasMoreHomepageArticles && (
          <button
            type="button"
            disabled={loadingArchive}
            onClick={() => void handleLoadMoreArchive()}
            className="px-4 py-1.5 text-xs font-bold border border-[#E5E1DA] bg-white text-[#650D18] hover:border-[#B5121B] hover:text-[#B5121B] disabled:opacity-50 cursor-pointer"
          >
            {loadingArchive ? 'पुराने समाचार लोड हो रहे हैं...' : 'पुराने आर्काइव से और समाचार खोजें'}
          </button>
        )}
      </div>

      {results.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {results.slice(0, visibleCount).map((art) => (
              <EditorialGridCard key={art.id} article={art} />
            ))}
          </div>
          {(visibleCount < results.length || hasMoreHomepageArticles) && (
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              {visibleCount < results.length && (
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="px-6 py-2.5 border border-stone-300 bg-white text-sm font-semibold hover:border-[#C41219] hover:text-[#C41219] cursor-pointer"
                >
                  और परिणाम दिखाएं
                </button>
              )}
              {hasMoreHomepageArticles && (
                <button
                  type="button"
                  disabled={loadingArchive}
                  onClick={() => void handleLoadMoreArchive()}
                  className="px-6 py-2.5 border border-[#650D18] bg-[#650D18] text-white text-sm font-semibold hover:bg-[#B5121B] disabled:opacity-50 cursor-pointer"
                >
                  {loadingArchive ? 'लोड हो रहा है...' : 'पुराने आर्काइव से और लोड करें'}
                </button>
              )}
            </div>
          )}
        </>
      ) : (
        <div className="bg-white border border-stone-200 p-10 text-center space-y-4">
          <p className="text-sm text-stone-600">
            आपकी खोज से मेल खाने वाला कोई प्रकाशित समाचार अभी लोड किए गए रिकॉर्ड्स में नहीं मिला।
          </p>
          {hasMoreHomepageArticles && (
            <button
              type="button"
              disabled={loadingArchive}
              onClick={() => void handleLoadMoreArchive()}
              className="px-5 py-2 bg-[#B5121B] text-white text-xs font-bold hover:bg-[#650D18] disabled:opacity-50 cursor-pointer"
            >
              {loadingArchive ? 'आर्काइव लोड हो रहा है...' : 'पुराने आर्काइव में और खोजें'}
            </button>
          )}
        </div>
      )}
    </div>
  );
};
