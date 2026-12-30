import React, { useEffect, useState } from 'react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { EditorialGridCard } from '../components/NewsCard';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO } from '../lib/seo';
import type { Article } from '../types/news';

interface FeedListPageProps {
  mode: 'latest' | 'trending' | 'most-read';
}

const PAGE_SIZE = 12;

export const FeedListPage: React.FC<FeedListPageProps> = ({ mode }) => {
  const { articles, loading, fetchFeedArticlesPage } = useNewsData();
  const [list, setList] = useState<Article[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const meta = {
    latest: {
      titleHi: 'ताज़ा खबरें',
      titleEn: 'Latest News',
      desc: 'उत्तर प्रदेश, बुंदेलखंड, देश और दुनिया की नवीनतम प्रकाशित खबरें।',
    },
    trending: {
      titleHi: 'ट्रेंडिंग समाचार',
      titleEn: 'Trending Stories',
      desc: 'आज के सबसे चर्चित और ट्रेंडिंग समाचार।',
    },
    'most-read': {
      titleHi: 'सर्वाधिक पढ़ी गई खबरें',
      titleEn: 'Most Read',
      desc: 'पाठकों द्वारा सबसे अधिक पढ़े गए प्रमुख समाचार व विशेष रिपोर्ट्स।',
    },
  }[mode];

  useEffect(() => {
    applySEO({
      title: `${meta.titleHi} (${meta.titleEn}) — BHARAT STATE`,
      description: meta.desc,
    });
  }, [meta.desc, meta.titleEn, meta.titleHi, mode]);

  useEffect(() => {
    let active = true;
    if (loading) return;
    setPageLoading(true);
    void (async () => {
      try {
        const res = await fetchFeedArticlesPage(mode, null, PAGE_SIZE);
        if (active) {
          setList(res.articles);
          setCursor(res.lastDoc);
          setHasMore(res.hasMore);
        }
      } catch {
        if (active) {
          setList(articles.slice(0, PAGE_SIZE));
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
  }, [articles, fetchFeedArticlesPage, loading, mode]);

  const handleLoadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchFeedArticlesPage(mode, cursor, PAGE_SIZE);
      setList((prev) => {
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

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="bg-white border border-[#E5E1DA] border-t-4 border-t-[#B5121B] shadow-[0_2px_8px_rgba(25,25,25,0.05)] p-6 mb-8">
        <p className="text-xs font-bold text-[#B5121B] uppercase tracking-wider">{meta.titleEn}</p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#191919] mt-1">
          {meta.titleHi}
        </h1>
        <p className="text-sm text-stone-600 mt-1.5">{meta.desc}</p>
      </div>

      {loading || pageLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="h-64 bg-stone-200 animate-pulse" />
          <div className="h-64 bg-stone-200 animate-pulse" />
          <div className="h-64 bg-stone-200 animate-pulse" />
        </div>
      ) : list.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {list.map((art) => (
              <EditorialGridCard key={art.id} article={art} />
            ))}
          </div>
          {hasMore && (
            <div className="mt-8 text-center">
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void handleLoadMore()}
                className="px-6 py-2.5 border border-stone-300 bg-white text-sm font-semibold hover:border-[#C41219] hover:text-[#C41219] disabled:opacity-50 cursor-pointer"
              >
                {loadingMore ? 'लोड हो रहा है...' : 'और खबरें लोड करें'}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white border border-stone-200 p-10 text-center text-sm text-stone-600">
          अभी कोई प्रकाशित समाचार उपलब्ध नहीं है।
        </div>
      )}
    </div>
  );
};
