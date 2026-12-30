import React from 'react';
import { Link } from 'react-router-dom';
import { Facebook, Globe, Instagram, Youtube } from 'lucide-react';
import { useNewsData } from '../context/NewsDataContext';
import { BRAND_LOGO_URL } from '../types/news';

const INSTITUTIONAL_LINKS = [
  { slug: 'about-us', label: 'हमारे बारे में (About Us)' },
  { slug: 'contact-us', label: 'संपर्क करें (Contact Us)' },
  { slug: 'editorial-policy', label: 'संपादकीय नीति' },
  { slug: 'privacy-policy', label: 'गोपनीयता नीति' },
  { slug: 'terms-and-conditions', label: 'नियम एवं शर्तें' },
  { slug: 'disclaimer', label: 'अस्वीकरण (Disclaimer)' },
  { slug: 'advertise-with-us', label: 'विज्ञापन दें (Advertise)' },
  { slug: 'grievance-redressal', label: 'शिकायत निवारण' },
  { slug: 'corrections-policy', label: 'सुधार नीति' },
  { slug: 'ownership-and-management', label: 'स्वामित्व एवं प्रबंधन' },
];

export const PublicFooter: React.FC = () => {
  const { categories, settings } = useNewsData();
  const year = new Date().getFullYear();

  const facebookHref = settings.facebookUrl || 'https://www.facebook.com/bharat.state.2025';
  const youtubeHref = settings.youtubeUrl || 'https://www.bharatstate.com';
  const instagramHref = settings.instagramUrl || 'https://www.facebook.com/bharat.state.2025';

  return (
    <footer className="bg-[#650D18] text-white/90 mt-14">
      {/* Deep Red + Gold Top Broadcast Ribbon */}
      <div className="h-1.5 bg-[#B5121B]" />
      <div className="h-0.5 bg-[#F5B51B]" />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-10 border-b border-white/15">
          {/* Brand Identity Column */}
          <div className="md:col-span-4 space-y-4">
            <Link to="/" className="inline-flex items-center gap-3.5">
              <img
                src={BRAND_LOGO_URL}
                alt="BHARAT STATE Logo"
                className="w-14 h-14 rounded-full object-cover ring-2 ring-[#F5B51B]/80 shrink-0"
              />
              <div>
                <div className="flex items-baseline gap-1.5 leading-none">
                  <span className="font-editorial text-2xl font-bold text-white">भारत</span>
                  <span className="text-2xl font-black tracking-tight text-[#F5B51B]">STATE</span>
                </div>
                <p className="text-xs text-white/75 mt-1">www.bharatstate.com</p>
              </div>
            </Link>

            <p className="text-sm text-white/80 leading-relaxed">
              {settings.taglineHi || 'सत्य, तथ्य और जनसरोकार की विश्वसनीय आवाज़।'} उत्तर प्रदेश, बुंदेलखंड, देश और दुनिया की प्रामाणिक, निष्पक्ष और जमीनी डिजिटल पत्रकारिता।
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href={facebookHref}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-bold bg-[#B5121B] text-white hover:bg-[#F5B51B] hover:text-[#470810] transition-colors"
              >
                <Facebook className="w-3.5 h-3.5" />
                <span>Facebook</span>
              </a>
              <a
                href={youtubeHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Bharat State YouTube"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#470810] border border-white/15 text-white hover:border-[#F5B51B] hover:text-[#F5B51B] transition-colors"
              >
                <Youtube className="w-3.5 h-3.5" />
                <span>YouTube</span>
              </a>
              <a
                href={instagramHref}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Bharat State Instagram"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#470810] border border-white/15 text-white hover:border-[#F5B51B] hover:text-[#F5B51B] transition-colors"
              >
                <Instagram className="w-3.5 h-3.5" />
                <span>Instagram</span>
              </a>
              <a
                href={settings.websiteUrl || 'https://www.bharatstate.com'}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#470810] border border-white/15 text-white hover:border-[#F5B51B] hover:text-[#F5B51B] transition-colors"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>Website</span>
              </a>
            </div>
          </div>

          {/* News Categories Column */}
          <div className="md:col-span-4">
            <h3 className="text-sm font-bold text-[#F5B51B] mb-4 pb-2 border-b border-white/15">
              प्रमुख समाचार श्रेणियां
            </h3>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              {categories.slice(0, 16).map((cat) => (
                <li key={cat.id}>
                  <Link
                    to={`/category/${cat.slug}`}
                    className="text-white/85 hover:text-[#F5B51B] transition-colors"
                  >
                    {cat.nameHi}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          {/* Institutional & Policy Pages */}
          <div className="md:col-span-4">
            <h3 className="text-sm font-bold text-[#F5B51B] mb-4 pb-2 border-b border-white/15">
              संस्थान एवं नीतियां
            </h3>
            <ul className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-sm">
              {INSTITUTIONAL_LINKS.map((item) => (
                <li key={item.slug}>
                  <Link
                    to={`/page/${item.slug}`}
                    className="text-white/85 hover:text-[#F5B51B] transition-colors"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Bottom Copyright Strip (#470810) */}
      <div className="bg-[#470810] border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-white/75">
          <p>
            © {year} <strong className="text-white">BHARAT STATE (भारत स्टेट)</strong>. सर्वाधिकार सुरक्षित।
          </p>
          <div className="flex flex-wrap items-center gap-4">
            <a href="/sitemap.xml" className="hover:text-[#F5B51B] transition-colors">
              XML Sitemap
            </a>
            <a href="/news-sitemap.xml" className="hover:text-[#F5B51B] transition-colors">
              News Sitemap
            </a>
            <a href="/robots.txt" className="hover:text-[#F5B51B] transition-colors">
              Robots.txt
            </a>
            <Link to="/admin" className="text-[#F5B51B] font-semibold hover:underline">
              Newsroom CMS
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
