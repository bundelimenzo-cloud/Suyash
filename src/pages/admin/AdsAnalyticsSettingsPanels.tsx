import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, ExternalLink, RefreshCw, Save, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { DEFAULT_STATIC_PAGES, initializeBharatStateNewsroom } from '../../lib/defaultSeedData';
import { db } from '../../lib/firebase';
import { syncArticlesToSitemap } from '../../lib/seo';
import { clampString, formatHindiDate, generateSafeId } from '../../lib/utils';
import type { AdPosition, Advertisement, SiteSettings } from '../../types/news';
import { useAdminData } from './AdminDataContext';

const AD_POSITIONS: { value: AdPosition; label: string }[] = [
  { value: 'homepage_top', label: 'Homepage Top Banner' },
  { value: 'homepage_middle', label: 'Homepage Middle Section' },
  { value: 'sidebar', label: 'Sidebar' },
  { value: 'article_top', label: 'Article Top' },
  { value: 'article_middle', label: 'Article Middle' },
  { value: 'article_bottom', label: 'Article Bottom' },
  { value: 'footer', label: 'Footer' },
];

export const AdvertisementsPanel: React.FC = () => {
  const { firebaseUser, logActivity } = useAuth();
  const { advertisements, refreshAdminData } = useAdminData();

  const [advertiserName, setAdvertiserName] = useState('');
  const [title, setTitle] = useState('');
  const [position, setPosition] = useState<AdPosition>('homepage_top');
  const [imageUrl, setImageUrl] = useState('');
  const [destinationUrl, setDestinationUrl] = useState('');
  const [adSenseSlot, setAdSenseSlot] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !advertiserName.trim() || !title.trim()) return;
    setMsg(null);
    const id = generateSafeId('ad');
    await setDoc(doc(db, 'advertisements', id), {
      id,
      advertiserName: clampString(advertiserName, 140),
      title: clampString(title, 180),
      position,
      imageUrl: clampString(imageUrl, 600),
      destinationUrl: clampString(destinationUrl, 600),
      adSenseSlot: clampString(adSenseSlot, 200),
      startDate,
      endDate,
      isActive: true,
      clicks: 0,
      createdBy: firebaseUser.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await logActivity('CREATE_AD', 'advertisements', id, `Created ad placement for ${advertiserName}`);
    setAdvertiserName('');
    setTitle('');
    setImageUrl('');
    setDestinationUrl('');
    setAdSenseSlot('');
    setMsg('Advertisement saved.');
    await refreshAdminData();
  };

  const toggleAd = async (ad: Advertisement) => {
    await updateDoc(doc(db, 'advertisements', ad.id), {
      isActive: !ad.isActive,
      updatedAt: serverTimestamp(),
    });
    await refreshAdminData();
  };

  const deleteAd = async (ad: Advertisement) => {
    if (!window.confirm(`Delete advertisement "${ad.title}"?`)) return;
    await deleteDoc(doc(db, 'advertisements', ad.id));
    await refreshAdminData();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={(e) => void handleCreate(e)} className="lg:col-span-5 bg-white border border-stone-200 p-5 space-y-3.5 h-fit">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          Add Advertisement Placement
        </h2>
        {msg && <p className="text-xs bg-stone-900 text-white p-2">{msg}</p>}
        <input
          type="text"
          required
          value={advertiserName}
          onChange={(e) => setAdvertiserName(e.target.value)}
          placeholder="Advertiser Name *"
          className="w-full h-9 px-3 text-xs border border-stone-300"
        />
        <input
          type="text"
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Campaign Title *"
          className="w-full h-9 px-3 text-xs border border-stone-300"
        />
        <select
          value={position}
          onChange={(e) => setPosition(e.target.value as AdPosition)}
          className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
        >
          {AD_POSITIONS.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <input
          type="text"
          value={imageUrl}
          onChange={(e) => setImageUrl(e.target.value)}
          placeholder="Creative Banner URL (/uploads/... or https://...)"
          className="w-full h-9 px-3 text-xs border border-stone-300"
        />
        <input
          type="url"
          value={destinationUrl}
          onChange={(e) => setDestinationUrl(e.target.value)}
          placeholder="Destination URL (https://...)"
          className="w-full h-9 px-3 text-xs border border-stone-300"
        />
        <input
          type="text"
          value={adSenseSlot}
          onChange={(e) => setAdSenseSlot(e.target.value)}
          placeholder="Optional Google AdSense Slot ID"
          className="w-full h-9 px-3 text-xs font-mono border border-stone-300"
        />
        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-[11px] text-stone-500 mb-1">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full h-8 px-2 text-xs border border-stone-300"
            />
          </div>
          <div>
            <label className="block text-[11px] text-stone-500 mb-1">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full h-8 px-2 text-xs border border-stone-300"
            />
          </div>
        </div>
        <button
          type="submit"
          className="w-full h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] cursor-pointer"
        >
          Save Advertisement
        </button>
      </form>

      <div className="lg:col-span-7 bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Campaign</th>
              <th className="py-3 px-4 font-semibold">Position</th>
              <th className="py-3 px-4 font-semibold text-right">Clicks</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {advertisements.map((ad) => (
              <tr key={ad.id}>
                <td className="py-3 px-4">
                  <p className="font-bold text-[#141211]">{ad.title}</p>
                  <p className="text-[11px] text-stone-500">{ad.advertiserName}</p>
                </td>
                <td className="py-3 px-4 font-mono text-[11px]">{ad.position}</td>
                <td className="py-3 px-4 text-right font-mono tabular-nums">{ad.clicks}</td>
                <td className="py-3 px-4">
                  <button
                    type="button"
                    onClick={() => void toggleAd(ad)}
                    className={`px-2.5 py-1 text-[11px] font-semibold border cursor-pointer ${
                      ad.isActive
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-stone-50 border-stone-300 text-stone-500'
                    }`}
                  >
                    {ad.isActive ? 'Active' : 'Paused'}
                  </button>
                </td>
                <td className="py-3 px-4 text-right">
                  <button
                    type="button"
                    onClick={() => void deleteAd(ad)}
                    className="p-1.5 border border-stone-200 text-red-700 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
            {advertisements.length === 0 && (
              <tr>
                <td colSpan={5} className="py-8 text-center text-stone-500">
                  No advertisements configured yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const AnalyticsPanel: React.FC = () => {
  const { articles, categories, reporters } = useAdminData();

  const totalViews = articles.reduce((sum, a) => sum + (a.views || 0), 0);
  const now = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  const publishedLastDay = articles.filter(
    (a) => a.status === 'published' && now - (a.publishedAt?.toMillis?.() || 0) <= dayMs
  );
  const publishedLastWeek = articles.filter(
    (a) => a.status === 'published' && now - (a.publishedAt?.toMillis?.() || 0) <= 7 * dayMs
  );
  const publishedLastMonth = articles.filter(
    (a) => a.status === 'published' && now - (a.publishedAt?.toMillis?.() || 0) <= 30 * dayMs
  );

  const categoryPerformance = useMemo(() => {
    return categories
      .map((c) => {
        const catArticles = articles.filter(
          (a) => a.primaryCategoryId === c.id || a.categoryIds.includes(c.id)
        );
        return {
          name: c.nameHi,
          articles: catArticles.length,
          views: catArticles.reduce((s, a) => s + (a.views || 0), 0),
        };
      })
      .filter((x) => x.articles > 0)
      .sort((a, b) => b.articles - a.articles)
      .slice(0, 10);
  }, [articles, categories]);

  const reporterPerformance = useMemo(() => {
    return reporters.map((r) => {
      const repArts = articles.filter((a) => a.reporterId === r.id);
      return {
        name: r.name,
        published: repArts.filter((a) => a.status === 'published').length,
        drafts: repArts.filter((a) => a.status === 'draft').length,
        views: repArts.reduce((s, a) => s + (a.views || 0), 0),
      };
    });
  }, [articles, reporters]);

  return (
    <div className="space-y-6">
      {/* Live Computed Metrics (Zero Fabricated Numbers) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 p-4">
          <p className="text-xs text-stone-500">Total Recorded Views</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">
            {totalViews.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white border border-stone-200 p-4">
          <p className="text-xs text-stone-500">Published (Last 24h)</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#C41219]">
            {publishedLastDay.length}
          </p>
        </div>
        <div className="bg-white border border-stone-200 p-4">
          <p className="text-xs text-stone-500">Published (Last 7d)</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#6B0F1A]">
            {publishedLastWeek.length}
          </p>
        </div>
        <div className="bg-white border border-stone-200 p-4">
          <p className="text-xs text-stone-500">Published (Last 30d)</p>
          <p className="text-2xl font-bold font-mono tabular-nums mt-1">
            {publishedLastMonth.length}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-stone-200 p-5">
          <h2 className="text-sm font-bold text-[#141211] mb-4">
            Category-wise Published Volume & Views
          </h2>
          {categoryPerformance.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={categoryPerformance}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E7E5E4" />
                  <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Bar dataKey="articles" name="Articles" fill="#C41219" />
                  <Bar dataKey="views" name="Views" fill="#6B0F1A" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-stone-500 py-12 text-center">
              Publish articles across categories to populate live charts.
            </p>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-stone-200 p-5">
          <h2 className="text-sm font-bold text-[#141211] mb-4">Reporter Output</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-stone-200 text-stone-500">
                <tr>
                  <th className="py-2 font-semibold">Reporter</th>
                  <th className="py-2 text-right font-semibold">Pub</th>
                  <th className="py-2 text-right font-semibold">Draft</th>
                  <th className="py-2 text-right font-semibold">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {reporterPerformance.map((r) => (
                  <tr key={r.name}>
                    <td className="py-2.5 font-medium text-[#141211]">{r.name}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{r.published}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{r.drafts}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{r.views}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

export const SEOSettingsPanel: React.FC = () => {
  const { settings, articles, refreshAdminData } = useAdminData();
  const [seoTitle, setSeoTitle] = useState(settings.defaultSeoTitle || '');
  const [seoDesc, setSeoDesc] = useState(settings.defaultSeoDescription || '');
  const [msg, setMsg] = useState<string | null>(null);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await setDoc(
      doc(db, 'settings', 'public'),
      {
        ...settings,
        defaultSeoTitle: clampString(seoTitle, 160),
        defaultSeoDescription: clampString(seoDesc, 320),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await syncArticlesToSitemap(articles);
    setMsg('SEO defaults saved & XML/News Sitemaps synchronized.');
    await refreshAdminData();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={(e) => void handleSave(e)} className="lg:col-span-7 bg-white border border-stone-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          Global SEO & OpenGraph Defaults
        </h2>
        {msg && <p className="text-xs bg-stone-900 text-white p-2.5">{msg}</p>}
        <div>
          <label className="block text-xs font-semibold mb-1">Default Site SEO Title</label>
          <input
            type="text"
            value={seoTitle}
            onChange={(e) => setSeoTitle(e.target.value)}
            maxLength={160}
            className="w-full h-9 px-3 text-xs border border-stone-300"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Default Meta Description</label>
          <textarea
            rows={3}
            value={seoDesc}
            onChange={(e) => setSeoDesc(e.target.value)}
            maxLength={320}
            className="w-full p-3 text-xs border border-stone-300"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span>Save SEO Settings & Sync Sitemaps</span>
        </button>
      </form>

      <div className="lg:col-span-5 bg-white border border-stone-200 p-5 space-y-3 text-xs">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          Technical SEO & Google News Architecture
        </h2>
        <p className="text-stone-600 leading-relaxed">
          Your portal outputs dynamic <code>NewsArticle</code>, <code>BreadcrumbList</code>, <code>Person</code> (Author), and <code>NewsMediaOrganization</code> JSON-LD schemas along with live sitemaps. Note: technical readiness supports crawlability and does not guarantee automated Google News approval.
        </p>
        <div className="space-y-2 pt-2">
          <a
            href="/sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-2.5 border border-stone-200 hover:border-[#C41219]"
          >
            <span className="font-mono">/sitemap.xml</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#C41219]" />
          </a>
          <a
            href="/news-sitemap.xml"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-2.5 border border-stone-200 hover:border-[#C41219]"
          >
            <span className="font-mono">/news-sitemap.xml</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#C41219]" />
          </a>
          <a
            href="/robots.txt"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between p-2.5 border border-stone-200 hover:border-[#C41219]"
          >
            <span className="font-mono">/robots.txt</span>
            <ExternalLink className="w-3.5 h-3.5 text-[#C41219]" />
          </a>
        </div>
      </div>
    </div>
  );
};

export const WebsiteSettingsPanel: React.FC = () => {
  const { firebaseUser, logActivity } = useAuth();
  const { settings, staticPages, refreshAdminData } = useAdminData();

  const [form, setForm] = useState<SiteSettings>(settings);
  const [selectedPageSlug, setSelectedPageSlug] = useState(DEFAULT_STATIC_PAGES[0].slug);

  const currentPageData =
    staticPages.find((p) => p.slug === selectedPageSlug) ||
    DEFAULT_STATIC_PAGES.find((p) => p.slug === selectedPageSlug)!;

  const [pageTitleHi, setPageTitleHi] = useState(currentPageData.titleHi);
  const [pageContent, setPageContent] = useState(currentPageData.content);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSelectPage = (slug: string) => {
    setSelectedPageSlug(slug);
    const found =
      staticPages.find((p) => p.slug === slug) ||
      DEFAULT_STATIC_PAGES.find((p) => p.slug === slug)!;
    setPageTitleHi(found.titleHi);
    setPageContent(found.content);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    await setDoc(doc(db, 'settings', 'public'), {
      siteName: clampString(form.siteName || 'BHARAT STATE', 100),
      taglineHi: clampString(form.taglineHi, 200),
      taglineEn: clampString(form.taglineEn, 200),
      websiteUrl: clampString(form.websiteUrl || 'https://www.bharatstate.com', 240),
      facebookUrl: clampString(form.facebookUrl, 240),
      twitterUrl: clampString(form.twitterUrl, 240),
      youtubeUrl: clampString(form.youtubeUrl, 240),
      instagramUrl: clampString(form.instagramUrl, 240),
      whatsappChannelUrl: clampString(form.whatsappChannelUrl, 240),
      epaperUrl: clampString(form.epaperUrl, 300),
      epaperNotice: clampString(form.epaperNotice, 400),
      contactEmail: clampString(form.contactEmail, 200),
      editorialDeskInfo: clampString(form.editorialDeskInfo, 400),
      grievanceOfficerInfo: clampString(form.grievanceOfficerInfo, 400),
      ownershipDetails: clampString(form.ownershipDetails, 600),
      defaultSeoTitle: clampString(form.defaultSeoTitle, 160),
      defaultSeoDescription: clampString(form.defaultSeoDescription, 320),
      adSensePublisherId: clampString(form.adSensePublisherId, 100),
      maintenanceMode: Boolean(form.maintenanceMode),
      updatedAt: serverTimestamp(),
    });
    await logActivity('UPDATE_SETTINGS', 'settings', 'public', 'Updated Bharat State website settings');
    setMsg('Website settings updated.');
    await refreshAdminData();
  };

  const handleSavePage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setMsg(null);
    const base = DEFAULT_STATIC_PAGES.find((p) => p.slug === selectedPageSlug);
    await setDoc(doc(db, 'pages', selectedPageSlug), {
      slug: selectedPageSlug,
      titleHi: clampString(pageTitleHi, 160),
      titleEn: base?.titleEn || selectedPageSlug,
      content: clampString(pageContent, 60000),
      seoTitle: `${clampString(pageTitleHi, 120)} — BHARAT STATE`,
      seoDescription: `${base?.titleEn || selectedPageSlug} — BHARAT STATE`,
      isPublished: true,
      updatedBy: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });
    await logActivity('UPDATE_STATIC_PAGE', 'pages', selectedPageSlug, `Updated institutional page ${selectedPageSlug}`);
    setMsg(`Page "${selectedPageSlug}" updated.`);
    await refreshAdminData();
  };

  return (
    <div className="space-y-6">
      {msg && <div className="p-3 bg-stone-900 text-white text-xs">{msg}</div>}

      <form onSubmit={(e) => void handleSaveSettings(e)} className="bg-white border border-stone-200 p-5 space-y-4">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          Brand, Social, E-Paper & Institutional Details
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-semibold mb-1">Site Name</label>
            <input
              type="text"
              value={form.siteName}
              onChange={(e) => setForm({ ...form, siteName: e.target.value })}
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Official Website URL</label>
            <input
              type="url"
              value={form.websiteUrl}
              onChange={(e) => setForm({ ...form, websiteUrl: e.target.value })}
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Hindi Tagline</label>
            <input
              type="text"
              value={form.taglineHi || ''}
              onChange={(e) => setForm({ ...form, taglineHi: e.target.value })}
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Official Facebook URL</label>
            <input
              type="url"
              value={form.facebookUrl || ''}
              onChange={(e) => setForm({ ...form, facebookUrl: e.target.value })}
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">YouTube Channel URL</label>
            <input
              type="url"
              value={form.youtubeUrl || ''}
              onChange={(e) => setForm({ ...form, youtubeUrl: e.target.value })}
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">E-Paper Edition URL</label>
            <input
              type="url"
              value={form.epaperUrl || ''}
              onChange={(e) => setForm({ ...form, epaperUrl: e.target.value })}
              placeholder="https://epaper.bharatstate.com"
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Contact Email (Configurable)</label>
            <input
              type="email"
              value={form.contactEmail || ''}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              placeholder="desk@bharatstate.com"
              className="w-full h-9 px-3 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Google AdSense Publisher ID</label>
            <input
              type="text"
              value={form.adSensePublisherId || ''}
              onChange={(e) => setForm({ ...form, adSensePublisherId: e.target.value })}
              placeholder="ca-pub-xxxxxxxxxxxxxxxx"
              className="w-full h-9 px-3 font-mono border border-stone-300"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold mb-1">Editorial Desk Address / Info</label>
            <textarea
              rows={2}
              value={form.editorialDeskInfo || ''}
              onChange={(e) => setForm({ ...form, editorialDeskInfo: e.target.value })}
              className="w-full p-2.5 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Grievance Officer Info</label>
            <textarea
              rows={2}
              value={form.grievanceOfficerInfo || ''}
              onChange={(e) => setForm({ ...form, grievanceOfficerInfo: e.target.value })}
              className="w-full p-2.5 border border-stone-300"
            />
          </div>
          <div>
            <label className="block font-semibold mb-1">Ownership & Registration Info</label>
            <textarea
              rows={2}
              value={form.ownershipDetails || ''}
              onChange={(e) => setForm({ ...form, ownershipDetails: e.target.value })}
              className="w-full p-2.5 border border-stone-300"
            />
          </div>
        </div>

        <button
          type="submit"
          className="px-5 h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] cursor-pointer"
        >
          Save Website Settings
        </button>
      </form>

      {/* Institutional & Legal Pages CMS Editor */}
      <form onSubmit={(e) => void handleSavePage(e)} className="bg-white border border-stone-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-2 border-b border-stone-200">
          <h2 className="text-sm font-bold text-[#141211]">
            Edit Institutional & Legal Policy Pages
          </h2>
          <select
            value={selectedPageSlug}
            onChange={(e) => handleSelectPage(e.target.value)}
            className="h-9 px-3 text-xs font-semibold border border-stone-300 bg-white"
          >
            {DEFAULT_STATIC_PAGES.map((p) => (
              <option key={p.slug} value={p.slug}>
                {p.titleHi}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Page Heading</label>
          <input
            type="text"
            value={pageTitleHi}
            onChange={(e) => setPageTitleHi(e.target.value)}
            className="w-full h-9 px-3 text-xs border border-stone-300"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Page Content (HTML supported)</label>
          <textarea
            rows={8}
            value={pageContent}
            onChange={(e) => setPageContent(e.target.value)}
            className="w-full p-3 text-xs font-mono border border-stone-300"
          />
        </div>

        <button
          type="submit"
          className="px-5 h-9 bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer"
        >
          Save Policy Page
        </button>
      </form>
    </div>
  );
};

export const ActivityLogsPanel: React.FC = () => {
  const { activityLogs } = useAdminData();
  const [filter, setFilter] = useState('');

  const filtered = activityLogs.filter((l) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return (
      l.actorName.toLowerCase().includes(q) ||
      l.action.toLowerCase().includes(q) ||
      l.summary.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <div className="bg-white border border-stone-200 p-4 flex items-center justify-between gap-4">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          placeholder="Filter audit logs by actor, action, or summary..."
          className="max-w-md w-full h-9 px-3 text-xs border border-stone-300"
        />
        <span className="text-xs text-stone-500 tabular-nums">{filtered.length} entries</span>
      </div>

      <div className="bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Timestamp</th>
              <th className="py-3 px-4 font-semibold">Actor</th>
              <th className="py-3 px-4 font-semibold">Action</th>
              <th className="py-3 px-4 font-semibold">Target</th>
              <th className="py-3 px-4 font-semibold">Role Change</th>
              <th className="py-3 px-4 font-semibold">Summary</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {filtered.map((log) => (
              <tr key={log.id} className="hover:bg-stone-50">
                <td className="py-2.5 px-4 whitespace-nowrap text-stone-500">
                  {formatHindiDate(log.createdAt, true)}
                </td>
                <td className="py-2.5 px-4 whitespace-nowrap">
                  <p className="font-semibold text-[#141211]">
                    {log.actorName} <span className="text-stone-400 font-normal">({log.actorRole})</span>
                  </p>
                  <p className="font-mono text-[10px] text-stone-400">{log.actorId}</p>
                </td>
                <td className="py-2.5 px-4 font-mono text-[11px] text-[#6B0F1A] whitespace-nowrap">
                  {log.action}
                </td>
                <td className="py-2.5 px-4 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                  <p>{`${log.targetCollection}/${log.targetId}`}</p>
                  {log.targetUid && <p className="text-[10px] text-stone-400">UID: {log.targetUid}</p>}
                </td>
                <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap text-stone-700">
                  {log.previousRole || log.newRole
                    ? `${log.previousRole || '—'} → ${log.newRole || '—'}`
                    : '—'}
                </td>
                <td className="py-2.5 px-4 text-stone-700">{log.summary}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const BackupMaintenancePanel: React.FC = () => {
  const { firebaseUser, profile, logActivity } = useAuth();
  const {
    articles,
    categories,
    subcategories,
    reporters,
    breakingNews,
    advertisements,
    homepageSections,
    staticPages,
    settings,
    refreshAdminData,
  } = useAdminData();

  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleExportJson = () => {
    const payload = {
      exportedAt: new Date().toISOString(),
      platform: 'BHARAT STATE',
      counts: {
        articles: articles.length,
        categories: categories.length,
        subcategories: subcategories.length,
        reporters: reporters.length,
        pages: staticPages.length,
      },
      data: {
        settings,
        categories,
        subcategories,
        reporters,
        articles,
        breakingNews,
        advertisements,
        homepageSections,
        staticPages,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bharat-state-backup-${new Date().toISOString().split('T')[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    void logActivity('EXPORT_BACKUP', 'system', 'json_export', 'Exported complete newsroom JSON backup');
    setMsg('Full JSON backup downloaded.');
  };

  const handleToggleMaintenance = async () => {
    const nextVal = !settings.maintenanceMode;
    await setDoc(
      doc(db, 'settings', 'public'),
      { ...settings, maintenanceMode: nextVal, updatedAt: serverTimestamp() },
      { merge: true }
    );
    await logActivity(
      'TOGGLE_MAINTENANCE',
      'settings',
      'public',
      `Set maintenanceMode=${String(nextVal)}`
    );
    setMsg(`Maintenance Mode is now ${nextVal ? 'ENABLED' : 'DISABLED'}.`);
    await refreshAdminData();
  };

  const handleReinitializeDefaults = async () => {
    if (!firebaseUser) return;
    if (
      !window.confirm(
        'This will restore default categories, sample reporters, initial editorial articles, and policy pages (preserving any custom articles with other IDs). Continue?'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      await initializeBharatStateNewsroom(
        firebaseUser.uid,
        profile?.displayName || firebaseUser.displayName || 'Super Admin'
      );
      await refreshAdminData();
      setMsg('Default newsroom taxonomy and starter edition restored.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      {msg && <div className="p-3 bg-stone-900 text-white text-xs">{msg}</div>}

      <div className="bg-white border border-stone-200 p-6 space-y-3">
        <h2 className="text-sm font-bold text-[#141211]">Export Complete Newsroom Backup</h2>
        <p className="text-xs text-stone-600">
          Download a structured JSON snapshot of all published & draft articles, categories, reporters, breaking news, homepage layout, institutional pages, and site settings.
        </p>
        <button
          type="button"
          onClick={handleExportJson}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#141211] text-white text-xs font-semibold hover:bg-[#C41219] cursor-pointer"
        >
          <Download className="w-4 h-4" />
          <span>Download JSON Backup</span>
        </button>
      </div>

      <div className="bg-white border border-stone-200 p-6 space-y-3">
        <h2 className="text-sm font-bold text-[#141211]">Public Maintenance Mode</h2>
        <p className="text-xs text-stone-600">
          When enabled, public readers see a dignified Bharat State maintenance notice while logged-in newsroom staff retain full access to the CMS.
        </p>
        <button
          type="button"
          onClick={() => void handleToggleMaintenance()}
          className={`px-4 py-2.5 text-xs font-semibold border cursor-pointer ${
            settings.maintenanceMode
              ? 'bg-amber-600 text-white border-amber-700'
              : 'bg-white text-stone-800 border-stone-300 hover:border-[#C41219]'
          }`}
        >
          {settings.maintenanceMode ? 'Disable Maintenance Mode' : 'Enable Maintenance Mode'}
        </button>
      </div>

      <div className="bg-white border border-stone-200 p-6 space-y-3">
        <h2 className="text-sm font-bold text-[#141211]">Default Newsroom Structure</h2>
        <p className="text-xs text-stone-600">
          Initialize or restore the 16 default Hindi categories, UP & Bundelkhand subcategories, editorial reporters, and institutional policy pages without deleting custom articles.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleReinitializeDefaults()}
          className="inline-flex items-center gap-2 px-4 py-2.5 border border-stone-300 text-xs font-semibold text-stone-800 hover:border-[#C41219] hover:text-[#C41219] cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{busy ? 'Restoring...' : 'Initialize / Restore Default Newsroom'}</span>
        </button>
      </div>
    </div>
  );
};
