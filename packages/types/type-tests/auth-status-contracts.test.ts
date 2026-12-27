import type { UpdateAdminPharmacyOwnerStatusPayload } from '../src/admin';
import type { AuthUser } from '../src/auth';
import type { EntityId, ISODateTimeString } from '../src/primitives';

//===================================================================
// Auth status is role-aware: only pharmacy owners may be in onboarding `new`.

declare const id: EntityId;
declare const revision: ISODateTimeString;

//===================================================================

const common = {
  id,
  name: 'Owner',
  email: 'owner@example.com',
  phone: '+380000000000',
  revision,
} as const;

const newPharmacyOwner = {
  ...common,
  role: 'pharmacy',
  status: 'new',
} satisfies AuthUser;

void newPharmacyOwner;

//===================================================================

// @ts-expect-error Client accounts cannot use the pharmacy-owner onboarding status.
const newClient: AuthUser = {
  ...common,
  role: 'client',
  status: 'new',
};

void newClient;

//===================================================================

// @ts-expect-error Admin accounts cannot use the pharmacy-owner onboarding status.
const newAdmin: AuthUser = {
  ...common,
  role: 'admin',
  status: 'new',
};

void newAdmin;

//===================================================================

const blockOwner = {
  status: 'blocked',
  reason: 'Compliance review',
} satisfies UpdateAdminPharmacyOwnerStatusPayload;

const reactivateOwner = {
  status: 'active',
  reason: 'Review completed',
  reasonCode: 'issue_resolved',
} satisfies UpdateAdminPharmacyOwnerStatusPayload;

//===================================================================

// @ts-expect-error Reactivation requires a valid reason code.
const missingReactivationCode: UpdateAdminPharmacyOwnerStatusPayload = {
  status: 'active',
  reason: 'Review completed',
};

//===================================================================

const blockWithReactivationCode: UpdateAdminPharmacyOwnerStatusPayload = {
  status: 'blocked',
  reason: 'Review',

  // @ts-expect-error A reactivation code cannot be used to block an owner.
  reasonCode: 'issue_resolved',
};

//===================================================================

const invalidReactivationCode: UpdateAdminPharmacyOwnerStatusPayload = {
  status: 'active',
  reason: 'Review completed',

  // @ts-expect-error Arbitrary reason codes are not permitted.
  reasonCode: 'unknown',
};

//===================================================================

void blockOwner;
void reactivateOwner;
void missingReactivationCode;
void blockWithReactivationCode;
void invalidReactivationCode;
