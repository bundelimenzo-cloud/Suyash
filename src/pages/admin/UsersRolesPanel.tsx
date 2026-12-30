import React, { useMemo, useState } from 'react';
import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  serverTimestamp,
  Timestamp,
  where,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Ban,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  History,
  Lock,
  MailPlus,
  RefreshCw,
  RotateCcw,
  Search,
  Shield,
  ShieldCheck,
  ShieldOff,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { db } from '../../lib/firebase';
import {
  ALL_ROLE_LIST,
  FOUNDING_SUPER_ADMIN_EMAIL,
  getEffectiveUserStatus,
  hashEmailToInviteId,
  INVITABLE_ROLE_LIST,
  isFoundingSuperAdmin,
  isInvitationExpired,
  isStaffRole,
  isUserDocActiveSuperAdmin,
  isValidGmailAddress,
  normalizeEmail,
  RBAC_AUDIT_SUMMARIES,
  ROLE_META,
} from '../../lib/rbac';
import { clampString, formatHindiDate, generateSafeId } from '../../lib/utils';
import type {
  RbacGuard,
  StaffInvitation,
  UserAccountStatus,
  UserPrivateInfo,
  UserProfile,
  UserRole,
} from '../../types/news';
import { useAdminData } from './AdminDataContext';

const PAGE_SIZE = 10;

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  tone: 'danger' | 'warning';
  onConfirm: () => Promise<void>;
}

function formatStatusLabel(status: UserAccountStatus): string {
  if (status === 'revoked') return 'Revoked';
  if (status === 'inactive') return 'Inactive';
  return 'Active';
}

function getStatusBadgeClass(status: UserAccountStatus): string {
  if (status === 'revoked') return 'bg-red-50 text-red-800 border-red-300';
  if (status === 'inactive') return 'bg-amber-50 text-amber-800 border-amber-300';
  return 'bg-emerald-50 text-emerald-800 border-emerald-300';
}

