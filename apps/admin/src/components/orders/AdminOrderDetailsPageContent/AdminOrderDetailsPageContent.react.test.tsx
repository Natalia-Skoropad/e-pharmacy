import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderToStaticMarkup } from 'react-dom/server';

import { parseAdminOrderDetailResponse } from '@e-pharmacy/api-client/response';

import { ToastProvider } from '@e-pharmacy/ui/feedback';

import {
  ActivityHistoryView,
  DEFAULT_ACTIVITY_HISTORY_FILTERS,
} from '@e-pharmacy/ui/cabinet';

import {
  getAdminAuditActorHref,
  getAdminAuditLocation,
  getAdminAuditPageLocation,
} from '@/lib/audit/admin-audit-presentation';

import {
  AdminOrderDeliveryContent,
  AdminOrderPaymentContent,
} from './AdminOrderMethodTab';

import {
  AdminOrderDetailsError,
  AdminOrderDetailsLoading,
  AdminOrderDetailsView,
} from './AdminOrderDetailsPageContent';

//===================================================================

const orderId = 'a'.repeat(24);
const clientId = 'b'.repeat(24);
const pharmacyId = 'c'.repeat(24);
const productId = 'd'.repeat(24);

//===================================================================

const detail = parseAdminOrderDetailResponse({
  id: orderId,
  orderNumber: 'EP-20261216-161341-00F912F2',
  createdAt: '2026-12-16T16:13:41.000Z',
  status: 'successful',
  createdByType: 'client',
  deliveryMethod: 'pickup',
  paymentMethod: 'cash',
  totalItems: 9,
  totalPrice: 4752,
  currency: '₴',
  owner: null,

  pharmacy: {
    id: pharmacyId,
    name: 'Historical pharmacy',
    exists: true,
    canOpen: true,
  },

  client: { id: clientId, name: 'Walk-in client', exists: true, canOpen: true },
  clientComment: 'Historical client comment',

  items: [
    {
      id: `${orderId}-line-1`,
      productId,
      name: 'Historical product',
      article: 'OLD-ARTICLE',
      rating: 4.5,
      reviewsCount: 2,
      category: { name: 'Medicine', slug: 'medicine', icon: 'pill' },
      quantity: 3,
      unitPrice: 568,
      totalPrice: 1704,
      exists: true,
      canOpen: true,
    },
    {
      id: `${orderId}-line-2`,
      productId,
      name: 'Deleted historical product line',
      article: 'OLD-2',
      quantity: 6,
      unitPrice: 508,
      totalPrice: 3048,
      exists: false,
      canOpen: false,
    },
  ],
});

//===================================================================

const fullAccess = {
  canViewClient: true,
  canViewPharmacy: true,
  canViewProducts: true,
  canViewHistory: true,
};

//===================================================================

const noop = () => undefined;

//===================================================================

test('order detail renders reference header and four tabs, historical line quantities and summary without mutations', () => {
  const html = renderToStaticMarkup(
    <AdminOrderDetailsView
      order={detail}
      activeTab="products"
      onTabChange={noop}
      {...fullAccess}
    />
  );

  for (const label of [
    'Order EP-20261216-161341-00F912F2',
    'Selected client',
    'Walk-in client',
    'Selected pharmacy',
    'Historical pharmacy',
    'This order was completed successfully',
    'Successful',
    'Order products',
    'Delivery method',
    'Payment method',
    'Order history',
    'Historical product',
    'Deleted historical product line',
    'Rating 4.5',
    '2 reviews',
    '0 reviews',
    'Medicine',
    'Total amount',
    'Unit price',
    'Quantity',
    'Order summary',
    'Historical client comment',
  ])
    assert.ok(html.includes(label), label);

  assert.match(html, /4[, ]752\.00/);
  assert.match(html, /1[, ]704\.00/);
  assert.ok(html.includes(`href="/admin/clients/${clientId}"`));
  assert.ok(html.includes(`href="/admin/pharmacies/${pharmacyId}"`));
  assert.equal(html.split(`href="/admin/products/${productId}"`).length - 1, 1);

  assert.doesNotMatch(
    html,
    /OLD-ARTICLE|OLD-2|Article:|Manage order status|Add more products|Remove product|Quantity controls|Order comments|items available|View recorded changes/
  );
});

//===================================================================

