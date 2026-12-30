import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useAuth } from '../../context/AuthContext';
import { useNewsData } from '../../context/NewsDataContext';
import { DEFAULT_SITE_SETTINGS } from '../../lib/defaultSeedData';
import { db, handleFirestoreError, isQuotaExceededError, OperationType } from '../../lib/firebase';
import type {
  ActivityLog,
  Advertisement,
  Article,
  BreakingNewsItem,
  Category,
  HomepageSection,
  MediaAsset,
  RbacAuditLog,
  RbacGuard,
  Reporter,
  SiteSettings,
  StaffInvitation,
  StaticPage,
  Subcategory,
  UserPrivateInfo,
  UserProfile,
} from '../../types/news';

export type AdminLazyDomain = 'media' | 'advertisements' | 'users' | 'activityLogs';

interface AdminDataContextValue {
  articles: Article[];
  categories: Category[];
  subcategories: Subcategory[];
  reporters: Reporter[];
  media: MediaAsset[];
  breakingNews: BreakingNewsItem[];
  advertisements: Advertisement[];
  homepageSections: HomepageSection[];
  staticPages: StaticPage[];
  settings: SiteSettings;
  users: UserProfile[];
  invitations: StaffInvitation[];
  rbacAuditLogs: RbacAuditLog[];
  rbacGuard: RbacGuard | null;
  activityLogs: ActivityLog[];
  loading: boolean;
  error: string | null;
  hasMoreAdminArticles: boolean;
  loadingMoreArticles: boolean;
  loadMoreAdminArticles: (pageSize?: number) => Promise<void>;
  ensureLazyDomainLoaded: (domain: AdminLazyDomain) => Promise<void>;
  refreshUsersAndInvitations: () => Promise<void>;
  refreshAdminData: () => Promise<void>;
}

const ADMIN_ARTICLES_PAGE_SIZE = 25;

const AdminDataContext = createContext<AdminDataContextValue | null>(null);

