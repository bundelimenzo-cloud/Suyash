import React, { useEffect, useMemo } from 'react';
import { Link, useParams } from 'react-router-dom';
import { DEFAULT_STATIC_PAGES } from '../lib/defaultSeedData';
import { useNewsData } from '../context/NewsDataContext';
import { applySEO } from '../lib/seo';
import { formatHindiDate, sanitizeRichHtml } from '../lib/utils';

export const StaticInfoPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const { staticPages, settings } = useNewsData();

  const page = useMemo(() => {
    const fromDb = staticPages.find((p) => p.slug === slug);
    if (fromDb) return fromDb;
    const fallback = DEFAULT_STATIC_PAGES.find((p) => p.slug === slug);
    return fallback
      ? { ...fallback, isPublished: true, seoTitle: `${fallback.titleHi} — BHARAT STATE`, seoDescription: '' }
      : null;
  }, [slug, staticPages]);

  useEffect(() => {
    if (page) {
      applySEO({
        title: page.seoTitle || `${page.titleHi} — BHARAT STATE`,
        description: page.seoDescription || `${page.titleEn} — BHARAT STATE Digital Media Network`,
      });
    }
  }, [page]);

  if (!page) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
        <div className="bg-white border border-stone-200 p-10">
          <h1 className="font-editorial text-2xl font-bold text-[#141211] mb-2">
            पृष्ठ नहीं मिला
          </h1>
          <Link to="/" className="inline-block mt-4 px-5 py-2.5 bg-[#C41219] text-white text-sm font-semibold">
            होमपेज पर जाएँ
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <div className="bg-white border border-stone-200 p-6 sm:p-10">
        <p className="text-xs font-bold uppercase tracking-wider text-[#C41219] mb-1">
          {page.titleEn}
        </p>
        <h1 className="font-editorial text-3xl sm:text-4xl font-bold text-[#141211] pb-4 border-b border-stone-200">
          {page.titleHi}
        </h1>

        <div
          className="bs-article-prose mt-6"
          dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(page.content) }}
        />

        {/* Dynamic Configurable Institutional Details from Admin Website Settings */}
        {(slug === 'contact-us' ||
          slug === 'grievance-redressal' ||
          slug === 'ownership-and-management' ||
          slug === 'advertise-with-us') && (
          <div className="mt-8 pt-6 border-t border-stone-200 bg-[#FAF9F7] p-5 space-y-3 text-sm text-stone-700">
            <h2 className="font-editorial text-lg font-bold text-[#6B0F1A]">
              आधिकारिक एवं संपादकीय विवरण
            </h2>
            <p>
              <strong>वेबसाइट:</strong>{' '}
              <a
                href={settings.websiteUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C41219] underline"
              >
                {settings.websiteUrl}
              </a>
            </p>
            <p>
              <strong>आधिकारिक फेसबुक पेज:</strong>{' '}
              <a
                href={settings.facebookUrl || 'https://www.facebook.com/bharat.state.2025'}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#C41219] underline"
              >
                {settings.facebookUrl || 'https://www.facebook.com/bharat.state.2025'}
              </a>
            </p>
            {settings.contactEmail && (
              <p>
                <strong>आधिकारिक ईमेल:</strong> {settings.contactEmail}
              </p>
            )}
            {settings.editorialDeskInfo && (
              <p>
                <strong>संपादकीय डेस्क:</strong> {settings.editorialDeskInfo}
              </p>
            )}
            {slug === 'grievance-redressal' && settings.grievanceOfficerInfo && (
              <p>
                <strong>शिकायत निवारण अधिकारी:</strong> {settings.grievanceOfficerInfo}
              </p>
            )}
            {slug === 'ownership-and-management' && settings.ownershipDetails && (
              <p>
                <strong>स्वामित्व एवं प्रबंधन:</strong> {settings.ownershipDetails}
              </p>
            )}
          </div>
        )}

        {'updatedAt' in page && page.updatedAt && (
          <p className="mt-8 pt-4 border-t border-stone-100 text-xs text-stone-400">
            अंतिम अद्यतन: {formatHindiDate(page.updatedAt, true)}
          </p>
        )}
      </div>
    </div>
  );
};
