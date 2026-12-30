import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Database,
  ExternalLink,
  FilePlus2,
  Flame,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Layers,
  LayoutDashboard,
  LayoutTemplate,
  LogOut,
  Megaphone,
  Menu,
  Newspaper,
  Settings,
  Star,
  TrendingUp,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { BRAND_LOGO_URL } from '../../types/news';

export type AdminSectionId =
  | 'dashboard'
  | 'news'
  | 'editor'
  | 'categories'
  | 'subcategories'
  | 'reporters'
  | 'users'
  | 'media'
  | 'breaking'
  | 'featured'
  | 'trending'
  | 'ads'
  | 'homepage'
  | 'seo'
  | 'settings'
  | 'analytics'
  | 'logs'
  | 'migration'
  | 'backup';

interface NavItem {
  id: AdminSectionId;
  label: string;
  icon: React.FC<{ className?: string }>;
  minAccess: 'staff' | 'editor' | 'content' | 'admin';
}

const SIDEBAR_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard, minAccess: 'staff' },
  { id: 'news', label: 'News Management', icon: Newspaper, minAccess: 'staff' },
  { id: 'editor', label: 'Add New News', icon: FilePlus2, minAccess: 'staff' },
  { id: 'categories', label: 'Categories', icon: FolderTree, minAccess: 'admin' },
  { id: 'subcategories', label: 'Subcategories', icon: Layers, minAccess: 'admin' },
  { id: 'reporters', label: 'Reporters', icon: UserCheck, minAccess: 'admin' },
  { id: 'users', label: 'Users & Roles', icon: Users, minAccess: 'admin' },
  { id: 'media', label: 'Media Library', icon: ImageIcon, minAccess: 'staff' },
  { id: 'breaking', label: 'Breaking News', icon: Flame, minAccess: 'content' },
  { id: 'featured', label: 'Featured News', icon: Star, minAccess: 'content' },
  { id: 'trending', label: 'Trending News', icon: TrendingUp, minAccess: 'content' },
  { id: 'ads', label: 'Advertisement Mgmt', icon: Megaphone, minAccess: 'admin' },
  { id: 'homepage', label: 'Homepage Mgmt', icon: LayoutTemplate, minAccess: 'content' },
  { id: 'seo', label: 'SEO Settings', icon: Globe, minAccess: 'admin' },
  { id: 'settings', label: 'Website Settings', icon: Settings, minAccess: 'admin' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, minAccess: 'staff' },
  { id: 'logs', label: 'Activity Logs', icon: Activity, minAccess: 'admin' },
  { id: 'migration', label: 'Blogger Migration', icon: Database, minAccess: 'admin' },
  { id: 'backup', label: 'Backup & Maintenance', icon: Database, minAccess: 'admin' },
];

interface AdminLayoutProps {
  activeSection: AdminSectionId;
  onSelectSection: (section: AdminSectionId) => void;
  children: React.ReactNode;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  activeSection,
  onSelectSection,
  children,
}) => {
  const { profile, firebaseUser, role, isAdmin, isEditor, isContentManager, signOut } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const visibleItems = SIDEBAR_ITEMS.filter((item) => {
    if (item.minAccess === 'staff') return true;
    if (item.minAccess === 'editor') return isEditor;
    if (item.minAccess === 'content') return isEditor || isContentManager;
    if (item.minAccess === 'admin') return isAdmin;
    return false;
  });

  const currentItem = SIDEBAR_ITEMS.find((i) => i.id === activeSection);

  return (
    <div className="min-h-screen bg-[#F5F4F2] flex text-[#141211]">
      {/* Desktop Collapsible Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-[#181312] text-stone-300 border-r border-stone-800 shrink-0 transition-all duration-200 ${
          collapsed ? 'w-16' : 'w-64'
        }`}
      >
        <div className="h-16 px-3 flex items-center justify-between border-b border-stone-800">
          {!collapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={BRAND_LOGO_URL}
                alt="BHARAT STATE"
                className="w-9 h-9 rounded-full object-cover shrink-0"
              />
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white truncate">BHARAT STATE</p>
                <p className="text-[10px] text-[#F5C542] tracking-wider uppercase">Newsroom CMS</p>
              </div>
            </div>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 text-stone-400 hover:text-white mx-auto cursor-pointer"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={collapsed ? item.label : undefined}
                onClick={() => onSelectSection(item.id)}
                className={`w-full flex items-center gap-3 px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#C41219] text-white'
                    : 'text-stone-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-stone-800">
          {!collapsed && (
            <div className="mb-2.5 px-1">
              <p className="text-xs font-semibold text-white truncate">
                {profile?.displayName || firebaseUser?.displayName || 'Staff'}
              </p>
              <p className="text-[11px] text-[#F5C542] uppercase tracking-wide">{role}</p>
            </div>
          )}
          <button
            type="button"
            onClick={() => void signOut()}
            className="w-full flex items-center justify-center gap-2 px-2.5 py-2 text-xs font-semibold text-stone-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-[#181312] text-stone-300 flex flex-col h-full">
            <div className="h-16 px-4 flex items-center justify-between border-b border-stone-800">
              <div className="flex items-center gap-2.5">
                <img src={BRAND_LOGO_URL} alt="BHARAT STATE" className="w-8 h-8 rounded-full object-cover" />
                <span className="text-sm font-bold text-white">BHARAT STATE CMS</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileOpen(false)}
                className="p-1 text-stone-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
              {visibleItems.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectSection(item.id);
                      setMobileOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-xs font-medium ${
                      active ? 'bg-[#C41219] text-white' : 'text-stone-300 hover:bg-white/5'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-3 border-t border-stone-800">
              <button
                type="button"
                onClick={() => void signOut()}
                className="w-full flex items-center justify-center gap-2 py-2 text-xs font-semibold text-white bg-white/10"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/50" onClick={() => setMobileOpen(false)} />
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Workspace Header */}
        <header className="h-16 bg-white border-b border-stone-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 border border-stone-200 text-stone-700"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs sm:text-sm min-w-0">
              <span className="text-stone-400 font-medium hidden sm:inline">CMS</span>
              <span className="text-stone-300 hidden sm:inline">/</span>
              <h1 className="font-sans font-bold text-[#141211] truncate">
                {currentItem?.label || 'Dashboard'}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onSelectSection('editor')}
              className="px-3.5 py-2 bg-[#C41219] hover:bg-[#9B0E14] text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              + Add News
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-2 border border-stone-300 text-xs font-semibold text-stone-700 hover:border-[#141211] whitespace-nowrap shrink-0"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">View Site</span>
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
