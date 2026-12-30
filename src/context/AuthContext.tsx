import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, googleProvider, isQuotaExceededError } from '../lib/firebase';
import {
  getEffectiveUserStatus,
  hashEmailToInviteId,
  isFoundingSuperAdmin,
  isInvitationExpired,
  isStaffRole,
  normalizeEmail,
  RBAC_AUDIT_SUMMARIES,
  ROLE_META,
} from '../lib/rbac';
import { generateSafeId } from '../lib/utils';
import type {
  RbacGuard,
  StaffInvitation,
  UserAccountStatus,
  UserProfile,
  UserRole,
} from '../types/news';

export interface ActivityLogMeta {
  targetUid?: string;
  previousRole?: string;
  newRole?: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: UserProfile | null;
  loading: boolean;
  authError: string | null;
  invitationNotice: string | null;
  clearInvitationNotice: () => void;
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  role: UserRole;
  accountStatus: UserAccountStatus;
  isEmailVerified: boolean;
  isStaff: boolean;
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isEditor: boolean;
  isContentManager: boolean;
  isReporter: boolean;
  logActivity: (
    action: string,
    targetCollection: string,
    targetId: string,
    summary: string,
    meta?: ActivityLogMeta
  ) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [invitationNotice, setInvitationNotice] = useState<string | null>(null);

