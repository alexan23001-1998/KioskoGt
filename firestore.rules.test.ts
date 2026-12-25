/**
 * KioskoGT Security Rules Verification Matrix ("Dirty Dozen")
 * Maps each adversarial payload from security_spec.md to the rule gate that rejects it.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  targetPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  enforcingGate: string;
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Self-Admin Escalation',
    targetPath: '/users/attackerUid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "incoming().role == 'user'"
  },
  {
    id: 2,
    name: 'Ghost Field Injection on Stall Update',
    targetPath: '/stalls/casilla-01',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isValidStall(incoming()) && affectedKeys().hasOnly(...)'
  },
  {
    id: 3,
    name: 'Hijacking Another User Stall',
    targetPath: '/stalls/casilla-02',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'existing().ownerId == request.auth.uid && incoming().ownerId == existing().ownerId'
  },
  {
    id: 4,
    name: 'Self-Approving Rental',
    targetPath: '/stalls/casilla-03',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "incoming().occupancyStatus == 'pending' && incoming().subscriptionStatus == 'none'"
  },
  {
    id: 5,
    name: 'Ordering from Suspended or Overdue (>3 days) Stall',
    targetPath: '/orders/ord-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isStallCurrentlyActive(getStall(incoming().stallId))'
  },
  {
    id: 6,
    name: 'Order Identity Spoofing',
    targetPath: '/orders/ord-2',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().customerId == request.auth.uid'
  },
  {
    id: 7,
    name: 'Self-Approving Zigi Payment',
    targetPath: '/payments/pay-1',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "incoming().status == 'pending' && isAdmin() on update"
  },
  {
    id: 8,
    name: 'Reading Another Stall Private PII',
    targetPath: '/stalls/casilla-02/private/contact',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'existing().ownerId == request.auth.uid || isAdmin()'
  },
  {
    id: 9,
    name: 'Unfiltered Orders List Scraping',
    targetPath: '/orders',
    operation: 'list',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'existing().customerId == request.auth.uid || existing().stallOwnerId == request.auth.uid || isAdmin()'
  },
  {
    id: 10,
    name: 'Path ID Poisoning',
    targetPath: '/stalls/bad$id*chars',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'isValidId(stallId)'
  },
  {
    id: 11,
    name: 'Timestamp Forgery',
    targetPath: '/orders/ord-3',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: 'incoming().createdAt == request.time && incoming().updatedAt == request.time'
  },
  {
    id: 12,
    name: 'Terminal Order Modification by Customer',
    targetPath: '/orders/ord-1',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    enforcingGate: "existing().stallOwnerId == request.auth.uid && existing().status != 'entregada'"
  }
];
