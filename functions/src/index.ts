/**
 * BHARAT STATE — Optional Server-Side Cloud Functions v2 (NOT DEPLOYED)
 * Target Project: bharatstate-28972 | Firestore Database: (default)
 *
 * NOTE: The live bharatstate.com site runs as a static Firebase Hosting SPA (Spark plan).
 * This module is intentionally NOT wired into firebase.json and has NOT been deployed.
 * Until deployed on Blaze, concurrency safety is already enforced on Spark via atomic
 * Firestore client transactions + /systemGuards/rbac + getAfter() rules in firestore.rules.
 *
 * Deploying these callables moves privileged mutations behind Admin SDK transactions so
 * even a compromised client credential cannot bypass server-side invariants or audit logging.
 */

import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { HttpsError, onCall } from 'firebase-functions/v2/https';

initializeApp();
const db = getFirestore();

const FOUNDING_SUPER_ADMIN_EMAIL = 'bundelimenzo@gmail.com';
const GUARD_PATH = 'systemGuards/rbac';

type UserRole =
  | 'super_admin'
  | 'admin'
  | 'editor'
  | 'reporter'
  | 'content_manager'
  | 'reader';

type AccountStatus = 'active' | 'inactive' | 'revoked';

const VALID_ROLES = new Set<UserRole>([
  'super_admin',
  'admin',
  'editor',
  'reporter',
  'content_manager',
  'reader',
]);

const VALID_STATUSES = new Set<AccountStatus>(['active', 'inactive', 'revoked']);

interface UserDoc {
  uid: string;
  displayName?: string;
  email?: string;
  role: UserRole;
  isActive: boolean;
  status?: AccountStatus;
}

interface RbacGuardDoc {
  id: 'rbac';
  activeSuperAdminCount: number;
  activeSuperAdminUids: string[];
  foundingEmail: string;
}

function normalizeEmail(email: unknown): string {
  return typeof email === 'string' ? email.trim().toLowerCase() : '';
}

function isDocActive(data: Pick<UserDoc, 'isActive' | 'status'> | undefined): boolean {
  if (!data) return false;
  return data.isActive === true && (!data.status || data.status === 'active');
}

function isDocActiveSuperAdmin(data: UserDoc | undefined): boolean {
  return Boolean(data && data.role === 'super_admin' && isDocActive(data));
}

function isValidDocId(id: unknown): id is string {
  return typeof id === 'string' && id.length > 0 && id.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(id);
}

async function assertCallerIsActiveSuperAdmin(
  auth: { uid: string; token: { email?: string; email_verified?: boolean; name?: string } } | undefined
): Promise<{ uid: string; email: string; displayName: string; isFounding: boolean }> {
  if (!auth?.uid) {
    throw new HttpsError('unauthenticated', 'Authentication is required.');
  }
  const email = normalizeEmail(auth.token.email);
  if (auth.token.email_verified !== true || !email) {
    throw new HttpsError('permission-denied', 'Verified email token is required.');
  }
  const isFounding = email === FOUNDING_SUPER_ADMIN_EMAIL;
  if (!isFounding) {
    const snap = await db.doc(`users/${auth.uid}`).get();
    const data = snap.exists ? (snap.data() as UserDoc) : undefined;
    if (!isDocActiveSuperAdmin(data)) {
      throw new HttpsError('permission-denied', 'Active Super Admin role is required.');
    }
  }
  return {
    uid: auth.uid,
    email,
    displayName: (typeof auth.token.name === 'string' && auth.token.name.trim()
      ? auth.token.name.trim()
      : 'Super Admin'
    ).slice(0, 120),
    isFounding,
  };
}

async function resolveTargetEmailInTx(
  tx: FirebaseFirestore.Transaction,
  targetUid: string,
  userData: UserDoc
): Promise<string> {
  const privSnap = await tx.get(db.doc(`users/${targetUid}/private/info`));
  if (privSnap.exists) {
    const privEmail = normalizeEmail(privSnap.data()?.email);
    if (privEmail) return privEmail;
  }
  return normalizeEmail(userData.email);
}

