import React from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, Megaphone } from 'lucide-react';
import { useNewsData } from '../context/NewsDataContext';
import type { AdPosition } from '../types/news';
import { BRAND_LOGO_URL } from '../types/news';

interface AdSlotProps {
  position: AdPosition;
  className?: string;
  showHouseFallback?: boolean;
}

export const AdSlot: React.FC<AdSlotProps> = ({
  position,
  className = '',
  showHouseFallback = false,
}) => {
  const { advertisements, settings, trackAdClick } = useNewsData();

  const today = new Date().toISOString().split('T')[0];
  const matchingAd = advertisements.find((ad) => {
    if (!ad.isActive || ad.position !== position) return false;
    if (ad.startDate && ad.startDate > today) return false;
    if (ad.endDate && ad.endDate < today) return false;
    return true;
  });

  if (!matchingAd) {
    if (!showHouseFallback) return null;

    return (
      <aside aria-label="Advertisement Space" className={`w-full ${className}`}>
        <div className="bg-white border border-[#E5E1DA] shadow-[0_1px_3px_rgba(25,25,25,0.05)] overflow-hidden">
          <div className="px-4 py-1.5 bg-[#F7F6F3] border-b border-[#E5E1DA] flex items-center justify-between text-[11px] font-semibold text-stone-500">
            <span>विज्ञापन स्थान</span>
            <span>Advertisement</span>
          </div>
          <div className="p-5 bg-gradient-to-br from-[#650D18] to-[#470810] text-white text-center space-y-3">
            <img
              src={BRAND_LOGO_URL}
              alt="BHARAT STATE"
              className="w-12 h-12 rounded-full object-cover mx-auto ring-2 ring-[#F5B51B]"
            />
            <div>
              <p className="text-[11px] font-bold text-[#F5B51B] tracking-wide">
                BHARAT STATE DIGITAL NETWORK
              </p>
              <h3 className="font-editorial text-lg font-bold text-white mt-1 leading-snug">
                उत्तर प्रदेश और बुंदेलखंड के पाठकों तक पहुँचाएं अपना संदेश
              </h3>
              <p className="text-xs text-white/80 mt-1.5 leading-relaxed">
                डिजिटल बैनर, ब्रांड कैंपेन और क्षेत्रीय विज्ञापन स्लॉट उपलब्ध हैं।
              </p>
            </div>
            <Link
              to="/page/advertise-with-us"
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-[#F5B51B] text-[#470810] text-xs font-extrabold hover:bg-white transition-colors"
            >
              <Megaphone className="w-3.5 h-3.5" />
              <span>विज्ञापन के लिए संपर्क करें</span>
            </Link>
          </div>
        </div>
      </aside>
    );
  }

  const isBanner =
    position === 'homepage_top' ||
    position === 'homepage_middle' ||
    position === 'article_top' ||
    position === 'article_middle' ||
    position === 'article_bottom' ||
    position === 'footer';

  return (
    <aside aria-label="Advertisement" className={`w-full ${className}`}>
      <div className="border border-[#E5E1DA] bg-white p-3 shadow-[0_1px_3px_rgba(25,25,25,0.05)]">
        <div className="flex items-center justify-between text-[11px] text-stone-400 mb-2">
          <span>विज्ञापन · Advertisement</span>
          <span className="truncate max-w-[180px]">{matchingAd.advertiserName}</span>
        </div>

        {matchingAd.imageUrl ? (
          <a
            href={matchingAd.destinationUrl || '#'}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={() => void trackAdClick(matchingAd)}
            className="block overflow-hidden"
          >
            <img
              src={matchingAd.imageUrl}
              alt={matchingAd.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              className={`w-full object-cover ${isBanner ? 'max-h-28' : 'max-h-72'}`}
            />
          </a>
        ) : matchingAd.adSenseSlot && settings.adSensePublisherId ? (
          <div className="bg-[#F7F6F3] border border-dashed border-stone-300 py-5 px-4 text-center text-xs text-stone-500">
            Google AdSense Slot: <span className="font-mono">{matchingAd.adSenseSlot}</span>
          </div>
        ) : (
          <a
            href={matchingAd.destinationUrl || '#'}
            target="_blank"
            rel="noopener noreferrer sponsored"
            onClick={() => void trackAdClick(matchingAd)}
            className="flex items-center justify-between gap-4 bg-[#F7F6F3] hover:bg-stone-100 p-4 transition-colors"
          >
            <div>
              <p className="text-sm font-bold text-[#191919]">{matchingAd.title}</p>
              <p className="text-xs text-stone-600 mt-0.5">{matchingAd.advertiserName}</p>
            </div>
            <ExternalLink className="w-4 h-4 text-[#B5121B] shrink-0" />
          </a>
        )}
      </div>
    </aside>
  );
};
