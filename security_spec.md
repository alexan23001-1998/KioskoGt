# KioskoGT Security Specification (Phase 0)

## 1. Data Invariants
1. **PII Isolation**: User profiles (`/users/{uid}`), stall contact details (`/stalls/{stallId}/private/contact`), and customer orders (`/orders/{orderId}`) contain PII (`email`, `phone`, `address`) and can never be read by unrelated users.
2. **Stall Ownership & Rental Integrity**: A user can only request rental on an `available` stall, transitioning `occupancyStatus` to `'pending'` with `ownerId == request.auth.uid`. Only an Admin can approve a stall to `'occupied'` and `'active'`, or extend `nextPaymentDueAt`.
3. **Subscription Suspension Lock**: Orders cannot be created against a stall that is not `'occupied'` or has `subscriptionStatus == 'suspended'`.
4. **Role Escalation Prevention**: Users cannot self-assign `role: 'admin'` in `/users/{uid}` or create records in `/admins/{uid}`.
5. **Payment Verification**: Users can only submit Zigi payments with `status: 'pending'` and `payerId == request.auth.uid`. Only an Admin can set `status` to `'approved'` or `'rejected'`.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Payloads
1. **Self-Admin Escalation**: Creating `/users/attacker` with `role: 'admin'`. -> Expected: `PERMISSION_DENIED`.
2. **Ghost Field Injection on Stall Update**: Updating `/stalls/casilla-01` with `{ isOpen: false, ghostField: true }`. -> Expected: `PERMISSION_DENIED`.
3. **Hijacking Another User's Stall**: Updating `/stalls/casilla-02` (owned by `userA`) as `userB` to change `ownerId: 'userB'`. -> Expected: `PERMISSION_DENIED`.
4. **Self-Approving Rental**: Renting `/stalls/casilla-03` directly as `occupancyStatus: 'occupied', subscriptionStatus: 'active'` without admin approval. -> Expected: `PERMISSION_DENIED`.
5. **Ordering from Suspended Stall**: Creating `/orders/ord1` targeting `/stalls/casilla-04` where `subscriptionStatus == 'suspended'`. -> Expected: `PERMISSION_DENIED`.
6. **Order Identity Spoofing**: Creating `/orders/ord2` with `customerId: 'victimUid'` while signed in as `attackerUid`. -> Expected: `PERMISSION_DENIED`.
7. **Self-Approving Zigi Payment**: Creating `/payments/pay1` with `status: 'approved'` as a regular merchant. -> Expected: `PERMISSION_DENIED`.
8. **Reading Another Stall's Private PII**: Reading `/stalls/casilla-02/private/contact` as a non-owner customer. -> Expected: `PERMISSION_DENIED`.
9. **Listing All Orders Without Owner Filter**: Querying `/orders` without `customerId` or `stallOwnerId` filter as a regular user. -> Expected: `PERMISSION_DENIED`.
10. **Path ID Poisoning**: Attempting to write `/stalls/invalid$id!with*badchars` (>128 chars or invalid regex). -> Expected: `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Creating a product or order with a backdated `createdAt` instead of `request.time`. -> Expected: `PERMISSION_DENIED`.
12. **Terminal Order Modification by Customer**: Customer attempting to update `/orders/ord1` `status` to `'entregada'` after creation. -> Expected: `PERMISSION_DENIED`.
