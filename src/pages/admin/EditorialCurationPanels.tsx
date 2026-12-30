import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import { Flame, Star, Trash2, TrendingUp } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { clampString, generateSafeId } from '../../lib/utils';
import type { Article, BreakingNewsItem, HomepageSection } from '../../types/news';
import { useAdminData } from './AdminDataContext';

export const BreakingNewsPanel: React.FC = () => {
  const { firebaseUser, logActivity } = useAuth();
  const { breakingNews, articles, refreshAdminData } = useAdminData();

  const [headline, setHeadline] = useState('');
  const [linkedArticleId, setLinkedArticleId] = useState('');
  const [order, setOrder] = useState(breakingNews.length + 1);
  const [expiresAtStr, setExpiresAtStr] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const publishedArticles = articles.filter((a) => a.status === 'published');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || headline.trim().length < 3) return;
    setMsg(null);
    const id = generateSafeId('brk');
    const linked = publishedArticles.find((a) => a.id === linkedArticleId);

    try {
      await setDoc(doc(db, 'breakingNews', id), {
        id,
        headline: clampString(headline, 240),
        articleId: linked?.id || '',
        articleSlug: linked?.slug || '',
        order: Number(order) || 1,
        isActive: true,
        expiresAt: expiresAtStr ? Timestamp.fromDate(new Date(expiresAtStr)) : null,
        createdBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity('ADD_BREAKING', 'breakingNews', id, `Added breaking ticker: ${headline.slice(0, 60)}`);
      setHeadline('');
      setLinkedArticleId('');
      setExpiresAtStr('');
      setMsg('Breaking headline published to ticker.');
      await refreshAdminData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to save breaking news.');
    }
  };

  const toggleActive = async (item: BreakingNewsItem) => {
    await updateDoc(doc(db, 'breakingNews', item.id), {
      isActive: !item.isActive,
      updatedAt: serverTimestamp(),
    });
    await refreshAdminData();
  };

  const removeItem = async (item: BreakingNewsItem) => {
    await deleteDoc(doc(db, 'breakingNews', item.id));
    await refreshAdminData();
  };

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => void handleAdd(e)} className="bg-white border border-stone-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200 flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#C41219]" />
          <span>Add Breaking News Ticker Headline</span>
        </h2>
        {msg && <p className="text-xs bg-stone-900 text-white p-2.5">{msg}</p>}

        <div>
          <label className="block text-xs font-semibold mb-1">Breaking Headline *</label>
          <input
            type="text"
            required
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            maxLength={240}
            placeholder="ताज़ा ब्रेकिंग हेडलाइन लिखें..."
            className="w-full h-10 px-3 text-sm border border-stone-300"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Link to Published Article</label>
            <select
              value={linkedArticleId}
              onChange={(e) => setLinkedArticleId(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
            >
              <option value="">No link (headline only)</option>
              {publishedArticles.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.title.slice(0, 65)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Display Order</label>
            <input
              type="number"
              min={1}
              max={500}
              value={order}
              onChange={(e) => setOrder(Number(e.target.value))}
              className="w-full h-9 px-2.5 text-xs font-mono border border-stone-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Auto-Expiry (optional)</label>
            <input
              type="datetime-local"
              value={expiresAtStr}
              onChange={(e) => setExpiresAtStr(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
          </div>
        </div>

        <button
          type="submit"
          className="px-5 h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] cursor-pointer"
        >
          Add to Breaking Ticker
        </button>
      </form>

      <div className="bg-white border border-stone-200 divide-y divide-stone-100">
        {breakingNews.map((item) => (
          <div key={item.id} className="p-4 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#141211]">{item.headline}</p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Order #{item.order} {item.articleSlug ? `· Linked: /news/${item.articleSlug}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void toggleActive(item)}
                className={`px-3 py-1 text-xs font-semibold border cursor-pointer ${
                  item.isActive
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-stone-50 border-stone-300 text-stone-600'
                }`}
              >
                {item.isActive ? 'Live' : 'Paused'}
              </button>
              <button
                type="button"
                onClick={() => void removeItem(item)}
                className="p-1.5 border border-stone-200 text-red-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        ))}
        {breakingNews.length === 0 && (
          <p className="p-8 text-center text-xs text-stone-500">No breaking headlines configured.</p>
        )}
      </div>
    </div>
  );
};

export const FeaturedNewsPanel: React.FC = () => {
  const { articles, refreshAdminData } = useAdminData();
  const published = articles.filter((a) => a.status === 'published');

  const updateFeatured = async (art: Article, isFeatured: boolean, featuredOrder: number) => {
    await updateDoc(doc(db, 'articles', art.id), {
      isFeatured,
      featuredOrder,
      updatedAt: serverTimestamp(),
    });
    await refreshAdminData();
  };

  return (
    <div className="bg-white border border-stone-200">
      <div className="p-5 border-b border-stone-200">
        <h2 className="text-sm font-bold text-[#141211] flex items-center gap-2">
          <Star className="w-4 h-4 text-[#D99B00]" />
          <span>Featured Homepage Hero Curation (Priority 1 = Lead Story)</span>
        </h2>
        <p className="text-xs text-stone-500 mt-1">
          Only published articles appear here. Unpublished drafts can never appear on the homepage.
        </p>
      </div>

      <div className="divide-y divide-stone-100">
        {published.map((art) => (
          <div key={art.id} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#141211] line-clamp-1">{art.title}</p>
              <p className="text-[11px] text-stone-500">{art.reporterName || 'Desk'}</p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                <input
                  type="checkbox"
                  checked={art.isFeatured}
                  onChange={(e) =>
                    void updateFeatured(art, e.target.checked, art.featuredOrder || 1)
                  }
                />
                <span>Featured</span>
              </label>
              {art.isFeatured && (
                <input
                  type="number"
                  min={1}
                  max={20}
                  defaultValue={art.featuredOrder || 1}
                  onBlur={(e) =>
                    void updateFeatured(art, true, Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-16 h-8 px-2 text-xs font-mono border border-stone-300"
                  title="Priority Order"
                />
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export const TrendingNewsPanel: React.FC = () => {
  const { articles, refreshAdminData } = useAdminData();
  const published = [...articles]
    .filter((a) => a.status === 'published')
    .sort((a, b) => (b.views || 0) - (a.views || 0));

  const toggleTrending = async (art: Article) => {
    await updateDoc(doc(db, 'articles', art.id), {
      isTrending: !art.isTrending,
      updatedAt: serverTimestamp(),
    });
    await refreshAdminData();
  };

  return (
    <div className="bg-white border border-stone-200">
      <div className="p-5 border-b border-stone-200">
        <h2 className="text-sm font-bold text-[#141211] flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-[#C41219]" />
          <span>Trending News Selection & Live Views</span>
        </h2>
        <p className="text-xs text-stone-500 mt-1">
          Pin high-priority published stories to the Trending rail alongside most-viewed articles.
        </p>
      </div>
      <div className="divide-y divide-stone-100">
        {published.map((art) => (
          <div key={art.id} className="px-5 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#141211] line-clamp-1">{art.title}</p>
              <p className="text-[11px] font-mono tabular-nums text-stone-500">
                {(art.views || 0).toLocaleString('en-IN')} views
              </p>
            </div>
            <button
              type="button"
              onClick={() => void toggleTrending(art)}
              className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer shrink-0 ${
                art.isTrending
                  ? 'bg-[#C41219] text-white border-[#C41219]'
                  : 'bg-white text-stone-700 border-stone-300 hover:border-[#C41219]'
              }`}
            >
              {art.isTrending ? 'Trending Active' : 'Mark Trending'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
};

export const HomepageManagementPanel: React.FC = () => {
  const { homepageSections, refreshAdminData } = useAdminData();
  const [msg, setMsg] = useState<string | null>(null);

  const handleUpdateSection = async (
    sec: HomepageSection,
    updates: Partial<Pick<HomepageSection, 'titleHi' | 'titleEn' | 'order' | 'itemLimit' | 'isVisible'>>
  ) => {
    setMsg(null);
    await updateDoc(doc(db, 'homepageSections', sec.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
    setMsg(`Updated homepage section "${sec.titleHi}".`);
    await refreshAdminData();
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-stone-200 p-5">
        <h2 className="text-sm font-bold text-[#141211]">Homepage Layout & Section Controls</h2>
        <p className="text-xs text-stone-500 mt-1">
          Control visibility, display order, and item limits for every homepage editorial section dynamically.
        </p>
      </div>

      {msg && <div className="p-3 bg-stone-900 text-white text-xs">{msg}</div>}

      <div className="bg-white border border-stone-200 divide-y divide-stone-100">
        {homepageSections.map((sec) => (
          <div key={sec.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-bold text-[#141211]">
                {sec.titleHi}{' '}
                <span className="text-xs font-normal text-stone-500">({sec.titleEn})</span>
              </p>
              <p className="text-[11px] font-mono text-stone-400">
                Key: {sec.key} · Layout: {sec.layoutType}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <label className="text-xs text-stone-600 flex items-center gap-1.5">
                <span>Order</span>
                <input
                  type="number"
                  min={1}
                  max={50}
                  defaultValue={sec.order}
                  onBlur={(e) => void handleUpdateSection(sec, { order: Number(e.target.value) || 1 })}
                  className="w-14 h-8 px-2 font-mono text-xs border border-stone-300"
                />
              </label>
              <label className="text-xs text-stone-600 flex items-center gap-1.5">
                <span>Limit</span>
                <input
                  type="number"
                  min={1}
                  max={24}
                  defaultValue={sec.itemLimit}
                  onBlur={(e) =>
                    void handleUpdateSection(sec, { itemLimit: Number(e.target.value) || 4 })
                  }
                  className="w-14 h-8 px-2 font-mono text-xs border border-stone-300"
                />
              </label>
              <button
                type="button"
                onClick={() => void handleUpdateSection(sec, { isVisible: !sec.isVisible })}
                className={`px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                  sec.isVisible
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                    : 'bg-stone-100 border-stone-300 text-stone-600'
                }`}
              >
                {sec.isVisible ? 'Visible' : 'Hidden'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
