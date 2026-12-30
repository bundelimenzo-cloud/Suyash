import React, { useState } from 'react';
import { BRAND_LOGO_URL } from '../types/news';

interface EditorialImageProps {
  src?: string;
  alt: string;
  className?: string;
  aspectClass?: string;
  priority?: boolean;
}

export const EditorialImage: React.FC<EditorialImageProps> = ({
  src,
  alt,
  className = '',
  aspectClass = 'aspect-video',
  priority = false,
}) => {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`${aspectClass} ${className} bg-gradient-to-br from-[#6B0F1A] via-[#8F121B] to-[#3B070E] flex flex-col items-center justify-center p-4 text-center select-none`}
      >
        <img
          src={BRAND_LOGO_URL}
          alt="BHARAT STATE"
          className="w-12 h-12 rounded-full object-cover opacity-90 mb-2"
        />
        <span className="text-[11px] font-semibold tracking-wider text-white/80 line-clamp-1">
          BHARAT STATE
        </span>
      </div>
    );
  }

  return (
    <div className={`${aspectClass} overflow-hidden bg-stone-200 ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        loading={priority ? 'eager' : 'lazy'}
        onError={() => setFailed(true)}
        className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-[1.02]"
      />
    </div>
  );
};