export const UsersRolesPanel: React.FC = () => {
  const { isSuperAdmin, isEmailVerified, firebaseUser, profile, refreshProfile } = useAuth();
  const {
    users,
    invitations,
    rbacAuditLogs,
    rbacGuard,
    refreshUsersAndInvitations,
  } = useAdminData();

  const isFoundingActor = isFoundingSuperAdmin(firebaseUser?.email, isEmailVerified);

  const [activeTab, setActiveTab] = useState<'users' | 'invitations' | 'audit'>('users');
  const [searchTerm, setSearchTerm] = useState('');
  const [roleFilter, setRoleFilter] = useState<'staff_only' | 'all' | UserRole>('staff_only');
  const [statusFilter, setStatusFilter] = useState<'all' | UserAccountStatus>('all');
  const [page, setPage] = useState(1);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState<UserRole>('editor');
  const [inviteExpiryDays, setInviteExpiryDays] = useState<'7' | '30' | 'never'>('30');
  const [inviteNote, setInviteNote] = useState('');
  const [inviteSearch, setInviteSearch] = useState('');
  const [inviteStatusFilter, setInviteStatusFilter] = useState<
    'all' | 'pending' | 'accepted' | 'revoked' | 'expired'
  >('all');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [confirmState, setConfirmState] = useState<ConfirmState | null>(null);

  const stats = useMemo(() => {
    const activeStaff = users.filter(
      (u) => isStaffRole(u.role) && getEffectiveUserStatus(u) === 'active'
    ).length;
    const activeSuperAdmins = rbacGuard
      ? rbacGuard.activeSuperAdminCount
      : users.filter((u) => isUserDocActiveSuperAdmin(u)).length;
    const pendingInvites = invitations.filter(
      (inv) => inv.status === 'pending' && !isInvitationExpired(inv)
    ).length;
    const inactiveOrRevoked = users.filter(
      (u) => isStaffRole(u.role) && getEffectiveUserStatus(u) !== 'active'
    ).length;
    return { activeStaff, activeSuperAdmins, pendingInvites, inactiveOrRevoked };
  }, [users, invitations, rbacGuard]);

  const filteredUsers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return users.filter((u) => {
      const effStatus = getEffectiveUserStatus(u);
      if (roleFilter === 'staff_only' && !isStaffRole(u.role)) return false;
      if (roleFilter !== 'staff_only' && roleFilter !== 'all' && u.role !== roleFilter) return false;
      if (statusFilter !== 'all' && effStatus !== statusFilter) return false;
      if (!q) return true;
      return (
        (u.displayName || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q) ||
        u.uid.toLowerCase().includes(q) ||
        ROLE_META[u.role].label.toLowerCase().includes(q)
      );
    });
  }, [users, searchTerm, roleFilter, statusFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paginatedUsers = filteredUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const filteredInvitations = useMemo(() => {
    const q = inviteSearch.trim().toLowerCase();
    return invitations.filter((inv) => {
      const expired = inv.status === 'pending' && isInvitationExpired(inv);
      if (inviteStatusFilter === 'expired' && !expired) return false;
      if (inviteStatusFilter === 'pending' && (inv.status !== 'pending' || expired)) return false;
      if (inviteStatusFilter === 'accepted' && inv.status !== 'accepted') return false;
      if (inviteStatusFilter === 'revoked' && inv.status !== 'revoked') return false;
      if (!q) return true;
      return (
        inv.email.toLowerCase().includes(q) ||
        (inv.displayName || '').toLowerCase().includes(q) ||
        ROLE_META[inv.role].label.toLowerCase().includes(q)
      );
    });
  }, [invitations, inviteSearch, inviteStatusFilter]);

  const showSuccess = (text: string) => setFeedback({ type: 'success', text });
  const showError = (text: string) => setFeedback({ type: 'error', text });

  const actorDisplayName = () =>
    clampString(profile?.displayName || firebaseUser?.displayName || 'Super Admin', 120);

  /**
   * One-time initialization of the durable singleton /systemGuards/rbac lock/counter document.
   * Callable strictly by the founding recovery Super Admin (bundelimenzo@gmail.com).
   */
  const handleInitializeRbacGuard = async () => {
    if (!isFoundingActor || !firebaseUser) {
      showError(
        `Only the founding recovery Super Admin (${FOUNDING_SUPER_ADMIN_EMAIL}) can initialize the singleton RBAC guard.`
      );
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const snap = await getDocs(
        query(collection(db, 'users'), where('role', '==', 'super_admin'), where('isActive', '==', true))
      );
      const activeUidsSet = new Set<string>([firebaseUser.uid]);
      for (const d of snap.docs) {
        const u = d.data() as UserProfile;
        if (isUserDocActiveSuperAdmin(u)) {
          activeUidsSet.add(u.uid);
        }
      }
      const activeSuperAdminUids = Array.from(activeUidsSet).slice(0, 50);
      const logId = generateSafeId('rbc');
      const guardRef = doc(db, 'systemGuards', 'rbac');

      await runTransaction(db, async (tx) => {
        const existingGuard = await tx.get(guardRef);
        if (existingGuard.exists()) {
          throw new Error('Singleton RBAC guard (/systemGuards/rbac) is already initialized.');
        }

        tx.set(guardRef, {
          id: 'rbac',
          activeSuperAdminCount: activeSuperAdminUids.length,
          activeSuperAdminUids,
          foundingEmail: FOUNDING_SUPER_ADMIN_EMAIL,
          lastOperation: 'bootstrap',
          lastChangedUid: firebaseUser.uid,
          lastAuditLogId: logId,
          updatedBy: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'rbacAuditLogs', logId), {
          id: logId,
          actorId: firebaseUser.uid,
          actorName: actorDisplayName(),
          actorRole: 'super_admin',
          action: 'INIT_RBAC_GUARD',
          targetCollection: 'systemGuards',
          targetId: 'rbac',
          targetEmail: FOUNDING_SUPER_ADMIN_EMAIL,
          previousRole: 'none',
          newRole: 'super_admin',
          summary: RBAC_AUDIT_SUMMARIES.initRbacGuard(activeSuperAdminUids.length),
          createdAt: serverTimestamp(),
        });
      });

      showSuccess(
        `Initialized singleton RBAC guard with ${activeSuperAdminUids.length} active Super Admin account(s).`
      );
      await refreshUsersAndInvitations();
      await refreshProfile();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to initialize RBAC guard.');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Resolves the authoritative target email strictly inside an active transaction
   * (/users/{uid}/private/info first, then legacy /users/{uid}.email, else '').
   */
  const resolveVerifiedTargetEmail = (
    privSnapData: UserPrivateInfo | undefined,
    userSnapData: UserProfile
  ): string => {
    if (privSnapData?.email) return normalizeEmail(privSnapData.email);
    if (userSnapData.email) return normalizeEmail(userSnapData.email);
    return '';
  };

  const applyRoleChange = async (target: UserProfile, newRole: UserRole) => {
    if (!isSuperAdmin || !firebaseUser) return;
    if (target.uid === firebaseUser.uid) {
      showError('Security policy prevents changing your own role.');
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const logId = generateSafeId('rbc');
      const userRef = doc(db, 'users', target.uid);
      const privRef = doc(db, 'users', target.uid, 'private', 'info');
      const guardRef = doc(db, 'systemGuards', 'rbac');

      const result = await runTransaction(db, async (tx) => {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) {
          throw new Error('Target user profile no longer exists.');
        }
        const privSnap = await tx.get(privRef);
        const currentUser = userSnap.data() as UserProfile;
        const privData = privSnap.exists() ? (privSnap.data() as UserPrivateInfo) : undefined;
        const targetEmail = resolveVerifiedTargetEmail(privData, currentUser);

        if (targetEmail === FOUNDING_SUPER_ADMIN_EMAIL) {
          throw new Error(
            `Founding recovery Super Admin (${FOUNDING_SUPER_ADMIN_EMAIL}) is locked by security policy.`
          );
        }

        const previousRole = currentUser.role;
        if (previousRole === newRole) {
          return { changed: false as const, previousRole, targetEmail };
        }

        const wasActiveSA = isUserDocActiveSuperAdmin(currentUser);
        const willBeActiveSA = isUserDocActiveSuperAdmin({
          role: newRole,
          isActive: currentUser.isActive,
          status: currentUser.status,
        });

        let guardSnapData: RbacGuard | null = null;
        if (wasActiveSA !== willBeActiveSA) {
          const guardSnap = await tx.get(guardRef);
          if (!guardSnap.exists()) {
            if (wasActiveSA) {
              throw new Error(
                'Initialize the singleton RBAC guard (/systemGuards/rbac) as founding Super Admin before demoting any Super Admin.'
              );
            }
          } else {
            guardSnapData = guardSnap.data() as RbacGuard;
          }
        }

        tx.update(userRef, {
          role: newRole,
          updatedBy: firebaseUser.uid,
          lastAuditLogId: logId,
          roleChangedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (wasActiveSA && !willBeActiveSA) {
          if (!guardSnapData) {
            throw new Error('Singleton RBAC guard is required to demote a Super Admin.');
          }
          const nextUids = guardSnapData.activeSuperAdminUids.filter((id) => id !== target.uid);
          if (guardSnapData.activeSuperAdminUids.length < 2 || nextUids.length < 1) {
            throw new Error('Cannot demote the last active Super Admin account.');
          }
          tx.update(guardRef, {
            activeSuperAdminCount: nextUids.length,
            activeSuperAdminUids: nextUids,
            lastOperation: 'demote',
            lastChangedUid: target.uid,
            lastAuditLogId: logId,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        } else if (!wasActiveSA && willBeActiveSA && guardSnapData) {
          const nextUids = guardSnapData.activeSuperAdminUids.includes(target.uid)
            ? guardSnapData.activeSuperAdminUids
            : [...guardSnapData.activeSuperAdminUids, target.uid];
          tx.update(guardRef, {
            activeSuperAdminCount: nextUids.length,
            activeSuperAdminUids: nextUids,
            lastOperation: 'promote',
            lastChangedUid: target.uid,
            lastAuditLogId: logId,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }

        tx.set(doc(db, 'rbacAuditLogs', logId), {
          id: logId,
          actorId: firebaseUser.uid,
          actorName: actorDisplayName(),
          actorRole: 'super_admin',
          action: 'UPDATE_USER_ROLE',
          targetCollection: 'users',
          targetId: target.uid,
          targetUid: target.uid,
          targetEmail,
          previousRole,
          newRole,
          summary: RBAC_AUDIT_SUMMARIES.updateUserRole(target.uid, previousRole, newRole),
          createdAt: serverTimestamp(),
        });

        return { changed: true as const, previousRole, targetEmail };
      });

      if (result.changed) {
        showSuccess(
          `Updated ${result.targetEmail || target.displayName} from ${ROLE_META[result.previousRole].label} to ${ROLE_META[newRole].label}.`
        );
        await refreshUsersAndInvitations();
      }
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Role update was rejected by security rules.');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleSelect = (target: UserProfile, nextRole: UserRole) => {
    if (target.role === nextRole) return;
    if (nextRole === 'super_admin' || nextRole === 'admin' || target.role === 'super_admin') {
      setConfirmState({
        title: `Change role to ${ROLE_META[nextRole].label}?`,
        message: `You are about to change ${target.email || target.displayName} from ${ROLE_META[target.role].label} to ${ROLE_META[nextRole].label}. High-privilege changes run atomically against the singleton RBAC guard.`,
        confirmLabel: `Assign ${ROLE_META[nextRole].label}`,
        tone: nextRole === 'super_admin' ? 'danger' : 'warning',
        onConfirm: () => applyRoleChange(target, nextRole),
      });
      return;
    }
    void applyRoleChange(target, nextRole);
  };

  const applyStatusChange = async (target: UserProfile, nextStatus: UserAccountStatus) => {
    if (!isSuperAdmin || !firebaseUser) return;
    if (target.uid === firebaseUser.uid) {
      showError('You cannot deactivate or revoke your own Super Admin account.');
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const logId = generateSafeId('rbc');
      const userRef = doc(db, 'users', target.uid);
      const privRef = doc(db, 'users', target.uid, 'private', 'info');
      const guardRef = doc(db, 'systemGuards', 'rbac');

      const result = await runTransaction(db, async (tx) => {
        const userSnap = await tx.get(userRef);
        if (!userSnap.exists()) {
          throw new Error('Target user profile no longer exists.');
        }
        const privSnap = await tx.get(privRef);
        const currentUser = userSnap.data() as UserProfile;
        const privData = privSnap.exists() ? (privSnap.data() as UserPrivateInfo) : undefined;
        const targetEmail = resolveVerifiedTargetEmail(privData, currentUser);

        if (targetEmail === FOUNDING_SUPER_ADMIN_EMAIL) {
          throw new Error(
            `Founding recovery Super Admin (${FOUNDING_SUPER_ADMIN_EMAIL}) cannot be deactivated or revoked.`
          );
        }

        const prevRole = currentUser.role;
        const isActive = nextStatus === 'active';
        const wasActiveSA = isUserDocActiveSuperAdmin(currentUser);
        const willBeActiveSA = isUserDocActiveSuperAdmin({
          role: prevRole,
          isActive,
          status: nextStatus,
        });

        let guardSnapData: RbacGuard | null = null;
        if (wasActiveSA !== willBeActiveSA) {
          const guardSnap = await tx.get(guardRef);
          if (!guardSnap.exists()) {
            if (wasActiveSA) {
              throw new Error(
                'Initialize the singleton RBAC guard (/systemGuards/rbac) as founding Super Admin before deactivating or revoking any Super Admin.'
              );
            }
          } else {
            guardSnapData = guardSnap.data() as RbacGuard;
          }
        }

        tx.update(userRef, {
          isActive,
          status: nextStatus,
          updatedBy: firebaseUser.uid,
          lastAuditLogId: logId,
          roleChangedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        if (wasActiveSA && !willBeActiveSA) {
          if (!guardSnapData) {
            throw new Error('Singleton RBAC guard is required to deactivate a Super Admin.');
          }
          const nextUids = guardSnapData.activeSuperAdminUids.filter((id) => id !== target.uid);
          if (guardSnapData.activeSuperAdminUids.length < 2 || nextUids.length < 1) {
            throw new Error('Cannot deactivate or revoke the last active Super Admin account.');
          }
          tx.update(guardRef, {
            activeSuperAdminCount: nextUids.length,
            activeSuperAdminUids: nextUids,
            lastOperation: 'demote',
            lastChangedUid: target.uid,
            lastAuditLogId: logId,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        } else if (!wasActiveSA && willBeActiveSA && guardSnapData) {
          const nextUids = guardSnapData.activeSuperAdminUids.includes(target.uid)
            ? guardSnapData.activeSuperAdminUids
            : [...guardSnapData.activeSuperAdminUids, target.uid];
          tx.update(guardRef, {
            activeSuperAdminCount: nextUids.length,
            activeSuperAdminUids: nextUids,
            lastOperation: 'promote',
            lastChangedUid: target.uid,
            lastAuditLogId: logId,
            updatedBy: firebaseUser.uid,
            updatedAt: serverTimestamp(),
          });
        }

        const action =
          nextStatus === 'active'
            ? 'ACTIVATE_USER'
            : nextStatus === 'revoked'
            ? 'REVOKE_USER_ACCESS'
            : 'DEACTIVATE_USER';
        const newRole = nextStatus === 'revoked' ? 'revoked' : prevRole;
        const summary =
          nextStatus === 'active'
            ? RBAC_AUDIT_SUMMARIES.activateUser(target.uid, newRole)
            : nextStatus === 'revoked'
            ? RBAC_AUDIT_SUMMARIES.revokeUserAccess(target.uid, prevRole)
            : RBAC_AUDIT_SUMMARIES.deactivateUser(target.uid, prevRole);

        tx.set(doc(db, 'rbacAuditLogs', logId), {
          id: logId,
          actorId: firebaseUser.uid,
          actorName: actorDisplayName(),
          actorRole: 'super_admin',
          action,
          targetCollection: 'users',
          targetId: target.uid,
          targetUid: target.uid,
          targetEmail,
          previousRole: prevRole,
          newRole,
          summary,
          createdAt: serverTimestamp(),
        });

        return { targetEmail };
      });

      showSuccess(
        `${result.targetEmail || target.displayName} is now ${formatStatusLabel(nextStatus)}.`
      );
      await refreshUsersAndInvitations();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Status update was rejected by security rules.');
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveUser = (target: UserProfile) => {
    if (!isSuperAdmin || !firebaseUser) return;
    if (target.uid === firebaseUser.uid) {
      showError('You cannot remove your own account.');
      return;
    }
    setConfirmState({
      title: 'Remove Staff Account?',
      message: `This atomically deletes the CMS user profile and private contact record for ${target.email || target.displayName} (${ROLE_META[target.role].label}). Existing articles written by this user remain intact.`,
      confirmLabel: 'Remove Account',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(true);
        setFeedback(null);
        try {
          const logId = generateSafeId('rbc');
          const userRef = doc(db, 'users', target.uid);
          const privRef = doc(db, 'users', target.uid, 'private', 'info');
          const guardRef = doc(db, 'systemGuards', 'rbac');

          const result = await runTransaction(db, async (tx) => {
            const userSnap = await tx.get(userRef);
            if (!userSnap.exists()) {
              throw new Error('Target user profile no longer exists.');
            }
            const privSnap = await tx.get(privRef);
            const currentUser = userSnap.data() as UserProfile;
            const privData = privSnap.exists() ? (privSnap.data() as UserPrivateInfo) : undefined;
            const targetEmail = resolveVerifiedTargetEmail(privData, currentUser);

            if (targetEmail === FOUNDING_SUPER_ADMIN_EMAIL) {
              throw new Error(
                `Founding recovery Super Admin (${FOUNDING_SUPER_ADMIN_EMAIL}) cannot be removed.`
              );
            }

            const wasActiveSA = isUserDocActiveSuperAdmin(currentUser);
            if (wasActiveSA) {
              const guardSnap = await tx.get(guardRef);
              if (!guardSnap.exists()) {
                throw new Error(
                  'Initialize the singleton RBAC guard (/systemGuards/rbac) as founding Super Admin before removing any Super Admin.'
                );
              }
              const guardData = guardSnap.data() as RbacGuard;
              const nextUids = guardData.activeSuperAdminUids.filter((id) => id !== target.uid);
              if (guardData.activeSuperAdminUids.length < 2 || nextUids.length < 1) {
                throw new Error('Cannot remove the last active Super Admin account.');
              }
              tx.update(guardRef, {
                activeSuperAdminCount: nextUids.length,
                activeSuperAdminUids: nextUids,
                lastOperation: 'demote',
                lastChangedUid: target.uid,
                lastAuditLogId: logId,
                updatedBy: firebaseUser.uid,
                updatedAt: serverTimestamp(),
              });
            }

            if (privSnap.exists()) {
              tx.delete(privRef);
            }
            tx.delete(userRef);

            tx.set(doc(db, 'rbacAuditLogs', logId), {
              id: logId,
              actorId: firebaseUser.uid,
              actorName: actorDisplayName(),
              actorRole: 'super_admin',
              action: 'REMOVE_USER',
              targetCollection: 'users',
              targetId: target.uid,
              targetUid: target.uid,
              targetEmail,
              previousRole: currentUser.role,
              newRole: 'removed',
              summary: RBAC_AUDIT_SUMMARIES.removeUser(target.uid, currentUser.role),
              createdAt: serverTimestamp(),
            });

            return { targetEmail };
          });

          showSuccess(`Removed account for ${result.targetEmail || target.displayName}.`);
          await refreshUsersAndInvitations();
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to remove account.');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const submitInvitation = async () => {
    if (!isSuperAdmin || !firebaseUser) return;
    const normalized = normalizeEmail(inviteEmail);
    if (!isValidGmailAddress(normalized)) {
      showError('Please enter a valid Gmail address (e.g., editor@gmail.com).');
      return;
    }
    if (normalized === normalizeEmail(firebaseUser.email)) {
      showError('You cannot create an invitation for your own signed-in Gmail address.');
      return;
    }
    if (normalized === FOUNDING_SUPER_ADMIN_EMAIL) {
      showError(
        `Cannot create or modify invitations for founding recovery anchor ${FOUNDING_SUPER_ADMIN_EMAIL}.`
      );
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const inviteId = await hashEmailToInviteId(normalized);
      const invRef = doc(db, 'staffInvitations', inviteId);
      const logId = generateSafeId('rbc');

      const expiresAt =
        inviteExpiryDays === 'never'
          ? null
          : Timestamp.fromMillis(Date.now() + Number(inviteExpiryDays) * 24 * 60 * 60 * 1000);

      const actorName = actorDisplayName();

      const actionKind = await runTransaction(db, async (tx) => {
        const existingSnap = await tx.get(invRef);
        if (existingSnap.exists()) {
          const prev = existingSnap.data() as StaffInvitation;
          tx.update(invRef, {
            displayName: clampString(inviteName, 120),
            role: inviteRole,
            status: 'pending',
            note: clampString(inviteNote, 300),
            invitedBy: firebaseUser.uid,
            invitedByName: actorName,
            acceptedByUid: '',
            acceptedAt: null,
            acceptedLogId: '',
            lastAuditLogId: logId,
            revokedBy: '',
            revokedAt: null,
            expiresAt,
            updatedAt: serverTimestamp(),
          });
          tx.set(doc(db, 'rbacAuditLogs', logId), {
            id: logId,
            actorId: firebaseUser.uid,
            actorName,
            actorRole: 'super_admin',
            action: 'UPDATE_INVITATION',
            targetCollection: 'staffInvitations',
            targetId: inviteId,
            targetEmail: normalized,
            previousRole: prev.role,
            newRole: inviteRole,
            summary: RBAC_AUDIT_SUMMARIES.updateInvitation(normalized, prev.role, inviteRole),
            createdAt: serverTimestamp(),
          });
          return 'updated' as const;
        }

        tx.set(invRef, {
          id: inviteId,
          email: normalized,
          displayName: clampString(inviteName, 120),
          role: inviteRole,
          status: 'pending',
          note: clampString(inviteNote, 300),
          invitedBy: firebaseUser.uid,
          invitedByName: actorName,
          lastAuditLogId: logId,
          expiresAt,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'rbacAuditLogs', logId), {
          id: logId,
          actorId: firebaseUser.uid,
          actorName,
          actorRole: 'super_admin',
          action: 'INVITE_USER',
          targetCollection: 'staffInvitations',
          targetId: inviteId,
          targetEmail: normalized,
          previousRole: 'none',
          newRole: inviteRole,
          summary: RBAC_AUDIT_SUMMARIES.inviteUser(normalized, inviteRole),
          createdAt: serverTimestamp(),
        });
        return 'created' as const;
      });

      showSuccess(
        actionKind === 'updated'
          ? `Updated pending invitation for ${normalized} (${ROLE_META[inviteRole].label}). Share the Admin Panel link so they can sign in with Google.`
          : `Secure invitation created for ${normalized} (${ROLE_META[inviteRole].label}). Access activates atomically after verified Google Sign-In.`
      );

      setInviteEmail('');
      setInviteName('');
      setInviteNote('');
      await refreshUsersAndInvitations();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Unable to create invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleInviteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const normalized = normalizeEmail(inviteEmail);
    if (!isValidGmailAddress(normalized)) {
      showError('Please enter a valid Gmail address (ending in @gmail.com or @googlemail.com).');
      return;
    }
    if (inviteRole === 'super_admin') {
      setConfirmState({
        title: 'Grant Super Admin Invitation?',
        message: `Inviting ${normalized} as Super Admin grants unrestricted control over users, invitations, roles, articles, settings, and security-sensitive CMS actions once they verify Google Sign-In.`,
        confirmLabel: 'Create Super Admin Invite',
        tone: 'danger',
        onConfirm: submitInvitation,
      });
      return;
    }
    void submitInvitation();
  };

  const handleRevokeInvitation = async (inv: StaffInvitation) => {
    if (!isSuperAdmin || !firebaseUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const logId = generateSafeId('rbc');
      const invRef = doc(db, 'staffInvitations', inv.id);
      const actorName = actorDisplayName();

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(invRef);
        if (!snap.exists()) throw new Error('Invitation no longer exists.');
        const current = snap.data() as StaffInvitation;

        tx.update(invRef, {
          status: 'revoked',
          revokedBy: firebaseUser.uid,
          revokedAt: serverTimestamp(),
          lastAuditLogId: logId,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'rbacAuditLogs', logId), {
          id: logId,
          actorId: firebaseUser.uid,
          actorName,
          actorRole: 'super_admin',
          action: 'REVOKE_INVITATION',
          targetCollection: 'staffInvitations',
          targetId: inv.id,
          targetEmail: current.email,
          previousRole: current.role,
          newRole: 'revoked',
          summary: RBAC_AUDIT_SUMMARIES.revokeInvitation(current.email, current.role),
          createdAt: serverTimestamp(),
        });
      });

      showSuccess(`Invitation for ${inv.email} revoked.`);
      await refreshUsersAndInvitations();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to revoke invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetInvitation = async (inv: StaffInvitation) => {
    if (!isSuperAdmin || !firebaseUser) return;
    setBusy(true);
    setFeedback(null);
    try {
      const logId = generateSafeId('rbc');
      const invRef = doc(db, 'staffInvitations', inv.id);
      const actorName = actorDisplayName();

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(invRef);
        if (!snap.exists()) throw new Error('Invitation no longer exists.');
        const current = snap.data() as StaffInvitation;

        tx.update(invRef, {
          status: 'pending',
          invitedBy: firebaseUser.uid,
          invitedByName: actorName,
          acceptedByUid: '',
          acceptedAt: null,
          acceptedLogId: '',
          lastAuditLogId: logId,
          revokedBy: '',
          revokedAt: null,
          expiresAt: Timestamp.fromMillis(Date.now() + 30 * 24 * 60 * 60 * 1000),
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'rbacAuditLogs', logId), {
          id: logId,
          actorId: firebaseUser.uid,
          actorName,
          actorRole: 'super_admin',
          action: 'RESET_INVITATION',
          targetCollection: 'staffInvitations',
          targetId: inv.id,
          targetEmail: current.email,
          previousRole: current.status,
          newRole: current.role,
          summary: RBAC_AUDIT_SUMMARIES.resetInvitation(current.email, current.role),
          createdAt: serverTimestamp(),
        });
      });

      showSuccess(`Invitation for ${inv.email} is pending again for 30 days.`);
      await refreshUsersAndInvitations();
    } catch (err) {
      showError(err instanceof Error ? err.message : 'Failed to reset invitation.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteInvitation = (inv: StaffInvitation) => {
    setConfirmState({
      title: 'Delete Invitation Record?',
      message: `Remove the invitation record for ${inv.email}? This does not delete any existing user account that already accepted the invite.`,
      confirmLabel: 'Delete Record',
      tone: 'danger',
      onConfirm: async () => {
        setBusy(true);
        setFeedback(null);
        try {
          const logId = generateSafeId('rbc');
          const invRef = doc(db, 'staffInvitations', inv.id);
          const actorName = actorDisplayName();

          await runTransaction(db, async (tx) => {
            const snap = await tx.get(invRef);
            if (!snap.exists()) throw new Error('Invitation no longer exists.');
            const current = snap.data() as StaffInvitation;

            tx.delete(invRef);
            tx.set(doc(db, 'rbacAuditLogs', logId), {
              id: logId,
              actorId: firebaseUser!.uid,
              actorName,
              actorRole: 'super_admin',
              action: 'DELETE_INVITATION',
              targetCollection: 'staffInvitations',
              targetId: inv.id,
              targetEmail: current.email,
              previousRole: current.role,
              newRole: 'deleted',
              summary: RBAC_AUDIT_SUMMARIES.deleteInvitation(current.email, current.role),
              createdAt: serverTimestamp(),
            });
          });

          showSuccess(`Deleted invitation for ${inv.email}.`);
          await refreshUsersAndInvitations();
        } catch (err) {
          showError(err instanceof Error ? err.message : 'Failed to delete invitation.');
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleCopyLoginLink = async () => {
    try {
      const loginUrl = `${window.location.origin}/admin`;
      await navigator.clipboard.writeText(loginUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      showError('Copy failed — share the /admin URL manually.');
    }
  };

  const existingMatchForInvite = useMemo(() => {
    const normalized = normalizeEmail(inviteEmail);
    if (!normalized) return null;
    return users.find((u) => normalizeEmail(u.email) === normalized) || null;
  }, [inviteEmail, users]);

  // Strict privacy gate: normal Admin accounts cannot view or list private Gmail addresses or RBAC logs
  if (!isSuperAdmin) {
    return (
      <div className="bg-white border border-stone-200 p-8 max-w-2xl">
        <div className="flex items-start gap-3">
          <div className="p-2.5 bg-amber-50 border border-amber-200 text-amber-800 shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h2 className="text-base font-bold text-[#141211]">
              Super Admin Access Required
            </h2>
            <p className="text-xs text-stone-600 leading-relaxed">
              For privacy and security, the staff user directory, private Gmail addresses, invitations, and RBAC security audit logs are strictly restricted to active <strong>Super Admin</strong> accounts.
            </p>
            <p className="text-xs text-stone-500">
              All editorial, category, media, reporter, breaking news, ad, and settings permissions remain available in the sidebar.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-stone-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#141211] flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#C41219]" />
            <span>Dynamic Users, Invitations & Role Management</span>
          </h2>
          <p className="text-xs text-stone-600 mt-1 max-w-3xl">
            Private Gmail addresses are isolated inside owner/Super Admin-only records. All role changes, invitations, and Super Admin updates execute atomically against the singleton RBAC guard with immutable security audit logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void handleCopyLoginLink()}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-stone-300 text-xs font-semibold text-stone-700 hover:border-[#141211] cursor-pointer"
          >
            {copiedLink ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" />
                <span>Login Link Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy CMS Login Link</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void refreshUsersAndInvitations()}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-[#141211] text-white text-xs font-semibold hover:bg-[#C41219] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Singleton RBAC Concurrency Guard Banner */}
      {!rbacGuard ? (
        <div className="p-4 bg-amber-50 border border-amber-300 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <p className="font-bold">Singleton RBAC Guard Not Initialized</p>
              <p className="mt-0.5 text-amber-900">
                Demoting, deactivating, revoking, or removing any active Super Admin requires the durable concurrency lock document (<code>/systemGuards/rbac</code>).
              </p>
            </div>
          </div>
          {isFoundingActor && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleInitializeRbacGuard()}
              className="px-3.5 py-2 bg-[#6B0F1A] text-white text-xs font-bold hover:bg-[#9B0E14] whitespace-nowrap cursor-pointer disabled:opacity-50 shrink-0"
            >
              Initialize RBAC Guard
            </button>
          )}
        </div>
      ) : (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>
            Singleton RBAC concurrency guard active — tracking{' '}
            <strong className="font-mono tabular-nums">{rbacGuard.activeSuperAdminCount}</strong>{' '}
            active Super Admin UID(s). Concurrent removal of the last Super Admin is blocked transactionally.
          </span>
        </div>
      )}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-stone-200 p-4 border-l-4 border-l-emerald-600">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Active Staff
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#141211] mt-1">
            {stats.activeStaff}
          </p>
        </div>
        <div className="bg-white border border-stone-200 p-4 border-l-4 border-l-[#6B0F1A]">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Super Admins
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#6B0F1A] mt-1">
            {stats.activeSuperAdmins}
          </p>
        </div>
        <div className="bg-white border border-stone-200 p-4 border-l-4 border-l-amber-500">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Pending Invites
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-amber-800 mt-1">
            {stats.pendingInvites}
          </p>
        </div>
        <div className="bg-white border border-stone-200 p-4 border-l-4 border-l-red-600">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-stone-500">
            Inactive / Revoked
          </p>
          <p className="text-2xl font-bold font-mono tabular-nums text-red-700 mt-1">
            {stats.inactiveOrRevoked}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          className={`p-3 border text-xs flex items-center justify-between gap-3 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-0.5 hover:opacity-70 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="bg-white border border-stone-200">
        <div className="flex flex-wrap border-b border-stone-200 bg-stone-50">
          <button
            type="button"
            onClick={() => setActiveTab('users')}
            className={`inline-flex items-center gap-2 px-5 py-3 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'users'
                ? 'border-[#C41219] text-[#C41219] bg-white'
                : 'border-transparent text-stone-600 hover:text-[#141211]'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>Staff & Users ({users.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('invitations')}
            className={`inline-flex items-center gap-2 px-5 py-3 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'invitations'
                ? 'border-[#C41219] text-[#C41219] bg-white'
                : 'border-transparent text-stone-600 hover:text-[#141211]'
            }`}
          >
            <MailPlus className="w-3.5 h-3.5" />
            <span>Add / Invite User ({stats.pendingInvites} pending)</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('audit')}
            className={`inline-flex items-center gap-2 px-5 py-3 text-xs font-bold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'audit'
                ? 'border-[#C41219] text-[#C41219] bg-white'
                : 'border-transparent text-stone-600 hover:text-[#141211]'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Security Audit Logs ({rbacAuditLogs.length})</span>
          </button>
        </div>

        {/* TAB 1: REGISTERED STAFF & USERS */}
        {activeTab === 'users' && (
          <div className="p-4 space-y-4">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchTerm}
                  onChange={(e) => {
                    setSearchTerm(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search by name, Gmail address, role, or UID..."
                  className="w-full h-9 pl-9 pr-3 text-xs border border-stone-300 focus:outline-none focus:border-[#C41219]"
                />
              </div>

              <select
                value={roleFilter}
                onChange={(e) => {
                  setRoleFilter(e.target.value as 'staff_only' | 'all' | UserRole);
                  setPage(1);
                }}
                className="h-9 px-3 text-xs border border-stone-300 bg-white"
              >
                <option value="staff_only">All Staff Roles</option>
                <option value="all">All Users (incl. Readers)</option>
                {ALL_ROLE_LIST.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_META[r].label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | UserAccountStatus);
                  setPage(1);
                }}
                className="h-9 px-3 text-xs border border-stone-300 bg-white"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="revoked">Revoked</option>
              </select>

              <button
                type="button"
                onClick={() => setActiveTab('invitations')}
                className="inline-flex items-center justify-center gap-1.5 px-4 h-9 bg-[#C41219] text-white text-xs font-semibold hover:bg-[#9B0E14] whitespace-nowrap cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Invite Gmail User</span>
              </button>
            </div>

            <div className="overflow-x-auto border border-stone-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                  <tr>
                    <th className="py-3 px-4 font-semibold">User</th>
                    <th className="py-3 px-4 font-semibold">Private Gmail</th>
                    <th className="py-3 px-4 font-semibold">Assigned Role</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold">Last Login</th>
                    <th className="py-3 px-4 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {paginatedUsers.map((u) => {
                    const isSelf = u.uid === firebaseUser?.uid;
                    const isFounding = normalizeEmail(u.email) === FOUNDING_SUPER_ADMIN_EMAIL;
                    const effStatus = getEffectiveUserStatus(u);
                    const locked = isSelf || isFounding;

                    return (
                      <tr key={u.uid} className="hover:bg-stone-50">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-2.5">
                            {u.photoURL ? (
                              <img
                                src={u.photoURL}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-8 h-8 rounded-full object-cover border border-stone-200 shrink-0"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-full bg-stone-200 text-stone-700 font-bold text-[11px] flex items-center justify-center shrink-0">
                                {(u.displayName || 'U').slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-[#141211] truncate">
                                {u.displayName}
                                {isSelf && (
                                  <span className="ml-1.5 text-[10px] font-bold text-[#C41219]">
                                    (You)
                                  </span>
                                )}
                                {isFounding && (
                                  <span className="ml-1.5 text-[10px] font-semibold text-[#6B0F1A]">
                                    (Recovery Anchor)
                                  </span>
                                )}
                              </p>
                              <p className="font-mono text-[10px] text-stone-400 truncate max-w-[160px]">
                                {u.uid}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="py-3 px-4 font-mono text-[11px] text-stone-700 whitespace-nowrap">
                          {u.email || <span className="text-stone-400">—</span>}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          {locked ? (
                            <span
                              className={`inline-block px-2 py-1 text-[11px] font-semibold border ${ROLE_META[u.role].badgeClass}`}
                            >
                              {ROLE_META[u.role].label}
                            </span>
                          ) : (
                            <select
                              disabled={busy}
                              value={u.role}
                              onChange={(e) =>
                                handleRoleSelect(u, e.target.value as UserRole)
                              }
                              className="h-8 px-2 text-xs font-semibold border border-stone-300 bg-white disabled:opacity-50"
                            >
                              {ALL_ROLE_LIST.map((r) => (
                                <option key={r} value={r}>
                                  {ROLE_META[r].label}
                                </option>
                              ))}
                            </select>
                          )}
                        </td>

                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-block px-2 py-0.5 text-[11px] font-semibold border ${getStatusBadgeClass(effStatus)}`}
                          >
                            {formatStatusLabel(effStatus)}
                          </span>
                        </td>

                        <td className="py-3 px-4 text-[11px] text-stone-500 whitespace-nowrap">
                          {u.lastLoginAt ? formatHindiDate(u.lastLoginAt, true) : '—'}
                        </td>

                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          {locked ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-stone-400">
                              <Lock className="w-3 h-3" />
                              <span>{isSelf ? 'Self-locked' : 'Protected'}</span>
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1.5">
                              {effStatus === 'active' ? (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void applyStatusChange(u, 'inactive')}
                                  title="Temporarily deactivate access"
                                  className="px-2 py-1 border border-amber-300 bg-amber-50 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                                >
                                  Deactivate
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void applyStatusChange(u, 'active')}
                                  title="Activate CMS access"
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-emerald-300 bg-emerald-50 text-emerald-800 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>Activate</span>
                                </button>
                              )}

                              {effStatus !== 'revoked' && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    setConfirmState({
                                      title: 'Revoke Staff Access?',
                                      message: `Revoking access immediately blocks ${u.email || u.displayName} from the Newsroom CMS and Firestore writes.`,
                                      confirmLabel: 'Revoke Access',
                                      tone: 'danger',
                                      onConfirm: () => applyStatusChange(u, 'revoked'),
                                    })
                                  }
                                  title="Revoke CMS access immediately"
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-red-300 bg-red-50 text-red-800 text-[11px] font-semibold hover:bg-red-100 cursor-pointer disabled:opacity-50"
                                >
                                  <ShieldOff className="w-3 h-3" />
                                  <span>Revoke</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleRemoveUser(u)}
                                title="Remove staff account"
                                className="p-1.5 border border-stone-200 text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })}

                  {paginatedUsers.length === 0 && (
                    <tr>
                      <td colSpan={6} className="py-10 text-center text-stone-500 text-xs">
                        No users match the current search or filter criteria.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination Controls */}
            <div className="flex items-center justify-between text-xs text-stone-600 pt-1">
              <span>
                Showing {filteredUsers.length === 0 ? 0 : (safePage - 1) * PAGE_SIZE + 1}–
                {Math.min(safePage * PAGE_SIZE, filteredUsers.length)} of {filteredUsers.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-stone-300 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  <span>Prev</span>
                </button>
                <span className="font-mono tabular-nums">
                  {safePage} / {totalPages}
                </span>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 border border-stone-300 disabled:opacity-40 cursor-pointer"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ADD / INVITE USER & PENDING INVITATIONS */}
        {activeTab === 'invitations' && (
          <div className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <form
              onSubmit={handleInviteSubmit}
              className="lg:col-span-5 bg-stone-50 border border-stone-200 p-5 space-y-4 h-fit"
            >
              <div className="pb-3 border-b border-stone-200">
                <h3 className="text-sm font-bold text-[#141211] flex items-center gap-2">
                  <MailPlus className="w-4 h-4 text-[#C41219]" />
                  <span>Invite Gmail User</span>
                </h3>
                <p className="text-[11px] text-stone-600 mt-1">
                  Enter any valid Gmail address. Acceptance atomically updates the user profile, invitation, and immutable audit log after verified Google Sign-In.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Gmail Address *</label>
                <input
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  placeholder="name@gmail.com"
                  className="w-full h-9 px-3 text-xs bg-white border border-stone-300 focus:outline-none focus:border-[#C41219]"
                />
                {existingMatchForInvite && (
                  <p className="text-[11px] text-amber-800 mt-1">
                    Note: This Gmail already has an account ({ROLE_META[existingMatchForInvite.role].label}).
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Display Name / Label</label>
                <input
                  type="text"
                  value={inviteName}
                  onChange={(e) => setInviteName(e.target.value)}
                  placeholder="e.g., Bureau Chief — Lucknow"
                  maxLength={120}
                  className="w-full h-9 px-3 text-xs bg-white border border-stone-300"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Assign Role *</label>
                <select
                  value={inviteRole}
                  onChange={(e) => setInviteRole(e.target.value as UserRole)}
                  className="w-full h-9 px-2.5 text-xs font-semibold bg-white border border-stone-300"
                >
                  {INVITABLE_ROLE_LIST.map((r) => (
                    <option key={r} value={r}>
                      {ROLE_META[r].label} ({ROLE_META[r].labelHi})
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-stone-500 mt-1">
                  {ROLE_META[inviteRole].shortDesc}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Invitation Expiry</label>
                <select
                  value={inviteExpiryDays}
                  onChange={(e) => setInviteExpiryDays(e.target.value as '7' | '30' | 'never')}
                  className="w-full h-9 px-2.5 text-xs bg-white border border-stone-300"
                >
                  <option value="7">7 Days</option>
                  <option value="30">30 Days (Recommended)</option>
                  <option value="never">No Expiry</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1">Internal Note (Optional)</label>
                <input
                  type="text"
                  value={inviteNote}
                  onChange={(e) => setInviteNote(e.target.value)}
                  placeholder="Reason / desk assignment"
                  maxLength={300}
                  className="w-full h-9 px-3 text-xs bg-white border border-stone-300"
                />
              </div>

              <button
                type="submit"
                disabled={busy}
                className="w-full h-10 bg-[#C41219] text-white text-xs font-bold hover:bg-[#9B0E14] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Saving Invitation...' : 'Create Secure Invitation'}
              </button>
            </form>

            <div className="lg:col-span-7 space-y-3">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  type="search"
                  value={inviteSearch}
                  onChange={(e) => setInviteSearch(e.target.value)}
                  placeholder="Filter invitations by email, label, or role..."
                  className="flex-1 h-9 px-3 text-xs border border-stone-300"
                />
                <select
                  value={inviteStatusFilter}
                  onChange={(e) =>
                    setInviteStatusFilter(
                      e.target.value as 'all' | 'pending' | 'accepted' | 'revoked' | 'expired'
                    )
                  }
                  className="h-9 px-3 text-xs border border-stone-300 bg-white"
                >
                  <option value="all">All Invitations</option>
                  <option value="pending">Pending</option>
                  <option value="accepted">Accepted</option>
                  <option value="revoked">Revoked</option>
                  <option value="expired">Expired</option>
                </select>
              </div>

              <div className="border border-stone-200 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                    <tr>
                      <th className="py-3 px-4 font-semibold">Invited Gmail</th>
                      <th className="py-3 px-4 font-semibold">Role</th>
                      <th className="py-3 px-4 font-semibold">Status</th>
                      <th className="py-3 px-4 font-semibold">Expires</th>
                      <th className="py-3 px-4 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {filteredInvitations.map((inv) => {
                      const expired = inv.status === 'pending' && isInvitationExpired(inv);
                      const statusLabel = expired
                        ? 'Expired'
                        : inv.status === 'accepted'
                        ? 'Accepted'
                        : inv.status === 'revoked'
                        ? 'Revoked'
                        : 'Pending';
                      const statusClass = expired
                        ? 'bg-stone-100 text-stone-600 border-stone-300'
                        : inv.status === 'accepted'
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : inv.status === 'revoked'
                        ? 'bg-red-50 text-red-800 border-red-300'
                        : 'bg-amber-50 text-amber-900 border-amber-300';

                      return (
                        <tr key={inv.id} className="hover:bg-stone-50">
                          <td className="py-3 px-4">
                            <p className="font-mono text-[11px] font-semibold text-[#141211]">
                              {inv.email}
                            </p>
                            {inv.displayName && (
                              <p className="text-[11px] text-stone-500">{inv.displayName}</p>
                            )}
                            {inv.note && (
                              <p className="text-[10px] text-stone-400">{inv.note}</p>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold border ${ROLE_META[inv.role].badgeClass}`}
                            >
                              {ROLE_META[inv.role].label}
                            </span>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-block px-2 py-0.5 text-[11px] font-semibold border ${statusClass}`}
                            >
                              {statusLabel}
                            </span>
                          </td>
                          <td className="py-3 px-4 text-[11px] text-stone-500 whitespace-nowrap">
                            {inv.expiresAt ? formatHindiDate(inv.expiresAt, false) : 'Never'}
                          </td>
                          <td className="py-3 px-4 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {inv.status === 'pending' && !expired && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleRevokeInvitation(inv)}
                                  title="Revoke pending invitation"
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-amber-300 text-amber-900 bg-amber-50 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                                >
                                  <Ban className="w-3 h-3" />
                                  <span>Revoke</span>
                                </button>
                              )}
                              {(inv.status === 'revoked' || expired) && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void handleResetInvitation(inv)}
                                  title="Re-open invitation for 30 days"
                                  className="inline-flex items-center gap-1 px-2 py-1 border border-emerald-300 text-emerald-800 bg-emerald-50 text-[11px] font-semibold hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
                                >
                                  <RotateCcw className="w-3 h-3" />
                                  <span>Resend</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => handleDeleteInvitation(inv)}
                                title="Delete invitation record"
                                className="p-1.5 border border-stone-200 text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}

                    {filteredInvitations.length === 0 && (
                      <tr>
                        <td colSpan={5} className="py-10 text-center text-stone-500 text-xs">
                          No invitations found. Use the form on the left to invite any Gmail user.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: IMMUTABLE SUPER ADMIN-ONLY RBAC AUDIT LOGS */}
        {activeTab === 'audit' && (
          <div className="p-4 overflow-x-auto">
            <table className="w-full text-left text-xs border border-stone-200">
              <thead className="bg-stone-50 border-b border-stone-200 text-stone-600">
                <tr>
                  <th className="py-3 px-4 font-semibold">Timestamp</th>
                  <th className="py-3 px-4 font-semibold">Actor</th>
                  <th className="py-3 px-4 font-semibold">Action</th>
                  <th className="py-3 px-4 font-semibold">Target</th>
                  <th className="py-3 px-4 font-semibold">Role Transition</th>
                  <th className="py-3 px-4 font-semibold">Verified Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rbacAuditLogs.map((log) => (
                  <tr key={log.id} className="hover:bg-stone-50">
                    <td className="py-2.5 px-4 whitespace-nowrap text-stone-500">
                      {formatHindiDate(log.createdAt, true)}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <p className="font-semibold text-[#141211]">
                        {log.actorName}{' '}
                        <span className="text-stone-400 font-normal">({log.actorRole})</span>
                      </p>
                      <p className="font-mono text-[10px] text-stone-400">{log.actorId}</p>
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] font-semibold text-[#6B0F1A] whitespace-nowrap">
                      {log.action}
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <p className="font-mono text-[11px] text-stone-700">
                        {log.targetEmail || `${log.targetCollection}/${log.targetId}`}
                      </p>
                      {log.targetUid && (
                        <p className="font-mono text-[10px] text-stone-400">UID: {log.targetUid}</p>
                      )}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-[11px] whitespace-nowrap text-stone-700">
                      {`${log.previousRole} → ${log.newRole}`}
                    </td>
                    <td className="py-2.5 px-4 text-stone-700">{log.summary}</td>
                  </tr>
                ))}

                {rbacAuditLogs.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-stone-500 text-xs">
                      No RBAC security audit entries recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Custom Confirmation Modal */}
      {confirmState && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 max-w-md w-full p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div
                className={`p-2 border shrink-0 ${
                  confirmState.tone === 'danger'
                    ? 'bg-red-50 border-red-200 text-red-700'
                    : 'bg-amber-50 border-amber-200 text-amber-700'
                }`}
              >
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-[#141211]">{confirmState.title}</h3>
                <p className="text-xs text-stone-600 mt-1.5 leading-relaxed">
                  {confirmState.message}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-100">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmState(null)}
                className="px-4 py-2 border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const fn = confirmState.onConfirm;
                  setConfirmState(null);
                  void fn();
                }}
                className={`px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50 ${
                  confirmState.tone === 'danger'
                    ? 'bg-red-700 hover:bg-red-800'
                    : 'bg-amber-700 hover:bg-amber-800'
                }`}
              >
                {confirmState.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
