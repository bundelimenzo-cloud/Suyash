import React, { useState } from 'react';
import { Download, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className={`inline-flex items-center gap-1.5 font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
          compact
            ? 'px-3 py-1.5 text-xs bg-[#D99B00] text-[#141211] hover:bg-[#F5C542]'
            : 'px-3.5 py-2 text-xs bg-[#6B0F1A] text-white hover:bg-[#4A0911]'
        }`}
      >
        <Download className="w-3.5 h-3.5" />
        <span>ऐप इंस्टॉल करें</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-stone-300 text-stone-800 hover:bg-stone-100 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Install App</span>
        </button>

        {showIOSGuide && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-sm bg-white border border-stone-200 p-6">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-base font-bold text-[#141211]">
                  BHARAT STATE ऐप इंस्टॉल करें (iOS)
                </h3>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="text-sm text-stone-700 space-y-2 list-decimal pl-5 mb-5">
                <li>Safari के नीचे मौजूद <strong>Share</strong> आइकन पर टैप करें।</li>
                <li>नीचे स्क्रॉल करके <strong>Add to Home Screen</strong> चुनें।</li>
                <li><strong>Add</strong> पर टैप करें।</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full py-2.5 bg-[#C41219] text-white text-sm font-semibold hover:bg-[#9B0E14] cursor-pointer"
              >
                ठीक है
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 bg-[#6B0F1A] text-white px-4 py-2 text-xs font-medium shadow-md border border-[#D99B00]/50"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#F5C542]" />
      <span>ऑफ़लाइन मोड — इंटरनेट कनेक्शन उपलब्ध नहीं है।</span>
    </div>
  );
};
