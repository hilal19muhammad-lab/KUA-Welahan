# Security Specification — Layanan KUA Welahan

## 1. Data Invariants
1. **Identity Isolation**: Every `ServiceApplication`, `TrackingCode`, and `ServiceFeedback` document must have `ownerId == request.auth.uid` on creation, and `ownerId` is immutable on update.
2. **Verified Users & Admin Guard**: All client write operations require `request.auth.token.email_verified == true`. Admin status is strictly granted to the verified bootstrapped email (`hilal19muhammad@gmail.com`) or UIDs present in `/admins/{uid}`.
3. **PII Separation (Split Collection)**: Citizen phone numbers, applicant names, village, appointment dates, and private notes live ONLY in `/applications/{applicationId}`, readable solely by `ownerId` or `isAdmin()`. Public tracking lookup by code reads `/tracking_codes/{ticketCode}` (single-document `get` only; `list` denied to prevent scraping), which stores zero PII.
4. **Atomicity Guarantee**: Creating a `ServiceApplication` requires creating its matching `/tracking_codes/{ticketCode}` in the same batch (`existsAfter`).
5. **Terminal State Locking**: Once an application reaches `completed` or `cancelled`, citizens cannot mutate it. Only verified KUA admins may adjust status if corrections are needed.
6. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on creation/update.

## 2. Dirty Dozen Attack Payloads
1. **Identity Spoofing on Create**: Citizen submits `ownerId: "victimUid123"` instead of `request.auth.uid` -> DENIED.
2. **Email Spoofing on Admin Check**: Attacker sends token with `email: "hilal19muhammad@gmail.com"` and `email_verified: false` -> DENIED.
3. **Privilege Escalation (Self-Admin)**: Regular user attempts `create` on `/admins/{request.auth.uid}` -> DENIED.
4. **Shadow Field Injection**: Application payload includes ghost field `isApproved: true` -> DENIED (`hasOnly`).
5. **PII Blanket List Attack**: Non-admin authenticated user queries `/applications` without `ownerId == request.auth.uid` -> DENIED.
6. **Tracking Code Enumeration**: Unauthenticated or authenticated user attempts `list` on `/tracking_codes` -> DENIED (`allow list: if false`).
7. **Orphaned Application Write**: Client creates `/applications/app1` without batch-writing `/tracking_codes/{ticketCode}` -> DENIED (`existsAfter`).
8. **Status Shortcutting on Create**: Citizen submits application with `status: "completed"` -> DENIED.
9. **Resource Poisoning (Oversized ID)**: Request targets `/applications/` with a 500-char document ID -> DENIED (`isValidId`).
10. **Value Poisoning (Oversized String)**: Citizen submits `notes` with 10,000 characters -> DENIED (`size() <= 600`).
11. **Timestamp Forgery**: Client submits `createdAt` set to a historical client date -> DENIED (`== request.time`).
12. **Terminal State Mutation**: Citizen attempts to cancel or edit a `completed` application -> DENIED.