function makeAuditLogId(prefix = 'rbc'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * One-time founding Super Admin bootstrap that scans all active super_admin documents
 * and creates /systemGuards/rbac atomically with its immutable audit record.
 */
export const initializeRbacGuard = onCall(async (request) => {
  const actor = await assertCallerIsActiveSuperAdmin(request.auth);
  if (!actor.isFounding) {
    throw new HttpsError(
      'permission-denied',
      `Only the founding recovery Super Admin (${FOUNDING_SUPER_ADMIN_EMAIL}) can initialize /systemGuards/rbac.`
    );
  }

  const guardRef = db.doc(GUARD_PATH);
  const logId = makeAuditLogId('rbc');

  const count = await db.runTransaction(async (tx) => {
    const existing = await tx.get(guardRef);
    if (existing.exists) {
      throw new HttpsError('already-exists', 'Singleton RBAC guard is already initialized.');
    }
    const saSnap = await tx.get(
      db.collection('users').where('role', '==', 'super_admin').where('isActive', '==', true)
    );
    const uidSet = new Set<string>([actor.uid]);
    for (const d of saSnap.docs) {
      const data = d.data() as UserDoc;
      if (isDocActiveSuperAdmin(data)) {
        uidSet.add(data.uid || d.id);
      }
    }
    const uids = Array.from(uidSet).slice(0, 50);

    tx.set(guardRef, {
      id: 'rbac',
      activeSuperAdminCount: uids.length,
      activeSuperAdminUids: uids,
      foundingEmail: FOUNDING_SUPER_ADMIN_EMAIL,
      lastOperation: 'bootstrap',
      lastChangedUid: actor.uid,
      lastAuditLogId: logId,
      updatedBy: actor.uid,
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(db.doc(`rbacAuditLogs/${logId}`), {
      id: logId,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: 'super_admin',
      action: 'INIT_RBAC_GUARD',
      targetCollection: 'systemGuards',
      targetId: 'rbac',
      targetEmail: FOUNDING_SUPER_ADMIN_EMAIL,
      previousRole: 'none',
      newRole: 'super_admin',
      summary: `Initialized singleton RBAC guard with ${uids.length} active super_admin account(s)`,
      createdAt: FieldValue.serverTimestamp(),
    });

    return uids.length;
  });

  return { ok: true, activeSuperAdminCount: count };
});

/**
 * Serialized server-side role change using /systemGuards/rbac inside a Firestore transaction.
 */
export const updateStaffRole = onCall(async (request) => {
  const actor = await assertCallerIsActiveSuperAdmin(request.auth);
  const { targetUid, newRole } = (request.data || {}) as {
    targetUid?: unknown;
    newRole?: unknown;
  };
  if (!isValidDocId(targetUid)) {
    throw new HttpsError('invalid-argument', 'Valid targetUid is required.');
  }
  if (typeof newRole !== 'string' || !VALID_ROLES.has(newRole as UserRole)) {
    throw new HttpsError('invalid-argument', 'Invalid target role.');
  }
  if (targetUid === actor.uid) {
    throw new HttpsError('permission-denied', 'Cannot modify your own role.');
  }

  const userRef = db.doc(`users/${targetUid}`);
  const guardRef = db.doc(GUARD_PATH);
  const logId = makeAuditLogId('rbc');

  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Target user profile not found.');
    }
    const current = userSnap.data() as UserDoc;
    const targetEmail = await resolveTargetEmailInTx(tx, targetUid, current);
    if (targetEmail === FOUNDING_SUPER_ADMIN_EMAIL) {
      throw new HttpsError('permission-denied', 'Founding recovery account is immutable.');
    }

    const previousRole = current.role;
    if (previousRole === newRole) return;

    const wasActiveSA = isDocActiveSuperAdmin(current);
    const willBeActiveSA = isDocActiveSuperAdmin({ ...current, role: newRole as UserRole });
    const guardSnap = await tx.get(guardRef);

    if (wasActiveSA && !willBeActiveSA) {
      if (!guardSnap.exists) {
        throw new HttpsError('failed-precondition', 'Singleton RBAC guard must be initialized first.');
      }
      const guard = guardSnap.data() as RbacGuardDoc;
      const nextUids = guard.activeSuperAdminUids.filter((id) => id !== targetUid);
      if (guard.activeSuperAdminUids.length < 2 || nextUids.length < 1) {
        throw new HttpsError('failed-precondition', 'Cannot demote the last active Super Admin.');
      }
      tx.update(guardRef, {
        activeSuperAdminCount: nextUids.length,
        activeSuperAdminUids: nextUids,
        lastOperation: 'demote',
        lastChangedUid: targetUid,
        lastAuditLogId: logId,
        updatedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (!wasActiveSA && willBeActiveSA && guardSnap.exists) {
      const guard = guardSnap.data() as RbacGuardDoc;
      const nextUids = guard.activeSuperAdminUids.includes(targetUid)
        ? guard.activeSuperAdminUids
        : [...guard.activeSuperAdminUids, targetUid];
      tx.update(guardRef, {
        activeSuperAdminCount: nextUids.length,
        activeSuperAdminUids: nextUids,
        lastOperation: 'promote',
        lastChangedUid: targetUid,
        lastAuditLogId: logId,
        updatedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(userRef, {
      role: newRole,
      updatedBy: actor.uid,
      lastAuditLogId: logId,
      roleChangedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    tx.set(db.doc(`rbacAuditLogs/${logId}`), {
      id: logId,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: 'super_admin',
      action: 'UPDATE_USER_ROLE',
      targetCollection: 'users',
      targetId: targetUid,
      targetUid,
      targetEmail,
      previousRole,
      newRole,
      summary: `Changed role for ${targetUid} from ${previousRole} to ${newRole}`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true, auditLogId: logId };
});

/**
 * Serialized server-side status change (active / inactive / revoked).
 */
export const updateStaffStatus = onCall(async (request) => {
  const actor = await assertCallerIsActiveSuperAdmin(request.auth);
  const { targetUid, nextStatus } = (request.data || {}) as {
    targetUid?: unknown;
    nextStatus?: unknown;
  };
  if (!isValidDocId(targetUid)) {
    throw new HttpsError('invalid-argument', 'Valid targetUid is required.');
  }
  if (typeof nextStatus !== 'string' || !VALID_STATUSES.has(nextStatus as AccountStatus)) {
    throw new HttpsError('invalid-argument', 'Invalid status.');
  }
  if (targetUid === actor.uid) {
    throw new HttpsError('permission-denied', 'Cannot deactivate or revoke your own account.');
  }

  const userRef = db.doc(`users/${targetUid}`);
  const guardRef = db.doc(GUARD_PATH);
  const logId = makeAuditLogId('rbc');
  const isActive = nextStatus === 'active';

  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Target user profile not found.');
    }
    const current = userSnap.data() as UserDoc;
    const targetEmail = await resolveTargetEmailInTx(tx, targetUid, current);
    if (targetEmail === FOUNDING_SUPER_ADMIN_EMAIL) {
      throw new HttpsError('permission-denied', 'Founding recovery account is immutable.');
    }

    const wasActiveSA = isDocActiveSuperAdmin(current);
    const willBeActiveSA = isDocActiveSuperAdmin({
      ...current,
      isActive,
      status: nextStatus as AccountStatus,
    });
    const guardSnap = await tx.get(guardRef);

    if (wasActiveSA && !willBeActiveSA) {
      if (!guardSnap.exists) {
        throw new HttpsError('failed-precondition', 'Singleton RBAC guard must be initialized first.');
      }
      const guard = guardSnap.data() as RbacGuardDoc;
      const nextUids = guard.activeSuperAdminUids.filter((id) => id !== targetUid);
      if (guard.activeSuperAdminUids.length < 2 || nextUids.length < 1) {
        throw new HttpsError(
          'failed-precondition',
          'Cannot deactivate or revoke the last active Super Admin.'
        );
      }
      tx.update(guardRef, {
        activeSuperAdminCount: nextUids.length,
        activeSuperAdminUids: nextUids,
        lastOperation: 'demote',
        lastChangedUid: targetUid,
        lastAuditLogId: logId,
        updatedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    } else if (!wasActiveSA && willBeActiveSA && guardSnap.exists) {
      const guard = guardSnap.data() as RbacGuardDoc;
      const nextUids = guard.activeSuperAdminUids.includes(targetUid)
        ? guard.activeSuperAdminUids
        : [...guard.activeSuperAdminUids, targetUid];
      tx.update(guardRef, {
        activeSuperAdminCount: nextUids.length,
        activeSuperAdminUids: nextUids,
        lastOperation: 'promote',
        lastChangedUid: targetUid,
        lastAuditLogId: logId,
        updatedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    tx.update(userRef, {
      isActive,
      status: nextStatus,
      updatedBy: actor.uid,
      lastAuditLogId: logId,
      roleChangedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
    });

    const action =
      nextStatus === 'active'
        ? 'ACTIVATE_USER'
        : nextStatus === 'revoked'
        ? 'REVOKE_USER_ACCESS'
        : 'DEACTIVATE_USER';
    const newRole = nextStatus === 'revoked' ? 'revoked' : current.role;
    const summary =
      nextStatus === 'active'
        ? `Activated account ${targetUid} (${newRole})`
        : nextStatus === 'revoked'
        ? `Revoked access for ${targetUid} (from ${current.role})`
        : `Deactivated account ${targetUid} (${current.role})`;

    tx.set(db.doc(`rbacAuditLogs/${logId}`), {
      id: logId,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: 'super_admin',
      action,
      targetCollection: 'users',
      targetId: targetUid,
      targetUid,
      targetEmail,
      previousRole: current.role,
      newRole,
      summary,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true, auditLogId: logId };
});

/**
 * Serialized server-side account removal deleting /users/{uid}, /users/{uid}/private/info,
 * updating /systemGuards/rbac, and writing /rbacAuditLogs/{logId} atomically.
 */
export const removeStaffUser = onCall(async (request) => {
  const actor = await assertCallerIsActiveSuperAdmin(request.auth);
  const { targetUid } = (request.data || {}) as { targetUid?: unknown };
  if (!isValidDocId(targetUid)) {
    throw new HttpsError('invalid-argument', 'Valid targetUid is required.');
  }
  if (targetUid === actor.uid) {
    throw new HttpsError('permission-denied', 'Cannot remove your own account.');
  }

  const userRef = db.doc(`users/${targetUid}`);
  const privRef = db.doc(`users/${targetUid}/private/info`);
  const guardRef = db.doc(GUARD_PATH);
  const logId = makeAuditLogId('rbc');

  await db.runTransaction(async (tx) => {
    const userSnap = await tx.get(userRef);
    if (!userSnap.exists) {
      throw new HttpsError('not-found', 'Target user profile not found.');
    }
    const privSnap = await tx.get(privRef);
    const current = userSnap.data() as UserDoc;
    const targetEmail = privSnap.exists
      ? normalizeEmail(privSnap.data()?.email) || normalizeEmail(current.email)
      : normalizeEmail(current.email);
    if (targetEmail === FOUNDING_SUPER_ADMIN_EMAIL) {
      throw new HttpsError('permission-denied', 'Founding recovery account cannot be removed.');
    }

    if (isDocActiveSuperAdmin(current)) {
      const guardSnap = await tx.get(guardRef);
      if (!guardSnap.exists) {
        throw new HttpsError('failed-precondition', 'Singleton RBAC guard must be initialized first.');
      }
      const guard = guardSnap.data() as RbacGuardDoc;
      const nextUids = guard.activeSuperAdminUids.filter((id) => id !== targetUid);
      if (guard.activeSuperAdminUids.length < 2 || nextUids.length < 1) {
        throw new HttpsError('failed-precondition', 'Cannot remove the last active Super Admin.');
      }
      tx.update(guardRef, {
        activeSuperAdminCount: nextUids.length,
        activeSuperAdminUids: nextUids,
        lastOperation: 'demote',
        lastChangedUid: targetUid,
        lastAuditLogId: logId,
        updatedBy: actor.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    }

    if (privSnap.exists) tx.delete(privRef);
    tx.delete(userRef);

    tx.set(db.doc(`rbacAuditLogs/${logId}`), {
      id: logId,
      actorId: actor.uid,
      actorName: actor.displayName,
      actorRole: 'super_admin',
      action: 'REMOVE_USER',
      targetCollection: 'users',
      targetId: targetUid,
      targetUid,
      targetEmail,
      previousRole: current.role,
      newRole: 'removed',
      summary: `Removed user profile ${targetUid} (from ${current.role})`,
      createdAt: FieldValue.serverTimestamp(),
    });
  });

  return { ok: true, auditLogId: logId };
});
