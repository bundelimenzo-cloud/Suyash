import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { Edit3, ExternalLink, Search, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { formatHindiDate } from '../../lib/utils';
import type { Article, ArticleStatus } from '../../types/news';
import { useAdminData } from './AdminDataContext';

interface Props {
  onEditArticle: (article: Article) => void;
  onCreateNew: () => void;
}

export const NewsManagementPanel: React.FC<Props> = ({ onEditArticle, onCreateNew }) => {
  const { firebaseUser, isAdmin, isEditor, isReporter, logActivity } = useAuth();
  const {
    articles,
    categories,
    hasMoreAdminArticles,
    loadingMoreArticles,
    loadMoreAdminArticles,
    refreshAdminData,
  } = useAdminData();

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | ArticleStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const catMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c) => m.set(c.id, c.nameHi));
    return m;
  }, [categories]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return articles.filter((a) => {
      if (isReporter && a.authorId !== firebaseUser?.uid) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && a.primaryCategoryId !== categoryFilter) return false;
      if (!q) return true;
      return (
        a.title.toLowerCase().includes(q) ||
        (a.reporterName || '').toLowerCase().includes(q) ||
        (a.district || '').toLowerCase().includes(q)
      );
    });
  }, [articles, categoryFilter, firebaseUser?.uid, isReporter, search, statusFilter]);

  const handleQuickStatus = async (art: Article, nextStatus: ArticleStatus) => {
    if (!isEditor) return;
    setBusyId(art.id);
    setFeedback(null);
    try {
      const payload: Record<string, unknown> = {
        status: nextStatus,
        updatedAt: serverTimestamp(),
      };
      if (nextStatus === 'published' && !art.publishedAt) {
        payload.publishedAt = serverTimestamp();
      }
      await updateDoc(doc(db, 'articles', art.id), payload);
      await logActivity('UPDATE_ARTICLE_STATUS', 'articles', art.id, `Changed "${art.title.slice(0, 60)}" to ${nextStatus}`);
      await refreshAdminData();
      setFeedback(`Status updated to "${nextStatus}".`);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Status update failed.');
      try {
        handleFirestoreError(err, OperationType.UPDATE, `articles/${art.id}`);
      } catch {
        // Logged
      }
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (art: Article) => {
    if (!window.confirm(`क्या आप वाकई "${art.title}" को स्थायी रूप से हटाना चाहते हैं?`)) return;
    setBusyId(art.id);
    setFeedback(null);
    try {
      await deleteDoc(doc(db, 'articles', art.id));
      await logActivity('DELETE_ARTICLE', 'articles', art.id, `Deleted article "${art.title.slice(0, 60)}"`);
      await refreshAdminData();
      setFeedback('Article deleted.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Delete failed.');
      try {
        handleFirestoreError(err, OperationType.DELETE, `articles/${art.id}`);
      } catch {
        // Logged
      }
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-stone-200 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-1 flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search headline, district, reporter..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-stone-300 focus:outline-none focus:border-[#C41219]"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | ArticleStatus)}
            className="h-9 px-3 text-xs border border-stone-300 bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="scheduled">Scheduled</option>
            <option value="archived">Archived</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="h-9 px-3 text-xs border border-stone-300 bg-white"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameHi}
              </option>
            ))}
          </select>
        </div>

        <button
          type="button"
          onClick={onCreateNew}
          className="h-9 px-4 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] whitespace-nowrap cursor-pointer"
        >
          + Add New Article
        </button>
      </div>

      {feedback && (
        <div className="p-3 bg-stone-900 text-white text-xs">{feedback}</div>
      )}

      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Headline</th>
              <th className="py-3 px-4 font-semibold">Category</th>
              <th className="py-3 px-4 font-semibold">Reporter</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Views</th>
              <th className="py-3 px-4 font-semibold">Updated</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {filtered.map((art) => {
              const canDelete =
                isAdmin ||
                (isEditor && art.status !== 'archived') ||
                (isReporter && art.authorId === firebaseUser?.uid && art.status === 'draft');
              const canEdit =
                isAdmin ||
                (isEditor && art.status !== 'archived') ||
                (isReporter && art.authorId === firebaseUser?.uid && art.status === 'draft');

              return (
                <tr key={art.id} className="hover:bg-stone-50">
                  <td className="py-3 px-4 max-w-md">
                    <p className="font-semibold text-[#141211] line-clamp-2">{art.title}</p>
                    <p className="text-[11px] text-stone-500 mt-0.5">
                      {art.isFeatured && 'Featured · '}
                      {art.isBreaking && 'Breaking · '}
                      {art.isTrending && 'Trending · '}
                      {art.district || 'General'}
                    </p>
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-stone-700">
                    {catMap.get(art.primaryCategoryId) || art.primaryCategoryId}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-stone-700">
                    {art.reporterName || '—'}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {isEditor && (art.status !== 'archived' || isAdmin) ? (
                      <select
                        disabled={busyId === art.id}
                        value={art.status}
                        onChange={(e) => void handleQuickStatus(art, e.target.value as ArticleStatus)}
                        className="h-7 px-2 text-[11px] font-semibold border border-stone-300 bg-white"
                      >
                        <option value="draft">Draft</option>
                        <option value="published">Published</option>
                        <option value="scheduled">Scheduled</option>
                        <option value="archived">Archived</option>
                      </select>
                    ) : (
                      <span className="font-semibold uppercase text-[11px] text-stone-700">
                        {art.status}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-stone-700">
                    {(art.views || 0).toLocaleString('en-IN')}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap text-stone-500">
                    {formatHindiDate(art.updatedAt || art.createdAt)}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1.5">
                      {art.status === 'published' && (
                        <a
                          href={`/news/${art.slug}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="View Live"
                          className="p-1.5 border border-stone-200 text-stone-600 hover:text-[#C41219]"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() => onEditArticle(art)}
                          title="Edit"
                          className="p-1.5 border border-stone-200 text-stone-700 hover:border-[#C41219] hover:text-[#C41219] cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canDelete && (
                        <button
                          type="button"
                          disabled={busyId === art.id}
                          onClick={() => void handleDelete(art)}
                          title="Delete"
                          className="p-1.5 border border-stone-200 text-red-700 hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={7} className="py-10 text-center text-stone-500">
                  No articles match your current filter.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {hasMoreAdminArticles && (
        <div className="flex items-center justify-between bg-white border border-stone-200 px-4 py-3 text-xs text-stone-600">
          <span className="tabular-nums">
            Showing <strong>{articles.length}</strong> recently updated articles (paginated for Spark Plan efficiency)
          </span>
          <button
            type="button"
            disabled={loadingMoreArticles}
            onClick={() => void loadMoreAdminArticles(25)}
            className="px-4 py-1.5 bg-[#650D18] text-white font-semibold hover:bg-[#B5121B] disabled:opacity-50 cursor-pointer"
          >
            {loadingMoreArticles ? 'Loading...' : 'Load Next 25 Articles'}
          </button>
        </div>
      )}
    </div>
  );
};
