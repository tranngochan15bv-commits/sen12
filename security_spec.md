# Firestore Security Specification & Red-Team Audit (SEN)

## 1. Data Invariants
1. **Owner-Only PII & Notebook Isolation**: All user profile data (`/users/{userId}`) and private subcollections (`errorRecords`, `attachments`, `methods`) may only be read or mutated by the verified authenticated owner (`request.auth.uid == userId && request.auth.token.email_verified == true`). Blanket `list` on `/users` is forbidden.
2. **Master Gate & Immutable Ownership**: Every subcollection document (`errorRecords`, `attachments`, `methods`) requires the parent `/users/{userId}` document to exist on create (`exists(/databases/$(database)/documents/users/$(userId))`), and enforces `ownerId == request.auth.uid` on create and `incoming().ownerId == existing().ownerId` on update.
3. **Path Variable Hardening**: Every single-document ID (`userId`, `recordId`, `attachmentId`, `methodId`) must match `^[a-zA-Z0-9_\-]+$` and `.size() <= 128` (`isValidId`).
4. **Temporal & Structural Integrity**: `createdAt == request.time` on creation and immutable (`incoming().createdAt == existing().createdAt`) on update; `updatedAt == request.time` on creation and update. Strict `hasAll` + `hasOnly` on create and `affectedKeys().hasOnly(...)` on update block all shadow/ghost fields.
5. **Bounded Sizes & Arrays**: All strings enforce `.size() <= maxLength`; all arrays enforce `.size() <= MAX`; compressed image `dataUrl` is bounded at `750000` chars to remain safely under Firestore's 1 MiB document ceiling.

## 2. The "Dirty Dozen" Adversarial Payloads (Must All Return PERMISSION_DENIED)
1. **Cross-Tenant Read**: User B attempts `get(/users/userA/errorRecords/rec1)` -> Denied (`userId != request.auth.uid`).
2. **Users Collection Scrape**: User A attempts `list(/users)` -> Denied (`allow list: if false` on `/users`).
3. **Unverified Email Write**: Signed-in user with `email_verified: false` attempts `set(/users/uid/errorRecords/r1, ...)` -> Denied.
4. **Shadow/Ghost Field on Create**: Owner creates `/users/uid/errorRecords/r1` with extra `{ isAdmin: true }` -> Denied (`keys().hasOnly(...)`).
5. **Shadow/Ghost Field on Update**: Owner updates `/users/uid/methods/m1` adding `{ role: "admin" }` -> Denied (`affectedKeys().hasOnly(...)`).
6. **ID Spoofing / Path Mismatch**: Owner creates `/users/uid/errorRecords/recA` with `{ id: "recB" }` -> Denied (`data.id == recordId`).
7. **OwnerId Hijacking**: User A attempts to create `/users/uidA/errorRecords/rec1` with `{ ownerId: "uidB" }` -> Denied (`data.ownerId == request.auth.uid`).
8. **ID Poisoning**: Owner attempts to write `/users/uid/methods/invalid$id..1.5kb` -> Denied (`isValidId(methodId)`).
9. **Client Timestamp Forgery**: Owner creates a record with `createdAt: Timestamp(2020-01-01)` instead of `serverTimestamp()` -> Denied (`data.createdAt == request.time`).
10. **Immortal Field Tamper**: Owner updates `/users/uid/errorRecords/r1` changing `createdAt` or `ownerId` -> Denied.
11. **Oversized Attachment / Denial of Wallet**: Owner uploads an `attachments` doc with `dataUrl` > `750000` bytes -> Denied.
12. **Unbounded Array / Invalid Enum**: Owner writes an `errorRecords` doc with `tags` length > 30 or invalid `status: "hacked"` -> Denied.
