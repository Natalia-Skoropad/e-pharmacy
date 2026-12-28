import assert from 'node:assert/strict';
import test from 'node:test';

import type { ProductStatus } from '@e-pharmacy/types/products';

import { ApiError } from '../transport/api-error';

import { parseApiEmptyResponse, parseApiResponseData } from './api-response';
import { parseAdminProductAccess } from './admin-product-access-parser';

import {
  parseAdminClientRegistryResponse,
  parseAdminProductClientsResponse,
  parseAdminClientOptionsResponse,
  parseAdminClientDetailResponse,
  parseAdminClientCommentsResponse,
  parseAdminClientCommentResponse,
  parseAdminClientProductsResponse,
} from './admin-client-read-parsers';

import { parseClientOrderStatistics } from './client-order-statistics-parser';

import {
  parseAdminProductOptionsResponse,
  parseAdminProductListResponse,
  parseAdminProductDetail,
  parseAdminProductStatistics,
  parseAdminProductSales,
  parseAdminProductPharmacies,
  parseAdminProductStatusResponse,
} from './admin-product-read-parsers';

import {
  parseActiveSessionsResponse,
  parseCurrentPharmacySummaryResponse,
  parseClientOrderDetailsResponse,
  parseClientOrdersResponse,
  parseFavoriteMutationResponse,
  parseHealthResponse,
  parsePharmaciesResponse,
  parsePharmacyCheckoutDetailsResponse,
  parsePharmacyDetailsResponse,
  parsePharmacyFilterOptionsResponse,
  parsePharmacyProfileResponse,
  parsePharmacyRegistrationDocumentUploadResponse,
  parsePharmacyRegistrationUploadSessionResponse,
  parseProductCategoryReference,
  parseProductDetails,
  parseProductFilterOptionsResponse,
  parseProductsResponse,
  parseProductsWithOffersResponse,
} from './shared-dto-parsers';

//===================================================================

test('parses an endpoint DTO only after validating the success envelope', () => {
  assert.deepEqual(
    parseApiResponseData(
      { status: 'success', data: { status: 'ok' } },
      parseHealthResponse,
      { url: '/health', method: 'GET' }
    ),

    { status: 'ok' }
  );

  assert.throws(
    () =>
      parseApiResponseData(
        { status: 'error', data: { status: 'ok' } },
        parseHealthResponse,
        { url: '/health', method: 'GET' }
      ),

    (error: unknown) =>
      error instanceof ApiError &&
      error.transportCode === 'INVALID_RESPONSE' &&
      error.url === '/health'
  );
});

//===================================================================

test('rejects invalid endpoint DTO fields instead of trusting a generic type', () => {
  assert.throws(
    () =>
      parseApiResponseData(
        {
          status: 'success',
          data: { isFavorite: 'yes', message: 'Updated' },
        },
        parseFavoriteMutationResponse
      ),

    (error: unknown) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );
});

//===================================================================

test('validates shared pagination response contracts', () => {
  assert.deepEqual(
    parseProductsResponse({
      items: [],
      page: 1,
      perPage: 10,
      total: 0,
      totalPages: 0,
      earliestCreatedAt: null,
    }),

    {
      items: [],
      page: 1,
      perPage: 10,
      total: 0,
      totalPages: 0,
      earliestCreatedAt: null,
    }
  );

  assert.throws(
    () =>
      parseProductsResponse({
        items: [],
        page: 1,
        perPage: 10,
        total: 0,
        totalPages: 1,
        earliestCreatedAt: null,
      }),
    ApiError
  );
});

//===================================================================

test('distinguishes empty success envelopes from data envelopes', () => {
  assert.equal(
    parseApiEmptyResponse({ status: 'success', message: 'Done' }),
    undefined
  );

  assert.throws(
    () => parseApiEmptyResponse({ status: 'success', data: null }),
    ApiError
  );
});

//===================================================================

test('validates active sessions at runtime', () => {
  assert.deepEqual(parseActiveSessionsResponse({ sessions: [] }), {
    sessions: [],
  });

  const validSession = {
    id: '507f1f77bcf86cd799439011',
    roleAtLogin: 'client',
    lastUsedAt: '2026-08-13T12:00:00.000Z',
    expiresAt: '2026-08-20T12:00:00.000Z',
    createdAt: '2026-08-13T11:00:00.000Z',
    isCurrent: true,
    deviceName: 'Chrome on Windows',
    userAgent: 'Mozilla/5.0',
    ip: '127.0.0.1',
  } as const;

  assert.deepEqual(parseActiveSessionsResponse({ sessions: [validSession] }), {
    sessions: [validSession],
  });

  for (const session of [
    { ...validSession, id: 'invalid' },
    { ...validSession, roleAtLogin: 'superadmin' },
    { ...validSession, lastUsedAt: 'tomorrow' },
    { ...validSession, expiresAt: '2026-08-20' },
    { ...validSession, createdAt: 'not-a-date' },
  ]) {
    assert.throws(
      () => parseActiveSessionsResponse({ sessions: [session] }),
      ApiError
    );
  }

  assert.throws(
    () => parseActiveSessionsResponse({ sessions: 'invalid' }),
    ApiError
  );
});

//===================================================================

test('accepts dynamic product categories by canonical shape instead of hardcoded membership', () => {
  const dynamicCategory = {
    id: '507f1f77bcf86cd799439099',
    name: 'Veterinary Care',
    slug: 'veterinary_care',
  } as const;

  assert.deepEqual(
    parseProductCategoryReference(dynamicCategory),
    dynamicCategory
  );

  for (const invalidCategory of [
    { ...dynamicCategory, id: 'invalid-id' },
    { ...dynamicCategory, name: '   ' },
    { ...dynamicCategory, slug: 'veterinary-care' },
    { ...dynamicCategory, slug: 'Veterinary_Care' },
  ]) {
    assert.throws(
      () => parseProductCategoryReference(invalidCategory),
      ApiError
    );
  }
});

//===================================================================

test('accepts dynamic category filter options and still rejects malformed slugs', () => {
  const response = {
    categories: [
      { value: 'all', label: 'All categories' },
      {
        value: 'veterinary_care',
        label: 'Veterinary care',
        icon: 'heart-pulse',
      },
    ],

    availability: [{ value: 'all', label: 'All products' }],
    sort: [{ value: 'newest', label: 'Newest first' }],
  } as const;

  assert.deepEqual(parseProductFilterOptionsResponse(response), response);

  assert.throws(
    () =>
      parseProductFilterOptionsResponse({
        ...response,
        categories: [
          { value: 'veterinary_care', label: 'Veterinary care', icon: 42 },
        ],
      }),
    ApiError
  );

  assert.throws(
    () =>
      parseProductFilterOptionsResponse({
        ...response,
        categories: [{ value: 'veterinary-care', label: 'Veterinary care' }],
      }),

    ApiError
  );
});

//===================================================================

test('parses structured pharmacy location filter options', () => {
  const response = {
    locations: [
      { settlement: 'Cherkasy', label: 'Cherkasy' },
      {
        settlement: 'Nova Ivanivka',
        region: 'Odesa region',
        label: 'Nova Ivanivka (Odesa region)',
      },
      {
        settlement: 'Nova Ivanivka',
        region: 'Kharkiv region',
        label: 'Nova Ivanivka (Kharkiv region)',
      },
    ],

    sort: [{ value: 'newest', label: 'Newest first' }],
  } as const;

  assert.deepEqual(parsePharmacyFilterOptionsResponse(response), response);

  assert.throws(
    () =>
      parsePharmacyFilterOptionsResponse({
        ...response,
        locations: [{ value: 'Cherkasy', label: 'Cherkasy' }],
      }),

    ApiError
  );
});

