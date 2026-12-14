# Security Specification — SG-DXB Travel Assistant

## 1. Data Invariants
1. Every document lives strictly inside `/users/{userId}` or its owned subcollections (`/users/{userId}/itineraries/{itineraryId}`, `/users/{userId}/inquiries/{inquiryId}`).
2. No unauthenticated or unverified (`email_verified != true`) reads or writes are permitted.
3. No user may read, list, create, update, or delete another user's profile, saved itineraries, or contact inquiries (strict PII isolation).
4. Every document creation validates exact required and allowed keys (`hasAll` + `hasOnly`), field types, string `.size()` bounds, ID regex (`^[a-zA-Z0-9_\-]+$`), and server-enforced `request.time` timestamps.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. Unauthenticated read on `/users/u1`.
2. Authenticated read by `u2` on `/users/u1` (cross-user PII leak).
3. Unverified email (`email_verified: false`) attempting create on `/users/u1`.
4. Shadow field (`isAdmin: true`) injected on `/users/u1` create.
5. Client-forged `createdAt` timestamp (`createdAt != request.time`) on `/users/u1` create.
6. Oversized `displayName` (>120 chars) on `/users/u1` update.
7. Mutating `uid` or `createdAt` during `/users/u1` update.
8. Creating `/users/u1/itineraries/bad$id` with invalid characters in document ID.
9. Creating `/users/u1/itineraries/i1` with `ownerId: "u2"` (identity spoofing).
10. Creating `/users/u1/itineraries/i1` with invalid `destination: "Paris"` outside enum.
11. Listing `/users/u1/itineraries` as `u2` (unauthorized query).
12. Creating `/users/u1/inquiries/q1` with `message` > 3000 chars (resource poisoning).
