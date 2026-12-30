import React, { useMemo, useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Check, Copy, Search, Trash2, Upload } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import { uploadMediaImage } from '../../lib/mediaUpload';
import { clampString, generateSafeId } from '../../lib/utils';
import type { MediaAsset } from '../../types/news';
import { useAdminData } from './AdminDataContext';

export const MediaLibraryPanel: React.FC = () => {
  const { firebaseUser, isEditor, logActivity } = useAuth();
  const { media, articles, refreshAdminData } = useAdminData();

  const [search, setSearch] = useState('');
  const [title, setTitle] = useState('');
  const [caption, setCaption] = useState('');
  const [altText, setAltText] = useState('');
  const [category, setCategory] = useState('General');
  const [externalUrl, setExternalUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return media;
    return media.filter(
      (m) =>
        m.title.toLowerCase().includes(q) ||
        (m.caption || '').toLowerCase().includes(q) ||
        (m.category || '').toLowerCase().includes(q)
    );
  }, [media, search]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.currentTarget;
    const file = inputEl.files?.[0];
    if (!file || !firebaseUser) return;
    setUploading(true);
    setMsg(null);
    try {
      const uploaded = await uploadMediaImage(file, { maxWidth: 1400, quality: 0.84 });

      const mediaId = generateSafeId('med');
      await setDoc(doc(db, 'media', mediaId), {
        id: mediaId,
        title: clampString(title || file.name, 160),
        url: uploaded.url,
        type: 'image',
        caption: clampString(caption, 300),
        altText: clampString(altText || title || file.name, 240),
        category: clampString(category, 80),
        uploadedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity('UPLOAD_MEDIA', 'media', mediaId, `Uploaded image ${file.name}`);
      setTitle('');
      setCaption('');
      setAltText('');
      setMsg({
        text:
          uploaded.storage === 'cloudinary'
            ? 'Image optimized and uploaded to Cloudinary Media Library.'
            : 'Image optimized and uploaded to Media Library.',
        tone: 'success',
      });
      await refreshAdminData();
    } catch (err) {
      setMsg({
        text: err instanceof Error ? err.message : 'Upload failed.',
        tone: 'error',
      });
    } finally {
      inputEl.value = '';
      setUploading(false);
    }
  };

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !externalUrl.trim() || !title.trim()) return;
    setMsg(null);
    try {
      const mediaId = generateSafeId('med');
      await setDoc(doc(db, 'media', mediaId), {
        id: mediaId,
        title: clampString(title, 160),
        url: clampString(externalUrl, 600),
        type: mediaType,
        caption: clampString(caption, 300),
        altText: clampString(altText || title, 240),
        category: clampString(category, 80),
        uploadedBy: firebaseUser.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await logActivity('ADD_MEDIA_URL', 'media', mediaId, `Added media URL ${title}`);
      setTitle('');
      setExternalUrl('');
      setCaption('');
      setAltText('');
      setMsg({ text: 'Media asset added.', tone: 'success' });
      await refreshAdminData();
    } catch (err) {
      setMsg({
        text: err instanceof Error ? err.message : 'Failed to save media.',
        tone: 'error',
      });
    }
  };

  const handleDeleteWithRefCheck = async (asset: MediaAsset) => {
    // Reference check: prevent deleting media still used by articles
    const referencedIn = articles.filter(
      (a) =>
        a.featuredImage === asset.url ||
        a.videoUrl === asset.url ||
        (a.gallery || []).includes(asset.url) ||
        a.content.includes(asset.url)
    );
    if (referencedIn.length > 0) {
      setMsg({
        text: `Cannot delete "${asset.title}" — currently referenced in ${referencedIn.length} article(s): "${referencedIn[0].title.slice(0, 60)}".`,
        tone: 'error',
      });
      return;
    }
    if (!window.confirm(`Delete media "${asset.title}"?`)) return;
    await deleteDoc(doc(db, 'media', asset.id));
    await logActivity('DELETE_MEDIA', 'media', asset.id, `Deleted unused media ${asset.title}`);
    setMsg({ text: 'Unused media asset deleted.', tone: 'success' });
    await refreshAdminData();
  };

  const handleCopy = async (asset: MediaAsset) => {
    await navigator.clipboard.writeText(asset.url);
    setCopiedId(asset.id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-stone-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-stone-200">
          <h2 className="text-sm font-bold text-[#141211]">Upload or Register Media Asset</h2>
          <span className="text-[11px] text-stone-500">
            Images are automatically optimized & stored in secure cloud media storage
          </span>
        </div>

        {msg && (
          <div
            role={msg.tone === 'error' ? 'alert' : 'status'}
            className={`p-3 text-xs border ${
              msg.tone === 'error'
                ? 'bg-red-50 text-red-900 border-red-200'
                : 'bg-emerald-50 text-emerald-900 border-emerald-200'
            }`}
          >
            {msg.text}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title / Label"
            className="h-9 px-3 text-xs border border-stone-300"
          />
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Caption (चित्र विवरण)"
            className="h-9 px-3 text-xs border border-stone-300"
          />
          <input
            type="text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="Alt Text (SEO)"
            className="h-9 px-3 text-xs border border-stone-300"
          />
          <input
            type="text"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Category (e.g., बुंदेलखंड)"
            className="h-9 px-3 text-xs border border-stone-300"
          />
        </div>

        <div className="flex flex-col md:flex-row gap-3 pt-1">
          <label
            className={`inline-flex items-center justify-center gap-2 h-10 px-5 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] whitespace-nowrap ${
              uploading ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Optimizing & Uploading...' : 'Upload Image File'}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              disabled={uploading}
              onChange={(e) => void handleFileUpload(e)}
              className="hidden"
            />
          </label>

          <form onSubmit={(e) => void handleAddUrl(e)} className="flex-1 flex flex-wrap gap-2">
            <select
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as 'image' | 'video')}
              className="h-10 px-2.5 text-xs border border-stone-300 bg-white"
            >
              <option value="image">Image URL</option>
              <option value="video">Video URL</option>
            </select>
            <input
              type="text"
              value={externalUrl}
              onChange={(e) => setExternalUrl(e.target.value)}
              placeholder="Or paste verified HTTPS image / YouTube video URL..."
              className="flex-1 min-w-[200px] h-10 px-3 text-xs border border-stone-300"
            />
            <button
              type="submit"
              className="h-10 px-4 bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 cursor-pointer"
            >
              Register URL
            </button>
          </form>
        </div>
      </div>

      {/* Media Grid */}
      <div className="bg-white border border-stone-200 p-5 space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div className="relative max-w-sm flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search media by title, caption, category..."
              className="w-full h-9 pl-9 pr-3 text-xs border border-stone-300"
            />
          </div>
          <span className="text-xs text-stone-500 tabular-nums">{filtered.length} assets</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {filtered.map((item) => (
            <div key={item.id} className="border border-stone-200 flex flex-col">
              {item.type === 'image' ? (
                <img
                  src={item.url}
                  alt={item.altText || item.title}
                  referrerPolicy="no-referrer"
                  className="w-full aspect-video object-cover bg-stone-100"
                />
              ) : (
                <div className="w-full aspect-video bg-stone-900 text-white flex items-center justify-center text-xs font-mono">
                  VIDEO ASSET
                </div>
              )}
              <div className="p-3 flex-1 flex flex-col justify-between">
                <div>
                  <p className="text-xs font-bold text-[#141211] line-clamp-1">{item.title}</p>
                  <p className="text-[11px] text-stone-500 mt-0.5 line-clamp-1">
                    {item.category || 'General'} · {item.caption || 'No caption'}
                  </p>
                </div>
                <div className="flex items-center justify-between gap-2 mt-3 pt-2 border-t border-stone-100">
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-700 hover:text-[#C41219] cursor-pointer"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy URL</span>
                      </>
                    )}
                  </button>
                  {isEditor && (
                    <button
                      type="button"
                      onClick={() => void handleDeleteWithRefCheck(item)}
                      className="text-red-700 hover:text-red-900 p-1 cursor-pointer"
                      title="Delete with reference check"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