//===================================================================

test('requires backend-provided typed public slug IDs', () => {
  const product = {
    id: '6a5f5242d9c46211621ad70a',
    name: 'Amlodipine 5 mg Acme',
    publicSlugId: 'amlodipine-5-mg-acme-pr6a5f5242d9c46211621ad70a',
    article: 'AML-5',

    category: {
      id: '507f1f77bcf86cd799439099',
      name: 'Prescription',
      slug: 'prescription',
    },

    status: 'active',
    price: 100,
    foundInPharmaciesCount: 1,
    availableInPharmaciesCount: 1,
    inStock: true,
    rating: 5,
    reviewsCount: 1,
    isFavorite: false,
    createdAt: '2026-07-31T00:00:00.000Z',
    updatedAt: '2026-07-31T00:00:00.000Z',
    offers: [],
  };

  assert.equal(parseProductDetails(product).publicSlugId, product.publicSlugId);

  assert.equal(
    parseProductDetails({ ...product, hasUnpublishedChanges: true })
      .hasUnpublishedChanges,
    true
  );

  assert.equal(
    parseProductDetails({ ...product, hasUnpublishedChanges: false })
      .hasUnpublishedChanges,
    false
  );

  assert.throws(() =>
    parseProductDetails({ ...product, hasUnpublishedChanges: 'true' })
  );

  // Demo characteristics were backfilled as descriptive text in Stage 14.18.240.
  // Both detail and owner/management listing parsers must accept this DTO.
  const productWithCharacteristics = {
    ...product,
    brand: 'Acme',
    series: 'Daily Care',
    manufacturer: 'Acme Health',
    releaseForm: 'Tablets',
    activeIngredients: 'Amlodipine',
    activeIngredientCount: 'Amlodipine: 5 mg per tablet',
  };

  assert.deepEqual(
    parseProductDetails(productWithCharacteristics),
    productWithCharacteristics
  );

  assert.equal(
    parseProductsWithOffersResponse({
      items: [productWithCharacteristics],
      page: 1,
      perPage: 10,
      total: 1,
      totalPages: 1,
      earliestCreatedAt: null,
    }).items[0]?.activeIngredientCount,
    'Amlodipine: 5 mg per tablet'
  );

  assert.throws(
    () =>
      parseProductDetails({
        ...productWithCharacteristics,
        activeIngredientCount: 1,
      }),
    ApiError
  );

  assert.throws(
    () => parseProductDetails({ ...product, publicSlugId: undefined }),
    ApiError
  );

  const validOffer = {
    id: '6a5f5242d9c46211621ad70b',
    pharmacyId: '6a5f5244a3defb1d037f06e7',
    pharmacyName: 'Pharmacy Care Pharmacy Lviv',
    pharmacyRating: 5,
    pharmacyReviewsCount: 2,
    pharmacyIsFavorite: false,

    pharmacyLocation: {
      address: '1 Pharmacy Street',
      settlement: 'Lviv',
      region: 'Lviv region',
      countryCode: 'UA',
    },

    price: 100,
    totalQuantity: 10,
    availableQuantity: 8,
    reservedQuantity: 2,
    inStock: true,
    createdAt: '2026-07-31T00:00:00.000Z',
    updatedAt: '2026-07-31T00:00:00.000Z',
  };

  const parsedOffer = parseProductDetails({
    ...product,
    offers: [validOffer],
  }).offers[0];

  assert.equal(parsedOffer?.availableQuantity, 8);

  const priceDate = '2026-07-31T00:00:00.000Z';

  for (const reconstructed of [true, false]) {
    const priced = parseProductDetails({
      ...product,

      offers: [
        {
          ...validOffer,
          lastPriceUpdate: priceDate,
          lastPriceUpdateReconstructed: reconstructed,
        },
      ],
    }).offers[0];

    assert.equal(priced?.lastPriceUpdate, priceDate);
    assert.equal(priced?.lastPriceUpdateReconstructed, reconstructed);
  }

  assert.equal(
    parseProductDetails({
      ...product,
      offers: [{ ...validOffer, lastPriceUpdate: null }],
    }).offers[0]?.lastPriceUpdate,
    null
  );

  for (const invalid of [
    { lastPriceUpdate: 'yesterday' },
    { lastPriceUpdate: 123 },
    { lastPriceUpdateReconstructed: 'true' },
  ]) {
    assert.throws(
      () =>
        parseProductDetails({
          ...product,
          offers: [{ ...validOffer, ...invalid }],
        }),

      ApiError
    );
  }

  assert.deepEqual(parsedOffer?.pharmacyLocation, validOffer.pharmacyLocation);

  for (const legacyLocationField of [
    { pharmacyCity: 'Lviv' },
    { pharmacyAddress: '1 Pharmacy Street' },
  ]) {
    assert.throws(
      () =>
        parseProductDetails({
          ...product,
          offers: [{ ...validOffer, ...legacyLocationField }],
        }),

      ApiError
    );
  }

  const publicOffer = {
    ...validOffer,

    totalQuantity: undefined,
    reservedQuantity: undefined,
    hasRelatedOrders: undefined,
  };

  const parsedPublicOffer = parseProductDetails({
    ...product,
    offers: [publicOffer],
  }).offers[0];

  assert.equal(parsedPublicOffer?.availableQuantity, 8);
  assert.equal(parsedPublicOffer?.totalQuantity, undefined);
  assert.equal(parsedPublicOffer?.reservedQuantity, undefined);

  assert.throws(
    () =>
      parseProductDetails({
        ...product,
        offers: [{ ...publicOffer, totalQuantity: 10 }],
      }),

    (error: unknown) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );

  for (const invalidQuantity of [
    -1,
    1.5,
    Number.NaN,
    Number.POSITIVE_INFINITY,
  ]) {
    assert.throws(
      () =>
        parseProductDetails({
          ...product,
          offers: [{ ...validOffer, availableQuantity: invalidQuantity }],
        }),

      (error: unknown) =>
        error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
    );
  }

  for (const invalidOffer of [
    { ...validOffer, availableQuantity: 11 },
    { ...validOffer, reservedQuantity: 11 },
    { ...validOffer, availableQuantity: 9, reservedQuantity: 2 },
    { ...validOffer, availableQuantity: 0, reservedQuantity: 2, inStock: true },
    {
      ...validOffer,
      availableQuantity: 8,
      reservedQuantity: 2,
      inStock: false,
    },
  ]) {
    assert.throws(
      () => parseProductDetails({ ...product, offers: [invalidOffer] }),

      (error: unknown) =>
        error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
    );
  }

  const productSummary = {
    id: product.id,
    name: product.name,
    publicSlugId: product.publicSlugId,
    article: product.article,
    category: product.category,
    status: product.status,
    price: 100,
    minPrice: 90,
    maxPrice: 110,
    foundInPharmaciesCount: 3,
    availableInPharmaciesCount: 3,
    inStock: true,
    rating: 5,
    reviewsCount: 1,
    isFavorite: false,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };

  assert.equal(
    parseProductsResponse({
      items: [productSummary],
      page: 1,
      perPage: 10,
      total: 1,
      totalPages: 1,
      earliestCreatedAt: null,
    }).items[0]?.minPrice,
    90
  );

  assert.throws(
    () =>
      parseProductsResponse({
        items: [
          {
            ...productSummary,
            offers: Array.from({ length: 25 }, () => validOffer),
          },
        ],

        page: 1,
        perPage: 10,
        total: 1,
        totalPages: 1,
        earliestCreatedAt: null,
      }),

    (error: unknown) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );

  const pharmacy = {
    id: '6a5f5244a3defb1d037f06e7',
    name: 'Pharmacy Care Pharmacy Lviv',
    publicSlugId: 'pharmacy-care-pharmacy-lviv-ph6a5f5244a3defb1d037f06e7',

    location: {
      address: '108 Medical Lane',
      settlement: 'Cherkasy',
      region: 'Cherkasy region',
      countryCode: 'UA',
    },

    rating: 5,
    availableProductsCount: 10,
    reviewsCount: 2,
    isFavorite: false,
    bankTransferAvailable: true,
    updatedAt: '2026-07-31T00:00:00.000Z',
  };

  const pharmacySummary = {
    id: pharmacy.id,
    name: pharmacy.name,
    publicSlugId: pharmacy.publicSlugId,

    location: {
      address: '108 Medical Lane',
      settlement: 'Cherkasy',
      countryCode: 'UA',
    },

    email: 'care@example.com',
    phone: '+380441234567',
    rating: pharmacy.rating,
    availableProductsCount: pharmacy.availableProductsCount,
    reviewsCount: pharmacy.reviewsCount,
    isFavorite: false,
  };

  assert.equal(
    parsePharmaciesResponse({
      items: [pharmacySummary],
      page: 1,
      perPage: 10,
      total: 1,
      totalPages: 1,
    }).items[0]?.name,

    pharmacy.name
  );

  assert.throws(
    () =>
      parsePharmaciesResponse({
        items: [{ ...pharmacySummary, bankDetails: { iban: 'UA00' } }],
        page: 1,
        perPage: 10,
        total: 1,
        totalPages: 1,
      }),

    ApiError
  );

  for (const legacyLocationField of [
    { address: '108 Medical Lane' },
    { city: 'Cherkasy' },
  ]) {
    assert.throws(
      () =>
        parsePharmaciesResponse({
          items: [{ ...pharmacySummary, ...legacyLocationField }],
          page: 1,
          perPage: 10,
          total: 1,
          totalPages: 1,
        }),

      ApiError
    );
  }

  const publicPharmacy = parsePharmacyDetailsResponse({ pharmacy }).pharmacy;

  assert.equal(publicPharmacy.publicSlugId, pharmacy.publicSlugId);
  assert.equal(publicPharmacy.location?.settlement, 'Cherkasy');
  assert.equal(publicPharmacy.location?.region, 'Cherkasy region');

  for (const legacyLocationField of [
    { address: '108 Medical Lane' },
    { city: 'Cherkasy' },
  ]) {
    assert.throws(
      () =>
        parsePharmacyDetailsResponse({
          pharmacy: { ...pharmacy, ...legacyLocationField },
        }),

      ApiError
    );
  }

  assert.throws(
    () =>
      parsePharmacyDetailsResponse({
        pharmacy: {
          ...pharmacy,

          bankDetails: {
            recipientName: 'E Pharmacy',
            taxId: '12345678',
            iban: 'UA123456789012345678901234567',
            bankName: 'Bank',
            receiptEmail: 'billing@example.com',
            paymentPurpose: 'Order payment',
          },
        },
      }),

    ApiError
  );

  const checkoutBankDetails = {
    recipientName: 'E Pharmacy',
    taxId: '12345678',
    iban: 'UA123456789012345678901234567',
    bankName: 'Bank',
    receiptEmail: 'billing@example.com',
    paymentPurpose: 'Order payment',
  };

  const checkoutLocation = {
    address: '108 Medical Lane',
    settlement: 'Cherkasy',
    region: 'Cherkasy region',
    countryCode: 'UA',
  };

  const parsedCheckout = parsePharmacyCheckoutDetailsResponse({
    pharmacy: {
      id: pharmacy.id,
      name: pharmacy.name,
      location: checkoutLocation,
      bankTransferAvailable: true,
      bankDetails: checkoutBankDetails,
    },
  }).pharmacy;

  assert.deepEqual(parsedCheckout.bankDetails, checkoutBankDetails);
  assert.deepEqual(parsedCheckout.location, checkoutLocation);

  for (const legacyLocationField of [
    { address: '108 Medical Lane' },
    { city: 'Cherkasy' },
  ]) {
    assert.throws(
      () =>
        parsePharmacyCheckoutDetailsResponse({
          pharmacy: {
            id: pharmacy.id,
            name: pharmacy.name,
            location: checkoutLocation,
            bankTransferAvailable: true,
            bankDetails: checkoutBankDetails,
            ...legacyLocationField,
          },
        }),

      ApiError
    );
  }

  assert.throws(
    () =>
      parsePharmacyCheckoutDetailsResponse({
        pharmacy: {
          id: pharmacy.id,
          name: pharmacy.name,
          bankTransferAvailable: true,
        },
      }),

    ApiError
  );
});

