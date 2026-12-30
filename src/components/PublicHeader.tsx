import React, { useMemo, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router-dom';
import {
  BookOpen,
  Facebook,
  Instagram,
  Menu,
  Search,
  Share2,
  Shield,
  X,
  Youtube,
  Zap,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNewsData } from '../context/NewsDataContext';
import { formatHeaderMastheadDate } from '../lib/utils';
import { BRAND_LOGO_URL } from '../types/news';
import { PWAInstallButton } from './PWAControls';

export const PublicHeader: React.FC = () => {
  const { categories, articles, breakingNews, settings } = useNewsData();
  const { isStaff } = useAuth();
  const navigate = useNavigate();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [epaperOpen, setEpaperOpen] = useState(false);

  const mastheadDate = useMemo(() => formatHeaderMastheadDate(), []);

  const navCategories = useMemo(
    () => categories.filter((c) => c.isActive && c.showInNav).slice(0, 12),
    [categories]
  );

  const liveSuggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (q.length < 2) return [];
    return articles
      .filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.excerpt.toLowerCase().includes(q) ||
          (a.district || '').toLowerCase().includes(q) ||
          (a.tags || []).some((t) => t.toLowerCase().includes(q))
      )
      .slice(0, 5);
  }, [articles, searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = searchQuery.trim();
    if (!q) return;
    try {
      const prev = JSON.parse(localStorage.getItem('bs_recent_searches') || '[]') as string[];
      const next = [q, ...prev.filter((item) => item !== q)].slice(0, 6);
      localStorage.setItem('bs_recent_searches', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
    setSearchOpen(false);
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  const facebookHref = settings.facebookUrl || 'https://www.facebook.com/bharat.state.2025';
  const youtubeHref = settings.youtubeUrl || 'https://www.bharatstate.com';
  const instagramHref = settings.instagramUrl || 'https://www.facebook.com/bharat.state.2025';

  return (
    <>
      {/* A. Top Information Bar — Deep Maroon (#650D18) */}
      <div className="bg-[#650D18] text-white/95 text-xs border-b border-[#F5B51B]/30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-9 py-1.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-semibold text-white truncate">{mastheadDate.hi}</span>
            <span className="hidden md:inline text-[#F5B51B]/60" aria-hidden="true">
              |
            </span>
            <span className="hidden md:inline text-white/80 whitespace-nowrap">
              {mastheadDate.en}
            </span>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            <button
              type="button"
              onClick={() => setEpaperOpen(true)}
              className="inline-flex items-center gap-1.5 text-[#F5B51B] hover:text-white font-bold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>ई-पेपर</span>
            </button>

            <span className="hidden sm:inline text-white/25" aria-hidden="true">
              |
            </span>

            <div className="flex items-center gap-2.5">
              <a
                href={facebookHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Bharat State Facebook"
                className="text-white/90 hover:text-[#F5B51B] transition-colors"
              >
                <Facebook className="w-3.5 h-3.5" />
              </a>

              <a
                href={youtubeHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Bharat State YouTube"
                className="hidden sm:inline-flex text-white/90 hover:text-[#F5B51B] transition-colors"
              >
                <Youtube className="w-3.5 h-3.5" />
              </a>

              <a
                href={instagramHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Bharat State Instagram"
                className="hidden sm:inline-flex text-white/90 hover:text-[#F5B51B] transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
              </a>
            </div>

            <span className="hidden sm:inline text-white/25" aria-hidden="true">
              |
            </span>

            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-[#470810] border border-white/15 text-white hover:border-[#F5B51B] hover:text-[#F5B51B] font-semibold whitespace-nowrap shrink-0 transition-colors"
            >
              <Shield className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isStaff ? 'न्यूज़रूम CMS' : 'Admin Login'}</span>
              <span className="sm:hidden">एडमिन</span>
            </Link>
          </div>
        </div>
      </div>

      {/* B. Main Branding Header — Official Bharat State Masthead */}
      <div className="bg-white border-b border-[#E5E1DA]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 sm:py-4 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3.5 sm:gap-4 min-w-0 group">
            <img
              src={BRAND_LOGO_URL}
              alt="BHARAT STATE Official Globe Logo"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full object-cover ring-2 ring-[#B5121B] ring-offset-2 shrink-0 shadow-sm"
            />
            <div className="min-w-0">
              <div className="flex items-baseline gap-1.5 sm:gap-2 leading-none">
                <span className="font-editorial text-2xl sm:text-4xl font-bold tracking-tight text-[#B5121B] whitespace-nowrap">
                  भारत
                </span>
                <span className="text-xl sm:text-3xl font-black tracking-tight text-[#191919] whitespace-nowrap">
                  STATE
                </span>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <span className="hidden sm:inline-block w-6 h-0.5 bg-[#F5B51B] shrink-0" />
                <p className="text-[11px] sm:text-xs font-medium text-[#44403C] truncate">
                  {settings.taglineHi || 'सत्य, तथ्य और जनसरोकार की विश्वसनीय आवाज़।'}
                </p>
              </div>
            </div>
          </Link>

          {/* Right Masthead Actions */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <div className="hidden xl:flex items-center gap-5 text-sm font-semibold text-[#191919] pr-2">
              <Link
                to="/latest"
                className="hover:text-[#B5121B] transition-colors whitespace-nowrap shrink-0"
              >
                ताज़ा खबरें
              </Link>
              <Link
                to="/trending"
                className="hover:text-[#B5121B] transition-colors whitespace-nowrap shrink-0"
              >
                ट्रेंडिंग
              </Link>
              <Link
                to="/most-read"
                className="hover:text-[#B5121B] transition-colors whitespace-nowrap shrink-0"
              >
                सर्वाधिक पढ़ी गई
              </Link>
            </div>

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => {
                setSearchOpen((prev) => !prev);
                setMobileMenuOpen(false);
              }}
              aria-label="समाचार खोजें"
              aria-expanded={searchOpen}
              className={`inline-flex items-center justify-center gap-2 h-10 px-3 sm:px-3.5 border text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                searchOpen
                  ? 'bg-[#B5121B] border-[#B5121B] text-white'
                  : 'bg-[#F7F6F3] border-[#E5E1DA] text-[#191919] hover:border-[#B5121B] hover:text-[#B5121B]'
              }`}
            >
              {searchOpen ? <X className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              <span className="hidden sm:inline">खोजें</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen((prev) => !prev);
                setSearchOpen(false);
              }}
              aria-label="सभी श्रेणियां मेनू"
              aria-expanded={mobileMenuOpen}
              className={`inline-flex items-center justify-center gap-2 h-10 px-3 border text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                mobileMenuOpen
                  ? 'bg-[#650D18] border-[#650D18] text-white'
                  : 'bg-[#650D18] border-[#650D18] text-white hover:bg-[#B5121B] hover:border-[#B5121B]'
              }`}
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
              <span className="hidden sm:inline">मेनू</span>
            </button>
          </div>
        </div>
      </div>

      {/* C. Sticky Deep Red Navigation Bar (#B5121B) */}
      <header className="sticky top-0 z-40 shadow-[0_2px_10px_rgba(101,13,24,0.18)]">
        <nav aria-label="मुख्य समाचार श्रेणियां" className="bg-[#B5121B] text-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center overflow-x-auto no-scrollbar">
            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `px-3.5 sm:px-4 h-11 inline-flex items-center text-sm font-bold whitespace-nowrap shrink-0 border-b-[3px] transition-colors ${
                  isActive
                    ? 'bg-[#650D18] border-[#F5B51B] text-[#F5B51B]'
                    : 'border-transparent text-white hover:bg-[#8F0D14] hover:border-[#F5B51B]/70'
                }`
              }
            >
              होम
            </NavLink>

            {navCategories.map((cat) => (
              <NavLink
                key={cat.id}
                to={`/category/${cat.slug}`}
                className={({ isActive }) =>
                  `px-3.5 sm:px-4 h-11 inline-flex items-center text-sm font-semibold whitespace-nowrap shrink-0 border-b-[3px] transition-colors ${
                    isActive
                      ? 'bg-[#650D18] border-[#F5B51B] text-[#F5B51B]'
                      : 'border-transparent text-white/95 hover:bg-[#8F0D14] hover:text-white'
                  }`
                }
              >
                {cat.nameHi}
              </NavLink>
            ))}
          </div>
        </nav>

        {/* Expandable Search Panel */}
        {searchOpen && (
          <div className="bg-white border-b-2 border-[#B5121B] shadow-lg">
            <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4">
              <form onSubmit={handleSearchSubmit} className="flex items-center gap-2">
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="खबर, जिला (झाँसी, बांदा, लखनऊ, चित्रकूट), श्रेणी या रिपोर्टर खोजें..."
                  autoFocus
                  className="flex-1 h-11 px-4 text-sm text-[#191919] bg-[#F7F6F3] border border-[#E5E1DA] focus:outline-none focus:border-[#B5121B] focus:bg-white"
                />
                <button
                  type="submit"
                  className="h-11 px-6 bg-[#B5121B] text-white text-sm font-bold hover:bg-[#650D18] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  खोजें
                </button>
              </form>

              {liveSuggestions.length > 0 && (
                <div className="mt-3 border-t border-stone-200 pt-2 divide-y divide-stone-100">
                  {liveSuggestions.map((art) => (
                    <Link
                      key={art.id}
                      to={`/news/${art.slug}`}
                      onClick={() => setSearchOpen(false)}
                      className="flex items-center justify-between gap-3 py-2.5 text-sm text-[#191919] hover:text-[#B5121B] transition-colors"
                    >
                      <span className="truncate font-medium">{art.title}</span>
                      {art.district && (
                        <span className="text-xs text-[#650D18] font-semibold shrink-0">
                          {art.district}
                        </span>
                      )}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Full Responsive Navigation Drawer */}
        {mobileMenuOpen && (
          <div className="bg-white border-b-2 border-[#650D18] shadow-xl max-h-[78vh] overflow-y-auto">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 py-5 space-y-5">
              <div className="grid grid-cols-3 gap-2 pb-4 border-b border-stone-200 text-xs font-bold">
                <Link
                  to="/latest"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2.5 text-center bg-[#F7F6F3] border border-[#E5E1DA] text-[#191919] hover:border-[#B5121B] hover:text-[#B5121B]"
                >
                  ताज़ा खबरें
                </Link>
                <Link
                  to="/trending"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2.5 text-center bg-[#F7F6F3] border border-[#E5E1DA] text-[#191919] hover:border-[#B5121B] hover:text-[#B5121B]"
                >
                  ट्रेंडिंग
                </Link>
                <Link
                  to="/most-read"
                  onClick={() => setMobileMenuOpen(false)}
                  className="py-2.5 text-center bg-[#F7F6F3] border border-[#E5E1DA] text-[#191919] hover:border-[#B5121B] hover:text-[#B5121B]"
                >
                  सर्वाधिक पढ़ी
                </Link>
              </div>

              <div>
                <p className="text-xs font-bold text-[#650D18] mb-3">सभी समाचार श्रेणियां</p>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {categories.map((cat) => (
                    <Link
                      key={cat.id}
                      to={`/category/${cat.slug}`}
                      onClick={() => setMobileMenuOpen(false)}
                      className="px-3 py-2.5 text-sm font-semibold text-[#191919] bg-[#F7F6F3] hover:bg-[#B5121B] hover:text-white border border-[#E5E1DA] transition-colors"
                    >
                      {cat.nameHi}
                    </Link>
                  ))}
                </div>
              </div>

              <div className="pt-4 border-t border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs font-semibold text-stone-600">
                <div className="flex flex-wrap items-center gap-4">
                  <Link
                    to="/page/about-us"
                    onClick={() => setMobileMenuOpen(false)}
                    className="hover:text-[#B5121B]"
                  >
                    हमारे बारे में
                  </Link>
                  <Link
                    to="/page/contact-us"
                    onClick={() => setMobileMenuOpen(false)}
                    className="hover:text-[#B5121B]"
                  >
                    संपर्क करें
                  </Link>
                  <Link
                    to="/page/editorial-policy"
                    onClick={() => setMobileMenuOpen(false)}
                    className="hover:text-[#B5121B]"
                  >
                    संपादकीय नीति
                  </Link>
                  <Link
                    to="/page/advertise-with-us"
                    onClick={() => setMobileMenuOpen(false)}
                    className="hover:text-[#B5121B]"
                  >
                    विज्ञापन दें
                  </Link>
                </div>
                <Link
                  to="/admin"
                  onClick={() => setMobileMenuOpen(false)}
                  className="px-3.5 py-2 bg-[#650D18] text-[#F5B51B] hover:bg-[#B5121B] hover:text-white transition-colors"
                >
                  न्यूज़रूम एडमिन लॉगिन
                </Link>
              </div>
            </div>
          </div>
        )}
      </header>

      {/* D. Breaking News Ticker — Full-Width Red Broadcast Strip with Golden Highlight */}
      {breakingNews.length > 0 && (
        <div
          role="region"
          aria-label="ब्रेकिंग न्यूज़"
          className="bg-[#650D18] text-white border-b-2 border-[#B5121B]"
        >
          <div className="max-w-7xl mx-auto px-0 sm:px-6 h-10 flex items-center overflow-hidden">
            <div className="bg-[#F5B51B] text-[#470810] text-[11px] sm:text-xs font-black px-3 sm:px-4 h-full flex items-center gap-1.5 shrink-0 tracking-wide">
              <Zap className="w-3.5 h-3.5 fill-current shrink-0" />
              <span className="whitespace-nowrap">BREAKING NEWS</span>
            </div>
            <div className="w-1 h-full bg-[#B5121B] shrink-0" />
            <div className="flex-1 overflow-hidden pl-4">
              <div className="bs-ticker-track items-center gap-8 sm:gap-10">
                {[...breakingNews, ...breakingNews].map((item, idx) => (
                  <span
                    key={`${item.id}-${idx}`}
                    className="inline-flex items-center gap-4 text-xs sm:text-sm whitespace-nowrap"
                  >
                    {item.articleSlug ? (
                      <Link
                        to={`/news/${item.articleSlug}`}
                        className="text-white hover:text-[#F5B51B] transition-colors font-semibold"
                      >
                        {item.headline}
                      </Link>
                    ) : (
                      <span className="font-semibold text-white">{item.headline}</span>
                    )}
                    <span className="text-[#F5B51B] font-bold" aria-hidden="true">
                      ◆
                    </span>
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* E-Paper Modal */}
      {epaperOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
          onClick={() => setEpaperOpen(false)}
        >
          <div
            className="bg-white border-t-4 border-[#B5121B] shadow-2xl max-w-md w-full p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-stone-200 pb-3 mb-4">
              <div className="flex items-center gap-3">
                <img
                  src={BRAND_LOGO_URL}
                  alt="BHARAT STATE"
                  className="w-10 h-10 rounded-full object-cover ring-1 ring-[#B5121B]"
                />
                <div>
                  <h2 className="text-base font-bold text-[#191919]">भारत स्टेट ई-पेपर</h2>
                  <p className="text-xs text-stone-500">{mastheadDate.hi}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEpaperOpen(false)}
                className="p-1.5 text-stone-500 hover:text-[#B5121B] cursor-pointer"
                aria-label="बंद करें"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-sm text-stone-700 leading-relaxed mb-5">
              {settings.epaperNotice ||
                'भारत स्टेट डिजिटल ई-पेपर संस्करण शीघ्र ही दैनिक पीडीएफ रीडर के साथ उपलब्ध होगा।'}
            </p>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setEpaperOpen(false)}
                className="px-4 py-2 text-xs font-semibold border border-stone-300 text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                बंद करें
              </button>
              {settings.epaperUrl ? (
                <a
                  href={settings.epaperUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-[#B5121B] text-white hover:bg-[#650D18]"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>आज का संस्करण खोलें</span>
                </a>
              ) : (
                <Link
                  to="/latest"
                  onClick={() => setEpaperOpen(false)}
                  className="px-4 py-2 text-xs font-bold bg-[#B5121B] text-white hover:bg-[#650D18]"
                >
                  ताज़ा डिजिटल संस्करण पढ़ें
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
};
