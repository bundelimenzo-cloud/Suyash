import React, { useState } from 'react';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Edit3, ExternalLink, Lock, Trash2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db, handleFirestoreError, OperationType } from '../../lib/firebase';
import { clampString, generateSafeId, slugify } from '../../lib/utils';
import type { Reporter, ReporterPrivateContact } from '../../types/news';
import { useAdminData } from './AdminDataContext';

export const ReportersPanel: React.FC = () => {
  const { logActivity } = useAuth();
  const { reporters, articles, refreshAdminData } = useAdminData();

  const [editing, setEditing] = useState<Reporter | null>(null);
  const [name, setName] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [designation, setDesignation] = useState('');
  const [district, setDistrict] = useState('');
  const [photoURL, setPhotoURL] = useState('');
  const [bio, setBio] = useState('');
  const [facebookUrl, setFacebookUrl] = useState('');
  const [twitterUrl, setTwitterUrl] = useState('');
  const [isActive, setIsActive] = useState(true);

  // Isolated private contact PII fields stored strictly in /reporters/{id}/private/contact
  const [privateEmail, setPrivateEmail] = useState('');
  const [privatePhone, setPrivatePhone] = useState('');
  const [privatePressId, setPrivatePressId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  const resetForm = () => {
    setEditing(null);
    setName('');
    setNameEn('');
    setDesignation('');
    setDistrict('');
    setPhotoURL('');
    setBio('');
    setFacebookUrl('');
    setTwitterUrl('');
    setIsActive(true);
    setPrivateEmail('');
    setPrivatePhone('');
    setPrivatePressId('');
  };

  const handleEdit = async (rep: Reporter) => {
    setEditing(rep);
    setName(rep.name);
    setNameEn(rep.nameEn || '');
    setDesignation(rep.designation);
    setDistrict(rep.district || '');
    setPhotoURL(rep.photoURL || '');
    setBio(rep.bio || '');
    setFacebookUrl(rep.facebookUrl || '');
    setTwitterUrl(rep.twitterUrl || '');
    setIsActive(rep.isActive);
    setPrivateEmail('');
    setPrivatePhone('');
    setPrivatePressId('');

    try {
      const privSnap = await getDoc(doc(db, 'reporters', rep.id, 'private', 'contact'));
      if (privSnap.exists()) {
        const priv = privSnap.data() as ReporterPrivateContact;
        setPrivateEmail(priv.email || '');
        setPrivatePhone(priv.phone || '');
        setPrivatePressId(priv.pressId || '');
      }
    } catch {
      // Optional private contact doc
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !designation.trim()) return;
    setMsg(null);

    try {
      const repId = editing?.id || generateSafeId('rep');
      const finalSlug = editing?.slug || slugify(nameEn || name, 'reporter');
      const publicPayload = {
        name: clampString(name, 120),
        nameEn: clampString(nameEn, 120),
        slug: clampString(finalSlug, 100),
        designation: clampString(designation, 120),
        district: clampString(district, 100),
        photoURL: clampString(photoURL, 500),
        bio: clampString(bio, 1500),
        facebookUrl: clampString(facebookUrl, 300),
        twitterUrl: clampString(twitterUrl, 300),
        isActive,
        updatedAt: serverTimestamp(),
      };

      if (editing) {
        await updateDoc(doc(db, 'reporters', repId), publicPayload);
      } else {
        await setDoc(doc(db, 'reporters', repId), {
          id: repId,
          ...publicPayload,
          createdAt: serverTimestamp(),
        });
      }

      // Write restricted contact info to isolated subcollection (never public!)
      if (privateEmail.trim() || privatePhone.trim() || privatePressId.trim()) {
        await setDoc(doc(db, 'reporters', repId, 'private', 'contact'), {
          email: clampString(privateEmail, 200),
          phone: clampString(privatePhone, 30),
          pressId: clampString(privatePressId, 80),
          updatedAt: serverTimestamp(),
        });
      }

      await logActivity(
        editing ? 'UPDATE_REPORTER' : 'CREATE_REPORTER',
        'reporters',
        repId,
        `${editing ? 'Updated' : 'Added'} reporter ${publicPayload.name}`
      );
      setMsg('Reporter profile saved (contact PII stored privately).');
      resetForm();
      await refreshAdminData();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Save failed.');
      try {
        handleFirestoreError(err, OperationType.WRITE, 'reporters');
      } catch {
        // Logged
      }
    }
  };

  const handleDelete = async (rep: Reporter) => {
    if (!window.confirm(`Delete reporter "${rep.name}"?`)) return;
    await deleteDoc(doc(db, 'reporters', rep.id));
    await refreshAdminData();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <form onSubmit={(e) => void handleSave(e)} className="lg:col-span-5 bg-white border border-stone-200 p-5 space-y-3.5 h-fit">
        <h2 className="text-sm font-bold text-[#141211] pb-2 border-b border-stone-200">
          {editing ? 'Edit Reporter Profile' : 'Add Reporter'}
        </h2>
        {msg && <p className="text-xs bg-stone-900 text-white p-2.5">{msg}</p>}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Hindi Name *</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">English Name</label>
            <input
              type="text"
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-xs font-semibold mb-1">Designation *</label>
            <input
              type="text"
              required
              value={designation}
              onChange={(e) => setDesignation(e.target.value)}
              placeholder="वरिष्ठ संवाददाता"
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">District / Bureau</label>
            <input
              type="text"
              value={district}
              onChange={(e) => setDistrict(e.target.value)}
              placeholder="झाँसी / लखनऊ"
              className="w-full h-9 px-2.5 text-xs border border-stone-300"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Profile Photo URL</label>
          <input
            type="text"
            value={photoURL}
            onChange={(e) => setPhotoURL(e.target.value)}
            placeholder="/uploads/... or https://..."
            className="w-full h-9 px-2.5 text-xs border border-stone-300"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1">Biography</label>
          <textarea
            rows={3}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            className="w-full p-2.5 text-xs border border-stone-300"
          />
        </div>

        <div className="p-3.5 bg-stone-50 border border-stone-200 space-y-2.5">
          <p className="text-[11px] font-bold text-[#6B0F1A] flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5" />
            <span>Restricted Contact Information (Admin-Only PII)</span>
          </p>
          <input
            type="email"
            value={privateEmail}
            onChange={(e) => setPrivateEmail(e.target.value)}
            placeholder="Private email address"
            className="w-full h-8 px-2.5 text-xs bg-white border border-stone-300"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={privatePhone}
              onChange={(e) => setPrivatePhone(e.target.value)}
              placeholder="Phone number"
              className="w-full h-8 px-2.5 text-xs bg-white border border-stone-300"
            />
            <input
              type="text"
              value={privatePressId}
              onChange={(e) => setPrivatePressId(e.target.value)}
              placeholder="Press Card ID"
              className="w-full h-8 px-2.5 text-xs bg-white border border-stone-300"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs">
          <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
          <span>Active Reporter Profile</span>
        </label>

        <div className="flex gap-2">
          <button
            type="submit"
            className="flex-1 h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] cursor-pointer"
          >
            {editing ? 'Update Reporter' : 'Add Reporter'}
          </button>
          {editing && (
            <button
              type="button"
              onClick={resetForm}
              className="px-3 h-9 border border-stone-300 text-xs cursor-pointer"
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      <div className="lg:col-span-7 bg-white border border-stone-200 overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
            <tr>
              <th className="py-3 px-4 font-semibold">Reporter</th>
              <th className="py-3 px-4 font-semibold">District</th>
              <th className="py-3 px-4 font-semibold text-right">Articles</th>
              <th className="py-3 px-4 font-semibold">Status</th>
              <th className="py-3 px-4 font-semibold text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {reporters.map((rep) => {
              const artCount = articles.filter((a) => a.reporterId === rep.id).length;
              return (
                <tr key={rep.id} className="hover:bg-stone-50">
                  <td className="py-3 px-4">
                    <p className="font-bold text-[#141211]">{rep.name}</p>
                    <p className="text-[11px] text-stone-500">{rep.designation}</p>
                  </td>
                  <td className="py-3 px-4 text-stone-700">{rep.district || '—'}</td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">{artCount}</td>
                  <td className="py-3 px-4 font-semibold">
                    {rep.isActive ? (
                      <span className="text-emerald-700">Active</span>
                    ) : (
                      <span className="text-stone-400">Inactive</span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <a
                      href={`/reporter/${rep.slug}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex p-1.5 border border-stone-200 text-stone-600 hover:text-[#C41219] mr-1"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleEdit(rep)}
                      className="p-1.5 border border-stone-200 mr-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDelete(rep)}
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

export { UsersRolesPanel } from './UsersRolesPanel';
