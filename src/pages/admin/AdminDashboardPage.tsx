import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { applySEO } from '../../lib/seo';
import type { Article } from '../../types/news';
import { AdminDashboardOverview } from './AdminDashboardOverview';
import { AdminDataProvider, useAdminData } from './AdminDataContext';
import { AdminLayout, type AdminSectionId } from './AdminLayout';
import { AdminLoginGate } from './AdminLoginGate';
import {
  ActivityLogsPanel,
  AdvertisementsPanel,
  AnalyticsPanel,
  BackupMaintenancePanel,
  SEOSettingsPanel,
  WebsiteSettingsPanel,
} from './AdsAnalyticsSettingsPanels';
import { ArticleEditorPanel } from './ArticleEditorPanel';
import { BloggerMigrationPanel } from './BloggerMigrationPanel';
import {
  BreakingNewsPanel,
  FeaturedNewsPanel,
  HomepageManagementPanel,
  TrendingNewsPanel,
} from './EditorialCurationPanels';
import { MediaLibraryPanel } from './MediaLibraryPanel';
import { NewsManagementPanel } from './NewsManagementPanel';
import { ReportersPanel, UsersRolesPanel } from './ReportersAndUsersPanels';
import { CategoriesPanel, SubcategoriesPanel } from './TaxonomyPanels';

const AdminWorkspace: React.FC = () => {
  const [searchParams] = useSearchParams();
  const initialSection = (searchParams.get('section') as AdminSectionId) || 'dashboard';
  const [section, setSection] = useState<AdminSectionId>(initialSection);
  const [editingArticle, setEditingArticle] = useState<Article | null>(null);
  const { ensureLazyDomainLoaded } = useAdminData();

  useEffect(() => {
    applySEO({
      title: 'Newsroom CMS Dashboard — BHARAT STATE',
      description: 'Secure editorial newsroom CMS for BHARAT STATE.',
    });
  }, []);

  // Tab-lazy Firestore loading to protect Spark Plan daily read quota
  useEffect(() => {
    if (section === 'media' || section === 'editor') {
      void ensureLazyDomainLoaded('media');
    } else if (section === 'ads') {
      void ensureLazyDomainLoaded('advertisements');
    } else if (section === 'users') {
      void ensureLazyDomainLoaded('users');
      void ensureLazyDomainLoaded('activityLogs');
    } else if (section === 'logs') {
      void ensureLazyDomainLoaded('activityLogs');
    } else if (section === 'backup') {
      void ensureLazyDomainLoaded('media');
      void ensureLazyDomainLoaded('advertisements');
      void ensureLazyDomainLoaded('users');
      void ensureLazyDomainLoaded('activityLogs');
    }
  }, [ensureLazyDomainLoaded, section]);

  const handleEditArticle = (art: Article) => {
    setEditingArticle(art);
    setSection('editor');
  };

  const handleSelectSection = (next: AdminSectionId) => {
    if (next === 'editor' && section !== 'editor') {
      setEditingArticle(null);
    }
    setSection(next);
  };

  return (
    <AdminLayout activeSection={section} onSelectSection={handleSelectSection}>
      {section === 'dashboard' && (
        <AdminDashboardOverview
          onNavigate={handleSelectSection}
          onEditArticle={handleEditArticle}
        />
      )}
      {section === 'news' && (
        <NewsManagementPanel
          onEditArticle={handleEditArticle}
          onCreateNew={() => {
            setEditingArticle(null);
            setSection('editor');
          }}
        />
      )}
      {section === 'editor' && (
        <ArticleEditorPanel
          editingArticle={editingArticle}
          onSaved={() => {
            setEditingArticle(null);
            setSection('news');
          }}
          onCancel={() => {
            setEditingArticle(null);
            setSection('news');
          }}
        />
      )}
      {section === 'categories' && <CategoriesPanel />}
      {section === 'subcategories' && <SubcategoriesPanel />}
      {section === 'reporters' && <ReportersPanel />}
      {section === 'users' && <UsersRolesPanel />}
      {section === 'media' && <MediaLibraryPanel />}
      {section === 'breaking' && <BreakingNewsPanel />}
      {section === 'featured' && <FeaturedNewsPanel />}
      {section === 'trending' && <TrendingNewsPanel />}
      {section === 'ads' && <AdvertisementsPanel />}
      {section === 'homepage' && <HomepageManagementPanel />}
      {section === 'seo' && <SEOSettingsPanel />}
      {section === 'settings' && <WebsiteSettingsPanel />}
      {section === 'analytics' && <AnalyticsPanel />}
      {section === 'logs' && <ActivityLogsPanel />}
      {section === 'migration' && <BloggerMigrationPanel />}
      {section === 'backup' && <BackupMaintenancePanel />}
    </AdminLayout>
  );
};

export const AdminDashboardPage: React.FC = () => {
  return (
    <AdminLoginGate>
      <AdminDataProvider>
        <AdminWorkspace />
      </AdminDataProvider>
    </AdminLoginGate>
  );
};
