import React, { useEffect, useMemo, useRef, useState } from 'react';
import { doc, serverTimestamp, setDoc, Timestamp, updateDoc } from 'firebase/firestore';
import {
  Bold,
  Eye,
  Heading2,
  Heading3,
  Image as ImageIcon,
  Italic,
  Link2,
  List,
  ListOrdered,
  Quote,
  Save,
  Send,
  Upload,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { uploadMediaImage } from '../../lib/mediaUpload';
import {
  calculateReadingTime,
  clampString,
  generateSafeId,
  sanitizeRichHtml,
  sanitizeTags,
  slugify,
  UP_BUNDELKHAND_DISTRICTS,
} from '../../lib/utils';
import { SCHEMA_LIMITS, type Article, type ArticleStatus } from '../../types/news';
import { useAdminData } from './AdminDataContext';

interface Props {
  editingArticle: Article | null;
  onSaved: () => void;
  onCancel: () => void;
}

const DRAFT_AUTOSAVE_KEY = 'bs_cms_editor_autosave_v1';

export const ArticleEditorPanel: React.FC<Props> = ({ editingArticle, onSaved, onCancel }) => {
  const { firebaseUser, isEditor, isReporter, logActivity } = useAuth();
  const { categories, subcategories, reporters, media, refreshAdminData } = useAdminData();

  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  const [title, setTitle] = useState(editingArticle?.title || '');
  const [slug, setSlug] = useState(editingArticle?.slug || '');
  const [excerpt, setExcerpt] = useState(editingArticle?.excerpt || '');
  const [content, setContent] = useState(editingArticle?.content || '');
  const [primaryCategoryId, setPrimaryCategoryId] = useState(
    editingArticle?.primaryCategoryId || categories[0]?.id || ''
  );
  const [categoryIds, setCategoryIds] = useState<string[]>(
    editingArticle?.categoryIds || (categories[0]?.id ? [categories[0].id] : [])
  );
  const [subcategoryId, setSubcategoryId] = useState(editingArticle?.subcategoryId || '');
  const [district, setDistrict] = useState(editingArticle?.district || '');
  const [featuredImage, setFeaturedImage] = useState(editingArticle?.featuredImage || '');
  const [featuredImageCaption, setFeaturedImageCaption] = useState(
    editingArticle?.featuredImageCaption || ''
  );
  const [featuredImageAlt, setFeaturedImageAlt] = useState(editingArticle?.featuredImageAlt || '');
  const [galleryText, setGalleryText] = useState((editingArticle?.gallery || []).join('\n'));
  const [videoUrl, setVideoUrl] = useState(editingArticle?.videoUrl || '');
  const [reporterId, setReporterId] = useState(
    editingArticle?.reporterId || reporters[0]?.id || ''
  );
  const [tagsInput, setTagsInput] = useState((editingArticle?.tags || []).join(', '));
  const [seoTitle, setSeoTitle] = useState(editingArticle?.seoTitle || '');
  const [seoDescription, setSeoDescription] = useState(editingArticle?.seoDescription || '');
  const [focusKeywords, setFocusKeywords] = useState(editingArticle?.focusKeywords || '');
  const [canonicalUrl, setCanonicalUrl] = useState(editingArticle?.canonicalUrl || '');
  const [status, setStatus] = useState<ArticleStatus>(
    isReporter ? 'draft' : editingArticle?.status || 'draft'
  );
  const [scheduledDateTime, setScheduledDateTime] = useState(() => {
    if (editingArticle?.status === 'scheduled' && editingArticle.publishedAt) {
      return editingArticle.publishedAt.toDate().toISOString().slice(0, 16);
    }
    return '';
  });
  const [isFeatured, setIsFeatured] = useState(Boolean(editingArticle?.isFeatured));
  const [featuredOrder, setFeaturedOrder] = useState(editingArticle?.featuredOrder || 0);
  const [isBreaking, setIsBreaking] = useState(Boolean(editingArticle?.isBreaking));
  const [isTrending, setIsTrending] = useState(Boolean(editingArticle?.isTrending));
  const [isExclusive, setIsExclusive] = useState(Boolean(editingArticle?.isExclusive));

  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [autoSaveNote, setAutoSaveNote] = useState<string | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [showMediaPicker, setShowMediaPicker] = useState<'featured' | 'inline' | null>(null);

  // Restore local draft if creating a brand new article and autosave exists
  useEffect(() => {
    if (!editingArticle) {
      try {
        const raw = localStorage.getItem(DRAFT_AUTOSAVE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as { title?: string; excerpt?: string; content?: string };
          if (parsed.title || parsed.content) {
            setTitle((t) => t || parsed.title || '');
            setExcerpt((e) => e || parsed.excerpt || '');
            setContent((c) => c || parsed.content || '');
            setAutoSaveNote('Local draft restored.');
          }
        }
      } catch {
        // ignore
      }
    }
  }, [editingArticle]);

  // Auto-save new draft every 15 seconds
  useEffect(() => {
    if (editingArticle) return;
    const timer = setInterval(() => {
      if (title.trim() || content.trim()) {
        try {
          localStorage.setItem(
            DRAFT_AUTOSAVE_KEY,
            JSON.stringify({ title, excerpt, content, savedAt: Date.now() })
          );
          setAutoSaveNote(`Auto-saved draft at ${new Date().toLocaleTimeString('en-IN')}`);
        } catch {
          // ignore
        }
      }
    }, 15000);
    return () => clearInterval(timer);
  }, [content, editingArticle, excerpt, title]);

  // Keep primary category defaults populated when lists arrive
  useEffect(() => {
    if (!primaryCategoryId && categories.length > 0) {
      setPrimaryCategoryId(categories[0].id);
      setCategoryIds([categories[0].id]);
    }
    if (!reporterId && reporters.length > 0) {
      setReporterId(reporters[0].id);
    }
  }, [categories, primaryCategoryId, reporterId, reporters]);

  const filteredSubcategories = useMemo(
    () => subcategories.filter((s) => s.categoryId === primaryCategoryId),
    [primaryCategoryId, subcategories]
  );

  const insertFormat = (before: string, after = '', placeholder = '') => {
    const el = contentRef.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const updated = content.slice(0, start) + before + selected + after + content.slice(end);
    setContent(updated);
    setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + before.length, start + before.length + selected.length);
    }, 0);
  };

  const handleToggleSecondaryCategory = (catId: string) => {
    if (catId === primaryCategoryId) return;
    setCategoryIds((prev) => {
      if (prev.includes(catId)) {
        return prev.filter((id) => id !== catId);
      }
      if (prev.length >= SCHEMA_LIMITS.CATEGORY_IDS_MAX) return prev;
      return [...prev, catId];
    });
  };

  const handleUploadFeaturedImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setErrorMsg(null);
    try {
      const uploaded = await uploadMediaImage(file, { maxWidth: 1400, quality: 0.85 });
      setFeaturedImage(uploaded.url);

      // Register in Media Library automatically
      const mediaId = generateSafeId('med');
      await setDoc(doc(db, 'media', mediaId), {
        id: mediaId,
        title: clampString(title || file.name, 160),
        url: uploaded.url,
        type: 'image',
        caption: clampString(featuredImageCaption, 300),
        altText: clampString(featuredImageAlt || title || file.name, 240),
        category: 'News',
        uploadedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      inputEl.value = '';
      setUploading(false);
    }
  };

  const handleSave = async (targetStatus: ArticleStatus) => {
    if (!firebaseUser) return;
    setErrorMsg(null);

    const finalStatus: ArticleStatus = isReporter ? 'draft' : targetStatus;

    // Safe publishing workflow guards — never accidentally publish incomplete stories
    if (title.trim().length < 3) {
      setErrorMsg('Headline must be at least 3 characters long.');
      return;
    }
    if (excerpt.trim().length < 5) {
      setErrorMsg('Short description (excerpt) is required before saving.');
      return;
    }
    if (content.trim().length < 10) {
      setErrorMsg('Full news content must be at least 10 characters.');
      return;
    }
    if (!primaryCategoryId) {
      setErrorMsg('Please select a Main Category (create categories first if empty).');
      return;
    }
    if (!reporterId) {
      setErrorMsg('Please select a Reporter (create reporters first if empty).');
      return;
    }
    if (finalStatus === 'published' && !featuredImage.trim()) {
      const proceed = window.confirm(
        'No featured image is set. Are you sure you want to publish without a main photograph?'
      );
      if (!proceed) return;
    }
    if (finalStatus === 'scheduled' && !scheduledDateTime) {
      setErrorMsg('Please select a scheduled publication date and time.');
      return;
    }

    setSaving(true);
    try {
      const articleId = editingArticle?.id || generateSafeId('art');
      const finalSlug = slug.trim()
        ? slugify(slug, 'news')
        : slugify(title, 'news');

      const allCatIds = Array.from(new Set([primaryCategoryId, ...categoryIds])).slice(
        0,
        SCHEMA_LIMITS.CATEGORY_IDS_MAX
      );
      const selectedReporter = reporters.find((r) => r.id === reporterId);
      const parsedGallery = galleryText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, SCHEMA_LIMITS.GALLERY_MAX);
      const parsedTags = sanitizeTags(tagsInput.split(','));
      const readingTimeMinutes = calculateReadingTime(content);

      const basePayload: Record<string, unknown> = {
        title: clampString(title, SCHEMA_LIMITS.TITLE_MAX),
        slug: clampString(finalSlug, SCHEMA_LIMITS.SLUG_MAX),
        excerpt: clampString(excerpt, SCHEMA_LIMITS.EXCERPT_MAX),
        content: clampString(content, SCHEMA_LIMITS.CONTENT_MAX),
        categoryIds: allCatIds,
        primaryCategoryId,
        subcategoryId: clampString(subcategoryId, 128),
        district: clampString(district, 100),
        featuredImage: clampString(featuredImage, SCHEMA_LIMITS.URL_MAX),
        featuredImageCaption: clampString(featuredImageCaption, SCHEMA_LIMITS.CAPTION_MAX),
        featuredImageAlt: clampString(featuredImageAlt || title, 240),
        gallery: parsedGallery,
        videoUrl: clampString(videoUrl, 500),
        reporterId,
        reporterName: clampString(selectedReporter?.name || 'भारत स्टेट डेस्क', 120),
        reporterPhoto: clampString(selectedReporter?.photoURL || '', 500),
        tags: parsedTags,
        seoTitle: clampString(seoTitle || `${title} — BHARAT STATE`, SCHEMA_LIMITS.SEO_TITLE_MAX),
        seoDescription: clampString(seoDescription || excerpt, SCHEMA_LIMITS.SEO_DESC_MAX),
        focusKeywords: clampString(focusKeywords, 240),
        canonicalUrl: clampString(
          canonicalUrl || `https://www.bharatstate.com/news/${finalSlug}`,
          500
        ),
        status: finalStatus,
        isFeatured: isEditor ? isFeatured : false,
        featuredOrder: isEditor ? Number(featuredOrder) || 0 : 0,
        isBreaking: isEditor ? isBreaking : false,
        isTrending: isEditor ? isTrending : false,
        isExclusive: isEditor ? isExclusive : false,
        readingTimeMinutes,
        updatedAt: serverTimestamp(),
      };

      if (finalStatus === 'scheduled' && scheduledDateTime) {
        basePayload.publishedAt = Timestamp.fromDate(new Date(scheduledDateTime));
      } else if (finalStatus === 'published') {
        basePayload.publishedAt = editingArticle?.publishedAt || serverTimestamp();
      } else {
        basePayload.publishedAt = editingArticle?.publishedAt || null;
      }

      if (editingArticle) {
        // Strict key filtering for reporter draft edits
        if (isReporter) {
          const reporterAllowed: Record<string, unknown> = {
            title: basePayload.title,
            slug: basePayload.slug,
            excerpt: basePayload.excerpt,
            content: basePayload.content,
            categoryIds: basePayload.categoryIds,
            primaryCategoryId: basePayload.primaryCategoryId,
            subcategoryId: basePayload.subcategoryId,
            district: basePayload.district,
            featuredImage: basePayload.featuredImage,
            featuredImageCaption: basePayload.featuredImageCaption,
            featuredImageAlt: basePayload.featuredImageAlt,
            gallery: basePayload.gallery,
            videoUrl: basePayload.videoUrl,
            tags: basePayload.tags,
            seoTitle: basePayload.seoTitle,
            seoDescription: basePayload.seoDescription,
            focusKeywords: basePayload.focusKeywords,
            readingTimeMinutes: basePayload.readingTimeMinutes,
            updatedAt: serverTimestamp(),
          };
          await updateDoc(doc(db, 'articles', articleId), reporterAllowed);
        } else {
          await updateDoc(doc(db, 'articles', articleId), basePayload);
        }
        await logActivity(
          'UPDATE_ARTICLE',
          'articles',
          articleId,
          `Updated "${String(basePayload.title).slice(0, 60)}" (${finalStatus})`
        );
      } else {
        await setDoc(doc(db, 'articles', articleId), {
          id: articleId,
          ...basePayload,
          authorId: firebaseUser.uid,
          views: 0,
          createdAt: serverTimestamp(),
        });
        localStorage.removeItem(DRAFT_AUTOSAVE_KEY);
        await logActivity(
          'CREATE_ARTICLE',
          'articles',
          articleId,
          `Created "${String(basePayload.title).slice(0, 60)}" (${finalStatus})`
        );
      }

      await refreshAdminData();
      onSaved();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save article.');
      try {
        handleFirestoreError(
          err,
          editingArticle ? OperationType.UPDATE : OperationType.CREATE,
          'articles'
        );
      } catch {
        // Logged
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Action Strip */}
      <div className="bg-white border border-stone-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[#141211]">
            {editingArticle ? 'Edit News Article' : 'Compose New Article'}
          </h2>
          {autoSaveNote && <p className="text-[11px] text-stone-500 mt-0.5">{autoSaveNote}</p>}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3.5 py-2 text-xs font-semibold border border-stone-300 text-stone-700 hover:bg-stone-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => setShowPreview(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold border border-stone-300 text-stone-800 hover:border-[#141211] cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSave('draft')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-stone-800 text-white hover:bg-stone-900 cursor-pointer disabled:opacity-60"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save Draft</span>
          </button>
          {isEditor && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(status === 'scheduled' ? 'scheduled' : 'published')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-[#C41219] text-white hover:bg-[#9B0E14] cursor-pointer disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {saving
                  ? 'Saving...'
                  : status === 'scheduled'
                  ? 'Schedule Publish'
                  : 'Publish Immediately'}
              </span>
            </button>
          )}
        </div>
      </div>

      {errorMsg && (
        <div className="p-4 bg-red-50 border border-red-200 text-xs text-red-800 font-medium">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Primary Editorial Form (8 cols) */}
        <div className="lg:col-span-8 space-y-5">
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                Headline (समाचार शीर्षक) *
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (!editingArticle && !slug) {
                    // Slug auto-derived on save or button click
                  }
                }}
                maxLength={SCHEMA_LIMITS.TITLE_MAX}
                placeholder="प्रमुख समाचार शीर्षक लिखें..."
                className="w-full h-11 px-3.5 text-base font-editorial font-bold border border-stone-300 focus:outline-none focus:border-[#C41219]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  URL Slug (English SEO-friendly URL)
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={slug}
                    onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
                    placeholder="bundelkhand-development-report"
                    className="flex-1 h-9 px-3 text-xs font-mono border border-stone-300 focus:outline-none focus:border-[#C41219]"
                  />
                  <button
                    type="button"
                    onClick={() => setSlug(slugify(title, 'news'))}
                    className="px-3 h-9 text-xs font-semibold border border-stone-300 hover:bg-stone-50 cursor-pointer"
                  >
                    Generate
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-stone-700 mb-1.5">
                  District / Location (जिला)
                </label>
                <select
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
                >
                  <option value="">— कोई जिला नहीं —</option>
                  {UP_BUNDELKHAND_DISTRICTS.filter((d) => d.id !== 'all').map((d) => (
                    <option key={d.id} value={d.hi}>
                      {d.hi} ({d.en})
                    </option>
                  ))}
                  <option value="नई दिल्ली">नई दिल्ली (New Delhi)</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-stone-700 mb-1.5">
                Short Description / Deck (संक्षिप्त विवरण) *
              </label>
              <textarea
                rows={3}
                value={excerpt}
                onChange={(e) => setExcerpt(e.target.value)}
                maxLength={SCHEMA_LIMITS.EXCERPT_MAX}
                placeholder="समाचार का 1-2 पंक्तियों का सटीक सारांश लिखें..."
                className="w-full p-3 text-sm border border-stone-300 focus:outline-none focus:border-[#C41219]"
              />
            </div>

            {/* Rich Text Toolbar + Body Editor */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-xs font-bold text-stone-700">
                  Full News Content (संपूर्ण समाचार) *
                </label>
                <span className="text-[11px] text-stone-500 font-mono tabular-nums">
                  Est. {calculateReadingTime(content)} min read
                </span>
              </div>

              <div className="border border-stone-300 border-b-0 bg-stone-50 p-1.5 flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => insertFormat('<strong>', '</strong>', 'मुख्य बिंदु')}
                  title="Bold"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <Bold className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('<em>', '</em>', 'विशेष टिप्पणी')}
                  title="Italic"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <Italic className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('\n<h2>', '</h2>\n', 'उप-शीर्षक')}
                  title="Heading 2"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <Heading2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('\n<h3>', '</h3>\n', 'छोटा शीर्षक')}
                  title="Heading 3"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <Heading3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('\n<ul>\n  <li>', '</li>\n</ul>\n', 'सूची बिंदु')}
                  title="Bullet List"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <List className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('\n<ol>\n  <li>', '</li>\n</ol>\n', 'क्रम संख्या बिंदु')}
                  title="Numbered List"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <ListOrdered className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('\n<blockquote>', '</blockquote>\n', 'महत्वपूर्ण कथन...')}
                  title="Pull Quote"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <Quote className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => insertFormat('<a href="https://www.bharatstate.com" target="_blank">', '</a>', 'लिंक टेक्स्ट')}
                  title="Insert Link"
                  className="p-1.5 hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <Link2 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowMediaPicker('inline')}
                  title="Insert Image from Media Library"
                  className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium hover:bg-stone-200 text-stone-700 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Insert Image</span>
                </button>
              </div>

              <textarea
                ref={contentRef}
                rows={14}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder="<p>समाचार का विस्तृत विवरण यहाँ लिखें...</p>"
                className="w-full p-3.5 text-sm border border-stone-300 focus:outline-none focus:border-[#C41219] font-sans leading-relaxed"
              />
            </div>
          </div>

          {/* SEO & Metadata Box */}
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
              SEO & Google News Metadata
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  SEO Title ({seoTitle.length}/160)
                </label>
                <input
                  type="text"
                  value={seoTitle}
                  onChange={(e) => setSeoTitle(e.target.value)}
                  maxLength={SCHEMA_LIMITS.SEO_TITLE_MAX}
                  placeholder="Defaults to Headline"
                  className="w-full h-9 px-3 text-xs border border-stone-300"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Focus Keywords
                </label>
                <input
                  type="text"
                  value={focusKeywords}
                  onChange={(e) => setFocusKeywords(e.target.value)}
                  placeholder="उत्तर प्रदेश, बुंदेलखंड, राजनीति"
                  className="w-full h-9 px-3 text-xs border border-stone-300"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                SEO Meta Description ({seoDescription.length}/320)
              </label>
              <textarea
                rows={2}
                value={seoDescription}
                onChange={(e) => setSeoDescription(e.target.value)}
                maxLength={SCHEMA_LIMITS.SEO_DESC_MAX}
                placeholder="Defaults to Short Description"
                className="w-full p-2.5 text-xs border border-stone-300"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Canonical URL
              </label>
              <input
                type="url"
                value={canonicalUrl}
                onChange={(e) => setCanonicalUrl(e.target.value)}
                placeholder="https://www.bharatstate.com/news/..."
                className="w-full h-9 px-3 text-xs font-mono border border-stone-300"
              />
            </div>
          </div>
        </div>

        {/* Right Publishing Sidebar (4 cols) */}
        <div className="lg:col-span-4 space-y-5">
          {/* Publishing Workflow & Placement */}
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
              Publishing & Placement
            </h3>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">Status</label>
              {isEditor ? (
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as ArticleStatus)}
                  className="w-full h-9 px-2.5 text-xs font-semibold border border-stone-300 bg-white"
                >
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                  <option value="scheduled">Scheduled</option>
                  <option value="archived">Archived</option>
                </select>
              ) : (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-2">
                  Reporter Role: Submissions save as <strong>Draft</strong> for Editor review.
                </p>
              )}
            </div>

            {isEditor && status === 'scheduled' && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Schedule Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={scheduledDateTime}
                  onChange={(e) => setScheduledDateTime(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-stone-300"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Assigned Reporter *
              </label>
              <select
                value={reporterId}
                onChange={(e) => setReporterId(e.target.value)}
                className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
              >
                <option value="">Select Reporter</option>
                {reporters.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({r.designation})
                  </option>
                ))}
              </select>
            </div>

            {isEditor && (
              <div className="pt-2 border-t border-stone-100 space-y-2 text-xs">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isFeatured}
                    onChange={(e) => setIsFeatured(e.target.checked)}
                  />
                  <span className="font-medium">Featured Story (Homepage Hero)</span>
                </label>
                {isFeatured && (
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={featuredOrder}
                    onChange={(e) => setFeaturedOrder(Number(e.target.value))}
                    placeholder="Display priority (1 = Lead)"
                    className="w-full h-8 px-2.5 text-xs border border-stone-300"
                  />
                )}
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isBreaking}
                    onChange={(e) => setIsBreaking(e.target.checked)}
                  />
                  <span className="font-medium">Breaking News Flag</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isTrending}
                    onChange={(e) => setIsTrending(e.target.checked)}
                  />
                  <span className="font-medium">Trending News Selection</span>
                </label>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isExclusive}
                    onChange={(e) => setIsExclusive(e.target.checked)}
                  />
                  <span className="font-medium">Exclusive / Special Report</span>
                </label>
              </div>
            )}
          </div>

          {/* Categories & Tags */}
          <div className="bg-white border border-stone-200 p-5 space-y-4">
            <h3 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
              Categories & Tags
            </h3>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Primary Category *
              </label>
              <select
                value={primaryCategoryId}
                onChange={(e) => {
                  const val = e.target.value;
                  setPrimaryCategoryId(val);
                  setSubcategoryId('');
                  setCategoryIds((prev) => Array.from(new Set([val, ...prev])).slice(0, 5));
                }}
                className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
              >
                <option value="">Select Category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nameHi} ({c.nameEn})
                  </option>
                ))}
              </select>
            </div>

            {filteredSubcategories.length > 0 && (
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  Subcategory
                </label>
                <select
                  value={subcategoryId}
                  onChange={(e) => setSubcategoryId(e.target.value)}
                  className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
                >
                  <option value="">None</option>
                  {filteredSubcategories.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.nameHi}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                Additional Categories (max 5 total)
              </label>
              <div className="max-h-36 overflow-y-auto border border-stone-200 p-2 space-y-1.5 text-xs">
                {categories.map((c) => (
                  <label key={c.id} className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={categoryIds.includes(c.id) || primaryCategoryId === c.id}
                      disabled={primaryCategoryId === c.id}
                      onChange={() => handleToggleSecondaryCategory(c.id)}
                    />
                    <span>{c.nameHi}</span>
                  </label>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Tags (comma separated)
              </label>
              <input
                type="text"
                value={tagsInput}
                onChange={(e) => setTagsInput(e.target.value)}
                placeholder="बुंदेलखंड, झाँसी, विकास"
                className="w-full h-9 px-3 text-xs border border-stone-300"
              />
            </div>
          </div>

          {/* Featured Media & Video */}
          <div className="bg-white border border-stone-200 p-5 space-y-3.5">
            <h3 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
              Featured Image & Video
            </h3>

            {featuredImage && (
              <img
                src={featuredImage}
                alt="Preview"
                referrerPolicy="no-referrer"
                className="w-full aspect-video object-cover border border-stone-200"
              />
            )}

            <div className="flex gap-2">
              <label
                className={`flex-1 inline-flex items-center justify-center gap-1.5 h-9 px-3 text-xs font-semibold bg-stone-900 text-white hover:bg-stone-800 ${
                  uploading ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
                }`}
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{uploading ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  disabled={uploading}
                  onChange={(e) => void handleUploadFeaturedImage(e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => setShowMediaPicker('featured')}
                className="h-9 px-3 text-xs font-semibold border border-stone-300 hover:bg-stone-50 cursor-pointer"
              >
                Media Library
              </button>
            </div>

            <input
              type="text"
              value={featuredImage}
              onChange={(e) => setFeaturedImage(e.target.value)}
              placeholder="Image URL (/uploads/... or https://...)"
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
            <input
              type="text"
              value={featuredImageCaption}
              onChange={(e) => setFeaturedImageCaption(e.target.value)}
              placeholder="Image caption (चित्र विवरण)"
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
            <input
              type="text"
              value={featuredImageAlt}
              onChange={(e) => setFeaturedImageAlt(e.target.value)}
              placeholder="Image alt text for SEO & accessibility"
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                YouTube Video URL (optional)
              </label>
              <input
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
                className="w-full h-9 px-2.5 text-xs border border-stone-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-stone-700 mb-1">
                Additional Gallery Image URLs (one per line)
              </label>
              <textarea
                rows={2}
                value={galleryText}
                onChange={(e) => setGalleryText(e.target.value)}
                placeholder="/src/assets/images/..."
                className="w-full p-2 text-xs border border-stone-300 font-mono"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Live Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white max-w-3xl w-full max-h-[88vh] overflow-y-auto p-6 sm:p-8 border border-stone-200">
            <div className="flex items-center justify-between pb-3 mb-5 border-b border-stone-200">
              <span className="text-xs font-bold uppercase tracking-wider text-[#C41219]">
                Editorial Pre-Publish Preview
              </span>
              <button
                type="button"
                onClick={() => setShowPreview(false)}
                className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <h1 className="font-editorial text-3xl font-bold text-[#141211]">
              {title || 'Untitled Headline'}
            </h1>
            <p className="mt-3 text-base text-stone-600 font-medium">{excerpt}</p>
            {featuredImage && (
              <figure className="mt-5">
                <img
                  src={featuredImage}
                  alt={featuredImageAlt || title}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-video object-cover"
                />
                {featuredImageCaption && (
                  <figcaption className="text-xs text-stone-500 mt-1.5">
                    {featuredImageCaption}
                  </figcaption>
                )}
              </figure>
            )}
            <div
              className="bs-article-prose mt-6"
              dangerouslySetInnerHTML={{ __html: sanitizeRichHtml(content) }}
            />
          </div>
        </div>
      )}

      {/* Media Library Picker Modal */}
      {showMediaPicker && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
          <div className="bg-white max-w-4xl w-full max-h-[85vh] overflow-y-auto p-6 border border-stone-200">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-stone-200">
              <h3 className="text-sm font-bold text-[#141211]">
                Select Image from Media Library
              </h3>
              <button
                type="button"
                onClick={() => setShowMediaPicker(null)}
                className="p-1 text-stone-500 hover:text-stone-900 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {media.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {media
                  .filter((m) => m.type === 'image')
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        if (showMediaPicker === 'featured') {
                          setFeaturedImage(m.url);
                          if (m.caption && !featuredImageCaption) setFeaturedImageCaption(m.caption);
                          if (m.altText && !featuredImageAlt) setFeaturedImageAlt(m.altText);
                        } else {
                          insertFormat(
                            `\n<figure><img src="${m.url}" alt="${m.altText || m.title}" />`,
                            `<figcaption>${m.caption || ''}</figcaption></figure>\n`
                          );
                        }
                        setShowMediaPicker(null);
                      }}
                      className="text-left border border-stone-200 hover:border-[#C41219] overflow-hidden cursor-pointer"
                    >
                      <img
                        src={m.url}
                        alt={m.altText || m.title}
                        referrerPolicy="no-referrer"
                        className="w-full aspect-video object-cover"
                      />
                      <p className="p-2 text-[11px] font-medium truncate">{m.title}</p>
                    </button>
                  ))}
              </div>
            ) : (
              <p className="text-xs text-stone-500 py-8 text-center">
                No images in Media Library yet. Upload one directly above.
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
