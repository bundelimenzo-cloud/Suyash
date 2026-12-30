import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { Facebook, MapPin, Share2, User } from 'lucide-react';
import { EditorialGridCard } from '../components/NewsCard';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO } from '../lib/seo';
import type { Article } from '../types/news';

const PAGE_SIZE = 12;

export const ReporterProfilePage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { reporters, articles, loading, fetchReporterArticlesPage } = useNewsData();
  const [reporterArticles, setReporterArticles] = useState<Article[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [pageLoading, setPageLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const reporter = useMemo(
    () => reporters.find((r) => r.slug === slug || r.id === slug),
    [reporters, slug]
  );

  useEffect(() => {
    let active = true;
    if (!reporter || loading) return;
    setPageLoading(true);
    void (async () => {
      try {
        const res = await fetchReporterArticlesPage(reporter.id, null, PAGE_SIZE);
        if (active) {
          setReporterArticles(res.articles);
          setCursor(res.lastDoc);
          setHasMore(res.hasMore);
        }
      } catch {
        if (active) {
          setReporterArticles(articles.filter((a) => a.reporterId === reporter.id));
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
  }, [articles, fetchReporterArticlesPage, loading, reporter]);

  const handleLoadMore = async () => {
    if (!reporter || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchReporterArticlesPage(reporter.id, cursor, PAGE_SIZE);
      setReporterArticles((prev) => {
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

  useEffect(() => {
    if (reporter) {
      applySEO({
        title: `${reporter.name} — ${reporter.designation} | BHARAT STATE`,
        description:
          reporter.bio ||
          `भारत स्टेट संवाददाता ${reporter.name} (${reporter.designation}) द्वारा लिखित प्रकाशित समाचार पढ़ें।`,
        type: 'profile',
        jsonLd: [
          {
            '@context': 'https://schema.org',
            '@type': 'Person',
            name: reporter.name,
            jobTitle: reporter.designation,
            worksFor: {
              '@type': 'NewsMediaOrganization',
              name: 'BHARAT STATE',
              url: 'https://www.bharatstate.com',
            },
          },
        ],
      });
    }
  }, [reporter]);

  if (loading) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
        <div className="h-44 bg-stone-200 animate-pulse mb-8" />
      </div>
    );
  }

  if (!reporter) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white border border-stone-200 p-10">
          <h1 className="font-editorial text-2xl font-bold text-[#141211] mb-2">
            संवाददाता प्रोफ़ाइल उपलब्ध नहीं है
          </h1>
          <Link
            to="/"
            className="inline-block mt-4 px-5 py-2.5 bg-[#C41219] text-white text-sm font-semibold"
          >
            होमपेज पर लौटें
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="bg-white border border-stone-200 p-6 sm:p-8 mb-10 flex flex-col sm:flex-row gap-6 items-start">
        {reporter.photoURL ? (
          <img
            src={reporter.photoURL}
            alt={reporter.name}
            referrerPolicy="no-referrer"
            className="w-24 h-24 rounded-full object-cover border border-stone-200 shrink-0"
          />
        ) : (
          <div className="w-24 h-24 rounded-full bg-[#6B0F1A] text-white flex items-center justify-center shrink-0">
            <User className="w-10 h-10" />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-[#C41219] mb-1">{reporter.designation}</p>
          <h1 className="font-editorial text-3xl font-bold text-[#141211]">
            {reporter.name}
            {reporter.nameEn && (
              <span className="text-base font-sans font-normal text-stone-500 ml-2">
                ({reporter.nameEn})
              </span>
            )}
          </h1>

          <div className="flex flex-wrap items-center gap-4 text-xs text-stone-600 mt-2">
            {reporter.district && (
              <span className="inline-flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#C41219]" />
                ब्यूरो / जिला: {reporter.district}
              </span>
            )}
            <span className="tabular-nums">
              प्रकाशित रिपोर्ट्स: <strong className="text-stone-900">{reporterArticles.length}{hasMore ? '+' : ''}</strong>
            </span>
          </div>

          {reporter.bio && (
            <p className="mt-4 text-sm text-stone-700 leading-relaxed max-w-3xl">{reporter.bio}</p>
          )}

          <div className="flex items-center gap-3 mt-4">
            {reporter.facebookUrl && (
              <a
                href={reporter.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-[#C41219]"
              >
                <Facebook className="w-3.5 h-3.5" />
                Facebook
              </a>
            )}
            {reporter.twitterUrl && (
              <a
                href={reporter.twitterUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-700 hover:text-[#C41219]"
              >
                <Share2 className="w-3.5 h-3.5" />
                X / Twitter
              </a>
            )}
          </div>
        </div>
      </div>

      <h2 className="font-editorial text-2xl font-bold text-[#141211] pb-2 mb-6 border-b-2 border-[#C41219]">
        {reporter.name} द्वारा प्रकाशित समाचार
      </h2>

      {pageLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          <div className="h-64 bg-stone-200 animate-pulse" />
          <div className="h-64 bg-stone-200 animate-pulse" />
          <div className="h-64 bg-stone-200 animate-pulse" />
        </div>
      ) : reporterArticles.length > 0 ? (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {reporterArticles.map((art) => (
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
          इस संवाददाता के नाम से अभी कोई प्रकाशित समाचार उपलब्ध नहीं है।
        </div>
      )}
    </div>
  );
};