//===================================================================

test('client order lists preserve exact calendar days and reject invalid date contracts', () => {
  const response = {
    items: [],
    page: 1,
    perPage: 20,
    total: 0,
    totalPages: 0,

    statistics: {
      new: { count: 0, amount: 0 },
      in_progress: { count: 0, amount: 0 },
      successful: { count: 0, amount: 0 },
      rejected: { count: 0, amount: 0 },
    },

    earliestCreatedAt: '2026-12-12',
    availableOrderDates: ['2026-12-12', '2026-12-16'],
  };

  // A filtered empty table is not the same as an empty order scope.
  assert.deepEqual(
    parseClientOrdersResponse(response).availableOrderDates,
    response.availableOrderDates
  );

  assert.deepEqual(
    parseClientOrdersResponse({
      ...response,
      earliestCreatedAt: null,
      availableOrderDates: [],
    }).availableOrderDates,
    []
  );

  for (const invalid of [
    { availableOrderDates: undefined },
    { availableOrderDates: ['2026-12-12', '2026-02-30'] },
    { availableOrderDates: ['2026-12-12', '2026-12-12'] },
    { availableOrderDates: ['2026-12-16', '2026-12-12'] },
    { earliestCreatedAt: null },
    { earliestCreatedAt: '2026-12-11' },
    { availableOrderDates: [] },
  ]) {
    assert.throws(() => parseClientOrdersResponse({ ...response, ...invalid }));
  }
});

//===================================================================

