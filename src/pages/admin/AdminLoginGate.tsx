import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, LogIn, LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { ROLE_META } from '../../lib/rbac';
import { BRAND_LOGO_URL } from '../../types/news';

export const AdminLoginGate: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    firebaseUser,
    loading,
    authError,
    invitationNotice,
    clearInvitationNotice,
    signInWithGoogle,
    signOut,
    refreshProfile,
    isEmailVerified,
    accountStatus,
    isStaff,
    role,
  } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-6">
        <div className="text-center space-y-3">
          <img
            src={BRAND_LOGO_URL}
            alt="BHARAT STATE"
            className="w-16 h-16 rounded-full mx-auto object-cover border border-stone-200"
          />
          <p className="text-sm font-medium text-stone-600">न्यूज़रूम प्रमाणीकरण जाँचा जा रहा है...</p>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#181312] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-stone-200 p-8">
          <div className="text-center pb-6 border-b border-stone-200">
            <img
              src={BRAND_LOGO_URL}
              alt="BHARAT STATE Logo"
              className="w-20 h-20 rounded-full mx-auto mb-4 object-cover border border-stone-200"
            />
            <p className="text-xs font-bold tracking-widest uppercase text-[#C41219]">
              BHARAT STATE NEWSROOM CMS
            </p>
            <h1 className="font-editorial text-2xl font-bold text-[#141211] mt-1">
              संपादकीय एवं एडमिन लॉगिन
            </h1>
            <p className="text-xs text-stone-500 mt-1.5">
              केवल अधिकृत या आमंत्रित (Invited) सत्यापित Google खाते के लिए
            </p>
          </div>

          <div className="pt-6 space-y-4">
            {authError && (
              <div className="p-3 bg-red-50 border border-red-200 text-xs text-red-800">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void signInWithGoogle()}
              className="w-full h-12 bg-[#C41219] hover:bg-[#9B0E14] text-white text-sm font-semibold flex items-center justify-center gap-2.5 transition-colors cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>Google खाते से सुरक्षित साइन इन करें</span>
            </button>

            <div className="pt-4 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <Link to="/" className="inline-flex items-center gap-1 hover:text-[#C41219]">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>पोर्टल पर वापस जाएँ</span>
              </Link>
              <span>Dynamic RBAC Protected</span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!isStaff) {
    const isRevoked = isEmailVerified && accountStatus === 'revoked';
    const isDeactivated = isEmailVerified && accountStatus === 'inactive';

    const title = !isEmailVerified
      ? 'ईमेल सत्यापन आवश्यक है'
      : isRevoked
      ? 'आपका सीएमएस एक्सेस निरस्त कर दिया गया है'
      : isDeactivated
      ? 'आपका खाता निष्क्रिय (Deactivated) है'
      : 'न्यूज़रूम एक्सेस सीमित है';

    const description = !isEmailVerified ? (
      <>
        आपका खाता <strong>{firebaseUser.email}</strong> अभी सत्यापित (email verified) नहीं है। कृपया सत्यापित Google / Gmail खाते से साइन इन करें।
      </>
    ) : isRevoked ? (
      <>
        <strong>{firebaseUser.email}</strong> के लिए Admin Panel अनुमति Super Admin द्वारा निरस्त (Revoke) कर दी गई है। पुनः एक्सेस के लिए Super Admin से संपर्क करें।
      </>
    ) : isDeactivated ? (
      <>
        <strong>{firebaseUser.email}</strong> का स्टाफ खाता अभी निष्क्रिय है। कृपया Super Admin से इसे पुनः सक्रिय करने का अनुरोध करें।
      </>
    ) : (
      <>
        आप <strong>{firebaseUser.email}</strong> (भूमिका:{' '}
        <span className="font-mono">{ROLE_META[role]?.label || role}</span>) के रूप में लॉग इन हैं। इस डैशबोर्ड के लिए Admin, Editor, Content Manager या Reporter निमंत्रण आवश्यक है।
      </>
    );

    return (
      <div className="min-h-screen bg-[#FAF9F7] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-stone-200 p-8 text-center">
          <div className="w-12 h-12 mx-auto mb-4 bg-red-50 text-[#C41219] flex items-center justify-center border border-red-200">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-editorial text-2xl font-bold text-[#141211] mb-2">{title}</h1>
          <p className="text-sm text-stone-600 leading-relaxed mb-4">{description}</p>
          {authError && (
            <div className="p-2.5 bg-red-50 border border-red-200 text-xs text-red-800 mb-4 text-left">
              {authError}
            </div>
          )}
          <p className="text-xs text-stone-500 mb-6">
            यदि Super Admin ने आपको अभी आमंत्रित किया है, तो नीचे <strong>एक्सेस पुनः जाँचें</strong> दबाएँ।
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => void refreshProfile()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 border border-stone-300 text-xs font-semibold text-stone-800 hover:bg-stone-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>एक्सेस पुनः जाँचें</span>
            </button>
            <Link
              to="/"
              className="px-4 py-2.5 border border-stone-300 text-xs font-semibold text-stone-800 hover:bg-stone-50"
            >
              पोर्टल देखें
            </Link>
            <button
              type="button"
              onClick={() => void signOut()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 bg-[#141211] text-white text-xs font-semibold hover:bg-[#C41219] cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>साइन आउट</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      {invitationNotice && (
        <div className="bg-emerald-700 text-white px-4 py-2.5 text-xs flex items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{invitationNotice}</span>
          </div>
          <button
            type="button"
            onClick={clearInvitationNotice}
            className="underline font-semibold whitespace-nowrap cursor-pointer"
          >
            बंद करें
          </button>
        </div>
      )}
      {children}
    </>
  );
};
