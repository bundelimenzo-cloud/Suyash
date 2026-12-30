import React from 'react';
import { Link } from 'react-router-dom';
import { Info, Shield } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useNewsData } from '../context/NewsDataContext';
import { BRAND_LOGO_URL } from '../types/news';
import { AdSlot } from './AdSlot';
import { OfflineIndicator } from './PWAControls';
import { PublicFooter } from './PublicFooter';
import { PublicHeader } from './PublicHeader';

export const PublicLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings, isDemoMode, isStagingPreview, articles } = useNewsData();
  const { isStaff } = useAuth();

  if (settings.maintenanceMode && !isStaff) {
    return (
      <div className="min-h-screen bg-[#F7F6F3] flex items-center justify-center p-6">
        <div className="max-w-lg w-full bg-white border-t-4 border-[#B5121B] shadow-md p-8 text-center">
          <img
            src={BRAND_LOGO_URL}
            alt="BHARAT STATE"
            className="w-20 h-20 rounded-full mx-auto mb-4 object-cover ring-2 ring-[#B5121B]"
          />
          <h1 className="font-editorial text-2xl font-bold text-[#650D18] mb-2">
            भारत स्टेट — रखरखाव कार्य प्रगति पर है
          </h1>
          <p className="text-sm text-stone-600 leading-relaxed mb-6">
            हम अपने डिजिटल समाचार मंच को और तेज़ व सुरक्षित बनाने के लिए तकनीकी अद्यतन कर रहे हैं। कृपया कुछ समय बाद पुनः पधारें।
          </p>
          <Link
            to="/admin"
            className="inline-block px-5 py-2.5 bg-[#B5121B] text-white text-xs font-bold hover:bg-[#650D18]"
          >
            एडमिन लॉगिन
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F6F3] text-[#191919]">
      <PublicHeader />

      {/* Development-Only Discreet Staging / Demo Indicator (disappears automatically once articles are written to Firestore) */}
      {isStagingPreview && (
        <div className="bg-[#FFF7E0] border-b border-[#F5B51B]/70 text-[#470810]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Info className="w-3.5 h-3.5 text-[#B5121B] shrink-0" />
              <span className="font-bold text-[#B5121B] whitespace-nowrap">
                BLOGGER ARCHIVE PREVIEW ({articles.length} लेख):
              </span>
              <span className="text-[#470810]/90">
                आपके मूल ब्लॉगर फ़ीड के {articles.length} समाचार प्रीव्यू में दिख रहे हैं। Firestore में स्थायी रूप से इम्पोर्ट करने के लिए एडमिन पैनल में साइन-इन करें।
              </span>
            </div>
            <Link
              to="/admin?section=migration"
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#650D18] text-[#F5B51B] font-bold hover:bg-[#B5121B] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Shield className="w-3 h-3" />
              <span>Firestore में इम्पोर्ट शुरू करें →</span>
            </Link>
          </div>
        </div>
      )}

      {isDemoMode && (
        <div className="bg-[#FFF7E0] border-b border-[#F5B51B]/60 text-[#470810]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <Info className="w-3.5 h-3.5 text-[#B5121B] shrink-0" />
              <span className="font-bold text-[#B5121B] whitespace-nowrap">
                DEMO CONTENT PREVIEW:
              </span>
              <span className="text-[#470810]/90">
                यह डेवलपमेंट प्रीव्यू के लिए प्रतीकात्मक डेमो सामग्री है। लाइव समाचार प्रकाशित होते ही यह स्वचालित रूप से वास्तविक खबरों से बदल जाएगी।
              </span>
            </div>
            <Link
              to="/admin"
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#650D18] text-[#F5B51B] font-bold hover:bg-[#B5121B] hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              <Shield className="w-3 h-3" />
              <span>एडमिन पैनल से लाइव समाचार प्रकाशित करें</span>
            </Link>
          </div>
        </div>
      )}

      <main className="flex-1 w-full">{children}</main>

      <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 mt-10">
        <AdSlot position="footer" />
      </div>
      <PublicFooter />
      <OfflineIndicator />
    </div>
  );
};