test('client order parser keeps canonical pharmacy location and rejects the retired flat address field', () => {
  const pharmacyLocation = {
    address: '10 Historic Street',
    settlement: 'Lviv',
    region: 'Lviv region',
    countryCode: 'UA',
  };

  const order = {
    id: '507f1f77bcf86cd799439021',
    orderNumber: 'EP-2026-000001',
    createdAt: '2026-10-06T12:00:00.000Z',
    pharmacyId: '507f1f77bcf86cd799439014',
    pharmacyName: 'Historical Pharmacy',
    pharmacyLocation,
    totalItems: 0,
    totalPrice: 0,
    currency: '₴',
    status: 'new',
    createdByType: 'client',
    statusHistory: [],
    activityHistory: [],
    paymentMethod: 'cash',
    delivery: { method: 'pickup' },
    managerCommentsCount: 0,
    items: [],
  };

  assert.deepEqual(
    parseClientOrderDetailsResponse({ order }).order.pharmacyLocation,
    pharmacyLocation
  );

  assert.throws(
    () =>
      parseClientOrderDetailsResponse({
        order: { ...order, pharmacyAddress: '10 Historic Street' },
      }),

    ApiError
  );

  const list = {
    items: [order],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,

    statistics: {
      new: { count: 1, amount: 0 },
      in_progress: { count: 0, amount: 0 },
      successful: { count: 0, amount: 0 },
      rejected: { count: 0, amount: 0 },
    },

    earliestCreatedAt: '2026-10-06',
    availableOrderDates: ['2026-10-06'],
  };

  assert.equal(parseClientOrdersResponse(list).items[0]?.id, order.id);

  const rejectsPrivateOrder = (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.transportCode, 'INVALID_RESPONSE');
    assert.equal(error.payload, undefined);
    assert.equal(error.details, undefined);

    assert.equal(
      error.message,
      'Private pharmacy comments are not allowed in client orders.'
    );

    return true;
  };

  for (const privateFields of [
    { managerComment: 'Private note' },
    { managerComment: '' },
    { managerComment: null },
    {
      managerComments: [
        { text: 'Private note', author: { displayName: 'Private author' } },
      ],
    },
    { managerComments: [] },
    { managerComments: null },
    { managerCommentsCount: 1 },
    { managerCommentsCount: -1 },
    { managerCommentsCount: null },
    { managerCommentsCount: '0' },
  ]) {
    const privateOrder = { ...order, ...privateFields };

    assert.throws(
      () => parseClientOrderDetailsResponse({ order: privateOrder }),
      rejectsPrivateOrder
    );

    assert.throws(
      () => parseClientOrdersResponse({ ...list, items: [privateOrder] }),
      rejectsPrivateOrder
    );

    // Cancellation uses the same detail parser through the response envelope.
    assert.throws(
      () =>
        parseApiResponseData(
          { status: 'success', data: { order: privateOrder } },
          parseClientOrderDetailsResponse,
          { method: 'POST', url: `/orders/${order.id}/cancel` }
        ),

      rejectsPrivateOrder
    );

    // A valid row preceding a leaking row must not cause normalization to
    // silently drop the latter while keeping the total/statistics.
    assert.throws(
      () =>
        parseClientOrdersResponse({
          ...list,
          items: [order, { ...privateOrder, id: '507f1f77bcf86cd799439022' }],
          total: 2,
          statistics: { ...list.statistics, new: { count: 2, amount: 0 } },
        }),

      rejectsPrivateOrder
    );
  }
});

//===================================================================

function createValidCartResponse() {
  return {
    revision: 7,

    items: [
      {
        id: '507f1f77bcf86cd799439011',
        productOfferId: '507f1f77bcf86cd799439012',
        productId: '507f1f77bcf86cd799439013',
        pharmacyId: '507f1f77bcf86cd799439014',

        product: {
          id: '507f1f77bcf86cd799439013',
          name: 'Aspirin',
          article: 'ASP-100',

          category: {
            id: '507f1f77bcf86cd799439099',
            name: 'Medicine',
            slug: 'medicine',
          },

          price: 100,
          pharmacyName: 'Health Pharmacy',
          inStock: true,
          rating: 4.8,
          reviewsCount: 12,
        },

        pharmacyName: 'Health Pharmacy',
        pharmacyRating: 4.9,
        pharmacyReviewsCount: 25,
        stockQuantity: 3,
        quantity: 2,
        unitPrice: 100,
        totalPrice: 200,
        expiresAt: '2026-08-15T10:00:00.000Z',
      },
    ],

    totalItems: 2,
    totalPrice: 200,
    issues: [],
  };
}

//===================================================================

test('strictly validates transactional cart responses', async () => {
  const { parseCartResponse } = await import('./shared-dto-parsers');
  const valid = createValidCartResponse();

  assert.equal(parseCartResponse({ cart: valid }).cart.revision, 7);

  const invalidCarts = [
    {
      ...valid,
      items: [{ ...valid.items[0], id: 'not-an-object-id' }],
    },
    {
      ...valid,
      items: [{ ...valid.items[0], quantity: 1.5 }],
    },
    {
      ...valid,
      items: [{ ...valid.items[0], quantity: 100 }],
    },
    {
      ...valid,
      items: [{ ...valid.items[0], stockQuantity: -1 }],
    },
    {
      ...valid,
      items: [{ ...valid.items[0], expiresAt: '2026-08-15' }],
    },
    {
      ...valid,

      items: [
        {
          ...valid.items[0],

          product: {
            ...valid.items[0].product,

            category: {
              id: '507f1f77bcf86cd799439099',
              name: 'Invalid',
              slug: 'invalid-category',
            },
          },
        },
      ],
    },
    {
      ...valid,
      items: [{ ...valid.items[0], totalPrice: 199 }],
    },
    { ...valid, totalItems: 3 },
    { ...valid, totalPrice: 201 },
  ];

  for (const cart of invalidCarts) {
    assert.throws(
      () => parseCartResponse({ cart }),

      (error: unknown) =>
        error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
    );
  }
});

//===================================================================

test('rejects inconsistent pharmacy metadata across one cart group', async () => {
  const { parseCartResponse } = await import('./shared-dto-parsers');
  const valid = createValidCartResponse();
  const firstItem = valid.items[0];

  const secondItem = {
    ...firstItem,

    id: '507f1f77bcf86cd799439021',
    productOfferId: '507f1f77bcf86cd799439022',
    productId: '507f1f77bcf86cd799439023',

    product: {
      ...firstItem.product,
      id: '507f1f77bcf86cd799439023',
      pharmacyName: 'Changed Pharmacy Name',
    },

    pharmacyName: 'Changed Pharmacy Name',
  };

  assert.throws(
    () =>
      parseCartResponse({
        cart: {
          ...valid,
          items: [firstItem, secondItem],
          totalItems: firstItem.quantity + secondItem.quantity,
          totalPrice: firstItem.totalPrice + secondItem.totalPrice,
        },
      }),

    (error: unknown) =>
      error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
  );
});

//===================================================================

test('validates cart cleanup issues instead of silently dropping them', async () => {
  const { parseCartResponse } = await import('./shared-dto-parsers');
  const valid = createValidCartResponse();

  const parsed = parseCartResponse({
    cart: {
      ...valid,

      items: [],
      totalItems: 0,
      totalPrice: 0,

      issues: [
        {
          cartItemId: '507f1f77bcf86cd799439011',
          reason: 'product_unavailable',
        },
      ],
    },
  });

  assert.equal(parsed.cart.issues[0]?.reason, 'product_unavailable');

  assert.throws(
    () =>
      parseCartResponse({
        cart: {
          ...valid,
          items: [],
          totalItems: 0,
          totalPrice: 0,

          issues: [
            {
              cartItemId: '507f1f77bcf86cd799439011',
              reason: 'unknown',
            },
          ],
        },
      }),

    ApiError
  );
});

//===================================================================

