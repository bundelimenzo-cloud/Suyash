import React, { useState } from 'react';
import { deleteDoc, doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Edit3, Plus, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampString, generateSafeId, slugify } from '../../lib/utils';
import type { Category, Subcategory } from '../../types/news';
import { useAdminData } from './AdminDataContext';

export const CategoriesPanel: React.FC = () => {
  const { logActivity } = useAuth();
  const { categories, refreshAdminData } = useAdminData();

  const [editing, setEditing] = useState<Category | null>(null);
  const [nameHi, setNameHi] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [order, setOrder] = useState(categories.length + 1);
  const [showInNav, setShowInNav] = useState(true);
  const [isActive, setIsActive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const resetForm = () => {
    setEditing(null);
    setNameHi('');
    setNameEn('');
    setSlug('');
    setDescription('');
    setImageUrl('');
    setOrder(categories.length + 1);
    setShowInNav(true);
    setIsActive(true);
  };

  const startEdit = (cat: Category) => {
    setEditing(cat);
    setNameHi(cat.nameHi);
    setNameEn(cat.nameEn);
    setSlug(cat.slug);
    setDescription(cat.description || '');
    setImageUrl(cat.imageUrl || '');
    setOrder(cat.order);
    setShowInNav(cat.showInNav);
    setIsActive(cat.isActive);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameHi.trim() || !nameEn.trim()) return;
    setBusy(true);
    setMsg(null);
    try {
      const catId = editing?.id || generateSafeId('cat');
      const finalSlug = slugify(slug || nameEn, 'category');
      const payload = {
        nameHi: clampString(nameHi, 80),
        nameEn: clampString(nameEn, 80),
        slug: clampString(finalSlug, 100),
        description: clampString(description, 400),
        imageUrl: clampString(imageUrl, 500),
        order: Number(order) || 0,
        showInNav,
        isActive,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'categories', catId), payload);
        await logActivity('UPDATE_CATEGORY', 'categories', catId, `Updated category ${payload.nameHi}`);
        setMsg('Category updated.');
      } else {
        await setDoc(doc(db, 'categories', catId), {
          id: catId,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logActivity('CREATE_CATEGORY', 'categories', catId, `Created category ${payload.nameHi}`);
        setMsg('Category added.');
      }
      resetForm();
      await refreshAdminData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed.');
      try {
        handleFirestoreError(err, OperationType.WRITE, 'categories');
      } catch {
        // Logged
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (cat: Category) => {
    if (!window.confirm(`Delete category "${cat.nameHi}"?`)) return;
    try {
      await deleteDoc(doc(db, 'categories', cat.id));
      await logActivity('DELETE_CATEGORY', 'categories', cat.id, `Deleted category ${cat.nameHi}`);
      await refreshAdminData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={(e) => void handleSubmit(e)} className="lg:col-span-4 bg-white border border-stone-200 p-5 space-y-3.5 h-fit">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          {editing ? 'Edit Category' : 'Add New Category'}
        </h2>
        {msg && <p className="text-xs bg-stone-900 text-white p-2.5">{msg}</p>}
        <div>
          <label className="block text-xs font-semibold mb-1">Hindi Name *</label>
          <input
            type="text"
            required
            value={nameHi}
            onChange={(e) => setNameHi(e.target.value)}
            placeholder="जैसे: बुंदेलखंड"
            className="w-full h-9 px-3 text-xs border border-stone-300"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">English Name *</label>
          <input
            type="text"
            required
            value={nameEn}
            onChange={(e) => {
              setNameEn(e.target.value);
              if (!editing) setSlug(slugify(e.target.value, 'cat'));
            }}
            placeholder="e.g., Bundelkhand"
            className="w-full h-9 px-3 text-xs border border-stone-300"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">URL Slug *</label>
            <input
              type="text"
              required
              value={slug}
              onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))}
              className="w-full h-9 px-2.5 text-xs font-mono border border-stone-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Order</label>
            <input
              type="number"
              min={0}
              max={1000}
              value={order}
              onChange={(e) => setOrder(Number(e.target.value))}
              className="w-full h-9 px-2.5 text-xs font-mono border border-stone-300"
            />
          </div>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Description</label>
          <textarea
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full p-2.5 text-xs border border-stone-300"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Category Banner Image URL</label>
          <input
            type="text"
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
            placeholder="/src/assets/images/..."
            className="w-full h-9 px-2.5 text-xs border border-stone-300"
          />
        </div>
        <div className="flex items-center gap-5 text-xs pt-1">
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={showInNav} onChange={(e) => setShowInNav(e.target.checked)} />
            <span>Show in Top Nav</span>
          </label>
          <label className="flex items-center gap-1.5 cursor-pointer">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
            <span>Active</span>
          </label>
        </div>
        <div className="flex gap-2 pt-2">
          <button
            type="submit"
            disabled={busy}
            className="flex-1 h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{editing ? 'Update Category' : 'Save Category'}</span>
          </button>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 h-9 border border-stone-300 text-xs font-semibold cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-8 bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Order</th>
              <th className="py-3 px-4 font-semibold">Category</th>
              <th className="py-3 px-4 font-semibold">Slug</th>
              <th className="py-3 px-4 font-semibold">Nav</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {categories.map((cat) => (
              <tr key={cat.id} className="hover:bg-stone-50">
                <td className="py-2.5 px-4 font-mono tabular-nums">{cat.order}</td>
                <td className="py-2.5 px-4">
                  <p className="font-bold text-[#141211]">{cat.nameHi}</p>
                  <p className="text-[11px] text-stone-500">{cat.nameEn}</p>
                </td>
                <td className="py-2.5 px-4 font-mono text-[11px] text-stone-600">{cat.slug}</td>
                <td className="py-2.5 px-4">{cat.showInNav ? 'Yes' : 'No'}</td>
                <td className="py-2.5 px-4 font-semibold">
                  {cat.isActive ? <span className="text-emerald-700">Active</span> : <span className="text-stone-400">Hidden</span>}
                </td>
                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => startEdit(cat)}
                    className="p-1.5 border border-stone-200 text-stone-700 hover:text-[#C41219] mr-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(cat)}
                    className="p-1.5 border border-stone-200 text-red-700 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export const SubcategoriesPanel: React.FC = () => {
  const { logActivity } = useAuth();
  const { categories, subcategories, refreshAdminData } = useAdminData();

  const [editing, setEditing] = useState<Subcategory | null>(null);
  const [categoryId, setCategoryId] = useState(categories[0]?.id || '');
  const [nameHi, setNameHi] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [slug, setSlug] = useState('');
  const [order, setOrder] = useState(1);
  const [isActive, setIsActive] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!categoryId || !nameHi.trim() || !nameEn.trim()) return;
    setMsg(null);
    try {
      const subId = editing?.id || generateSafeId('sub');
      const payload = {
        categoryId,
        nameHi: clampString(nameHi, 80),
        nameEn: clampString(nameEn, 80),
        slug: clampString(slugify(slug || nameEn, 'sub'), 100),
        order: Number(order) || 1,
        isActive,
        updatedAt: serverTimestamp(),
      };
      if (editing) {
        await updateDoc(doc(db, 'subcategories', subId), payload);
        await logActivity('UPDATE_SUBCATEGORY', 'subcategories', subId, `Updated subcategory ${payload.nameHi}`);
      } else {
        await setDoc(doc(db, 'subcategories', subId), {
          id: subId,
          ...payload,
          createdAt: serverTimestamp(),
        });
        await logActivity('CREATE_SUBCATEGORY', 'subcategories', subId, `Created subcategory ${payload.nameHi}`);
      }
      setEditing(null);
      setNameHi('');
      setNameEn('');
      setSlug('');
      setMsg('Saved successfully.');
      await refreshAdminData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed.');
    }
  };

  const handleDelete = async (sub: Subcategory) => {
    if (!window.confirm(`Delete subcategory "${sub.nameHi}"?`)) return;
    await deleteDoc(doc(db, 'subcategories', sub.id));
    await refreshAdminData();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={(e) => void handleSubmit(e)} className="lg:col-span-4 bg-white border border-stone-200 p-5 space-y-3.5 h-fit">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          {editing ? 'Edit Subcategory' : 'Add Subcategory'}
        </h2>
        {msg && <p className="text-xs bg-stone-900 text-white p-2">{msg}</p>}
        <div>
          <label className="block text-xs font-semibold mb-1">Parent Category *</label>
          <select
            required
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full h-9 px-2.5 text-xs border border-stone-300 bg-white"
          >
            <option value="">Select Parent Category</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nameHi} ({c.nameEn})
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">Hindi Name *</label>
          <input
            type="text"
            required
            value={nameHi}
            onChange={(e) => setNameHi(e.target.value)}
            className="w-full h-9 px-3 text-xs border border-stone-300"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold mb-1">English Name *</label>
          <input
            type="text"
            required
            value={nameEn}
            onChange={(e) => {
              setNameEn(e.target.value);
              if (!editing) setSlug(slugify(e.target.value, 'sub'));
            }}
            className="w-full h-9 px-3 text-xs border border-stone-300"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Slug</label>
            <input
              type="text"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              className="w-full h-9 px-2.5 text-xs font-mono border border-stone-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Order</label>
            <input
              type="number"
              value={order}
              onChange={(e) => setOrder(Number(e.target.value))}
              className="w-full h-9 px-2.5 text-xs font-mono border border-stone-300"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          <span>Active</span>
        </label>
        <button
          type="submit"
          className="w-full h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] cursor-pointer"
        >
          {editing ? 'Update Subcategory' : 'Add Subcategory'}
        </button>
      </form>

      <div className="lg:col-span-8 bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Subcategory</th>
              <th className="py-3 px-4 font-semibold">Parent Category</th>
              <th className="py-3 px-4 font-semibold">Slug</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {subcategories.map((sub) => {
              const parent = categories.find((c) => c.id === sub.categoryId);
              return (
                <tr key={sub.id} className="hover:bg-stone-50">
                  <td className="py-2.5 px-4 font-semibold">
                    {sub.nameHi} <span className="text-stone-400 font-normal">({sub.nameEn})</span>
                  </td>
                  <td className="py-2.5 px-4 text-stone-700">{parent?.nameHi || sub.categoryId}</td>
                  <td className="py-2.5 px-4 font-mono text-[11px] text-stone-500">{sub.slug}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(sub);
                        setCategoryId(sub.categoryId);
                        setNameHi(sub.nameHi);
                        setNameEn(sub.nameEn);
                        setSlug(sub.slug);
                        setOrder(sub.order);
                        setIsActive(sub.isActive);
                      }}
                      className="p-1.5 border border-stone-200 mr-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(sub)}
                      className="p-1.5 border border-stone-200 text-red-700 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
