import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Database,
  Download,
  FileCode2,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import {
  BLOGGER_FEED_ASSET_URL,
  clearSavedMigrationProgress,
  executeResumableBloggerMigration,
  loadSavedMigrationProgress,
  parseBloggerAtomFeed,
  runBloggerMigrationDryRun,
  verifyFirestoreMigration,
  type BloggerMigrationPlan,
  type MigrationDryRunReport,
  type MigrationProgressState,
  type MigrationVerificationReport,
} from '../../lib/bloggerMigration';
import { DEFAULT_CATEGORIES } from '../../lib/defaultSeedData';
import { FIREBASE_RUNTIME_INFO } from '../../lib/firebase';
import { useAdminData } from './AdminDataContext';

const CATEGORY_NAME_MAP: Record<string, string> = Object.fromEntries(
  DEFAULT_CATEGORIES.map((c) => [c.id, `${c.nameHi} (${c.nameEn})`])
);

export const BloggerMigrationPanel: React.FC = () => {
  const { firebaseUser, profile, role, isAdmin, isSuperAdmin } = useAuth();
  const { articles: liveArticles, refreshAdminData } = useAdminData();

  const [plan, setPlan] = useState<BloggerMigrationPlan | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const batchSize = 50;
  const [progress, setProgress] = useState<MigrationProgressState | null>(() =>
    loadSavedMigrationProgress()
  );
  const [verification, setVerification] = useState<MigrationVerificationReport | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [dryRun, setDryRun] = useState<MigrationDryRunReport | null>(null);
  const [runningDryRun, setRunningDryRun] = useState(false);
  const [previewSearch, setPreviewSearch] = useState('');
  const [previewCategoryFilter, setPreviewCategoryFilter] = useState('ALL');
  const [activeTab, setActiveTab] = useState<'dryrun' | 'preview' | 'categories' | 'excluded' | 'report'>('dryrun');

  const stopRequestedRef = useRef(false);

  const loadDefaultFeed = async () => {
    setLoadingFeed(true);
    setFeedError(null);
    try {
      const res = await fetch(BLOGGER_FEED_ASSET_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status} loading Blogger Atom feed`);
      const xml = await res.text();
      const parsed = parseBloggerAtomFeed(xml);
      setPlan(parsed);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Unable to parse feed.atom');
    } finally {
      setLoadingFeed(false);
    }
  };

  useEffect(() => {
    void loadDefaultFeed();
  }, []);

  const handleUploadCustomFeed = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoadingFeed(true);
    setFeedError(null);
    try {
      const xml = await file.text();
      const parsed = parseBloggerAtomFeed(xml);
      setPlan(parsed);
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : 'Invalid Atom XML file');
    } finally {
      setLoadingFeed(false);
    }
  };

  const existingBloggerIdSet = useMemo(() => {
    const s = new Set<string>();
    for (const a of liveArticles) {
      if (a.originalBloggerId) s.add(a.originalBloggerId);
      if (a.id.startsWith('blogger_')) s.add(a.id);
    }
    return s;
  }, [liveArticles]);

  const alreadyImportedCount = useMemo(() => {
    if (dryRun) return dryRun.firestoreDuplicates.articlesAlreadyInFirestore;
    if (!plan) return 0;
    return plan.eligibleArticles.filter(
      (a) => existingBloggerIdSet.has(a.originalBloggerId) || existingBloggerIdSet.has(a.articleId)
    ).length;
  }, [dryRun, plan, existingBloggerIdSet]);

  const filteredPreview = useMemo(() => {
    if (!plan) return [];
    return plan.eligibleArticles
      .filter((a) => {
        if (previewCategoryFilter !== 'ALL' && a.primaryCategoryId !== previewCategoryFilter) {
          return false;
        }
        if (previewSearch.trim()) {
          const q = previewSearch.trim().toLowerCase();
          return (
            a.title.toLowerCase().includes(q) ||
            a.slug.toLowerCase().includes(q) ||
            a.originalPermalink.toLowerCase().includes(q) ||
            a.reporterName.toLowerCase().includes(q) ||
            a.district.toLowerCase().includes(q)
          );
        }
        return true;
      })
      .slice(0, 60);
  }, [plan, previewCategoryFilter, previewSearch]);

  const isRunning = progress?.status === 'preparing' || progress?.status === 'running';

  const handleExecuteMigration = async (maxArticlesToImport?: number) => {
    if (!plan || !firebaseUser || !isAdmin) return;
    stopRequestedRef.current = false;
    setVerification(null);

    const finalState = await executeResumableBloggerMigration({
      plan,
      adminUid: firebaseUser.uid,
      adminName: profile?.displayName || firebaseUser.displayName || 'Super Admin',
      batchSize,
      maxArticlesToImport,
      onProgress: (st) => setProgress({ ...st }),
      shouldStop: () => stopRequestedRef.current,
    });

    await refreshAdminData();

    if (finalState.status === 'completed') {
      setVerifying(true);
      try {
        const ver = await verifyFirestoreMigration();
        setVerification(ver);
        if (!maxArticlesToImport) {
          setActiveTab('report');
        }
      } finally {
        setVerifying(false);
      }
    }
  };

  const handleRunDryRun = async () => {
    if (!plan || !firebaseUser) return;
    setRunningDryRun(true);
    try {
      const report = await runBloggerMigrationDryRun(plan, firebaseUser.uid);
      setDryRun(report);
      setActiveTab('dryrun');
    } finally {
      setRunningDryRun(false);
    }
  };

  const handleRunVerification = async () => {
    setVerifying(true);
    try {
      const ver = await verifyFirestoreMigration();
      setVerification(ver);
      setActiveTab('report');
    } finally {
      setVerifying(false);
    }
  };

  const handleDownloadReport = () => {
    if (!plan) return;
    const payload = {
      generatedAt: new Date().toISOString(),
      target: FIREBASE_RUNTIME_INFO,
      dryRunReport: dryRun,
      feedSummary: {
        blogId: plan.blogId,
        totalEntries: plan.totalEntries,
        liveEntries: plan.liveEntries,
        eligibleCount: plan.eligibleArticles.length,
        excludedCount: plan.excludedRecords.length,
        totalImagesInEligible: plan.totalImagesInEligible,
        totalFullResUpgraded: plan.totalFullResUpgraded,
        totalNativeVideosRemoved: plan.totalNativeVideosRemoved,
        totalYoutubePreserved: plan.totalYoutubePreserved,
        primaryCategoryDistribution: plan.primaryCategoryDistribution,
      },
      migrationProgress: progress,
      firestoreVerification: verification,
      excludedRecords: plan.excludedRecords,
      redirectMappingSample: plan.eligibleArticles.slice(0, 100).map((a) => ({
        originalBloggerId: a.originalBloggerId,
        originalPermalink: a.originalPermalink,
        newSlug: a.slug,
        primaryCategoryId: a.primaryCategoryId,
        featuredImage: a.featuredImage,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `bharat-state-blogger-migration-report-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (!isAdmin) {
    return (
      <div className="bg-white border border-stone-200 p-8 text-center">
        <p className="text-sm font-semibold text-[#B5121B]">
          Only Administrators / Super Admins can execute historical database migrations.
        </p>
      </div>
    );
  }

  const pct =
    progress && (progress.targetLimit || progress.totalEligible) > 0
      ? Math.min(
          100,
          Math.round(
            ((progress.targetLimit ? progress.importedCount + progress.failedCount : progress.processedCount) /
              (progress.targetLimit || progress.totalEligible)) *
              100
          )
        )
      : 0;

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#650D18] text-white p-6 border-b-4 border-[#F5B51B]">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold tracking-widest uppercase text-[#F5B51B] mb-1">
              Historical Archive Import & Verification Studio
            </p>
            <h2 className="font-editorial text-2xl font-bold">
              Blogger Atom Feed → Bharat State Firestore Migration
            </h2>
            <p className="text-xs text-stone-200 mt-1 max-w-2xl">
              Safe, non-destructive, resumable batch migration with Blogger Post ID duplicate
              detection, full-resolution image extraction, conservative Hindi category mapping, and
              legacy URL redirect preservation.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <label className="inline-flex items-center gap-1.5 px-3 py-2 bg-white/10 hover:bg-white/20 text-xs font-semibold cursor-pointer transition-colors">
              <Upload className="w-3.5 h-3.5" />
              <span>Load Custom XML</span>
              <input
                type="file"
                accept=".xml,.atom"
                onChange={(e) => void handleUploadCustomFeed(e)}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={handleDownloadReport}
              disabled={!plan}
              className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#F5B51B] text-[#191919] hover:bg-[#e4a412] text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export JSON Report</span>
            </button>
          </div>
        </div>
      </div>

      {loadingFeed && (
        <div className="bg-white border border-stone-200 p-10 flex items-center justify-center gap-3 text-sm text-stone-600">
          <Loader2 className="w-5 h-5 animate-spin text-[#B5121B]" />
          <span>Parsing Bharatstate Blogger Atom feed (571 entries)...</span>
        </div>
      )}

      {feedError && (
        <div className="bg-red-50 border border-red-200 p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{feedError}</span>
        </div>
      )}

      {plan && !loadingFeed && (
        <>
          {/* Summary KPI Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
            <div className="bg-white border border-stone-200 p-4">
              <p className="text-[11px] font-bold uppercase text-stone-500">Total Feed Entries</p>
              <p className="text-2xl font-extrabold text-[#191919] mt-1">{plan.totalEntries}</p>
              <p className="text-[11px] text-stone-500 mt-0.5">{plan.liveEntries} LIVE posts</p>
            </div>
            <div className="bg-white border border-stone-200 border-l-4 border-l-[#B5121B] p-4">
              <p className="text-[11px] font-bold uppercase text-stone-500">Eligible to Import</p>
              <p className="text-2xl font-extrabold text-[#B5121B] mt-1">
                {plan.eligibleArticles.length}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {plan.excludedRecords.length} excluded safely
              </p>
            </div>
            <div className="bg-white border border-stone-200 p-4">
              <p className="text-[11px] font-bold uppercase text-stone-500">In Firestore Now</p>
              <p className="text-2xl font-extrabold text-emerald-700 mt-1">
                {alreadyImportedCount}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {plan.eligibleArticles.length - alreadyImportedCount} remaining
              </p>
            </div>
            <div className="bg-white border border-stone-200 p-4">
              <p className="text-[11px] font-bold uppercase text-stone-500">Full-Res Images</p>
              <p className="text-2xl font-extrabold text-[#191919] mt-1">
                {plan.totalImagesInEligible}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                {plan.totalFullResUpgraded} upgraded from s320
              </p>
            </div>
            <div className="bg-white border border-stone-200 p-4">
              <p className="text-[11px] font-bold uppercase text-stone-500">Video Cleanup</p>
              <p className="text-2xl font-extrabold text-[#191919] mt-1">
                {plan.totalNativeVideosRemoved}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                removed · {plan.totalYoutubePreserved} YouTube kept
              </p>
            </div>
            <div className="bg-white border border-stone-200 p-4">
              <p className="text-[11px] font-bold uppercase text-stone-500">Fallback (ताज़ा खबरें)</p>
              <p className="text-2xl font-extrabold text-[#650D18] mt-1">
                {plan.fallbackTazaKhabreinCount}
              </p>
              <p className="text-[11px] text-stone-500 mt-0.5">
                Max doc {(plan.maxDocumentBytes / 1024).toFixed(1)} KB
              </p>
            </div>
          </div>

          {/* Execution Control Panel */}
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            {/* Auth & Firestore Target Diagnostic Bar (Non-Secret) */}
            <div className="bg-stone-50 border border-stone-200 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-700">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span>
                  <strong className="text-stone-900">Account:</strong>{' '}
                  <span className="font-mono">{firebaseUser?.email || 'Not signed in'}</span>
                </span>
                <span>
                  <strong className="text-stone-900">Email Verified:</strong>{' '}
                  <span className={firebaseUser?.emailVerified ? 'text-emerald-700 font-bold' : 'text-red-700 font-bold'}>
                    {firebaseUser?.emailVerified ? 'Yes' : 'No'}
                  </span>
                </span>
                <span>
                  <strong className="text-stone-900">Role:</strong>{' '}
                  <span className="font-mono font-bold text-[#650D18]">
                    {role}{isSuperAdmin ? ' (Verified Super Admin)' : ''}
                  </span>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[10px] text-stone-500">
                <span>Project: {FIREBASE_RUNTIME_INFO.projectId}</span>
                <span>DB: {FIREBASE_RUNTIME_INFO.firestoreDatabaseId}</span>
              </div>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div>
                <h3 className="font-bold text-base text-[#191919] flex items-center gap-2">
                  <Database className="w-4 h-4 text-[#B5121B]" />
                  <span>Resumable Firestore Sequential Migration</span>
                </h3>
                <p className="text-xs text-stone-600 mt-0.5">
                  Writes each article and legacy URL redirect sequentially in separate rule-safe
                  requests. Never deletes or overwrites existing Firestore documents. Run the 1-article
                  and 5-article staged tests before resuming the full archive.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleRunDryRun()}
                  disabled={runningDryRun || isRunning || !plan}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors"
                >
                  {runningDryRun ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ClipboardCheck className="w-3.5 h-3.5" />
                  )}
                  <span>Dry-Run & Duplicate Check (0 Writes)</span>
                </button>

                {!isRunning ? (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleExecuteMigration(1)}
                      disabled={alreadyImportedCount >= plan.eligibleArticles.length}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 text-[#F5B51B]" />
                      <span>Test 1 Article</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleExecuteMigration(5)}
                      disabled={alreadyImportedCount >= plan.eligibleArticles.length}
                      className="inline-flex items-center gap-1.5 px-3 py-2.5 bg-[#650D18] hover:bg-[#4e0912] text-white text-xs font-bold disabled:opacity-50 cursor-pointer transition-colors"
                    >
                      <Play className="w-3.5 h-3.5 text-[#F5B51B]" />
                      <span>Test 5 Articles</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => void handleExecuteMigration()}
                      className="inline-flex items-center gap-2 px-4 py-2.5 bg-[#B5121B] hover:bg-[#650D18] text-white text-xs font-bold cursor-pointer transition-colors"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>
                        {alreadyImportedCount > 0 && alreadyImportedCount < plan.eligibleArticles.length
                          ? `Resume Migration (${plan.eligibleArticles.length - alreadyImportedCount} Left)`
                          : alreadyImportedCount >= plan.eligibleArticles.length
                          ? 'Re-Run Duplicate-Safe Sync'
                          : `Start Firestore Import (${plan.eligibleArticles.length} Articles)`}
                      </span>
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      stopRequestedRef.current = true;
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Pause className="w-3.5 h-3.5" />
                    <span>Pause Safely</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleRunVerification()}
                  disabled={verifying || isRunning}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 border border-stone-300 hover:border-[#191919] text-xs font-bold text-stone-800 disabled:opacity-50 cursor-pointer"
                >
                  {verifying ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                  )}
                  <span>Verify Firestore Records</span>
                </button>

                {progress && !isRunning && (
                  <button
                    type="button"
                    onClick={() => {
                      clearSavedMigrationProgress();
                      setProgress(null);
                    }}
                    title="Clear local progress log (does not delete Firestore data)"
                    className="p-2.5 border border-stone-200 text-stone-500 hover:text-[#191919] cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Live Progress Bar */}
            {progress && (
              <div className="bg-stone-50 border border-stone-200 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 font-bold text-[#191919]">
                    {isRunning && <Loader2 className="w-4 h-4 animate-spin text-[#B5121B]" />}
                    {progress.status === 'completed' && (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    )}
                    {(progress.status === 'error' || progress.status === 'quota_paused') && (
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                    )}
                    <span className="uppercase tracking-wide">
                      Status: {progress.status.replace('_', ' ')}
                    </span>
                    <span className="text-stone-500 font-normal">
                      {progress.targetLimit
                        ? `(Staged Test: ${progress.targetLimit} article${progress.targetLimit > 1 ? 's' : ''})`
                        : `(Batch ${progress.currentBatch} / ${progress.totalBatches})`}
                    </span>
                  </div>
                  <div className="font-mono font-bold text-stone-700">
                    {progress.targetLimit
                      ? `${progress.importedCount + progress.failedCount} / ${progress.targetLimit} tested (${pct}%)`
                      : `${progress.processedCount} / ${progress.totalEligible} (${pct}%)`}
                  </div>
                </div>

                <div className="w-full h-2.5 bg-stone-200 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      progress.status === 'completed'
                        ? 'bg-emerald-600'
                        : progress.status === 'error'
                        ? 'bg-red-600'
                        : 'bg-[#B5121B]'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex flex-wrap gap-4 text-xs">
                  <span className="text-emerald-700 font-semibold">
                    Imported: {progress.importedCount}
                  </span>
                  <span className="text-stone-600 font-semibold">
                    Skipped Duplicates: {progress.skippedDuplicateCount}
                  </span>
                  <span className="text-red-700 font-semibold">
                    Failed: {progress.failedCount}
                  </span>
                </div>

                {progress.lastError && (
                  <p className="text-xs text-red-700 bg-red-50 border border-red-200 p-2.5 font-mono break-all">
                    {progress.lastError}
                  </p>
                )}

                {progress.recentLogs && progress.recentLogs.length > 0 && (
                  <div className="border-t border-stone-200 pt-2.5">
                    <p className="text-[11px] font-bold uppercase text-stone-500 mb-1.5">
                      Per-Document Write Log (Latest {Math.min(10, progress.recentLogs.length)})
                    </p>
                    <div className="space-y-1 max-h-48 overflow-y-auto font-mono text-[11px]">
                      {progress.recentLogs.slice(0, 10).map((log) => (
                        <div
                          key={`${log.timestamp}_${log.articleId}`}
                          className={`px-2 py-1 border flex flex-wrap items-center justify-between gap-2 ${
                            log.outcome === 'imported'
                              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                              : 'bg-red-50 border-red-200 text-red-900'
                          }`}
                        >
                          <span className="truncate max-w-xl">
                            {log.outcome === 'imported' ? 'OK' : `FAIL (${log.errorCode || 'error'})`} ·{' '}
                            {log.failedPath || `${log.articlePath}${log.redirectPath ? ` + ${log.redirectPath}` : ''}`}
                          </span>
                          <span className="text-[10px] opacity-80 shrink-0">{log.durationMs}ms</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Inspection & Report Tabs */}
          <div className="bg-white border border-stone-200">
            <div className="flex flex-wrap border-b border-stone-200 bg-stone-50">
              {(
                [
                  {
                    id: 'dryrun',
                    label: dryRun
                      ? `Dry-Run Report (${dryRun.readyToImport ? 'READY' : `${dryRun.blockers.length} Blocker`})`
                      : 'Dry-Run & Duplicate Check',
                  },
                  { id: 'preview', label: `Import Preview (${plan.eligibleArticles.length})` },
                  { id: 'categories', label: 'Category & Reporter Mapping' },
                  { id: 'excluded', label: `Excluded Records (${plan.excludedRecords.length})` },
                  { id: 'report', label: 'Verification & Import Report' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-3 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'border-[#B5121B] text-[#B5121B] bg-white'
                      : 'border-transparent text-stone-600 hover:text-[#191919]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab 0: Read-Only Dry-Run & Pre-Import Duplicate Detection */}
            {activeTab === 'dryrun' && (
              <div className="p-5 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-sm text-[#191919] flex items-center gap-2">
                      <ClipboardCheck className="w-4 h-4 text-emerald-700" />
                      <span>Pre-Import Dry-Run & Live Duplicate Detection (Zero Writes)</span>
                    </h4>
                    <p className="text-xs text-stone-600 mt-0.5">
                      Audits Firebase target isolation, Super Admin auth bootstrap, XML schema
                      integrity, parent-first write order, and live Firestore duplicates without
                      writing any documents.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleRunDryRun()}
                    disabled={runningDryRun || isRunning}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold disabled:opacity-50 cursor-pointer shrink-0"
                  >
                    {runningDryRun ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    <span>{dryRun ? 'Re-Run Dry-Run' : 'Run Dry-Run Now'}</span>
                  </button>
                </div>

                {!dryRun ? (
                  <div className="bg-stone-50 border border-stone-200 p-6 text-center space-y-2">
                    <p className="text-xs font-semibold text-stone-800">
                      Click <strong>Run Dry-Run Now</strong> to perform a read-only duplicate scan
                      and generate the exact write plan for{' '}
                      <span className="font-mono text-[#650D18]">
                        {FIREBASE_RUNTIME_INFO.projectId} / {FIREBASE_RUNTIME_INFO.firestoreDatabaseId}
                      </span>
                      .
                    </p>
                    <p className="text-[11px] text-stone-500">
                      Performs 0 Firestore writes. Safe to run repeatedly before staged or full import.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* Readiness Banner */}
                    <div
                      className={`p-4 border flex flex-wrap items-center justify-between gap-3 ${
                        dryRun.readyToImport
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-red-50 border-red-200 text-red-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 text-xs font-bold">
                        {dryRun.readyToImport ? (
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-4 h-4 text-red-700 shrink-0" />
                        )}
                        <span>
                          {dryRun.readyToImport
                            ? 'PRE-IMPORT CHECK PASSED — READY FOR OPTION A MIGRATION'
                            : `PRE-IMPORT BLOCKED (${dryRun.blockers.length} issue${dryRun.blockers.length > 1 ? 's' : ''} found)`}
                        </span>
                      </div>
                      <div className="font-mono text-[11px]">
                        Planned Writes: <strong>{dryRun.totalPlannedWrites}</strong> (
                        {dryRun.sparkDailyWriteQuotaPercent}% of Spark 20,000/day free cap)
                      </div>
                    </div>

                    {dryRun.blockers.length > 0 && (
                      <div className="bg-red-50 border border-red-200 p-3.5">
                        <p className="text-xs font-bold text-red-900 mb-1.5">Blockers to Resolve:</p>
                        <ul className="list-disc pl-5 space-y-1 text-xs text-red-800">
                          {dryRun.blockers.map((b, idx) => (
                            <li key={idx}>{b}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Target, Auth & Integrity Grid */}
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                      <div className="border border-stone-200 p-3.5 bg-stone-50 space-y-1">
                        <p className="text-[11px] font-bold uppercase text-stone-500">
                          Target Project Isolation
                        </p>
                        <p className="font-mono font-bold text-[#191919]">
                          {dryRun.projectId} / {dryRun.firestoreDatabaseId}
                        </p>
                        <p
                          className={
                            dryRun.expectedProjectMatched
                              ? 'text-emerald-700 font-semibold'
                              : 'text-red-700 font-semibold'
                          }
                        >
                          {dryRun.expectedProjectMatched
                            ? 'Verified new Spark project only'
                            : 'Project mismatch detected'}
                        </p>
                      </div>

                      <div className="border border-stone-200 p-3.5 bg-stone-50 space-y-1">
                        <p className="text-[11px] font-bold uppercase text-stone-500">
                          Auth & Super Admin Bootstrap
                        </p>
                        <p className="font-mono font-bold text-[#191919] truncate">
                          {dryRun.authCheck.signedInEmail || 'Not signed in'}
                        </p>
                        <p className="text-[11px] text-stone-700">
                          Verified: <strong>{dryRun.authCheck.emailVerified ? 'Yes' : 'No'}</strong> ·
                          Bootstrap:{' '}
                          <strong>{dryRun.authCheck.isBootstrappedSuperAdmin ? 'Yes' : 'No'}</strong>
                        </p>
                      </div>

                      <div className="border border-stone-200 p-3.5 bg-stone-50 space-y-1">
                        <p className="text-[11px] font-bold uppercase text-stone-500">
                          Live Duplicate Detection
                        </p>
                        <p className="font-bold text-[#191919]">
                          {dryRun.firestoreDuplicates.articlesAlreadyInFirestore} existing ·{' '}
                          {dryRun.firestoreDuplicates.slugCollisionsOnNewArticles} slug collisions
                        </p>
                        <p className="text-[11px] text-stone-600">
                          Redirects stored: {dryRun.firestoreDuplicates.redirectsAlreadyInFirestore} ·
                          Repairable: {dryRun.firestoreDuplicates.repairableMissingRedirects}
                        </p>
                      </div>
                    </div>

                    {/* XML Feed Integrity Strip */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="border border-stone-200 p-2.5">
                        <span className="text-stone-500 block">In-Feed Duplicate IDs</span>
                        <strong className="text-sm text-[#191919]">
                          {dryRun.feedIntegrity.inFeedDuplicateArticleIds}
                        </strong>
                      </div>
                      <div className="border border-stone-200 p-2.5">
                        <span className="text-stone-500 block">Missing Cat / Rep Refs</span>
                        <strong className="text-sm text-[#191919]">
                          {dryRun.feedIntegrity.missingCategoryRefs} /{' '}
                          {dryRun.feedIntegrity.missingReporterRefs}
                        </strong>
                      </div>
                      <div className="border border-stone-200 p-2.5">
                        <span className="text-stone-500 block">Invalid Timestamps</span>
                        <strong className="text-sm text-[#191919]">
                          {dryRun.feedIntegrity.invalidTimestamps}
                        </strong>
                      </div>
                      <div className="border border-stone-200 p-2.5">
                        <span className="text-stone-500 block">Rule Schema Failures</span>
                        <strong className="text-sm text-[#191919]">
                          {dryRun.feedIntegrity.schemaValidationFailures.length}
                        </strong>
                      </div>
                    </div>

                    {/* Ordered Collection Plan Table */}
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs border border-stone-200 text-left">
                        <thead>
                          <tr className="bg-stone-100 text-stone-600 uppercase text-[11px]">
                            <th className="p-2.5">Order</th>
                            <th className="p-2.5">Collection</th>
                            <th className="p-2.5 text-right">Planned</th>
                            <th className="p-2.5 text-right">Already Exists</th>
                            <th className="p-2.5 text-right">To Create</th>
                            <th className="p-2.5 text-right">Skipped</th>
                            <th className="p-2.5">Dependency / Order Guarantee</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-stone-200">
                          {dryRun.collections.map((row) => (
                            <tr key={row.collection} className="hover:bg-stone-50">
                              <td className="p-2.5 font-mono font-bold text-stone-500">
                                Step {row.writeOrder}
                              </td>
                              <td className="p-2.5 font-mono font-bold text-[#191919]">
                                {row.collection}
                              </td>
                              <td className="p-2.5 text-right font-mono">{row.plannedTotal}</td>
                              <td className="p-2.5 text-right font-mono text-emerald-700">
                                {row.alreadyInFirestore}
                              </td>
                              <td className="p-2.5 text-right font-mono font-bold text-[#B5121B]">
                                {row.toCreate}
                              </td>
                              <td className="p-2.5 text-right font-mono text-stone-500">
                                {row.skippedDuplicates}
                              </td>
                              <td className="p-2.5 text-[11px] text-stone-600">{row.notes}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {dryRun.firestoreDuplicates.samples.length > 0 && (
                      <div className="border border-amber-200 bg-amber-50 p-3.5">
                        <p className="text-xs font-bold text-amber-900 mb-2">
                          Detected Duplicate / Collision Samples (Up to 20 — Will Be Safely Skipped):
                        </p>
                        <div className="space-y-1 font-mono text-[11px] text-amber-900 max-h-40 overflow-y-auto">
                          {dryRun.firestoreDuplicates.samples.map((s) => (
                            <div key={`${s.articleId}_${s.reason}`}>
                              [{s.reason}] {s.articleId} · {s.slug} — {s.title}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Tab 1: Import Preview */}
            {activeTab === 'preview' && (
              <div className="p-4 space-y-4">
                <div className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={previewSearch}
                    onChange={(e) => setPreviewSearch(e.target.value)}
                    placeholder="Search headline, slug, district, reporter, or /YYYY/MM/ path..."
                    className="flex-1 px-3 py-2 border border-stone-300 text-xs focus:outline-none focus:border-[#B5121B]"
                  />
                  <select
                    value={previewCategoryFilter}
                    onChange={(e) => setPreviewCategoryFilter(e.target.value)}
                    className="px-3 py-2 border border-stone-300 text-xs bg-white focus:outline-none focus:border-[#B5121B]"
                  >
                    <option value="ALL">All Primary Categories ({plan.eligibleArticles.length})</option>
                    {Object.entries(plan.primaryCategoryDistribution)
                      .sort((a, b) => b[1] - a[1])
                      .map(([cid, cnt]) => (
                        <option key={cid} value={cid}>
                          {CATEGORY_NAME_MAP[cid] || cid} ({cnt})
                        </option>
                      ))}
                  </select>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-stone-100 text-stone-600 uppercase text-[11px]">
                        <th className="p-2.5 border-b border-stone-200">Photo</th>
                        <th className="p-2.5 border-b border-stone-200">Headline & Permalink Mapping</th>
                        <th className="p-2.5 border-b border-stone-200">Primary / Tags</th>
                        <th className="p-2.5 border-b border-stone-200">Reporter & Date</th>
                        <th className="p-2.5 border-b border-stone-200">Media & Sync</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {filteredPreview.map((item) => {
                        const synced =
                          existingBloggerIdSet.has(item.originalBloggerId) ||
                          existingBloggerIdSet.has(item.articleId);
                        return (
                          <tr key={item.articleId} className="hover:bg-stone-50 align-top">
                            <td className="p-2.5 w-20">
                              {item.featuredImage ? (
                                <img
                                  src={item.featuredImage}
                                  alt=""
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  className="w-16 h-11 object-cover border border-stone-200"
                                />
                              ) : (
                                <div className="w-16 h-11 bg-stone-100 border border-stone-200 flex items-center justify-center text-[10px] text-stone-400">
                                  No Img
                                </div>
                              )}
                            </td>
                            <td className="p-2.5 max-w-md">
                              <p className="font-bold text-[#191919] leading-snug">{item.title}</p>
                              <p className="font-mono text-[10px] text-stone-500 mt-1">
                                Old: {item.originalPermalink} → /news/{item.slug}
                              </p>
                              <p className="font-mono text-[10px] text-stone-400">
                                Blogger ID: {item.numericPostId}
                              </p>
                            </td>
                            <td className="p-2.5">
                              <span className="inline-block px-2 py-0.5 bg-[#B5121B]/10 text-[#B5121B] font-bold text-[11px]">
                                {CATEGORY_NAME_MAP[item.primaryCategoryId] || item.primaryCategoryId}
                              </span>
                              {item.district && (
                                <p className="text-[11px] text-stone-600 mt-1">जिला: {item.district}</p>
                              )}
                            </td>
                            <td className="p-2.5 whitespace-nowrap">
                              <p className="font-semibold text-stone-800">{item.reporterName}</p>
                              <p className="text-[11px] text-stone-500">
                                {item.publishedIso.slice(0, 10)}
                              </p>
                              <p className="text-[10px] text-stone-400">{item.wordCount} शब्द</p>
                            </td>
                            <td className="p-2.5 whitespace-nowrap">
                              <p className="text-[11px] text-stone-700">
                                {item.imageCount} img · {item.preservedYoutubeCount} YT
                              </p>
                              {item.removedNativeVideoCount > 0 && (
                                <p className="text-[10px] text-amber-700">
                                  -{item.removedNativeVideoCount} Blogger video
                                </p>
                              )}
                              <span
                                className={`inline-block mt-1 px-1.5 py-0.5 text-[10px] font-bold ${
                                  synced
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-stone-200 text-stone-700'
                                }`}
                              >
                                {synced ? 'In Firestore' : 'Pending'}
                              </span>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <p className="text-[11px] text-stone-500">
                  Showing first {filteredPreview.length} matching records (out of{' '}
                  {plan.eligibleArticles.length} eligible articles).
                </p>
              </div>
            )}

            {/* Tab 2: Category & Reporter Mapping */}
            {activeTab === 'categories' && (
              <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h4 className="font-bold text-sm text-[#191919] mb-3">
                    Conservative Category Mapping (Primary & Multi-Category Coverage)
                  </h4>
                  <table className="w-full text-xs border border-stone-200">
                    <thead>
                      <tr className="bg-stone-100 text-left">
                        <th className="p-2.5">Category</th>
                        <th className="p-2.5 text-right">Primary Count</th>
                        <th className="p-2.5 text-right">Total Tagged</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {Object.entries(plan.allCategoryDistribution)
                        .sort((a, b) => b[1] - a[1])
                        .map(([cid, total]) => (
                          <tr key={cid}>
                            <td className="p-2.5 font-semibold text-[#191919]">
                              {CATEGORY_NAME_MAP[cid] || cid}
                            </td>
                            <td className="p-2.5 text-right font-mono">
                              {plan.primaryCategoryDistribution[cid] || 0}
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-[#B5121B]">
                              {total}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>

                <div>
                  <h4 className="font-bold text-sm text-[#191919] mb-3">
                    Extracted Historical Reporters (From Article Bylines)
                  </h4>
                  <table className="w-full text-xs border border-stone-200">
                    <thead>
                      <tr className="bg-stone-100 text-left">
                        <th className="p-2.5">Reporter / Desk</th>
                        <th className="p-2.5 text-right">Articles</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {Object.entries(plan.reporterDistribution)
                        .sort((a, b) => b[1] - a[1])
                        .map(([name, count]) => (
                          <tr key={name}>
                            <td className="p-2.5 font-semibold text-[#191919]">{name}</td>
                            <td className="p-2.5 text-right font-mono font-bold">{count}</td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 3: Excluded Records */}
            {activeTab === 'excluded' && (
              <div className="p-5">
                <p className="text-xs text-stone-600 mb-3">
                  The following <strong>{plan.excludedRecords.length}</strong> entries are strictly
                  excluded per your instructions (11 zero-text Independence Day greeting videos, 3
                  drafts, and 1 soft-trashed article):
                </p>
                <div className="overflow-x-auto">
                  <table className="w-full text-xs border border-stone-200 text-left">
                    <thead>
                      <tr className="bg-stone-100">
                        <th className="p-2.5">Blogger Post ID</th>
                        <th className="p-2.5">Status</th>
                        <th className="p-2.5">Exclusion Reason</th>
                        <th className="p-2.5">Title</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-stone-200">
                      {plan.excludedRecords.map((ex) => (
                        <tr key={ex.originalBloggerId}>
                          <td className="p-2.5 font-mono text-[11px]">{ex.numericPostId}</td>
                          <td className="p-2.5 font-bold">{ex.status}</td>
                          <td className="p-2.5 text-amber-800 font-semibold">{ex.reason}</td>
                          <td className="p-2.5">{ex.title}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Tab 4: Post-Import Verification & Report */}
            {activeTab === 'report' && (
              <div className="p-5 space-y-5">
                <div className="flex items-center justify-between">
                  <h4 className="font-bold text-sm text-[#191919] flex items-center gap-2">
                    <FileCode2 className="w-4 h-4 text-[#B5121B]" />
                    <span>Live Firestore Verification & Integrity Check</span>
                  </h4>
                  <button
                    type="button"
                    onClick={() => void handleRunVerification()}
                    disabled={verifying}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-stone-900 text-white text-xs font-bold cursor-pointer"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${verifying ? 'animate-spin' : ''}`} />
                    <span>Re-Verify Now</span>
                  </button>
                </div>

                {verification ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                      <div className="p-4 bg-emerald-50 border border-emerald-200">
                        <p className="text-[11px] font-bold text-emerald-800 uppercase">
                          Published Articles in Firestore
                        </p>
                        <p className="text-2xl font-extrabold text-emerald-900 mt-1">
                          {verification.firestorePublishedArticles}
                        </p>
                      </div>
                      <div className="p-4 bg-emerald-50 border border-emerald-200">
                        <p className="text-[11px] font-bold text-emerald-800 uppercase">
                          URL Redirects Stored
                        </p>
                        <p className="text-2xl font-extrabold text-emerald-900 mt-1">
                          {verification.firestoreRedirectsCount}
                        </p>
                      </div>
                      <div className="p-4 bg-stone-50 border border-stone-200">
                        <p className="text-[11px] font-bold text-stone-600 uppercase">Categories</p>
                        <p className="text-2xl font-extrabold text-[#191919] mt-1">
                          {verification.firestoreCategoriesCount}
                        </p>
                      </div>
                      <div className="p-4 bg-stone-50 border border-stone-200">
                        <p className="text-[11px] font-bold text-stone-600 uppercase">Reporters</p>
                        <p className="text-2xl font-extrabold text-[#191919] mt-1">
                          {verification.firestoreReportersCount}
                        </p>
                      </div>
                    </div>

                    {verification.sampleImageChecks.length > 0 && (
                      <div>
                        <p className="text-xs font-bold text-stone-700 mb-2">
                          Live Browser Image Load Verification (Sample Full-Res URLs):
                        </p>
                        <div className="space-y-1.5">
                          {verification.sampleImageChecks.map((chk) => (
                            <div
                              key={chk.url}
                              className="flex items-center justify-between gap-2 text-xs p-2 bg-stone-50 border border-stone-200"
                            >
                              <span className="font-mono text-[11px] truncate">{chk.url}</span>
                              <span
                                className={`px-2 py-0.5 text-[10px] font-bold shrink-0 ${
                                  chk.ok
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-red-100 text-red-800'
                                }`}
                              >
                                {chk.ok ? 'LOADED OK' : 'FAILED'}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-xs text-stone-600">
                    Click <strong>Verify Firestore Records</strong> above to query live Firestore
                    counts and test full-resolution image loading directly in the browser.
                  </p>
                )}

                {progress && progress.failedRecords.length > 0 && (
                  <div className="border border-red-200 bg-red-50 p-4">
                    <h5 className="font-bold text-xs text-red-900 mb-2">
                      Failed Records ({progress.failedRecords.length})
                    </h5>
                    <ul className="space-y-1.5 text-xs text-red-800">
                      {progress.failedRecords.map((f) => (
                        <li key={`${f.articleId}_${f.failedPath || ''}`} className="font-mono text-[11px] break-all">
                          <strong>{f.failedPath || `articles/${f.articleId}`}</strong>
                          {f.errorCode ? ` [${f.errorCode}]` : ''}: {f.title} — {f.error}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