test('strictly validates pharmacy profile documents, status, dates and nested data', () => {
  const document = {
    id: '6a5f5240d9c46211621acf16',
    name: 'license.pdf',
    size: 1024,
    type: 'application/pdf',
    uploadedAt: '2026-08-13T08:00:00.000Z',
  };

  const profile = {
    id: '6a5f5240d9c46211621acef3',
    membershipRole: 'owner',
    name: '',

    location: {
      address: '36 Bolharskykh Opolchentsiv Street',
      settlement: 'Bolhrad',
      region: 'Odesa region',
      countryCode: 'UA',
    },

    bankTransferAvailable: false,
    documents: [document],
    status: 'new',
    rating: 0,
    reviewsCount: 0,
    updatedAt: '2026-08-13T08:00:00.000Z',

    bankDetails: {
      iban: 'UA123456789012345678901234567',
      receiptEmail: 'billing@example.com',
    },

    pendingModeration: {
      location: {
        address: '1 New Street',
        settlement: 'Odesa',
        countryCode: 'UA',
      },

      phone: null,
      description: null,
      bankDetails: { receiptEmail: null },
      documents: [document],
    },
  };

  assert.equal(
    parsePharmacyProfileResponse({ pharmacy: profile }).pharmacy.documents[0]
      ?.id,

    document.id
  );

  assert.equal(
    'sha256' in
      (parsePharmacyProfileResponse({ pharmacy: profile }).pharmacy
        .documents[0] ?? {}),

    false
  );

  const ownerProfile = parsePharmacyProfileResponse({
    pharmacy: profile,
  }).pharmacy;

  assert.equal(ownerProfile.location?.settlement, 'Bolhrad');
  assert.equal(ownerProfile.pendingModeration?.location?.settlement, 'Odesa');
  assert.equal(ownerProfile.pendingModeration?.phone, null);
  assert.equal(ownerProfile.pendingModeration?.description, null);
  assert.equal(ownerProfile.pendingModeration?.bankDetails?.receiptEmail, null);

  const tableDescription = [
    'Pharmacy services',
    '',
    '| Service | Details |',
    '| --- | --- |',
    '| Pickup | Online \\| in person |',
  ].join('\n');

  const tableProfile = parsePharmacyProfileResponse({
    pharmacy: {
      ...profile,
      description: tableDescription,
      pendingModeration: { description: tableDescription },
    },
  }).pharmacy;

  assert.equal(tableProfile.description, tableDescription);
  assert.equal(tableProfile.pendingModeration?.description, tableDescription);

  const managerProfile = parsePharmacyProfileResponse({
    pharmacy: {
      ...profile,

      membershipRole: 'manager',
      documents: [],
      bankDetails: undefined,
      pendingModeration: undefined,
    },
  }).pharmacy;

  assert.equal(managerProfile.membershipRole, 'manager');
  assert.equal(managerProfile.bankDetails, undefined);
  assert.deepEqual(managerProfile.documents, []);
  assert.equal(managerProfile.pendingModeration, undefined);

  for (const invalidProfile of [
    { ...profile, id: 'bad-id' },
    { ...profile, membershipRole: 'viewer' },
    { ...profile, status: 'something_new' },
    { ...profile, updatedAt: 'yesterday' },
    { ...profile, documents: [123] },
    { ...profile, documents: [{ ...document, size: 10 * 1024 * 1024 + 1 }] },
    { ...profile, documents: Array.from({ length: 7 }, () => document) },
    { ...profile, documents: [document, document] },
    { ...profile, bankDetails: { iban: 123 } },
    { ...profile, bankDetails: { iban: 'UA123' } },
    { ...profile, address: 'Legacy address' },
    { ...profile, city: 'Legacy city' },
    { ...profile, location: { ...profile.location, countryCode: 'Ukraine' } },
    { ...profile, location: { ...profile.location, settlement: '<script>' } },
    { ...profile, email: 'not-an-email' },
    { ...profile, phone: '0501234567' },
    { ...profile, workingHours: 'Open every day' },
    { ...profile, imageUrl: 'javascript:alert(1)' },
    { ...profile, pendingModeration: { address: 'Legacy address' } },
    { ...profile, pendingModeration: { city: 'Legacy city' } },
    { ...profile, pendingModeration: { location: { countryCode: 'U' } } },
    { ...profile, pendingModeration: { documents: [null] } },
    { ...profile, pendingModeration: { phone: '0501234567' } },
    { ...profile, description: '<script>' },
    { ...profile, pendingModeration: { description: '<script>' } },
  ]) {
    assert.throws(
      () => parsePharmacyProfileResponse({ pharmacy: invalidProfile }),

      (error: unknown) =>
        error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
    );
  }
});

//===================================================================

test('validates pharmacy registration upload-session responses', () => {
  const parsed = parsePharmacyRegistrationUploadSessionResponse({
    uploadSessionId: '6a5f5240d9c46211621acf17',
    uploadToken: 'a'.repeat(64),
    expiresAt: '2026-08-13T09:00:00.000Z',
    maxFiles: 6,
    maxTotalSizeBytes: 30 * 1024 * 1024,
  });

  assert.equal(parsed.maxFiles, 6);
  assert.equal(parsed.uploadToken.length, 64);

  for (const invalid of [
    { ...parsed, uploadSessionId: 'bad-id' },
    { ...parsed, uploadToken: 'short' },
    { ...parsed, expiresAt: 'tomorrow' },
    { ...parsed, maxFiles: 0 },
    { ...parsed, maxTotalSizeBytes: 0 },
  ]) {
    assert.throws(
      () => parsePharmacyRegistrationUploadSessionResponse(invalid),
      ApiError
    );
  }
});

//===================================================================

test('validates controlled pharmacy registration upload responses', () => {
  const document = {
    id: '6a5f5240d9c46211621acf16',
    name: 'license.pdf',
    size: 1024,
    type: 'application/pdf',
    sha256: 'b'.repeat(64),
    uploadedAt: '2026-08-13T08:00:00.000Z',
  };

  assert.equal(
    parsePharmacyRegistrationDocumentUploadResponse({
      document,
      claimToken: 'c'.repeat(64),
    }).document.id,

    document.id
  );

  assert.throws(
    () =>
      parsePharmacyRegistrationDocumentUploadResponse({
        document,
        claimToken: 'short',
      }),

    ApiError
  );
});

//===================================================================

test('owner account with no pharmacies receives a valid empty summary', () => {
  assert.deepEqual(parseCurrentPharmacySummaryResponse({ pharmacy: null }), {
    pharmacy: null,
  });
});

//===================================================================

test('current pharmacy summary accepts only compact application-wide fields', () => {
  const summary = parseCurrentPharmacySummaryResponse({
    pharmacy: {
      id: '507f1f77bcf86cd799439011',
      name: 'SafeDose Pharmacy',
      status: 'active',
      imageUrl: 'https://example.com/pharmacy.jpg',
      membershipRole: 'owner',
    },
  });

  assert.deepEqual(summary.pharmacy, {
    id: '507f1f77bcf86cd799439011',
    name: 'SafeDose Pharmacy',
    status: 'active',
    imageUrl: 'https://example.com/pharmacy.jpg',
    membershipRole: 'owner',
  });
});

//===================================================================

test('current pharmacy summary rejects private profile fields', () => {
  for (const privateField of [
    'bankDetails',
    'documents',
    'pendingModeration',
  ]) {
    assert.throws(() =>
      parseCurrentPharmacySummaryResponse({
        pharmacy: {
          id: '507f1f77bcf86cd799439011',
          name: 'SafeDose Pharmacy',
          status: 'active',
          membershipRole: 'owner',
          [privateField]: privateField === 'documents' ? [] : {},
        },
      })
    );
  }
});

//===================================================================

