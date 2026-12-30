import React, { useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Database,
  Eye,
  FileEdit,
  FolderTree,
  Newspaper,
  UserCheck,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { initializeBharatStateNewsroom } from '../../lib/defaultSeedData';
import { formatHindiDate } from '../../lib/utils';
import type { Article } from '../../types/news';
import { useAdminData } from './AdminDataContext';
import type { AdminSectionId } from './AdminLayout';

interface Props {
  onNavigate: (section: AdminSectionId) => void;
  onEditArticle: (article: Article) => void;
}

export const AdminDashboardOverview: React.FC<Props> = ({ onNavigate, onEditArticle }) => {
  const { firebaseUser, profile, isAdmin } = useAuth();
  const {
    articles,
    categories,
    reporters,
    activityLogs,
    loading,
    refreshAdminData,
  } = useAdminData();

  const [seeding, setSeeding] = useState(false);
  const [seedMessage, setSeedMessage] = useState<string | null>(null);

  const publishedCount = articles.filter((a) => a.status === 'published').length;
  const draftCount = articles.filter((a) => a.status === 'draft').length;
  const scheduledCount = articles.filter((a) => a.status === 'scheduled').length;
  const totalViews = articles.reduce((sum, a) => sum + (a.views || 0), 0);

  const mostViewed = [...articles]
    .filter((a) => a.status === 'published')
    .sort((a, b) => (b.views || 0) - (a.views || 0))
    .slice(0, 6);

  const recentPublished = [...articles]
    .filter((a) => a.status === 'published')
    .sort((a, b) => (b.publishedAt?.toMillis?.() || 0) - (a.publishedAt?.toMillis?.() || 0))
    .slice(0, 6);

  const handleSeedNewsroom = async () => {
    if (!firebaseUser) return;
    setSeeding(true);
    setSeedMessage(null);
    try {
      await initializeBharatStateNewsroom(
        firebaseUser.uid,
        profile?.displayName || firebaseUser.displayName || 'Super Admin'
      );
      await refreshAdminData();
      setSeedMessage(
        'भारत स्टेट न्यूज़रूम सफलतापूर्वक प्रारंभ हो गया — 16 श्रेणियां, संवाददाता, प्रथम संस्करण समाचार और नीति पृष्ठ Firestore में सुरक्षित कर दिए गए हैं।'
      );
    } catch (err) {
      setSeedMessage(
        `प्रारंभ त्रुटि: ${err instanceof Error ? err.message : 'Unable to seed newsroom'}`
      );
    } finally {
      setSeeding(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-stone-200 animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  const kpis = [
    { label: 'Published News', value: publishedCount, icon: Newspaper, accent: 'text-[#C41219]' },
    { label: 'Drafts', value: draftCount, icon: FileEdit, accent: 'text-amber-700' },
    { label: 'Scheduled', value: scheduledCount, icon: Clock, accent: 'text-blue-700' },
    { label: 'Categories', value: categories.length, icon: FolderTree, accent: 'text-[#6B0F1A]' },
    { label: 'Reporters', value: reporters.length, icon: UserCheck, accent: 'text-emerald-700' },
    { label: 'Total Views', value: totalViews, icon: Eye, accent: 'text-stone-900' },
  ];

  return (
    <div className="space-y-6">
      {/* One-Click Database Initialization Banner if Empty */}
      {isAdmin && categories.length === 0 && (
        <div className="bg-[#6B0F1A] text-white p-6 border border-[#4A0911] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#F5C542] mb-1">
              First-Time Firestore Setup
            </p>
            <h2 className="font-editorial text-xl font-bold">
              भारत स्टेट न्यूज़रूम डेटाबेस प्रारंभ करें
            </h2>
            <p className="text-xs text-white/80 mt-1 max-w-2xl">
              16 डिफ़ॉल्ट हिंदी श्रेणियां (उत्तर प्रदेश, बुंदेलखंड, देश, राजनीति, शिक्षा आदि), उप-श्रेणियां, संवाददाता, प्रारंभिक संपादकीय लेख, ब्रेकिंग न्यूज़ और सभी 10 नीति पृष्ठ एक क्लिक में Firestore में बनाएं।
            </p>
          </div>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeedNewsroom()}
            className="inline-flex items-center gap-2 px-5 py-3 bg-[#D99B00] hover:bg-[#F5C542] text-[#141211] text-xs font-bold whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <Database className="w-4 h-4" />
            <span>{seeding ? 'इनिशियलाइज़ हो रहा है...' : 'Initialize Newsroom Database'}</span>
          </button>
        </div>
      )}

      {seedMessage && (
        <div className="p-4 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{seedMessage}</span>
        </div>
      )}

      {/* 6 KPI Metric Strip (Tabular Figures) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
        {kpis.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="bg-white border border-stone-200 p-4">
              <div className="flex items-center justify-between text-stone-500 mb-2">
                <span className="text-xs font-medium">{item.label}</span>
                <Icon className={`w-4 h-4 ${item.accent}`} />
              </div>
              <p className="text-2xl font-bold font-mono tabular-nums text-[#141211]">
                {item.value.toLocaleString('en-IN')}
              </p>
            </div>
          );
        })}
      </div>

      {/* Main Overview Grids */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Recent Published News */}
        <div className="lg:col-span-7 bg-white border border-stone-200">
          <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#141211]">Recent Published News</h2>
            <button
              type="button"
              onClick={() => onNavigate('news')}
              className="text-xs font-semibold text-[#C41219] hover:underline cursor-pointer"
            >
              Manage All
            </button>
          </div>
          {recentPublished.length > 0 ? (
            <div className="divide-y divide-stone-100">
              {recentPublished.map((art) => (
                <div
                  key={art.id}
                  className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-stone-50"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onEditArticle(art)}
                      className="text-sm font-semibold text-[#141211] hover:text-[#C41219] text-left line-clamp-1 cursor-pointer"
                    >
                      {art.title}
                    </button>
                    <p className="text-xs text-stone-500 mt-0.5">
                      {art.reporterName || 'Desk'} · {formatHindiDate(art.publishedAt || art.createdAt)}
                    </p>
                  </div>
                  <span className="font-mono tabular-nums text-xs text-stone-600 shrink-0">
                    {art.views} views
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-6 text-xs text-stone-500">No published articles yet.</p>
          )}
        </div>

        {/* Most Viewed Articles */}
        <div className="lg:col-span-5 bg-white border border-stone-200">
          <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#141211]">Most Viewed Articles</h2>
            <button
              type="button"
              onClick={() => onNavigate('analytics')}
              className="text-xs font-semibold text-[#C41219] hover:underline cursor-pointer"
            >
              Analytics
            </button>
          </div>
          {mostViewed.length > 0 ? (
            <div className="divide-y divide-stone-100">
              {mostViewed.map((art, idx) => (
                <div key={art.id} className="px-5 py-3 flex items-start gap-3">
                  <span className="font-mono tabular-nums text-xs font-bold text-[#C41219] w-5 pt-0.5">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-[#141211] line-clamp-1">{art.title}</p>
                    <p className="text-[11px] text-stone-500 mt-0.5 font-mono tabular-nums">
                      {art.views.toLocaleString('en-IN')} views
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="p-6 text-xs text-stone-500">No view metrics recorded yet.</p>
          )}
        </div>
      </div>

      {/* Recent Admin Activity */}
      {isAdmin && (
        <div className="bg-white border border-stone-200">
          <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#141211]">Recent Admin Activity</h2>
            <button
              type="button"
              onClick={() => onNavigate('logs')}
              className="text-xs font-semibold text-[#C41219] hover:underline cursor-pointer"
            >
              Full Audit Log
            </button>
          </div>
          {activityLogs.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-500">
                  <tr>
                    <th className="py-2.5 px-4 font-semibold">Actor</th>
                    <th className="py-2.5 px-4 font-semibold">Action</th>
                    <th className="py-2.5 px-4 font-semibold">Summary</th>
                    <th className="py-2.5 px-4 font-semibold text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {activityLogs.slice(0, 8).map((log) => (
                    <tr key={log.id} className="hover:bg-stone-50">
                      <td className="py-2.5 px-4 font-medium text-stone-900 whitespace-nowrap">
                        {log.actorName}{' '}
                        <span className="text-stone-400">({log.actorRole})</span>
                      </td>
                      <td className="py-2.5 px-4 font-mono text-[11px] text-[#6B0F1A] whitespace-nowrap">
                        {log.action}
                      </td>
                      <td className="py-2.5 px-4 text-stone-700">{log.summary}</td>
                      <td className="py-2.5 px-4 text-right text-stone-500 whitespace-nowrap">
                        {formatHindiDate(log.createdAt, true)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="p-6 text-xs text-stone-500">No audit activity recorded yet.</p>
          )}
        </div>
      )}
    </div>
  );
};
