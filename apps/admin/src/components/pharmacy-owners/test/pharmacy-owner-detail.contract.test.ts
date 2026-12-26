import assert from 'node:assert/strict';
import test from 'node:test';

import { readOwnerTestSource as read } from './read-owner-test-source';

//===================================================================

test('owner detail route is protected by pharmacyOwners.view and no longer renders audit details', () => {
  const page = read('../../app/admin/pharmacy-owners/[ownerId]/page.tsx');

  assert.match(page, /ADMIN_PERMISSIONS\.pharmacyOwners\.view/);
  assert.match(page, /PharmacyOwnerDetailsPageContent/);
  assert.match(page, /parseAdminPharmacyOwnerDetailSearchParams/);
  assert.doesNotMatch(page, /ADMIN_PERMISSIONS\.audit\.view/);
  assert.doesNotMatch(page, /ActivityPharmacyOwnerDetails/);
});

//===================================================================

test('owner detail implements account lifecycle actions with a required reason and conflict-safe feedback', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  assert.match(
    detail,
    /detail\.status === ['"]blocked['"] \? ['"]active['"] : ['"]blocked['"]/
  );

  assert.match(detail, /Deactivate owner/);
  assert.match(detail, /Activate owner/);
  assert.match(detail, /Reason is required\./);
  assert.match(detail, /OWNER_STATUS_REASON_MAX_LENGTH = 500/);
  assert.match(
    detail,
    /getAdminPharmacyOwnerStatusMutationErrorMessage\(error\)/
  );
  assert.match(detail, /updateAdminPharmacyOwnerStatus/);
  assert.match(detail, /const refreshed = await loadDetail\(\)/);
  assert.match(detail, /setDetail\(refreshed\)/);
  assert.match(detail, /ReasonModal/);

  assert.match(
    detail,
    /<OwnerStatusActions[\s\S]*?onAction=\{openStatusAction\}/
  );

  assert.match(detail, /requestPharmacyOwnerNavigationBadgeRefresh\(\)/);

  assert.match(
    detail,
    /if \(!canEditOwner \|\| !detail \|\| !actionState \|\| isMutating\) return/
  );

  assert.match(detail, /if \(!canEditOwner\) setActionState\(null\)/);
  assert.match(detail, /\{canEditOwner && actionState && detail \? \(/);

  assert.match(
    detail,
    /await getCurrentAdminAccess\(\)[\s\S]*?if \(!canManagePharmacyOwnerStatus\(currentAccess\)\)[\s\S]*?return;[\s\S]*?await updateAdminPharmacyOwnerStatus/
  );

  assert.match(
    detail,
    /error.httpStatus === 401 \|\| error.httpStatus === 403[\s\S]*?setActionState\(null\)[\s\S]*?refreshAccess\(\)/
  );
});

//===================================================================

test('owner detail presents pharmacy moderation statistics without duplicating owner account UI', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  // Account status and pharmacy moderation status represent different entities.
  assert.match(detail, /Owner account status/);
  assert.match(detail, /Linked pharmacy overview/);
  assert.match(detail, /PHARMACY_STATUS_PRESENTATION\.on_verification/);
  assert.match(detail, /PHARMACY_STATUS_PRESENTATION\.on_moderation/);
  assert.match(detail, /PHARMACY_STATUS_PRESENTATION\.on_reactivation/);
  assert.match(detail, /USER_STATUS_PRESENTATION\[detail\.status\]/);
  assert.match(detail, /These are pharmacy-level values/);
  assert.match(detail, /StatsLoadingSkeleton/);
});

//===================================================================

test('owner detail keeps tab content lazy without fetching future tab lists', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  const tabs = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs.tsx'
  );

  assert.match(detail, /<PharmacyOwnerDetailTabs\s/);
  for (const label of ['Pharmacies', 'Documents', 'Comments']) {
    assert.match(tabs, new RegExp(`label: ['"]${label}['"]`));
    assert.doesNotMatch(tabs, new RegExp(`label: [^\\n]*${label} \\(`));
  }

  assert.match(detail, /activeTab === ['"]pharmacies['"]/);
  assert.match(detail, /activeTab === ['"]documents['"]/);
  assert.match(detail, /activeTab === ['"]comments['"]/);
  assert.doesNotMatch(detail, /getAdminPharmacyOwnerPharmacies/);
  assert.doesNotMatch(detail, /getAdminPharmacyOwnerDocuments/);
  assert.doesNotMatch(detail, /getAdminPharmacyOwnerComments/);
});

//===================================================================

test('owner personal information is read-only and has explicit not-found, forbidden, and error states', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  assert.match(detail, /Personal information/);
  assert.match(detail, /Owner ID/);
  assert.match(detail, /detail\.id/);
  assert.match(detail, /Registration date/);
  assert.match(detail, /Last personal data change/);
  assert.match(detail, /Loading personal information/);
  assert.match(detail, /Active owner/);
  assert.match(detail, /Blocked owner/);
  assert.match(detail, /NotFoundPage/);
  assert.match(detail, /loadError === ['"]forbidden['"]/);
  assert.match(detail, /ProfileResourceState/);
  assert.match(detail, /Pharmacy owner details could not be loaded/);
  assert.match(detail, /No profile photo yet/);
  assert.doesNotMatch(detail, /<dt>Address<\/dt>|MapPin|detail\.address/);

  assert.doesNotMatch(
    detail,
    /update.*Profile|save.*Personal|PersonalDataForm/
  );
});

//===================================================================

test('owner contact links and copy actions use the displayed email and phone', () => {
  const detail = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  assert.match(detail, /href=\{`mailto:\$\{detail\.email\}`\}/);
  assert.match(detail, /href=\{`tel:\$\{detail\.phone\}`\}/);

  assert.match(
    detail,
    /<CopyButton\s+label=\{`Copy owner email: \$\{detail\.email\}`\}\s+onClick=\{\s*\(\) =>\s*void copyContact\(detail\.email, 'Email'\)/
  );

  assert.match(
    detail,
    /<CopyButton\s+label=\{`Copy owner phone: \$\{detail\.phone\}`\}\s+onClick=\{\s*\(\) =>\s*void copyContact\(detail\.phone, 'Phone'\)/
  );

  assert.match(detail, /navigator\.clipboard\.writeText\(value\)/);
  assert.match(detail, /toast\.error\(`Could not copy/);
});

//===================================================================

test('owner sales chart is lazy and owner-scoped on the new Statistics tab', () => {
  const page = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailsPageContent.tsx'
  );

  const chart = read(
    '../pharmacies/PharmacyDetailsPageContent/PharmacySalesChart.tsx'
  );

  const tabs = read(
    './PharmacyOwnerDetailsPageContent/PharmacyOwnerDetailTabs.tsx'
  );

  assert.ok(
    tabs.indexOf("value: 'statistics'") < tabs.indexOf("value: 'pharmacies'")
  );

  assert.match(
    page,
    /activeTab === 'statistics'[\s\S]*?<PharmacySalesChart ownerId=\{ownerId\}/
  );

  assert.match(chart, /<PharmacySearch[\s\S]*?ownerId=\{ownerId\}[\s\S]*?ownerScoped/);
  assert.doesNotMatch(chart, /getAdminPharmacyOwnerPharmacies/);
  assert.match(chart, /pharmacyId: selectedPharmacyId/);
  assert.match(chart, /label="Select pharmacy"/);
  assert.match(chart, /router\.push\(base, \{ scroll: false \}\)/);
});