test('Admin Products access parser validates capability types and strips unrelated data', () => {
  const access = {
    canView: true,
    canCreate: false,
    canEdit: false,
    canDelete: false,
    canCreateFromRequest: false,
    canActivateFromRequest: false,
    canDeleteFromRequest: false,
    canViewPharmacies: false,
    canViewOwners: false,
    canViewClients: false,
    canViewOrders: false,
    canViewRequests: false,
    canViewReviews: false,
    canViewActivity: false,
  };

  assert.deepEqual(
    parseAdminProductAccess({ ...access, internalNote: 'private' }),
    access
  );

  assert.deepEqual(
    parseApiResponseData(
      { status: 'success', data: access },
      parseAdminProductAccess
    ),
    access
  );

  for (const invalid of [
    null,
    [],
    {},
    { ...access, canEdit: 'true' },
    { ...access, canDelete: undefined },
    { ...access, canView: false },
    { ...access, canCreateFromRequest: true },
  ]) {
    assert.throws(
      () => parseAdminProductAccess(invalid),
      (error: unknown) =>
        error instanceof ApiError && error.transportCode === 'INVALID_RESPONSE'
    );
  }

  const linked = {
    ...access,
    canCreate: true,
    canViewRequests: true,
    canCreateFromRequest: true,
  };

  assert.deepEqual(parseAdminProductAccess(linked), linked);
});

//===================================================================

test('Admin Product options support New drafts and never expose raw private fields', () => {
  const option = {
    id: 'a'.repeat(24),
    name: 'Gloves',
    article: null,
    category: null,
    status: 'new',
    imageUrl: null,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  };

  const page = { page: 1, perPage: 50, total: 1, totalPages: 1 };

  assert.deepEqual(
    parseAdminProductOptionsResponse({
      ...page,
      items: [{ ...option, noteForAdmin: 'private' }],
    }).items,
    [option]
  );

  assert.deepEqual(
    parseAdminProductOptionsResponse({
      ...page,

      items: [
        {
          ...option,
          privatePhotoAvailable: true,
          productImage: { mediaId: 'private' },
        },
      ],
    }).items,
    [{ ...option, privatePhotoAvailable: true }]
  );

  assert.deepEqual(
    parseAdminProductOptionsResponse({
      ...page,
      items: [{ ...option, status: 'active', privatePhotoAvailable: true }],
    }).items,

    [{ ...option, status: 'active', privatePhotoAvailable: true }]
  );

  for (const override of [
    { privatePhotoAvailable: 'true' },
    {
      status: 'active',
      privatePhotoAvailable: true,
      imageUrl: '/api/media/' + 'b'.repeat(24) + '/large',
    },
  ]) {
    assert.throws(() =>
      parseAdminProductOptionsResponse({
        ...page,
        items: [{ ...option, ...override }],
      })
    );
  }

  assert.throws(() =>
    parseAdminProductOptionsResponse({
      ...page,
      items: [{ ...option, imageUrl: '/media/private' }],
    })
  );

  assert.throws(() =>
    parseAdminProductOptionsResponse({
      ...page,
      items: [{ ...option, status: 'inactive' }],
    })
  );

  assert.throws(() =>
    parseAdminProductOptionsResponse({
      ...page,
      items: [{ ...option, id: 'bad' }],
    })
  );
});

//===================================================================

test('Admin Product reads reject inconsistent lifecycle metrics and strip raw document fields', () => {
  const option = {
    id: 'a'.repeat(24),
    name: 'Gloves',
    article: 'GLOVES',
    category: null,
    status: 'active',
    imageUrl: null,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  };

  const item = {
    ...option,

    scopeInventory: {
      pharmaciesCount: 1,
      stockQuantity: 0,
      reservedQuantity: 0,
      availableQuantity: 0,
      price: 25.5,
    },

    rating: 0,
    reviewsCount: 0,
    pharmaciesCount: 1,
    ownersCount: 1,
    requestsCount: 0,
    stockQuantity: 0,
    reservedQuantity: 0,
    pharmaciesWithStock: 0,
    invalidBalances: 0,
    newOrders: 0,
    inProgressOrders: 0,
    eligibleForDeactivation: true,
    lastSuccessfulOrderAt: null,
    lastAddedToPharmacyAt: null,
  };

  const page = { page: 1, perPage: 10, total: 1, totalPages: 1 };

  assert.deepEqual(
    parseAdminProductListResponse({ ...page, items: [item] }).items,
    [item]
  );

  for (const flag of [true, false]) {
    assert.equal(
      parseAdminProductListResponse({
        ...page,
        items: [{ ...item, hasUnpublishedChanges: flag }],
      }).items[0]?.hasUnpublishedChanges,
      flag
    );
  }

  assert.throws(() =>
    parseAdminProductListResponse({
      ...page,
      items: [{ ...item, hasUnpublishedChanges: 'true' }],
    })
  );

  for (const override of [
    { stockQuantity: 1 },
    { reservedQuantity: 1 },
    { invalidBalances: 1 },
    { newOrders: 1 },
    { inProgressOrders: 1 },
    { status: 'blocked' },
    { rating: 6 },
    { scopeInventory: undefined },
    { scopeInventory: { ...item.scopeInventory, price: -1 } },
    { scopeInventory: { ...item.scopeInventory, availableQuantity: 1 } },
  ]) {
    assert.throws(() =>
      parseAdminProductListResponse({
        ...page,
        items: [{ ...item, ...override }],
      })
    );
  }

  const detail = {
    ...item,
    categoryId: null,
    sourceRequestId: null,
    canEdit: true,
    canDelete: false,
    hasDeleteDependencies: false,
    statusActivity: null,
    customCategory: null,
    description: null,
    brand: null,
    series: null,
    manufacturer: null,
    releaseForm: null,
    activeIngredients: null,
    activeIngredientCount: null,
    noteForAdmin: 'Private note',
    productImage: null,

    additionalFiles: [
      {
        name: 'info.pdf',
        type: 'application/pdf',
        size: 100,
        documentId: 'b'.repeat(24),
        dataUrl: 'private bytes',
      },
    ],

    createdBy: null,
    updatedBy: null,
    lastStockMovementAt: null,
    missingActivationFields: ['categoryId'],
  };

  const parsed = parseAdminProductDetail(detail);

  assert.equal(parsed.noteForAdmin, 'Private note');
  assert.equal(parsed.canEdit, true);
  assert.throws(() => parseAdminProductDetail({ ...detail, canEdit: 'true' }));

  assert.throws(() =>
    parseAdminProductDetail({ ...detail, canDelete: 'true' })
  );

  assert.throws(() =>
    parseAdminProductDetail({ ...detail, hasDeleteDependencies: 0 })
  );

  const statusActivity = {
    created: false,
    before: 'active',
    after: 'blocked',
    actorName: 'Admin User',
    reason: 'Sold out',
    createdAt: detail.createdAt,
  };

  assert.deepEqual(
    parseAdminProductDetail({ ...detail, statusActivity }).statusActivity,
    statusActivity
  );

  assert.throws(() =>
    parseAdminProductDetail({
      ...detail,
      statusActivity: { ...statusActivity, after: 'inactive' },
    })
  );

  assert.throws(() =>
    parseAdminProductDetail({
      ...detail,
      statusActivity: { ...statusActivity, actorName: '' },
    })
  );

  assert.deepEqual(parsed.additionalFiles, [
    {
      name: 'info.pdf',
      type: 'application/pdf',
      size: 100,
      documentId: 'b'.repeat(24),
    },
  ]);

  assert.throws(() =>
    parseAdminProductDetail({ ...detail, sourceRequestId: 'bad' })
  );

  assert.deepEqual(
    parseAdminProductStatistics({ total: 3, new: 1, active: 2, blocked: 0 }),
    { total: 3, new: 1, active: 2, blocked: 0 }
  );

  assert.throws(() =>
    parseAdminProductStatistics({ total: 4, new: 1, active: 2, blocked: 0 })
  );
});

