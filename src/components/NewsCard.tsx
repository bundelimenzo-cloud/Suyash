import React from 'react';
import { Link } from 'react-router-dom';
import { Clock, Play } from 'lucide-react';
import { useNewsData } from '../context/NewsDataContext';
import { formatHindiDate, formatRelativeHindiTime } from '../lib/utils';
import type { Article } from '../types/news';
import { EditorialImage } from './EditorialImage';

interface CardProps {
  article: Article;
  priority?: boolean;
}

export const LeadHeroCard: React.FC<CardProps> = ({ article, priority = true }) => {
  const { getCategoryById } = useNewsData();
  const cat = getCategoryById(article.primaryCategoryId);

  return (
    <article className="group bg-white border border-[#E5E1DA] shadow-[0_2px_10px_rgba(25,25,25,0.06)] hover:shadow-[0_10px_28px_rgba(101,13,24,0.12)] transition-shadow flex flex-col h-full">
      <Link to={`/news/${article.slug}`} className="block relative overflow-hidden">
        <EditorialImage
          src={article.featuredImage}
          alt={article.featuredImageAlt || article.title}
          aspectClass="aspect-[16/10]"
          priority={priority}
        />
        <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none" />
        <div className="absolute bottom-3 left-3 flex items-center gap-2">
          <span className="bg-[#B5121B] text-white text-xs font-bold px-3 py-1 tracking-wide shadow-sm">
            {cat?.nameHi || 'प्रमुख समाचार'}
          </span>
          {article.isExclusive && (
            <span className="bg-[#F5B51B] text-[#470810] text-xs font-extrabold px-2.5 py-1">
              विशेष
            </span>
          )}
        </div>
        {article.videoUrl && (
          <span
            aria-label="Video story"
            className="absolute bottom-3 right-3 w-11 h-11 bg-[#B5121B] text-[#F5B51B] flex items-center justify-center shadow-md"
          >
            <Play className="w-5 h-5 fill-current" />
          </span>
        )}
      </Link>

      <div className="p-5 sm:p-6 flex flex-col flex-1 justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B6661] mb-2.5">
            {article.district && (
              <>
                <span className="font-bold text-[#650D18]">{article.district}</span>
                <span aria-hidden="true">·</span>
              </>
            )}
            <span>{formatHindiDate(article.publishedAt || article.createdAt, false)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatRelativeHindiTime(article.publishedAt || article.createdAt)}</span>
          </div>

          <Link to={`/news/${article.slug}`}>
            <h1 className="font-editorial text-2xl sm:text-[32px] font-bold text-[#191919] leading-[1.3] group-hover:text-[#B5121B] transition-colors">
              {article.title}
            </h1>
          </Link>

          <p className="mt-3 text-sm sm:text-base text-[#44403C] leading-relaxed line-clamp-3">
            {article.excerpt}
          </p>
        </div>

        <div className="mt-5 pt-3.5 border-t border-[#E5E1DA] flex items-center justify-between text-xs text-[#6B6661]">
          <span className="font-semibold text-[#191919]">
            रिपोर्ट: {article.reporterName || 'भारत स्टेट डेस्क'}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock className="w-3.5 h-3.5 text-[#B5121B]" />
            {article.readingTimeMinutes || 3} मिनट पढ़ें
          </span>
        </div>
      </div>
    </article>
  );
};

export const SupportingHeroCard: React.FC<CardProps> = ({ article }) => {
  const { getCategoryById } = useNewsData();
  const cat = getCategoryById(article.primaryCategoryId);

  return (
    <article className="group bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] hover:shadow-[0_6px_18px_rgba(101,13,24,0.10)] transition-shadow p-3.5 sm:p-4 flex gap-4 items-stretch flex-1">
      <Link to={`/news/${article.slug}`} className="w-28 sm:w-36 shrink-0 block relative overflow-hidden">
        <EditorialImage
          src={article.featuredImage}
          alt={article.featuredImageAlt || article.title}
          aspectClass="aspect-[4/3] h-full"
        />
      </Link>
      <div className="min-w-0 flex-1 flex flex-col justify-between">
        <div>
          <div className="flex items-center gap-1.5 text-xs text-[#6B6661] mb-1.5">
            <span className="font-bold text-[#B5121B] truncate">{cat?.nameHi || 'समाचार'}</span>
            {article.district && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#650D18] truncate">{article.district}</span>
              </>
            )}
          </div>
          <Link to={`/news/${article.slug}`}>
            <h2 className="font-editorial text-base sm:text-[18px] font-bold text-[#191919] leading-snug line-clamp-3 group-hover:text-[#B5121B] transition-colors">
              {article.title}
            </h2>
          </Link>
        </div>
        <div className="mt-2 flex items-center justify-between text-[11px] text-[#6B6661]">
          <span className="truncate">{article.reporterName || 'भारत स्टेट डेस्क'}</span>
          <span className="whitespace-nowrap">
            {formatRelativeHindiTime(article.publishedAt || article.createdAt)}
          </span>
        </div>
      </div>
    </article>
  );
};

