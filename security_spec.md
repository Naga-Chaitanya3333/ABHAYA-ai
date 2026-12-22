# ABHAYA 2.0 — Security Specification (Phase 0)

## 1. Data Invariants
1. **Strict Ownership Isolation**: Every document under `/users/{userId}` (profile, medical card, contacts, SOS alerts, check-ins, and activity logs) is strictly readable, writable, and listable only by the authenticated owner (`request.auth.uid == userId`).
2. **Verified Email Gate**: Cloud writes require `request.auth.token.email_verified == true`.
3. **Immutable Identity & Role**: `uid` / `ownerId` and `createdAt` can never change after creation. `role` on `UserProfile` is fixed strictly to `'user'` (no self-assigned admin elevation).
4. **No Shadow Fields**: Every `create` uses `hasAll([...]) && hasOnly([...])`; every `update` uses named action branches with `affectedKeys().hasOnly([...])` wrapped inside `isValid[Entity](incoming())`.
5. **Terminal State Locking**: Once an `SosAlert` reaches `'resolved'` or `'false_alarm'`, or a `SafetyCheckin` reaches `'safe'`, `'escalated'`, or `'cancelled'`, further updates are denied.
6. **Append-Only Activity Logs**: `ActivityLog` documents cannot be updated after creation (owner may create or delete their own history).
7. **Strict Path & Payload Bounds**: Every path ID matches `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), and every string/number has explicit size/range bounds.
8. **Server Timestamps**: `createdAt` on create and `updatedAt` on create/update must equal `request.time`.

## 2. Dirty Dozen Attack Payloads (Expected: PERMISSION_DENIED)
1. **Cross-user profile read**: User B attempts `GET /users/userA`.
2. **Cross-user contact list**: User B attempts `LIST /users/userA/contacts`.
3. **Role escalation on create**: User A creates `/users/userA` with `{ role: "admin" }`.
4. **Shadow field on profile update**: User A updates `/users/userA` adding `{ isVerified: true }`.
5. **OwnerId spoofing on contact create**: User A creates contact with `ownerId: "userB"`.
6. **Unverified email write**: User A with `email_verified: false` attempts to create a contact.
7. **Forged createdAt timestamp**: User A creates an SOS alert with `createdAt` set to a past client date.
8. **Terminal SOS mutation**: User A updates an SOS alert whose `status` is already `'resolved'`.
9. **Medical doc poisoning**: User A writes `/users/userA/private/secret` (docId != `'medical'`).
10. **Oversized payload string**: User A creates a contact with a 5,000-character `notes` field.
11. **Path ID poisoning**: User A creates a contact at `/users/userA/contacts/bad$id!@#`.
12. **Activity log tampering**: User A attempts `UPDATE /users/userA/activity/act1`.
