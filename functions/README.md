# Optional Cloud Functions v2 RBAC Backend (NOT DEPLOYED)

This directory contains an explicit server-side Cloud Functions v2 design for **Bharat State** (`bharatstate-28972` / `(default)`).

- **Status:** Design only — **not deployed** and **not referenced in `firebase.json`**.
- **Billing Note:** Deploying Cloud Functions requires the Firebase **Blaze** (pay-as-you-go) plan.
- **Current Spark (₹0) Static Hosting Protection:** Even without deploying these functions, the hardened `/firestore.rules` + client `runTransaction()` logic enforces the exact same singleton lock/counter document (`/systemGuards/rbac`), immutable audit log linkage (`/rbacAuditLogs`), PII isolation (`/users/{uid}/private/info`), and founding recovery account locks directly inside Firestore.

## Exported Callables
1. `initializeRbacGuard` — Founding Super Admin (`bundelimenzo@gmail.com`) one-time transaction creating `/systemGuards/rbac` from current active `super_admin` documents.
2. `updateStaffRole` — Transactional role change updating `/users/{uid}`, `/systemGuards/rbac`, and `/rbacAuditLogs/{logId}`.
3. `updateStaffStatus` — Transactional `active` / `inactive` / `revoked` update keeping at least one active Super Admin.
4. `removeStaffUser` — Transactional deletion of `/users/{uid}` and `/users/{uid}/private/info` with singleton guard decrement and immutable audit entry.

## Future Deployment Steps (Only When Approved & Upgraded to Blaze)
1. Install dependencies inside `functions/`: `npm install && npm run build`.
2. Add a `"functions"` block pointing to `"source": "functions"` in `firebase.json`.
3. Deploy only functions: `firebase deploy --only functions --project bharatstate-28972`.
4. Switch `UsersRolesPanel.tsx` to invoke `httpsCallable(getFunctions(), ...)` instead of direct client transactions, and tighten `/users` Action 1 and `/systemGuards/rbac` write rules to `false` (Admin SDK only).