//===================================================================

test('Product status mutation response rejects unknown status and malformed revision', () => {
  const data = {
    id: 'a'.repeat(24),
    status: 'active',
    updatedAt: '2026-12-01T12:00:00.000Z',
  };

  assert.deepEqual(
    parseAdminProductStatusResponse({ ...data, extra: 'private' }),
    data
  );

  assert.throws(() =>
    parseAdminProductStatusResponse({ ...data, status: 'new' })
  );

  assert.throws(() =>
    parseAdminProductStatusResponse({ ...data, updatedAt: 'yesterday' })
  );

  assert.throws(() =>
    parseAdminProductStatusResponse({ ...data, id: 'invalid' })
  );
});

//===================================================================

test('Admin product sales parser validates ordered period points and excludes removed summary metrics', () => {
  const valid = {
    currency: '₴',
    groupBy: 'month',
    points: [{ key: '2026-01', label: 'Jan 2026', quantity: 3, amount: 580 }],
  };

  assert.deepEqual(parseAdminProductSales(valid), valid);

  assert.deepEqual(
    parseAdminProductSales({
      ...valid,
      owners: 1,
      pharmacies: 2,
      clients: 1,
      orders: 2,
      quantity: 3,
      amount: 580,
    }),
    valid
  );

  for (const invalid of [
    { ...valid, points: [{ ...valid.points[0], quantity: -1 }] },
    { ...valid, points: [{ ...valid.points[0], amount: -1 }] },
    { ...valid, points: [{ ...valid.points[0], key: '2026-13' }] },
    { ...valid, points: [valid.points[0], valid.points[0]] },
  ])
    assert.throws(() => parseAdminProductSales(invalid));
});

//===================================================================

test('Product Pharmacies validates pagination, filter metadata and inventory without obsolete sales or summary fields', () => {
  const data = {
    items: [],
    page: 1,
    perPage: 20,
    total: 0,
    totalPages: 0,
    filterOptions: { dates: [], locations: [] },
  };

  assert.deepEqual(parseAdminProductPharmacies(data), data);

  const row = {
    id: '507f1f77bcf86cd799439011',
    ownerId: '507f1f77bcf86cd799439012',
    ownerName: 'Owner',
    ownerPictureUrl: 'https://example.com/owner.png',
    name: 'Pharmacy',
    imageUrl: null,
    status: 'active',
    reviewState: null,
    blockSource: null,
    addedAt: '2026-01-01T00:00:00.000Z',
    lastPriceUpdate: null,
    price: 0,
    stock: 0,
    reserved: 0,
    available: 0,
    sellable: false,
  };

  const page = {
    items: [row],
    page: 1,
    perPage: 1,
    total: 2,
    totalPages: 2,
    filterOptions: {
      dates: ['2026-01-01'],
      locations: [{ region: 'Odesa Region', settlement: 'Odesa' }],
    },
  };

  assert.deepEqual(parseAdminProductPharmacies(page), page);

  const withoutPicture = {
    ...page,
    items: [{ ...row, ownerPictureUrl: null }],
  };

  assert.deepEqual(parseAdminProductPharmacies(withoutPicture), withoutPicture);

  for (const ownerPictureUrl of [undefined, 12, '']) {
    assert.throws(() =>
      parseAdminProductPharmacies({
        ...page,
        items: [{ ...row, ownerPictureUrl }],
      })
    );
  }

  assert.deepEqual(
    parseAdminProductPharmacies({
      ...page,
      statistics: {},
      items: [{ ...row, ordersCount: 1 }],
    }),
    page
  );

  assert.throws(() =>
    parseAdminProductPharmacies({
      ...page,
      items: [{ ...row, status: 'invalid' }],
    })
  );

  assert.throws(() =>
    parseAdminProductPharmacies({ ...page, items: [{ ...row, price: -1 }] })
  );

  assert.throws(() =>
    parseAdminProductPharmacies({
      ...page,
      items: [{ ...row, lastPriceUpdate: 'yesterday' }],
    })
  );

  const arrived = {
    ...page,
    items: [
      { ...row, lastPriceUpdate: '2026-01-02T00:00:00.000Z', price: 100 },
    ],
  };

  assert.deepEqual(parseAdminProductPharmacies(arrived), arrived);

  const reconstructed = {
    ...arrived,
    items: [{ ...arrived.items[0], lastPriceUpdateReconstructed: true }],
  };

  assert.deepEqual(parseAdminProductPharmacies(reconstructed), reconstructed);

  assert.throws(() =>
    parseAdminProductPharmacies({
      ...arrived,
      items: [{ ...arrived.items[0], lastPriceUpdateReconstructed: 'true' }],
    })
  );

  assert.throws(() =>
    parseAdminProductPharmacies({
      ...data,
      filterOptions: { dates: ['2026-02-30'], locations: [] },
    })
  );
});

//===================================================================

