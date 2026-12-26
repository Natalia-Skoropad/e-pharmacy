import assert from 'node:assert/strict';
import test from 'node:test';

import { apiRoutes } from './backend-routes';
import { InvalidRouteSegmentError, encodeRouteSegment } from './route-segment';

//===================================================================

test('uses resource-oriented backend route builders', () => {
  const id = '64b64b64b64b64b64b64b64b';

  assert.equal(apiRoutes.admin.accessMe, '/admin/access/me');
  assert.equal(apiRoutes.admin.products.access, '/admin/products/access');

  assert.deepEqual(Object.keys(apiRoutes.admin.orders).sort(), [
    'delivery',
    'details',
    'list',
    'options',
    'payment',
  ]);

  assert.equal(apiRoutes.admin.orders.list, '/admin/orders');
  assert.equal(apiRoutes.admin.orders.options, '/admin/orders/options');
  assert.equal(apiRoutes.admin.orders.details(id), `/admin/orders/${id}`);

  assert.equal(
    apiRoutes.admin.orders.delivery(id),
    `/admin/orders/${id}/delivery`
  );

  assert.equal(
    apiRoutes.admin.orders.payment(id),
    `/admin/orders/${id}/payment`
  );

  assert.equal(apiRoutes.admin.clients.list, '/admin/clients');
  assert.equal(apiRoutes.admin.clients.options, '/admin/clients/options');
  assert.equal(apiRoutes.admin.clients.details(id), `/admin/clients/${id}`);

  assert.equal(
    apiRoutes.admin.clients.activity(id),
    `/admin/clients/${id}/activity`
  );

  assert.equal(
    apiRoutes.admin.clients.activityActors(id),
    `/admin/clients/${id}/activity/actors`
  );

  assert.equal(
    apiRoutes.admin.clients.activityDetail(id, id),
    `/admin/clients/${id}/activity/${id}`
  );

  assert.equal(
    apiRoutes.admin.clients.pharmacies(id),
    `/admin/clients/${id}/pharmacies`
  );

  assert.equal(
    apiRoutes.admin.clients.salesStatistics(id),
    `/admin/clients/${id}/sales-statistics`
  );

  assert.equal(
    apiRoutes.admin.clients.orderStatistics(id),
    `/admin/clients/${id}/order-statistics`
  );

  assert.equal(
    apiRoutes.admin.products.categories,
    '/admin/products/categories'
  );

  assert.equal(apiRoutes.admin.products.list, '/admin/products');
  assert.equal(apiRoutes.admin.products.options, '/admin/products/options');

  assert.equal(
    apiRoutes.admin.products.categoryOptions,
    '/admin/products/category-options'
  );

  assert.equal(
    apiRoutes.admin.products.pharmacyOptions,
    '/admin/products/pharmacy-options'
  );

  assert.equal(
    apiRoutes.admin.products.status(id),
    `/admin/products/${id}/status`
  );

  assert.equal(
    apiRoutes.admin.products.source(id),
    `/admin/products/source/${id}`
  );

  assert.equal(
    apiRoutes.admin.products.statistics,
    '/admin/products/statistics'
  );

  assert.equal(
    apiRoutes.admin.products.details('a'.repeat(24)),
    '/admin/products/' + 'a'.repeat(24)
  );

  assert.equal(
    apiRoutes.admin.employees.myProfile,
    '/admin/employees/me/profile'
  );

  assert.equal(
    apiRoutes.admin.employees.myDocuments,
    '/admin/employees/me/documents'
  );

  assert.equal(
    apiRoutes.admin.employees.myDocument(id),
    `/admin/employees/me/documents/${id}`
  );

  assert.equal(
    apiRoutes.admin.employees.myComments,
    '/admin/employees/me/comments'
  );

  assert.equal(
    apiRoutes.admin.employees.myComment(id),
    `/admin/employees/me/comments/${id}`
  );

  assert.equal(apiRoutes.admin.pharmacyRegistry.list, '/admin/pharmacies');

  assert.equal(
    apiRoutes.admin.pharmacyRegistry.summary,
    '/admin/pharmacies/summary'
  );

  assert.equal(
    apiRoutes.admin.pharmacyRegistry.options,
    '/admin/pharmacies/options'
  );

  assert.equal(apiRoutes.admin.pharmacyOwners.list, '/admin/pharmacy-owners');

  assert.equal(
    apiRoutes.admin.pharmacyOwners.summary,
    '/admin/pharmacy-owners/summary'
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.options,
    '/admin/pharmacy-owners/options'
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.details(id),
    `/admin/pharmacy-owners/${id}`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.status(id),
    `/admin/pharmacy-owners/${id}/status`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.pharmacies(id),
    `/admin/pharmacy-owners/${id}/pharmacies`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.pharmacyOptions(id),
    `/admin/pharmacy-owners/${id}/pharmacies/options`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.pharmacyLocations(id),
    `/admin/pharmacy-owners/${id}/pharmacies/locations`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.documents(id),
    `/admin/pharmacy-owners/${id}/documents`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.document(id, id),
    `/admin/pharmacy-owners/${id}/documents/${id}`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.comments(id),
    `/admin/pharmacy-owners/${id}/comments`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.comment(id, id),
    `/admin/pharmacy-owners/${id}/comments/${id}`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.activity(id),
    `/admin/pharmacy-owners/${id}/activity`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.activityActors(id),
    `/admin/pharmacy-owners/${id}/activity/actors`
  );

  assert.equal(
    apiRoutes.admin.pharmacyOwners.activityDetail(id, id),
    `/admin/pharmacy-owners/${id}/activity/${id}`
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myComments,
    '/pharmacy-owners/me/comments'
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myComment(id),
    `/pharmacy-owners/me/comments/${id}`
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myDocuments,
    '/pharmacy-owners/me/documents'
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myDocument(id),
    `/pharmacy-owners/me/documents/${id}`
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myPositions,
    '/pharmacy-owners/me/positions'
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myPosition(id),
    `/pharmacy-owners/me/positions/${id}`
  );

  assert.throws(
    () => apiRoutes.pharmacyOwners.myPosition('a/b'),
    InvalidRouteSegmentError
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myActivity,
    '/pharmacy-owners/me/activity'
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myActivityActors,
    '/pharmacy-owners/me/activity/actors'
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myActivityDetails(id),
    `/pharmacy-owners/me/activity/${id}`
  );

  assert.equal(
    apiRoutes.pharmacyOwners.myActivityPhoto(id, 'before'),
    `/pharmacy-owners/me/activity/${id}/photos/before`
  );

  assert.equal(apiRoutes.admin.audit.list, '/admin/audit');
  assert.equal(apiRoutes.admin.audit.details(id), `/admin/audit/${id}`);

  assert.equal(
    apiRoutes.admin.productCategories.list,
    '/admin/product-categories'
  );

  assert.equal(
    apiRoutes.admin.productCategories.details(id),
    `/admin/product-categories/${id}`
  );

  assert.equal(apiRoutes.admin.positions.list, '/admin/positions');
  assert.equal(apiRoutes.admin.positions.details(id), `/admin/positions/${id}`);
  assert.equal(apiRoutes.productCategories.list, '/product-categories');

  assert.equal(
    apiRoutes.productRequests.articleAvailability,
    '/product-requests/article-availability'
  );

  assert.equal(
    apiRoutes.products.myPharmacy(id),
    `/products/${id}/my-pharmacy`
  );

  assert.equal(apiRoutes.products.managementList, '/products/management');

  assert.equal(
    apiRoutes.products.managementStatistics,
    '/products/management/statistics'
  );

  assert.equal(
    apiRoutes.productRequests.statistics,
    '/product-requests/statistics'
  );

  assert.equal(
    apiRoutes.products.managementDetails(id),
    `/products/management/${id}`
  );

  assert.equal(apiRoutes.cart.item(id), `/cart/items/${id}`);
});

//===================================================================

test('rejects unsafe or already encoded route segments', () => {
  assert.equal(encodeRouteSegment('abc-123'), 'abc-123');
  assert.equal(encodeRouteSegment('ліки'), encodeURIComponent('ліки'));

  for (const value of ['', '   ', '.', '..', 'a/b', 'a\\b', 'a%2Fb', 'a\n']) {
    assert.throws(() => encodeRouteSegment(value), InvalidRouteSegmentError);
  }
});

//===================================================================

// Stage 14.6 private pharmacy domains (Admin only).
test('admin pharmacy document and comment builders are pharmacy-scoped', () => {
  const id = '64b64b64b64b64b64b64b64b';

  assert.equal(
    apiRoutes.admin.pharmacyDocuments.list(id),
    `/admin/pharmacies/${id}/documents`
  );

  assert.equal(
    apiRoutes.admin.pharmacyDocuments.download(id, id),
    `/admin/pharmacies/${id}/documents/${id}`
  );

  assert.equal(
    apiRoutes.admin.pharmacyComments.list(id),
    `/admin/pharmacies/${id}/comments`
  );

  assert.equal(
    apiRoutes.admin.pharmacyComments.detail(id, id),
    `/admin/pharmacies/${id}/comments/${id}`
  );
});