export const EditorialGridCard: React.FC<CardProps> = ({ article }) => {
  const { getCategoryById } = useNewsData();
  const cat = getCategoryById(article.primaryCategoryId);

  return (
    <article className="group bg-white border border-[#E5E1DA] shadow-[0_1px_4px_rgba(25,25,25,0.05)] hover:shadow-[0_8px_22px_rgba(101,13,24,0.10)] transition-shadow flex flex-col h-full">
      <Link to={`/news/${article.slug}`} className="block relative overflow-hidden">
        <EditorialImage
          src={article.featuredImage}
          alt={article.featuredImageAlt || article.title}
          aspectClass="aspect-video"
        />
        {article.videoUrl && (
          <span
            aria-label="Video"
            className="absolute bottom-2.5 right-2.5 w-9 h-9 bg-[#B5121B] text-[#F5B51B] flex items-center justify-center shadow"
          >
            <Play className="w-4 h-4 fill-current" />
          </span>
        )}
      </Link>

      <div className="p-4 sm:p-5 flex flex-col flex-1 justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#6B6661] mb-2">
            <span className="font-bold text-[#B5121B]">{cat?.nameHi || 'समाचार'}</span>
            {article.district && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-[#650D18]">{article.district}</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span>{formatRelativeHindiTime(article.publishedAt || article.createdAt)}</span>
          </div>

          <Link to={`/news/${article.slug}`}>
            <h3 className="font-editorial text-lg sm:text-[19px] font-bold text-[#191919] leading-snug line-clamp-3 group-hover:text-[#B5121B] transition-colors">
              {article.title}
            </h3>
          </Link>

          <p className="mt-2 text-xs sm:text-sm text-[#44403C] line-clamp-2 leading-relaxed">
            {article.excerpt}
          </p>
        </div>

        <div className="mt-4 pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-[#6B6661]">
          <span className="truncate font-medium">{article.reporterName || 'भारत स्टेट डेस्क'}</span>
          <span className="whitespace-nowrap">
            {formatHindiDate(article.publishedAt || article.createdAt, false)}
          </span>
        </div>
      </div>
    </article>
  );
};

export const HorizontalThumbCard: React.FC<CardProps> = ({ article }) => {
  const { getCategoryById } = useNewsData();
  const cat = getCategoryById(article.primaryCategoryId);

  return (
    <article className="group py-3.5 first:pt-0 last:pb-0 flex items-start gap-3.5">
      <Link to={`/news/${article.slug}`} className="w-24 sm:w-28 shrink-0 block overflow-hidden">
        <EditorialImage
          src={article.featuredImage}
          alt={article.featuredImageAlt || article.title}
          aspectClass="aspect-[4/3]"
        />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[11px] text-[#6B6661] mb-1">
          <span className="font-bold text-[#B5121B] truncate">{cat?.nameHi || 'समाचार'}</span>
          <span aria-hidden="true">·</span>
          <span className="whitespace-nowrap">
            {formatRelativeHindiTime(article.publishedAt || article.createdAt)}
          </span>
        </div>
        <Link to={`/news/${article.slug}`}>
          <h3 className="font-editorial text-[15px] sm:text-base font-bold text-[#191919] leading-snug line-clamp-2 group-hover:text-[#B5121B] transition-colors">
            {article.title}
          </h3>
        </Link>
      </div>
    </article>
  );
};

export const CompactIndexRow: React.FC<{ article: Article; index?: number }> = ({
  article,
  index,
}) => {
  const { getCategoryById } = useNewsData();
  const cat = getCategoryById(article.primaryCategoryId);

  return (
    <article className="group py-3.5 first:pt-0 last:pb-0 flex items-start gap-3.5">
      {typeof index === 'number' && (
        <span className="font-mono tabular-nums text-xl font-extrabold text-[#B5121B] leading-none pt-0.5 w-7 shrink-0">
          {String(index + 1).padStart(2, '0')}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5 text-[11px] text-[#6B6661] mb-1">
          <span className="font-bold text-[#650D18]">{cat?.nameHi || 'समाचार'}</span>
          <span aria-hidden="true">·</span>
          <span>{formatRelativeHindiTime(article.publishedAt || article.createdAt)}</span>
        </div>
        <Link to={`/news/${article.slug}`}>
          <h3 className="font-editorial text-base font-bold text-[#191919] leading-snug group-hover:text-[#B5121B] transition-colors line-clamp-2">
            {article.title}
          </h3>
        </Link>
      </div>
    </article>
  );
};