test('Admin Clients parse zero-order accounts, scoped independent statistics and minimal options', () => {
  const row = {
    id: 'a'.repeat(24),
    name: 'Client',
    photoUrl: null,
    isDefault: false,
    pharmacyName: null,
    createdAt: '2026-12-01T12:00:00.000Z',
    firstOrderAt: null,
    email: 'client@example.com',
    phone: '+380000000000',
    address: '',
    status: 'active',
    pharmacyId: null,
    successfulOrdersCount: 0,
    successfulOrdersAmount: 0,
  };

  const registry = {
    items: [row],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    statistics: { total: 3, active: 2, blocked: 1 },
    earliestCreatedAt: '2026-12-01',
    availableClientAddedDates: ['2026-12-01'],
  };

  assert.deepEqual(parseAdminClientRegistryResponse(registry), registry);

  const buyer = {
    ...row,
    firstOrderAt: '2026-12-02T12:00:00.000Z',
    lastOrderAt: '2026-12-03T12:00:00.000Z',
    successfulOrdersCount: 2,
    successfulOrdersAmount: 60,
    productQuantity: 3,
  };

  const {
    earliestCreatedAt: _earliestCreatedAt,

    availableClientAddedDates: _availableClientAddedDates,
    ...baseRegistry
  } = registry;

  const productRegistry = {
    ...baseRegistry,
    items: [buyer],
    earliestFirstOrderDate: '2026-12-02',
    availableFirstOrderDates: ['2026-12-02'],
  };

  assert.deepEqual(
    parseAdminProductClientsResponse(productRegistry),
    productRegistry
  );

  for (const item of [
    { ...buyer, productQuantity: undefined },
    { ...buyer, productQuantity: 1 },
    { ...buyer, lastOrderAt: '2026-12-01T12:00:00.000Z' },
    { ...buyer, successfulOrdersCount: 0 },
    { ...buyer, firstOrderAt: null },
  ])
    assert.throws(() =>
      parseAdminProductClientsResponse({ ...productRegistry, items: [item] })
    );

  // Buyer-only constraints must not change the normal Clients registry.
  for (const invalid of [
    { ...productRegistry, perPage: 30 },
    {
      ...productRegistry,
      total: 2,
      items: [buyer, { ...buyer, id: buyer.id.toUpperCase() }],
    },
    { ...productRegistry, earliestFirstOrderDate: null },
    { ...productRegistry, availableFirstOrderDates: [] },
    { ...productRegistry, availableFirstOrderDates: ['2026-12-01'] },
    {
      ...productRegistry,
      availableFirstOrderDates: ['2026-12-03', '2026-12-02'],
    },
  ])
    assert.throws(() => parseAdminProductClientsResponse(invalid));

  const noBuyers = {
    ...productRegistry,
    items: [],
    total: 0,
    totalPages: 0,
    statistics: { total: 0, active: 0, blocked: 0 },
    earliestFirstOrderDate: null,
    availableFirstOrderDates: [],
  };

  assert.deepEqual(parseAdminProductClientsResponse(noBuyers), noBuyers);

  assert.throws(() =>
    parseAdminProductClientsResponse({
      ...noBuyers,
      earliestFirstOrderDate: '2026-12-02',
    })
  );

  // A table-only status/date filter may yield no rows without changing the scope totals.
  const filtered = {
    ...productRegistry,
    items: [],
    total: 0,
    totalPages: 0,
    availableFirstOrderDates: [],
  };

  assert.deepEqual(parseAdminProductClientsResponse(filtered), filtered);

  const option = {
    id: row.id,
    name: row.name,
    photoUrl: null,
    isDefault: false,
    pharmacyName: null,
  };

  assert.deepEqual(
    parseAdminClientOptionsResponse({
      ...registry,
      items: [{ ...option, email: row.email }],
    }).items,
    [option]
  );

  for (const invalid of [
    { ...registry, statistics: { total: 1, active: 1, blocked: 1 } },
    { ...registry, availableClientAddedDates: ['2026-02-30'] },
    { ...registry, items: [{ ...row, status: 'new' }] },
    { ...registry, items: [{ ...row, isDefault: true }] },
    { ...registry, items: [{ ...row, successfulOrdersCount: -1 }] },
    { ...registry, items: [{ ...row, firstOrderAt: 'invalid' }] },
  ])
    assert.throws(() => parseAdminClientRegistryResponse(invalid));

  const access = {
    canView: true,
    canEdit: true,
    canChangeStatus: false,
    canViewActivity: false,
    canViewOwners: false,
    canViewPharmacies: false,
    canViewProducts: false,
  };

  const walkIn = {
    ...row,
    isDefault: true,
    email: '',
    phone: '',
    address: '',
    pharmacyId: 'b'.repeat(24),
    pharmacyName: 'Pharmacy',
    statusReason: null,
    revision: row.createdAt,
  };

  assert.deepEqual(parseAdminClientDetailResponse({ client: walkIn, access }), {
    client: walkIn,
    access,
  });

  assert.throws(() =>
    parseAdminClientDetailResponse({
      client: walkIn,
      access: { ...access, canChangeStatus: true },
    })
  );

  assert.throws(() =>
    parseAdminClientDetailResponse({
      client: { ...walkIn, statusReason: 'not allowed' },
      access,
    })
  );
  const ordinary = { ...row, revision: row.createdAt, statusReason: null };

  assert.throws(() =>
    parseAdminClientDetailResponse({ client: ordinary, access })
  );

  assert.equal(
    parseAdminClientDetailResponse({
      client: ordinary,
      access: { ...access, canChangeStatus: true },
    }).access.canChangeStatus,
    true
  );
});

//===================================================================

test('shared client order statistics require all four valid buckets', () => {
  const value = {
    new: { count: 0, amount: 0 },
    in_progress: { count: 1, amount: 2.5 },
    successful: { count: 2, amount: 30 },
    rejected: { count: 0, amount: 0 },
  };

  assert.deepEqual(parseClientOrderStatistics(value), value);

  for (const invalid of [
    null,
    { ...value, new: undefined },
    { ...value, rejected: { count: -1, amount: 0 } },
    { ...value, successful: { count: 1.5, amount: 0 } },
    { ...value, in_progress: { count: 1, amount: Infinity } },
  ])
    assert.throws(() => parseClientOrderStatistics(invalid));
});

//===================================================================

test('Admin client purchased products validate historical snapshots, status and filter metadata', () => {
  const id = 'a'.repeat(24);

  const item = {
    id,
    productId: id,
    firstOrderDate: '2026-01-02T12:00:00.000Z',
    photoUrl: null,
    article: 'A1',
    name: 'Historical product',
    category: { name: 'Vitamins', slug: 'vitamins' },
    quantity: 2,
    totalAmount: 125.5,
    ordersCount: 1,
    currentProductExists: false,
    currentStatus: null,
  };

  const response = {
    items: [item],
    page: 1,
    perPage: 20,
    total: 1,
    totalPages: 1,
    categories: [item.category],
    earliestCreatedAt: '2026-01-02',
    availableFirstOrderDates: ['2026-01-02'],
  };

  assert.deepEqual(parseAdminClientProductsResponse(response), response);

  const withDraft = parseAdminClientProductsResponse({
    ...response,

    items: [
      {
        ...item,
        currentProductExists: true,
        currentStatus: 'active',
        hasUnpublishedChanges: true,
      },
    ],
  });

  assert.equal(withDraft.items[0]?.hasUnpublishedChanges, true);

  const statuses: ProductStatus[] = ['new', 'active', 'blocked'];

  for (const status of statuses) {
    const parsed = parseAdminClientProductsResponse({
      ...response,
      items: [{ ...item, currentProductExists: true, currentStatus: status }],
    });

    const parsedStatus: ProductStatus | null = parsed.items[0].currentStatus;

    assert.equal(parsedStatus, status);
  }

  for (const invalid of [
    { ...item, currentProductExists: true },
    { ...item, quantity: -1 },
    { ...item, productId: 'bad' },
    { ...item, currentStatus: 'unknown' },
    { ...item, hasUnpublishedChanges: true },
    { ...item, hasUnpublishedChanges: 'true' },
  ]) {
    assert.throws(() =>
      parseAdminClientProductsResponse({ ...response, items: [invalid] })
    );
  }

  assert.throws(() =>
    parseAdminClientProductsResponse({
      ...response,
      availableFirstOrderDates: ['2026-02-30'],
    })
  );
});

//===================================================================

test('Admin client comments validate the target and author, and reject pharmacy notes', () => {
  const clientId = '64b64b64b64b64b64b64b64b';

  const comment = {
    id: clientId,
    clientId,
    text: 'Private Admin note',
    createdAt: '2026-12-16T10:00:00.000Z',
    author: { userId: clientId, displayName: 'Admin' },
  };

  assert.deepEqual(
    parseAdminClientCommentsResponse({ comments: [comment] }, clientId),
    { comments: [comment] }
  );

  assert.deepEqual(parseAdminClientCommentResponse({ comment }, clientId), {
    comment,
  });

  assert.deepEqual(
    parseAdminClientCommentResponse({ comment }, clientId.toUpperCase()),
    { comment }
  );

  assert.deepEqual(
    parseAdminClientCommentsResponse({ comments: [] }, clientId),
    { comments: [] }
  );

  for (const invalid of [
    { ...comment, clientId: '74b64b64b64b64b64b64b64b' },
    { ...comment, clientId: undefined, pharmacyId: clientId },
    { ...comment, text: ' ' },
    { ...comment, text: 'x'.repeat(1001) },
    { ...comment, createdAt: 'invalid' },
    { ...comment, author: { userId: 'invalid', displayName: 'Admin' } },
  ])
    assert.throws(() =>
      parseAdminClientCommentResponse({ comment: invalid }, clientId)
    );
});