  const loadOrCreateProfile = useCallback(async (fbUser: FirebaseUser) => {
    const normalizedEmail = normalizeEmail(fbUser.email);
    const isVerified = fbUser.emailVerified === true;
    const isFoundingAdmin = isFoundingSuperAdmin(normalizedEmail, isVerified);

    setInvitationNotice(null);

    // Strictly enforce verified Google/Firebase email before granting CMS access or claiming invitations
    if (!isVerified || !normalizedEmail) {
      setProfile(null);
      setAuthError(
        'आपका ईमेल पता सत्यापित (verified) नहीं है। न्यूज़रूम एक्सेस के लिए सत्यापित Google / Gmail खाते से साइन इन करें।'
      );
      return;
    }

    try {
      const userRef = doc(db, 'users', fbUser.uid);
      const privRef = doc(db, 'users', fbUser.uid, 'private', 'info');
      const snap = await getDoc(userRef);
      const existing = snap.exists() ? (snap.data() as UserProfile) : null;
      const displayName = (
        fbUser.displayName ||
        existing?.displayName ||
        normalizedEmail.split('@')[0] ||
        'User'
      ).slice(0, 120);
      const photoURL = (fbUser.photoURL || existing?.photoURL || '').slice(0, 500);

      // Check for a pending invitation strictly matching this user's verified lowercase Gmail
      let claimedInvitation: StaffInvitation | null = null;
      if (!isFoundingAdmin && existing?.role !== 'super_admin') {
        try {
          const inviteId = await hashEmailToInviteId(normalizedEmail);
          const inviteRef = doc(db, 'staffInvitations', inviteId);
          const inviteSnap = await getDoc(inviteRef);
          if (inviteSnap.exists()) {
            const invite = inviteSnap.data() as StaffInvitation;
            if (
              invite.status === 'pending' &&
              normalizeEmail(invite.email) === normalizedEmail &&
              !isInvitationExpired(invite)
            ) {
              const logId = generateSafeId('acc');
              const guardRef = doc(db, 'systemGuards', 'rbac');

              await runTransaction(db, async (tx) => {
                const freshInviteSnap = await tx.get(inviteRef);
                if (!freshInviteSnap.exists()) {
                  throw new Error('Invitation no longer exists.');
                }
                const freshInvite = freshInviteSnap.data() as StaffInvitation;
                if (
                  freshInvite.status !== 'pending' ||
                  normalizeEmail(freshInvite.email) !== normalizedEmail ||
                  isInvitationExpired(freshInvite)
                ) {
                  throw new Error('Invitation is no longer valid.');
                }

                const freshUserSnap = await tx.get(userRef);
                const freshExisting = freshUserSnap.exists()
                  ? (freshUserSnap.data() as UserProfile)
                  : null;
                if (freshExisting?.role === 'super_admin') {
                  throw new Error('Existing Super Admin cannot overwrite role via invite.');
                }

                const previousRole: string = freshExisting?.role || 'none';
                const needGuardUpdate = freshInvite.role === 'super_admin';
                const guardSnap = needGuardUpdate ? await tx.get(guardRef) : null;

                if (freshExisting) {
                  tx.update(userRef, {
                    displayName,
                    photoURL,
                    role: freshInvite.role,
                    isActive: true,
                    status: 'active',
                    invitedBy: freshInvite.invitedBy,
                    invitedAt: freshInvite.createdAt || serverTimestamp(),
                    invitationId: inviteId,
                    roleChangedAt: serverTimestamp(),
                    lastLoginAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                } else {
                  // Private email is stored strictly inside /users/{uid}/private/info
                  tx.set(userRef, {
                    uid: fbUser.uid,
                    displayName,
                    photoURL,
                    role: freshInvite.role,
                    isActive: true,
                    status: 'active',
                    invitedBy: freshInvite.invitedBy,
                    invitedAt: freshInvite.createdAt || serverTimestamp(),
                    invitationId: inviteId,
                    roleChangedAt: serverTimestamp(),
                    lastLoginAt: serverTimestamp(),
                    createdAt: serverTimestamp(),
                    updatedAt: serverTimestamp(),
                  });
                  tx.set(privRef, {
                    email: normalizedEmail.slice(0, 200),
                    updatedAt: serverTimestamp(),
                  });
                }

                tx.update(inviteRef, {
                  status: 'accepted',
                  acceptedByUid: fbUser.uid,
                  acceptedAt: serverTimestamp(),
                  acceptedLogId: logId,
                  updatedAt: serverTimestamp(),
                });

                tx.set(doc(db, 'rbacAuditLogs', logId), {
                  id: logId,
                  actorId: fbUser.uid,
                  actorName: displayName,
                  actorRole: freshInvite.role,
                  action: 'ACCEPT_INVITATION',
                  targetCollection: 'staffInvitations',
                  targetId: inviteId,
                  targetUid: fbUser.uid,
                  targetEmail: normalizedEmail,
                  previousRole,
                  newRole: freshInvite.role,
                  summary: RBAC_AUDIT_SUMMARIES.acceptInvitation(
                    normalizedEmail,
                    freshInvite.role,
                    previousRole
                  ),
                  createdAt: serverTimestamp(),
                });

                if (needGuardUpdate && guardSnap?.exists()) {
                  const guardData = guardSnap.data() as RbacGuard;
                  const uids = Array.isArray(guardData.activeSuperAdminUids)
                    ? guardData.activeSuperAdminUids
                    : [];
                  if (!uids.includes(fbUser.uid)) {
                    const nextUids = [...uids, fbUser.uid];
                    tx.update(guardRef, {
                      activeSuperAdminCount: nextUids.length,
                      activeSuperAdminUids: nextUids,
                      lastOperation: 'claim',
                      lastChangedUid: fbUser.uid,
                      lastAuditLogId: logId,
                      updatedBy: fbUser.uid,
                      updatedAt: serverTimestamp(),
                    });
                  }
                }
              });

              claimedInvitation = invite;
              setInvitationNotice(
                `आपका निमंत्रण सत्यापित हो गया है। आपको ${ROLE_META[invite.role].labelHi} (${ROLE_META[invite.role].label}) भूमिका प्रदान की गई है।`
              );
            }
          }
        } catch (inviteErr) {
          console.warn('Invitation check/claim skipped:', inviteErr);
        }
      }

      if (claimedInvitation) {
        const refreshed = await getDoc(userRef);
        setProfile(
          refreshed.exists()
            ? (refreshed.data() as UserProfile)
            : {
                uid: fbUser.uid,
                displayName,
                photoURL,
                role: claimedInvitation.role,
                isActive: true,
                status: 'active',
              }
        );
        return;
      }

      if (existing) {
        // Record last login timestamp without touching role, status, or legacy email field
        try {
          const patch: Record<string, unknown> = {
            lastLoginAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          if (fbUser.displayName && fbUser.displayName !== existing.displayName) {
            patch.displayName = displayName;
          }
          if (fbUser.photoURL && fbUser.photoURL !== existing.photoURL) {
            patch.photoURL = photoURL;
          }
          await updateDoc(userRef, patch);

          // Ensure isolated private/info exists for legacy profiles without duplicating email on /users/{uid}
          try {
            const privSnap = await getDoc(privRef);
            if (!privSnap.exists()) {
              await setDoc(privRef, {
                email: normalizedEmail.slice(0, 200),
                updatedAt: serverTimestamp(),
              });
            }
          } catch {
            // Non-blocking private info backfill
          }

          setProfile({
            ...existing,
            displayName: (patch.displayName as string) || existing.displayName,
            photoURL: (patch.photoURL as string) || existing.photoURL,
          });
        } catch {
          setProfile(existing);
        }
      } else {
        const assignedRole: UserRole = isFoundingAdmin ? 'super_admin' : 'reader';
        const batch = writeBatch(db);
        const newProfile: Record<string, unknown> = {
          uid: fbUser.uid,
          displayName,
          photoURL,
          role: assignedRole,
          isActive: true,
          status: 'active',
          lastLoginAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };

        batch.set(userRef, newProfile);
        batch.set(privRef, {
          email: normalizedEmail.slice(0, 200),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();

        const freshSnap = await getDoc(userRef);
        setProfile(
          freshSnap.exists()
            ? (freshSnap.data() as UserProfile)
            : (newProfile as unknown as UserProfile)
        );
      }
    } catch (err) {
      if (isQuotaExceededError(err)) {
        if (!isFoundingAdmin) {
          setAuthError('डेटाबेस की दैनिक सीमा अस्थायी रूप से पूर्ण हो गई है। कृपया बाद में प्रयास करें।');
        }
        return;
      }
      console.error('Failed to load/create user profile:', err);
      setAuthError(err instanceof Error ? err.message : 'Unable to load user profile.');
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      setAuthError(null);
      if (fbUser) {
        await loadOrCreateProfile(fbUser);
      } else {
        setProfile(null);
        setInvitationNotice(null);
      }
      setLoading(false);
    });
    return unsubscribe;
  }, [loadOrCreateProfile]);

  // Real-time single-document watcher so revoked/deactivated staff lose open-tab UI immediately
  useEffect(() => {
    const uid = firebaseUser?.uid;
    const isVerified = firebaseUser?.emailVerified === true;
    if (!uid || !isVerified) return;
    if (isFoundingSuperAdmin(firebaseUser?.email, isVerified)) return;

    const unsubscribe = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (!snap.exists()) {
          setProfile(null);
          return;
        }
        setProfile(snap.data() as UserProfile);
      },
      (err) => {
        console.warn('Live profile status watcher interrupted:', err);
      }
    );
    return unsubscribe;
  }, [firebaseUser?.email, firebaseUser?.emailVerified, firebaseUser?.uid]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in failed.';
      setAuthError(message);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    setInvitationNotice(null);
    await firebaseSignOut(auth);
    setProfile(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (firebaseUser) {
      await loadOrCreateProfile(firebaseUser);
    }
  }, [firebaseUser, loadOrCreateProfile]);

  const isEmailVerified = Boolean(firebaseUser?.emailVerified === true);
  const isFoundingAdmin = isFoundingSuperAdmin(firebaseUser?.email, isEmailVerified);

  // Authoritative Firestore /users/{uid} role; founding anchor is recovery-only for verified bundelimenzo@gmail.com
  const role: UserRole = !isEmailVerified
    ? 'reader'
    : isFoundingAdmin
    ? 'super_admin'
    : profile?.role || 'reader';

  const accountStatus: UserAccountStatus = !isEmailVerified
    ? 'inactive'
    : isFoundingAdmin
    ? 'active'
    : getEffectiveUserStatus(profile);

  const active = isEmailVerified && accountStatus === 'active';

  const isSuperAdmin = active && role === 'super_admin';
  const isAdmin = active && (role === 'super_admin' || role === 'admin');
  const isEditor = active && (role === 'super_admin' || role === 'admin' || role === 'editor');
  const isContentManager =
    active && (role === 'super_admin' || role === 'admin' || role === 'content_manager');
  const isReporter = active && role === 'reporter';
  const isStaff = active && isStaffRole(role);

  const logActivity = useCallback(
    async (
      action: string,
      targetCollection: string,
      targetId: string,
      summary: string,
      meta?: ActivityLogMeta
    ) => {
      if (!firebaseUser || !isStaff) return;
      const logId = generateSafeId('log');
      const payload: Record<string, unknown> = {
        id: logId,
        actorId: firebaseUser.uid,
        actorName: (profile?.displayName || firebaseUser.displayName || 'Staff').slice(0, 120),
        actorRole: role,
        action: action.slice(0, 80),
        targetCollection: targetCollection.slice(0, 60),
        targetId: targetId.slice(0, 128),
        summary: summary.slice(0, 300),
        createdAt: serverTimestamp(),
      };
      if (meta?.targetUid) payload.targetUid = meta.targetUid.slice(0, 128);
      if (meta?.previousRole) payload.previousRole = meta.previousRole.slice(0, 40);
      if (meta?.newRole) payload.newRole = meta.newRole.slice(0, 40);

      try {
        await setDoc(doc(db, 'activityLogs', logId), payload);
      } catch (err) {
        console.warn('Activity log write skipped:', err);
      }
    },
    [firebaseUser, isStaff, profile?.displayName, role]
  );

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        profile,
        loading,
        authError,
        invitationNotice,
        clearInvitationNotice: () => setInvitationNotice(null),
        signInWithGoogle,
        signOut,
        refreshProfile,
        role,
        accountStatus,
        isEmailVerified,
        isStaff,
        isSuperAdmin,
        isAdmin,
        isEditor,
        isContentManager,
        isReporter,
        logActivity,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