test('missing entities or denied permissions produce plain historical content, not navigable links', () => {
  const denied = renderToStaticMarkup(
    <AdminOrderDetailsView
      order={detail}
      activeTab="products"
      onTabChange={noop}
      canViewClient={false}
      canViewPharmacy={false}
      canViewProducts={false}
      canViewHistory={false}
    />
  );

  assert.doesNotMatch(denied, /href="\/admin\/(clients|pharmacies|products)\//);
  assert.match(denied, /Historical product/);

  const missing = renderToStaticMarkup(
    <AdminOrderDetailsView
      order={{
        ...detail,
        client: { ...detail.client, exists: false, canOpen: false },
        pharmacy: { ...detail.pharmacy, exists: false, canOpen: false },

        items: detail.items.map((item) => ({
          ...item,
          exists: false,
          canOpen: false,
        })),
      }}
      activeTab="products"
      onTabChange={noop}
      {...fullAccess}
    />
  );

  assert.doesNotMatch(
    missing,
    /href="\/admin\/(clients|pharmacies|products)\//
  );

  assert.match(missing, /Historical pharmacy/);
});

//===================================================================

test('all four statuses are display-only and the rejected banner shows the recorded source', () => {
  for (const status of [
    'new',
    'in_progress',
    'successful',
    'rejected',
  ] as const) {
    const order =
      status === 'rejected'
        ? {
            ...detail,
            status,
            rejectedByType: 'manager' as const,
            rejectionReason: 'Historical reason',
            rejectedAt: detail.createdAt,
          }
        : { ...detail, status };

    const html = renderToStaticMarkup(
      <AdminOrderDetailsView
        order={order}
        activeTab="products"
        onTabChange={noop}
        {...fullAccess}
      />
    );

    assert.doesNotMatch(
      html,
      /Take into work|Confirm order|Reject order|Manage order status|Add more products|Remove product/
    );

    if (status === 'rejected') {
      assert.match(html, /Cancelled by manager/);
      assert.doesNotMatch(html, /Historical reason/);
    }
  }
});

//===================================================================

test('secondary tabs mount only selected data; inline history requires permission', () => {
  const render = (
    activeTab: 'delivery-method' | 'payment-method' | 'history',
    canViewHistory = true
  ) =>
    renderToStaticMarkup(
      <AdminOrderDetailsView
        order={detail}
        activeTab={activeTab}
        onTabChange={noop}
        {...fullAccess}
        canViewHistory={canViewHistory}
        historyContent={
          <ActivityHistoryView
            cabinetLabel="Admin"
            navigation={{
              actorHref: getAdminAuditActorHref,
              sectionLocation: getAdminAuditLocation,
              pageLocation: getAdminAuditPageLocation,
            }}
            isScoped
            filters={DEFAULT_ACTIVITY_HISTORY_FILTERS}
            perPage={20}
            data={null}
            isLoading
            listError={null}
            actors={[]}
            areActorsLoading
            activeFiltersCount={0}
            availableSections={['orders']}
            selectedAuditId={null}
            details={null}
            detailsReloadVersion={0}
            isDetailsLoading={false}
            detailsError={null}
            openDetails={noop}
            closeDetails={noop}
            retryDetails={noop}
            retryList={noop}
            updateFilters={noop}
            updateEmployee={noop}
            updatePerPage={noop}
            updatePage={noop}
            resetFilters={noop}
          />
        }
      />
    );

  assert.match(render('delivery-method'), /Loading delivery method/);
  assert.match(render('payment-method'), /Loading payment method/);

  assert.doesNotMatch(
    render('payment-method'),
    /Historical product|Historical client comment/
  );

  assert.match(render('history'), /Review recorded order changes/);
  assert.match(render('history'), /Loading activity history/);
  assert.match(render('history'), /Changed by/);
  assert.match(render('history'), /Rows per page/);
  assert.doesNotMatch(render('history'), /View recorded changes/);
  assert.doesNotMatch(render('delivery-method'), /Loading activity history/);
  assert.doesNotMatch(render('history', false), /Loading activity history/);
  assert.match(render('history', false), /Permission required/);
});

//===================================================================

test('loading and failure presentation never mounts stale order data', () => {
  const loading = renderToStaticMarkup(
    <AdminOrderDetailsLoading tab="products" />
  );

  assert.match(loading, /aria-busy="true"/);
  assert.match(loading, /Loading order products/);
  assert.doesNotMatch(loading, /Historical product|EP-2026/);

  const failure = renderToStaticMarkup(
    <AdminOrderDetailsError
      error={{
        kind: 'error',
        title: 'Order not found',
        description: 'The link is invalid.',
        canRetry: false,
      }}
      onRetry={noop}
    />
  );

  assert.match(failure, /Order not found/);
  assert.match(failure, /Back to orders/);
  assert.doesNotMatch(failure, /Retry|Historical product/);

  const transient = renderToStaticMarkup(
    <AdminOrderDetailsError
      error={{
        kind: 'error',
        title: 'Unable to load',
        description: 'Please try again.',
        canRetry: true,
      }}
      onRetry={noop}
    />
  );

  assert.match(transient, /Retry/);
});

//===================================================================

test('detail server route validates canonical paths before mounting the permission-gated browser read', () => {
  const route = readFileSync(
    new URL(
      '../../../app/admin/orders/details/[orderSegment]/[[...tab]]/page.tsx',
      import.meta.url
    ),
    'utf8'
  );

  const page = readFileSync(
    new URL('./AdminOrderDetailsPageContent.tsx', import.meta.url),
    'utf8'
  );

  assert.match(
    route,
    /if \(Object.keys\(await searchParams\).length > 0\) notFound\(\)/
  );

  assert.match(route, /if \(!route\) notFound\(\)/);
  assert.match(route, /redirect\(route.canonicalPath\)/);

  assert.match(
    route,
    /<AdminPermissionGate permission=\{ADMIN_PERMISSIONS.orders.view\}>/
  );

  assert.match(page, /getAdminOrderDetail/);
  assert.match(page, /\[orderId, retry\]/);
  assert.match(page, /window.history.pushState/);
  assert.match(page, /controller.abort\(\)/);
  assert.match(page, /activeTab === 'history' && canViewHistory/);

  assert.match(
    page,
    /<ActivityHistory[\s\S]*?initialState=\{route\?\.historyState\}[\s\S]*?scopeOrderId=\{orderId\}/
  );

  const legacyRoute = readFileSync(
    new URL(
      '../../../app/admin/orders/[orderId]/history/[[...filters]]/page.tsx',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(
    legacyRoute,
    /resolveAdminOrderLegacyHistoryPath\(orderId, filters\)/
  );

  assert.match(legacyRoute, /redirect\(canonical\)/);
  assert.doesNotMatch(legacyRoute, /<ActivityHistory/);
  assert.doesNotMatch(page, /\bfetch\(|updateOrder|createOrder|deleteOrder/);
});

//===================================================================

test('delivery snapshots render disabled historical postal fields, with no editing controls', () => {
  const html = renderToStaticMarkup(
    <AdminOrderDeliveryContent
      data={{
        id: orderId,
        method: 'postal_delivery',

        recipient: {
          name: 'Saved recipient',
          phone: '+380000000001',
          address: 'Saved address',
        },
      }}
    />
  );

  assert.match(html, /Saved recipient/);
  assert.match(html, /Saved address/);
  assert.match(html, /\+380000000001/);
  assert.equal((html.match(/disabled=""/g) ?? []).length, 3);
  assert.doesNotMatch(html, /Save delivery method/);
});

//===================================================================

test('payment content displays copy actions only for visible saved values with bank permission', () => {
  const data = {
    id: orderId,
    method: 'bank_transfer',
    bankDetailsState: 'available',

    bankDetails: {
      iban: 'SAVED-IBAN',
      recipientName: 'Saved pharmacy',
      receiptEmail: 'receipt@example.com',
    },
  } as const;

  const render = (canViewBankDetails: boolean) =>
    renderToStaticMarkup(
      <ToastProvider>
        <AdminOrderPaymentContent
          data={data}
          canViewBankDetails={canViewBankDetails}
        />
      </ToastProvider>
    );

  assert.match(render(true), /SAVED-IBAN/);
  assert.match(render(true), /Copy IBAN SAVED-IBAN/);
  assert.match(render(true), /Not specified/);
  assert.doesNotMatch(render(true), /Copy Tax ID|Save payment method/);

  assert.doesNotMatch(
    render(false),
    /SAVED-IBAN|receipt@example.com|Copy IBAN/
  );

  assert.match(render(false), /Permission required/);

  assert.match(
    renderToStaticMarkup(
      <AdminOrderPaymentContent
        data={{
          id: orderId,
          method: 'bank_transfer',
          bankDetailsState: 'unavailable',
        }}
        canViewBankDetails
      />
    ),
    /No bank details were saved/
  );

  assert.match(
    renderToStaticMarkup(
      <AdminOrderPaymentContent
        data={{
          id: orderId,
          method: 'cash',
          bankDetailsState: 'not_applicable',
        }}
        canViewBankDetails
      />
    ),
    /Cash is paid during pickup or delivery/
  );
});
