import React, { Suspense, lazy, useEffect, useState } from 'react';
import { BrowserRouter, Link, Navigate, Route, Routes, useParams } from 'react-router-dom';
import { doc, getDoc } from 'firebase/firestore';
import { ErrorBoundary } from './components/ErrorBoundary';
import { PublicLayout } from './components/PublicLayout';
import { AuthProvider } from './context/AuthContext';
import { NewsDataProvider, useNewsData } from './context/NewsDataContext';
import { encodeRedirectDocId, normalizePermalinkPath } from './lib/bloggerMigration';
import { db } from './lib/firebase';
import { ArticlePage } from './pages/ArticlePage';
import { CategoryPage } from './pages/CategoryPage';
import { FeedListPage } from './pages/FeedListPage';
import { HomePage } from './pages/HomePage';
import { ReporterProfilePage } from './pages/ReporterProfilePage';
import { SearchPage } from './pages/SearchPage';
import { StaticInfoPage } from './pages/StaticInfoPage';
import type { UrlRedirect } from './types/news';

const AdminDashboardPage = lazy(() =>
  import('./pages/admin/AdminDashboardPage').then((m) => ({ default: m.AdminDashboardPage }))
);

const LegacyBloggerRedirectPage: React.FC = () => {
  const { year, month, legacyFile } = useParams<{
    year: string;
    month: string;
    legacyFile: string;
  }>();
  const { articles, loading: newsLoading } = useNewsData();
  const [resolvedSlug, setResolvedSlug] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);

  const legacyPath = normalizePermalinkPath(`/${year || ''}/${month || ''}/${legacyFile || ''}`);

  useEffect(() => {
    let active = true;
    async function resolve() {
      // 1. Check in-memory loaded articles first (instant)
      const localMatch = articles.find(
        (a) => a.originalPermalink && normalizePermalinkPath(a.originalPermalink) === legacyPath
      );
      if (localMatch) {
        if (active) {
          setResolvedSlug(localMatch.slug);
          setChecked(true);
        }
        return;
      }

      // 2. Check Firestore urlRedirects collection by deterministic ID
      try {
        const redirectId = encodeRedirectDocId(legacyPath);
        const snap = await getDoc(doc(db, 'urlRedirects', redirectId));
        if (snap.exists() && active) {
          const data = snap.data() as UrlRedirect;
          setResolvedSlug(data.targetSlug);
          setChecked(true);
          return;
        }
      } catch {
        // Ignore lookup error and fall through to 404
      }

      if (active && !newsLoading) {
        setChecked(true);
      }
    }
    void resolve();
    return () => {
      active = false;
    };
  }, [articles, legacyPath, newsLoading]);

  if (resolvedSlug) {
    return <Navigate to={`/news/${resolvedSlug}`} replace />;
  }

  if (!checked || newsLoading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center text-sm text-stone-600">
        पुराने समाचार लिंक से रीडायरेक्ट किया जा रहा है...
      </div>
    );
  }

  return <NotFoundPage />;
};

const NotFoundPage: React.FC = () => (
  <div className="max-w-3xl mx-auto px-4 sm:px-6 py-20 text-center">
    <div className="bg-white border border-stone-200 p-10">
      <p className="font-mono text-sm font-bold text-[#C41219] mb-2">404</p>
      <h1 className="font-editorial text-3xl font-bold text-[#141211] mb-3">
        यह पृष्ठ उपलब्ध नहीं है
      </h1>
      <p className="text-sm text-stone-600 mb-6">
        आप जिस समाचार या पृष्ठ की तलाश कर रहे हैं, वह उपलब्ध नहीं है या हटा दिया गया है।
      </p>
      <Link
        to="/"
        className="inline-block px-6 py-2.5 bg-[#C41219] text-white text-sm font-semibold hover:bg-[#9B0E14]"
      >
        मुख्य पृष्ठ पर जाएँ
      </Link>
    </div>
  </div>
);

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <AuthProvider>
          <NewsDataProvider>
            <Routes>
              {/* Protected Newsroom CMS Route (Code-Split) */}
              <Route
                path="/admin/*"
                element={
                  <Suspense
                    fallback={
                      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center text-sm text-stone-600">
                        Loading BHARAT STATE CMS...
                      </div>
                    }
                  >
                    <AdminDashboardPage />
                  </Suspense>
                }
              />

              {/* Public Editorial News Portal Routes */}
              <Route
                path="/"
                element={
                  <PublicLayout>
                    <HomePage />
                  </PublicLayout>
                }
              />
              <Route
                path="/category/:slug"
                element={
                  <PublicLayout>
                    <CategoryPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/news/:slug"
                element={
                  <PublicLayout>
                    <ArticlePage />
                  </PublicLayout>
                }
              />
              {/* Legacy Blogger Permalink Redirect Handler (e.g., /2026/11/blog-post_448.html) */}
              <Route
                path="/:year/:month/:legacyFile"
                element={
                  <PublicLayout>
                    <LegacyBloggerRedirectPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/reporter/:slug"
                element={
                  <PublicLayout>
                    <ReporterProfilePage />
                  </PublicLayout>
                }
              />
              <Route
                path="/search"
                element={
                  <PublicLayout>
                    <SearchPage />
                  </PublicLayout>
                }
              />
              <Route
                path="/latest"
                element={
                  <PublicLayout>
                    <FeedListPage mode="latest" />
                  </PublicLayout>
                }
              />
              <Route
                path="/trending"
                element={
                  <PublicLayout>
                    <FeedListPage mode="trending" />
                  </PublicLayout>
                }
              />
              <Route
                path="/most-read"
                element={
                  <PublicLayout>
                    <FeedListPage mode="most-read" />
                  </PublicLayout>
                }
              />
              <Route
                path="/page/:slug"
                element={
                  <PublicLayout>
                    <StaticInfoPage />
                  </PublicLayout>
                }
              />
              <Route
                path="*"
                element={
                  <PublicLayout>
                    <NotFoundPage />
                  </PublicLayout>
                }
              />
            </Routes>
          </NewsDataProvider>
        </AuthProvider>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
