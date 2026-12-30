import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import {
  BLOGGER_FEED_ASSET_URL,
  buildPreviewArticlesFromPlan,
  buildPreviewReporters,
  parseBloggerAtomFeed,
} from '../lib/bloggerMigration';
import {
  DEFAULT_CATEGORIES,
  DEFAULT_HOMEPAGE_SECTIONS,
  DEFAULT_SITE_SETTINGS,
  DEFAULT_SUBCATEGORIES,
} from '../lib/defaultSeedData';
import {
  DEMO_ARTICLES,
  DEMO_BREAKING_NEWS,
  DEMO_CATEGORIES,
  DEMO_HOMEPAGE_SECTIONS,
  DEMO_REPORTERS,
  DEMO_SUBCATEGORIES,
  isDevPreviewEnvironment,
} from '../lib/demoContent';
import {
  auth,
  db,
  FIREBASE_RUNTIME_INFO,
  isMissingIndexError,
  isQuotaExceededError,
} from '../lib/firebase';
import { syncArticlesToSitemap } from '../lib/seo';
import type {
  Advertisement,
  Article,
  BreakingNewsItem,
  Category,
  HomepageSection,
  Reporter,
  SiteSettings,
  StaticPage,
  Subcategory,
} from '../types/news';

export interface ArticlePageResult {
  articles: Article[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

interface NewsDataContextValue {
  categories: Category[];
  subcategories: Subcategory[];
  articles: Article[];
  reporters: Reporter[];
  breakingNews: BreakingNewsItem[];
  advertisements: Advertisement[];
  homepageSections: HomepageSection[];
  staticPages: StaticPage[];
  settings: SiteSettings;
  loading: boolean;
  error: string | null;
  isEmptyDatabase: boolean;
  isDemoMode: boolean;
  isStagingPreview: boolean;
  firestoreArticleCount: number;
  hasMoreHomepageArticles: boolean;
  refreshPublicData: () => Promise<void>;
  invalidatePublicCache: () => void;
  fetchFullArticleBySlug: (slug: string) => Promise<Article | null>;
  fetchCategoryArticlesPage: (
    categoryId: string,
    cursor?: QueryDocumentSnapshot<DocumentData> | null,
    pageSize?: number
  ) => Promise<ArticlePageResult>;
  fetchFeedArticlesPage: (
    mode: 'latest' | 'trending' | 'most-read',
    cursor?: QueryDocumentSnapshot<DocumentData> | null,
    pageSize?: number
  ) => Promise<ArticlePageResult>;
  fetchReporterArticlesPage: (
    reporterId: string,
    cursor?: QueryDocumentSnapshot<DocumentData> | null,
    pageSize?: number
  ) => Promise<ArticlePageResult>;
  loadMoreArchiveArticles: (pageSize?: number) => Promise<{ loaded: number; hasMore: boolean }>;
  trackArticleView: (article: Article) => Promise<void>;
  trackAdClick: (ad: Advertisement) => Promise<void>;
  getCategoryById: (id: string) => Category | undefined;
  getCategoryBySlug: (slug: string) => Category | undefined;
  getReporterById: (id: string) => Reporter | undefined;
}

const NewsDataContext = createContext<NewsDataContextValue | null>(null);

function sortByTimestampDesc(a: Article, b: Article): number {
  const ta = a.publishedAt?.toMillis?.() || a.createdAt?.toMillis?.() || 0;
  const tb = b.publishedAt?.toMillis?.() || b.createdAt?.toMillis?.() || 0;
  return tb - ta;
}

const FALLBACK_CATEGORIES: Category[] = DEFAULT_CATEGORIES.map((c) => ({ ...c }));
const FALLBACK_SUBCATEGORIES: Subcategory[] = DEFAULT_SUBCATEGORIES.map((s) => ({ ...s }));
const FALLBACK_SECTIONS: HomepageSection[] = DEFAULT_HOMEPAGE_SECTIONS.map((s) => ({ ...s }));

// Versioned per-project cache key so switching Firebase projects never serves stale data
const PUBLIC_CACHE_KEY = `bs_public_cache_v2_${FIREBASE_RUNTIME_INFO.projectId}`;
const PUBLIC_CACHE_TTL_MS = 15 * 60 * 1000; // 15-minute browser cache for Spark Plan efficiency
const HOMEPAGE_ARTICLE_LIMIT = 36; // Cuts initial homepage reads by ~93.5% vs reading all 556 docs

/**
 * Strip heavy full-HTML content bodies before storing card summaries in localStorage
 * so the 15-minute browser cache stays ~35 KB instead of overflowing the ~5 MB cap.
 */
function stripArticleBodyForCache(article: Article): Article {
  return {
    ...article,
    content: '',
    gallery: article.gallery ? article.gallery.slice(0, 1) : [],
  };
}

function rehydrateTimestamps<T>(item: T): T {
  if (!item || typeof item !== 'object') return item;
  const record = item as Record<string, unknown>;
  const out: Record<string, unknown> = { ...record };
  for (const field of ['createdAt', 'updatedAt', 'publishedAt', 'expiresAt']) {
    const val = record[field] as { seconds?: number; nanoseconds?: number } | null | undefined;
    if (val && typeof val === 'object' && typeof val.seconds === 'number') {
      out[field] = new Timestamp(val.seconds, typeof val.nanoseconds === 'number' ? val.nanoseconds : 0);
    }
  }
  return out as T;
}

interface CachedPublicBundle {
  savedAt: number;
  categories: Category[];
  subcategories: Subcategory[];
  articles: Article[];
  reporters: Reporter[];
  breakingNews: BreakingNewsItem[];
  advertisements: Advertisement[];
  homepageSections: HomepageSection[];
  staticPages: StaticPage[];
  settings: SiteSettings;
}

function readCachedBundle(allowStale = false): CachedPublicBundle | null {
  try {
    const raw = localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedPublicBundle;
    if (
      !parsed ||
      typeof parsed.savedAt !== 'number' ||
      !Array.isArray(parsed.articles) ||
      parsed.articles.length === 0
    ) {
      return null;
    }
    if (!allowStale && Date.now() - parsed.savedAt >= PUBLIC_CACHE_TTL_MS) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function clearPublicNewsCache(): void {
  try {
    localStorage.removeItem(PUBLIC_CACHE_KEY);
    sessionStorage.removeItem('bs_public_news_cache_v1');
  } catch {
    // Ignore storage errors
  }
}

export const NewsDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [rawCategories, setRawCategories] = useState<Category[]>([]);
  const [rawSubcategories, setRawSubcategories] = useState<Subcategory[]>([]);
  const [rawArticles, setRawArticles] = useState<Article[]>([]);
  const [rawReporters, setRawReporters] = useState<Reporter[]>([]);
  const [rawBreakingNews, setRawBreakingNews] = useState<BreakingNewsItem[]>([]);
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [rawHomepageSections, setRawHomepageSections] = useState<HomepageSection[]>([]);
  const [staticPages, setStaticPages] = useState<StaticPage[]>([]);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [stagingArticles, setStagingArticles] = useState<Article[]>([]);
  const [stagingReporters, setStagingReporters] = useState<Reporter[]>([]);
  const [stagingBreaking, setStagingBreaking] = useState<BreakingNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMoreHomepageArticles, setHasMoreHomepageArticles] = useState(true);

  // In-memory session caches (0 Firestore reads on repeat navigation)
  const fullArticleBySlugRef = useRef<Map<string, Article>>(new Map());
  const archiveCursorRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const categoryFirstPageCacheRef = useRef<Map<string, ArticlePageResult>>(new Map());
  const feedFirstPageCacheRef = useRef<Map<string, ArticlePageResult>>(new Map());
  const reporterFirstPageCacheRef = useRef<Map<string, ArticlePageResult>>(new Map());

  const isDevPreview = useMemo(() => isDevPreviewEnvironment(), []);

  const cacheFullArticlesInMemory = useCallback((items: Article[]) => {
    for (const art of items) {
      if (art.content && art.content.trim().length > 0) {
        fullArticleBySlugRef.current.set(art.slug, art);
        fullArticleBySlugRef.current.set(art.id, art);
      }
    }
  }, []);

  const applyCachedBundle = useCallback((parsed: CachedPublicBundle) => {
    setRawCategories((parsed.categories || []).map(rehydrateTimestamps));
    setRawSubcategories((parsed.subcategories || []).map(rehydrateTimestamps));
    setRawArticles((parsed.articles || []).map(rehydrateTimestamps));
    setRawReporters((parsed.reporters || []).map(rehydrateTimestamps));
    setRawBreakingNews((parsed.breakingNews || []).map(rehydrateTimestamps));
    setAdvertisements((parsed.advertisements || []).map(rehydrateTimestamps));
    setRawHomepageSections((parsed.homepageSections || []).map(rehydrateTimestamps));
    setStaticPages((parsed.staticPages || []).map(rehydrateTimestamps));
    if (parsed.settings) {
      setSettings({ ...DEFAULT_SITE_SETTINGS, ...parsed.settings });
    }
    setHasMoreHomepageArticles((parsed.articles || []).length >= HOMEPAGE_ARTICLE_LIMIT);
  }, []);

  const invalidatePublicCache = useCallback(() => {
    clearPublicNewsCache();
    categoryFirstPageCacheRef.current.clear();
    feedFirstPageCacheRef.current.clear();
    reporterFirstPageCacheRef.current.clear();
  }, []);

  const fetchPublishedHomepageArticles = useCallback(async () => {
    try {
      const snap = await getDocs(
        query(
          collection(db, 'articles'),
          where('status', '==', 'published'),
          orderBy('publishedAt', 'desc'),
          limit(HOMEPAGE_ARTICLE_LIMIT)
        )
      );
      return snap;
    } catch (err) {
      // Safe fallback while composite index is still building after fresh deployment
      if (isMissingIndexError(err)) {
        return getDocs(
          query(
            collection(db, 'articles'),
            where('status', '==', 'published'),
            limit(HOMEPAGE_ARTICLE_LIMIT)
          )
        );
      }
      throw err;
    }
  }, []);

  const fetchPublicData = useCallback(
    async (forceRefresh = false) => {
      if (!forceRefresh) {
        const cached = readCachedBundle(false);
        if (cached) {
          applyCachedBundle(cached);
          setError(null);
          setLoading(false);
          return;
        }
      } else {
        invalidatePublicCache();
      }

      setLoading(true);
      setError(null);
      try {
        // Strictly query published / active records matching firestore.rules allow list invariants
        // Paginated homepage fetch (36 latest articles) cuts Spark Plan reads by >93% vs full archive load
        const [
          catSnap,
          subSnap,
          artSnap,
          repSnap,
          brkSnap,
          adSnap,
          secSnap,
          pageSnap,
          settingsSnap,
        ] = await Promise.all([
          getDocs(query(collection(db, 'categories'), where('isActive', '==', true), limit(40))),
          getDocs(query(collection(db, 'subcategories'), where('isActive', '==', true), limit(60))),
          fetchPublishedHomepageArticles(),
          getDocs(query(collection(db, 'reporters'), where('isActive', '==', true), limit(50))),
          getDocs(query(collection(db, 'breakingNews'), where('isActive', '==', true), limit(20))),
          getDocs(query(collection(db, 'advertisements'), where('isActive', '==', true), limit(20))),
          getDocs(query(collection(db, 'homepageSections'), where('isVisible', '==', true), limit(20))),
          getDocs(query(collection(db, 'pages'), where('isPublished', '==', true), limit(20))),
          getDoc(doc(db, 'settings', 'public')),
        ]);

        const cats = catSnap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

        const subs = subSnap.docs
          .map((d) => d.data() as Subcategory)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

        const nowMs = Date.now();
        const arts = artSnap.docs
          .map((d) => d.data() as Article)
          .sort(sortByTimestampDesc);

        archiveCursorRef.current =
          artSnap.docs.length > 0 ? artSnap.docs[artSnap.docs.length - 1] : null;
        setHasMoreHomepageArticles(artSnap.docs.length >= HOMEPAGE_ARTICLE_LIMIT);
        cacheFullArticlesInMemory(arts);

        const reps = repSnap.docs
          .map((d) => d.data() as Reporter)
          .sort((a, b) => a.name.localeCompare(b.name, 'hi'));

        const brks = brkSnap.docs
          .map((d) => d.data() as BreakingNewsItem)
          .filter((b) => !b.expiresAt || b.expiresAt.toMillis() > nowMs)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

        const ads = adSnap.docs.map((d) => d.data() as Advertisement);

        const secs = secSnap.docs
          .map((d) => d.data() as HomepageSection)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99));

        const pgs = pageSnap.docs.map((d) => d.data() as StaticPage);
        const mergedSettings = settingsSnap.exists()
          ? { ...DEFAULT_SITE_SETTINGS, ...(settingsSnap.data() as SiteSettings) }
          : DEFAULT_SITE_SETTINGS;

        setRawCategories(cats);
        setRawSubcategories(subs);
        setRawArticles(arts);
        setRawReporters(reps);
        setRawBreakingNews(brks);
        setAdvertisements(ads);
        setRawHomepageSections(secs);
        setStaticPages(pgs);
        setSettings(mergedSettings);

        if (arts.length > 0) {
          // Persist lean card-only bundle (HTML bodies stripped) for 15 min so localStorage never overflows
          try {
            const bundle: CachedPublicBundle = {
              savedAt: Date.now(),
              categories: cats,
              subcategories: subs,
              articles: arts.map(stripArticleBodyForCache),
              reporters: reps,
              breakingNews: brks,
              advertisements: ads,
              homepageSections: secs,
              staticPages: pgs,
              settings: mergedSettings,
            };
            localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(bundle));
          } catch {
            // Storage unavailable — continue smoothly from memory
          }

          if (auth.currentUser) {
            void auth.currentUser
              .getIdToken()
              .then((token) => syncArticlesToSitemap(arts, token))
              .catch(() => {});
          }
        } else if (isDevPreview) {
          // Load parsed historical Blogger archive as Development Staging Preview until Super Admin commits to Firestore
          try {
            const feedRes = await fetch(BLOGGER_FEED_ASSET_URL);
            if (feedRes.ok) {
              const xml = await feedRes.text();
              const plan = parseBloggerAtomFeed(xml);
              const previewArts = buildPreviewArticlesFromPlan(plan);
              const previewReps = buildPreviewReporters();
              const nowTs = Timestamp.fromDate(new Date());
              const previewBrk: BreakingNewsItem[] = previewArts.slice(0, 8).map((a, idx) => ({
                id: `staging_brk_${idx + 1}`,
                headline: a.title,
                articleId: a.id,
                articleSlug: a.slug,
                order: idx + 1,
                isActive: true,
                createdBy: 'blogger_staging_preview',
                createdAt: nowTs,
                updatedAt: nowTs,
              }));
              setStagingArticles(previewArts);
              setStagingReporters(previewReps);
              setStagingBreaking(previewBrk);
            }
          } catch {
            // Falls back cleanly to DEMO_ARTICLES if XML fetch fails
          }
        }
      } catch (err) {
        // Graceful Spark quota fallback: serve stale browser cache if available instead of error screen
        if (isQuotaExceededError(err)) {
          const stale = readCachedBundle(true);
          if (stale) {
            applyCachedBundle(stale);
            setError(null);
            return;
          }
          setError(
            'दैनिक डेटाबेस सीमा अस्थायी रूप से पूर्ण हो गई है। कृपया कुछ समय बाद पुनः प्रयास करें।'
          );
          return;
        }
        const msg = err instanceof Error ? err.message : 'Unable to fetch newsroom data.';
        setError(msg);
        console.error('Public newsroom fetch error:', err);
      } finally {
        setLoading(false);
      }
    },
    [
      applyCachedBundle,
      cacheFullArticlesInMemory,
      fetchPublishedHomepageArticles,
      invalidatePublicCache,
      isDevPreview,
    ]
  );

  const refreshPublicData = useCallback(async () => {
    await fetchPublicData(true);
  }, [fetchPublicData]);

  useEffect(() => {
    void fetchPublicData(false);
  }, [fetchPublicData]);

  // Data resolution priority:
  // 1. Real published Firestore articles ALWAYS win when present.
  // 2. If Firestore has 0 articles in dev preview mode -> show parsed 556-article Blogger Staging Preview (with explicit dev staging banner).
  // 3. In production with empty DB -> never fabricate demo articles.
  const isEmptyDatabase = !loading && !error && rawArticles.length === 0;
  const isStagingPreview = !loading && !error && rawArticles.length === 0 && isDevPreview && stagingArticles.length > 0;
  const isDemoMode = !loading && !error && rawArticles.length === 0 && isDevPreview && stagingArticles.length === 0;

  const categories = useMemo(
    () => (rawCategories.length > 0 ? rawCategories : FALLBACK_CATEGORIES.length > 0 ? FALLBACK_CATEGORIES : DEMO_CATEGORIES),
    [rawCategories]
  );

  const subcategories = useMemo(
    () =>
      rawSubcategories.length > 0
        ? rawSubcategories
        : isStagingPreview
        ? FALLBACK_SUBCATEGORIES
        : isDemoMode
        ? DEMO_SUBCATEGORIES
        : [],
    [rawSubcategories, isStagingPreview, isDemoMode]
  );

  const articles = useMemo(
    () =>
      rawArticles.length > 0
        ? rawArticles
        : isStagingPreview
        ? stagingArticles
        : isDemoMode
        ? DEMO_ARTICLES
        : [],
    [rawArticles, isStagingPreview, stagingArticles, isDemoMode]
  );

  const reporters = useMemo(
    () =>
      rawReporters.length > 0
        ? rawReporters
        : isStagingPreview
        ? stagingReporters
        : isDemoMode
        ? DEMO_REPORTERS
        : [],
    [rawReporters, isStagingPreview, stagingReporters, isDemoMode]
  );

  const breakingNews = useMemo(
    () =>
      rawBreakingNews.length > 0
        ? rawBreakingNews
        : isStagingPreview
        ? stagingBreaking
        : isDemoMode
        ? DEMO_BREAKING_NEWS
        : [],
    [rawBreakingNews, isStagingPreview, stagingBreaking, isDemoMode]
  );

  const homepageSections = useMemo(
    () => (rawHomepageSections.length > 0 ? rawHomepageSections : FALLBACK_SECTIONS.length > 0 ? FALLBACK_SECTIONS : DEMO_HOMEPAGE_SECTIONS),
    [rawHomepageSections]
  );

  // On-demand single-article full body loader (1 Firestore read max, cached in session memory)
  const fetchFullArticleBySlug = useCallback(
    async (slug: string): Promise<Article | null> => {
      if (!slug) return null;

      // 1. Check in-memory full-content cache first (0 reads)
      const memHit = fullArticleBySlugRef.current.get(slug);
      if (memHit && memHit.content && memHit.content.trim().length > 0) {
        return memHit;
      }

      // 2. Check staging/demo articles if not using live Firestore
      if (isStagingPreview || isDemoMode) {
        const local = articles.find((a) => a.slug === slug || a.id === slug);
        return local || null;
      }

      // 3. Direct single-slug Firestore query (1 read)
      try {
        const snap = await getDocs(
          query(
            collection(db, 'articles'),
            where('status', '==', 'published'),
            where('slug', '==', slug),
            limit(1)
          )
        );
        if (!snap.empty) {
          const fullArt = snap.docs[0].data() as Article;
          cacheFullArticlesInMemory([fullArt]);
          return fullArt;
        }
        // Fallback by doc ID if navigated via ID
        const directSnap = await getDoc(doc(db, 'articles', slug));
        if (directSnap.exists()) {
          const data = directSnap.data() as Article;
          if (data.status === 'published') {
            cacheFullArticlesInMemory([data]);
            return data;
          }
        }
      } catch {
        // Non-fatal fallback
      }

      return articles.find((a) => a.slug === slug || a.id === slug) || null;
    },
    [articles, cacheFullArticlesInMemory, isDemoMode, isStagingPreview]
  );

  // Cursor-paginated Category query (12 docs/page, cached in session memory)
  const fetchCategoryArticlesPage = useCallback(
    async (
      categoryId: string,
      cursor?: QueryDocumentSnapshot<DocumentData> | null,
      pageSize = 12
    ): Promise<ArticlePageResult> => {
      if (isStagingPreview || isDemoMode) {
        const filtered = articles.filter(
          (a) => a.primaryCategoryId === categoryId || a.categoryIds.includes(categoryId)
        );
        return { articles: filtered, lastDoc: null, hasMore: false };
      }

      if (!cursor) {
        const cached = categoryFirstPageCacheRef.current.get(categoryId);
        if (cached) return cached;
      }

      try {
        const constraints = [
          where('status', '==', 'published'),
          where('categoryIds', 'array-contains', categoryId),
          orderBy('publishedAt', 'desc'),
          ...(cursor ? [startAfter(cursor)] : []),
          limit(pageSize),
        ];
        const snap = await getDocs(query(collection(db, 'articles'), ...constraints));
        const list = snap.docs.map((d) => d.data() as Article);
        cacheFullArticlesInMemory(list);
        const result: ArticlePageResult = {
          articles: list,
          lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: snap.docs.length >= pageSize,
        };
        if (!cursor) {
          categoryFirstPageCacheRef.current.set(categoryId, result);
        }
        return result;
      } catch (err) {
        if (isMissingIndexError(err) || isQuotaExceededError(err)) {
          const fallback = articles.filter(
            (a) => a.primaryCategoryId === categoryId || a.categoryIds.includes(categoryId)
          );
          return { articles: fallback, lastDoc: null, hasMore: false };
        }
        throw err;
      }
    },
    [articles, cacheFullArticlesInMemory, isDemoMode, isStagingPreview]
  );

  // Cursor-paginated Feed query (latest / trending / most-read — 12 docs/page)
  const fetchFeedArticlesPage = useCallback(
    async (
      mode: 'latest' | 'trending' | 'most-read',
      cursor?: QueryDocumentSnapshot<DocumentData> | null,
      pageSize = 12
    ): Promise<ArticlePageResult> => {
      if (isStagingPreview || isDemoMode) {
        const list =
          mode === 'latest'
            ? articles
            : mode === 'trending'
            ? [
                ...articles.filter((a) => a.isTrending),
                ...articles.filter((a) => !a.isTrending).sort((a, b) => (b.views || 0) - (a.views || 0)),
              ]
            : [...articles].sort((a, b) => (b.views || 0) - (a.views || 0));
        return { articles: list, lastDoc: null, hasMore: false };
      }

      if (!cursor) {
        const cached = feedFirstPageCacheRef.current.get(mode);
        if (cached) return cached;
      }

      try {
        const constraints =
          mode === 'trending'
            ? [
                where('status', '==', 'published'),
                where('isTrending', '==', true),
                orderBy('publishedAt', 'desc'),
                ...(cursor ? [startAfter(cursor)] : []),
                limit(pageSize),
              ]
            : mode === 'most-read'
            ? [
                where('status', '==', 'published'),
                orderBy('views', 'desc'),
                ...(cursor ? [startAfter(cursor)] : []),
                limit(pageSize),
              ]
            : [
                where('status', '==', 'published'),
                orderBy('publishedAt', 'desc'),
                ...(cursor ? [startAfter(cursor)] : []),
                limit(pageSize),
              ];

        const snap = await getDocs(query(collection(db, 'articles'), ...constraints));
        const list = snap.docs.map((d) => d.data() as Article);
        cacheFullArticlesInMemory(list);
        const result: ArticlePageResult = {
          articles: list,
          lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: snap.docs.length >= pageSize,
        };
        if (!cursor) {
          feedFirstPageCacheRef.current.set(mode, result);
        }
        return result;
      } catch (err) {
        if (isMissingIndexError(err) || isQuotaExceededError(err)) {
          const list =
            mode === 'most-read'
              ? [...articles].sort((a, b) => (b.views || 0) - (a.views || 0))
              : mode === 'trending'
              ? [
                  ...articles.filter((a) => a.isTrending),
                  ...articles.filter((a) => !a.isTrending),
                ]
              : articles;
          return { articles: list, lastDoc: null, hasMore: false };
        }
        throw err;
      }
    },
    [articles, cacheFullArticlesInMemory, isDemoMode, isStagingPreview]
  );

  // Cursor-paginated Reporter profile query (12 docs/page)
  const fetchReporterArticlesPage = useCallback(
    async (
      reporterId: string,
      cursor?: QueryDocumentSnapshot<DocumentData> | null,
      pageSize = 12
    ): Promise<ArticlePageResult> => {
      if (isStagingPreview || isDemoMode) {
        const list = articles.filter((a) => a.reporterId === reporterId);
        return { articles: list, lastDoc: null, hasMore: false };
      }

      if (!cursor) {
        const cached = reporterFirstPageCacheRef.current.get(reporterId);
        if (cached) return cached;
      }

      try {
        const constraints = [
          where('status', '==', 'published'),
          where('reporterId', '==', reporterId),
          orderBy('publishedAt', 'desc'),
          ...(cursor ? [startAfter(cursor)] : []),
          limit(pageSize),
        ];
        const snap = await getDocs(query(collection(db, 'articles'), ...constraints));
        const list = snap.docs.map((d) => d.data() as Article);
        cacheFullArticlesInMemory(list);
        const result: ArticlePageResult = {
          articles: list,
          lastDoc: snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null,
          hasMore: snap.docs.length >= pageSize,
        };
        if (!cursor) {
          reporterFirstPageCacheRef.current.set(reporterId, result);
        }
        return result;
      } catch (err) {
        if (isMissingIndexError(err) || isQuotaExceededError(err)) {
          return {
            articles: articles.filter((a) => a.reporterId === reporterId),
            lastDoc: null,
            hasMore: false,
          };
        }
        throw err;
      }
    },
    [articles, cacheFullArticlesInMemory, isDemoMode, isStagingPreview]
  );

  // Progressive on-demand archive loader for Search page (avoids loading all 556 articles on homepage)
  const loadMoreArchiveArticles = useCallback(
    async (pageSize = 48): Promise<{ loaded: number; hasMore: boolean }> => {
      if (isStagingPreview || isDemoMode || !hasMoreHomepageArticles) {
        return { loaded: 0, hasMore: false };
      }
      try {
        // If session started from localStorage cache, establish cursor from the last cached doc first
        let cursor = archiveCursorRef.current;
        if (!cursor && rawArticles.length > 0) {
          const lastCached = rawArticles[rawArticles.length - 1];
          const cursorSnap = await getDoc(doc(db, 'articles', lastCached.id));
          if (cursorSnap.exists()) {
            cursor = cursorSnap as unknown as QueryDocumentSnapshot<DocumentData>;
          }
        }

        const constraints = [
          where('status', '==', 'published'),
          orderBy('publishedAt', 'desc'),
          ...(cursor ? [startAfter(cursor)] : []),
          limit(pageSize),
        ];
        const snap = await getDocs(query(collection(db, 'articles'), ...constraints));
        const incoming = snap.docs.map((d) => d.data() as Article);
        cacheFullArticlesInMemory(incoming);
        if (snap.docs.length > 0) {
          archiveCursorRef.current = snap.docs[snap.docs.length - 1];
        }
        const more = snap.docs.length >= pageSize;
        setHasMoreHomepageArticles(more);

        if (incoming.length > 0) {
          setRawArticles((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            const merged = [...prev];
            for (const item of incoming) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                merged.push(item);
              }
            }
            return merged.sort(sortByTimestampDesc);
          });
        }
        return { loaded: incoming.length, hasMore: more };
      } catch {
        setHasMoreHomepageArticles(false);
        return { loaded: 0, hasMore: false };
      }
    },
    [cacheFullArticlesInMemory, hasMoreHomepageArticles, isDemoMode, isStagingPreview, rawArticles]
  );

  // Cost-efficient view tracking: deduplicated once per session via sessionStorage
  const trackArticleView = useCallback(
    async (article: Article) => {
      if (isDemoMode || isStagingPreview || article.id.startsWith('demo_') || article.authorId === 'blogger_staging_preview') {
        return;
      }

      const key = `bs_viewed_${article.id}`;
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, '1');

      if (!auth.currentUser || !auth.currentUser.emailVerified) return;

      try {
        await updateDoc(doc(db, 'articles', article.id), {
          views: (article.views || 0) + 1,
        });
        setRawArticles((prev) =>
          prev.map((a) => (a.id === article.id ? { ...a, views: (a.views || 0) + 1 } : a))
        );
      } catch {
        // Silently ignore concurrent view race errors
      }
    },
    [isDemoMode, isStagingPreview]
  );

  const trackAdClick = useCallback(async (ad: Advertisement) => {
    if (!auth.currentUser || !auth.currentUser.emailVerified) return;
    try {
      await updateDoc(doc(db, 'advertisements', ad.id), {
        clicks: (ad.clicks || 0) + 1,
      });
    } catch {
      // Non-blocking telemetry
    }
  }, []);

  const categoryByIdMap = useMemo(() => {
    const m = new Map<string, Category>();
    categories.forEach((c) => m.set(c.id, c));
    return m;
  }, [categories]);

  const categoryBySlugMap = useMemo(() => {
    const m = new Map<string, Category>();
    categories.forEach((c) => m.set(c.slug, c));
    return m;
  }, [categories]);

  const reporterByIdMap = useMemo(() => {
    const m = new Map<string, Reporter>();
    reporters.forEach((r) => m.set(r.id, r));
    return m;
  }, [reporters]);

  const getCategoryById = useCallback((id: string) => categoryByIdMap.get(id), [categoryByIdMap]);
  const getCategoryBySlug = useCallback((slug: string) => categoryBySlugMap.get(slug), [categoryBySlugMap]);
  const getReporterById = useCallback((id: string) => reporterByIdMap.get(id), [reporterByIdMap]);

  return (
    <NewsDataContext.Provider
      value={{
        categories,
        subcategories,
        articles,
        reporters,
        breakingNews,
        advertisements,
        homepageSections,
        staticPages,
        settings,
        loading,
        error,
        isEmptyDatabase,
        isDemoMode,
        isStagingPreview,
        firestoreArticleCount: rawArticles.length,
        hasMoreHomepageArticles,
        refreshPublicData,
        invalidatePublicCache,
        fetchFullArticleBySlug,
        fetchCategoryArticlesPage,
        fetchFeedArticlesPage,
        fetchReporterArticlesPage,
        loadMoreArchiveArticles,
        trackArticleView,
        trackAdClick,
        getCategoryById,
        getCategoryBySlug,
        getReporterById,
      }}
    >
      {children}
    </NewsDataContext.Provider>
  );
};

export function useNewsData(): NewsDataContextValue {
  const ctx = useContext(NewsDataContext);
  if (!ctx) {
    throw new Error('useNewsData must be used inside NewsDataProvider');
  }
  return ctx;
}