export const AdminDataProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isStaff, isAdmin, isSuperAdmin } = useAuth();
  const { invalidatePublicCache } = useNewsData();

  const [articles, setArticles] = useState<Article[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [subcategories, setSubcategories] = useState<Subcategory[]>([]);
  const [reporters, setReporters] = useState<Reporter[]>([]);
  const [media, setMedia] = useState<MediaAsset[]>([]);
  const [breakingNews, setBreakingNews] = useState<BreakingNewsItem[]>([]);
  const [advertisements, setAdvertisements] = useState<Advertisement[]>([]);
  const [homepageSections, setHomepageSections] = useState<HomepageSection[]>([]);
  const [staticPages, setStaticPages] = useState<StaticPage[]>([]);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [invitations, setInvitations] = useState<StaffInvitation[]>([]);
  const [rbacAuditLogs, setRbacAuditLogs] = useState<RbacAuditLog[]>([]);
  const [rbacGuard, setRbacGuard] = useState<RbacGuard | null>(null);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hasMoreAdminArticles, setHasMoreAdminArticles] = useState(false);
  const [loadingMoreArticles, setLoadingMoreArticles] = useState(false);

  const lastArticleDocRef = useRef<QueryDocumentSnapshot<DocumentData> | null>(null);
  const loadedDomainsRef = useRef<Set<AdminLazyDomain>>(new Set());

  const fetchUsersBundle = useCallback(async () => {
    // Strictly Super Admin only: prevents normal Admin from reading private Gmail addresses or RBAC logs
    if (!isSuperAdmin) {
      setUsers([]);
      setInvitations([]);
      setRbacAuditLogs([]);
      setRbacGuard(null);
      return;
    }

    const usersSnap = await getDocs(query(collection(db, 'users'), limit(200)));
    const rawUsers = usersSnap.docs.map((d) => d.data() as UserProfile);

    // Load authoritative private emails from /users/{uid}/private/info (Super Admin only)
    const enriched = await Promise.all(
      rawUsers.map(async (u) => {
        try {
          const pSnap = await getDoc(doc(db, 'users', u.uid, 'private', 'info'));
          if (pSnap.exists()) {
            return { uid: u.uid, email: (pSnap.data() as UserPrivateInfo).email };
          }
        } catch {
          // Optional private doc
        }
        return null;
      })
    );
    const emailMap = new Map<string, string>();
    for (const item of enriched) {
      if (item?.email) emailMap.set(item.uid, item.email);
    }
    for (const u of rawUsers) {
      if (emailMap.has(u.uid)) {
        u.email = emailMap.get(u.uid);
      }
    }

    const [invResult, logResult, guardResult] = await Promise.allSettled([
      getDocs(query(collection(db, 'staffInvitations'), limit(200))),
      getDocs(query(collection(db, 'rbacAuditLogs'), orderBy('createdAt', 'desc'), limit(100))),
      getDoc(doc(db, 'systemGuards', 'rbac')),
    ]);

    if (invResult.status === 'fulfilled') {
      const invRows = invResult.value.docs
        .map((d) => d.data() as StaffInvitation)
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setInvitations(invRows);
    } else {
      console.warn('Staff invitations read skipped:', invResult.reason);
      setInvitations([]);
    }

    if (logResult.status === 'fulfilled') {
      setRbacAuditLogs(logResult.value.docs.map((d) => d.data() as RbacAuditLog));
    } else {
      console.warn('RBAC audit logs read skipped:', logResult.reason);
      setRbacAuditLogs([]);
    }

    if (guardResult.status === 'fulfilled' && guardResult.value.exists()) {
      setRbacGuard(guardResult.value.data() as RbacGuard);
    } else {
      setRbacGuard(null);
    }

    rawUsers.sort((a, b) => {
      const roleRank: Record<string, number> = {
        super_admin: 0,
        admin: 1,
        editor: 2,
        content_manager: 3,
        reporter: 4,
        reader: 5,
      };
      const ra = roleRank[a.role] ?? 9;
      const rb = roleRank[b.role] ?? 9;
      if (ra !== rb) return ra - rb;
      return (a.displayName || '').localeCompare(b.displayName || '');
    });
    setUsers(rawUsers);
  }, [isSuperAdmin]);

  const refreshUsersAndInvitations = useCallback(async () => {
    if (!isSuperAdmin) return;
    try {
      await fetchUsersBundle();
      loadedDomainsRef.current.add('users');
    } catch (err) {
      if (!isQuotaExceededError(err)) {
        console.warn('Failed to refresh users & invitations:', err);
      }
    }
  }, [fetchUsersBundle, isSuperAdmin]);

  const ensureLazyDomainLoaded = useCallback(
    async (domain: AdminLazyDomain) => {
      if (!isStaff || loadedDomainsRef.current.has(domain)) return;
      if (domain === 'users' && !isSuperAdmin) return;
      if (domain === 'activityLogs' && !isAdmin) return;

      loadedDomainsRef.current.add(domain);
      try {
        if (domain === 'media') {
          const snap = await getDocs(
            query(collection(db, 'media'), orderBy('createdAt', 'desc'), limit(80))
          );
          setMedia(snap.docs.map((d) => d.data() as MediaAsset));
        } else if (domain === 'advertisements') {
          const snap = await getDocs(query(collection(db, 'advertisements'), limit(50)));
          setAdvertisements(
            snap.docs
              .map((d) => d.data() as Advertisement)
              .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0))
          );
        } else if (domain === 'users') {
          await fetchUsersBundle();
        } else if (domain === 'activityLogs') {
          const snap = await getDocs(
            query(collection(db, 'activityLogs'), orderBy('createdAt', 'desc'), limit(100))
          );
          setActivityLogs(snap.docs.map((d) => d.data() as ActivityLog));
        }
      } catch (err) {
        loadedDomainsRef.current.delete(domain);
        if (!isQuotaExceededError(err)) {
          console.warn(`Admin lazy load skipped for ${domain}:`, err);
        }
      }
    },
    [fetchUsersBundle, isAdmin, isStaff, isSuperAdmin]
  );

  const refreshAdminData = useCallback(async () => {
    if (!isStaff) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    loadedDomainsRef.current.clear();

    try {
      // Spark-optimized admin load: fetch 25 most recent articles + core taxonomy (tab-lazy load media/ads/users/logs)
      const [
        artSnap,
        catSnap,
        subSnap,
        repSnap,
        brkSnap,
        secSnap,
        pgSnap,
        setSnap,
      ] = await Promise.all([
        getDocs(
          query(
            collection(db, 'articles'),
            orderBy('updatedAt', 'desc'),
            limit(ADMIN_ARTICLES_PAGE_SIZE)
          )
        ),
        getDocs(query(collection(db, 'categories'), limit(60))),
        getDocs(query(collection(db, 'subcategories'), limit(100))),
        getDocs(query(collection(db, 'reporters'), limit(60))),
        getDocs(query(collection(db, 'breakingNews'), limit(30))),
        getDocs(query(collection(db, 'homepageSections'), limit(30))),
        getDocs(query(collection(db, 'pages'), limit(30))),
        getDoc(doc(db, 'settings', 'public')),
      ]);

      lastArticleDocRef.current =
        artSnap.docs.length > 0 ? artSnap.docs[artSnap.docs.length - 1] : null;
      setHasMoreAdminArticles(artSnap.docs.length >= ADMIN_ARTICLES_PAGE_SIZE);

      setArticles(artSnap.docs.map((d) => d.data() as Article));
      setCategories(
        catSnap.docs
          .map((d) => d.data() as Category)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      );
      setSubcategories(
        subSnap.docs
          .map((d) => d.data() as Subcategory)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      );
      setReporters(
        repSnap.docs
          .map((d) => d.data() as Reporter)
          .sort((a, b) => a.name.localeCompare(b.name, 'hi'))
      );
      setBreakingNews(
        brkSnap.docs
          .map((d) => d.data() as BreakingNewsItem)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      );
      setHomepageSections(
        secSnap.docs
          .map((d) => d.data() as HomepageSection)
          .sort((a, b) => (a.order ?? 99) - (b.order ?? 99))
      );
      setStaticPages(pgSnap.docs.map((d) => d.data() as StaticPage));

      if (setSnap.exists()) {
        setSettings({ ...DEFAULT_SITE_SETTINGS, ...(setSnap.data() as SiteSettings) });
      }

      // Invalidate public browser cache without triggering an immediate redundant 556-doc public refetch
      invalidatePublicCache();
    } catch (err) {
      if (isQuotaExceededError(err)) {
        setError(
          'Firestore daily free-tier read quota is currently exhausted. Please retry after quota reset or switch to bharatstate-28972.'
        );
      } else {
        setError(err instanceof Error ? err.message : 'Unable to load CMS data.');
        try {
          handleFirestoreError(err, OperationType.LIST, 'admin_cms');
        } catch {
          // Structured error already logged
        }
      }
    } finally {
      setLoading(false);
    }
  }, [invalidatePublicCache, isStaff]);

  const loadMoreAdminArticles = useCallback(
    async (pageSize = ADMIN_ARTICLES_PAGE_SIZE) => {
      if (!isStaff || !lastArticleDocRef.current || loadingMoreArticles) return;
      setLoadingMoreArticles(true);
      try {
        const snap = await getDocs(
          query(
            collection(db, 'articles'),
            orderBy('updatedAt', 'desc'),
            startAfter(lastArticleDocRef.current),
            limit(pageSize)
          )
        );
        const incoming = snap.docs.map((d) => d.data() as Article);
        if (snap.docs.length > 0) {
          lastArticleDocRef.current = snap.docs[snap.docs.length - 1];
        }
        setHasMoreAdminArticles(snap.docs.length >= pageSize);
        setArticles((prev) => {
          const seen = new Set(prev.map((a) => a.id));
          const merged = [...prev];
          for (const item of incoming) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
      } catch (err) {
        if (!isQuotaExceededError(err)) {
          console.error('Failed to load next admin articles page:', err);
        }
      } finally {
        setLoadingMoreArticles(false);
      }
    },
    [isStaff, loadingMoreArticles]
  );

  useEffect(() => {
    void refreshAdminData();
  }, [refreshAdminData]);

  return (
    <AdminDataContext.Provider
      value={{
        articles,
        categories,
        subcategories,
        reporters,
        media,
        breakingNews,
        advertisements,
        homepageSections,
        staticPages,
        settings,
        users,
        invitations,
        rbacAuditLogs,
        rbacGuard,
        activityLogs,
        loading,
        error,
        hasMoreAdminArticles,
        loadingMoreArticles,
        loadMoreAdminArticles,
        ensureLazyDomainLoaded,
        refreshUsersAndInvitations,
        refreshAdminData,
      }}
    >
      {children}
    </AdminDataContext.Provider>
  );
};

export function useAdminData(): AdminDataContextValue {
  const ctx = useContext(AdminDataContext);
  if (!ctx) {
    throw new Error('useAdminData must be used inside AdminDataProvider');
  }
  return ctx;
}
