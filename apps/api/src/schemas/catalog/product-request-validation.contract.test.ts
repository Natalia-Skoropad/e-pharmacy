import assert from 'node:assert/strict';
import test from 'node:test';

import { PHARMACY_DOCUMENT_RULES } from '../../constants/pharmacies/pharmacy-document-validation';
import { PRODUCT_REQUEST_ATTACHMENT_RULES } from '../../constants/catalog/product-request-validation';

import {
  adminProductRequestsQuerySchema,
  adminProductRequestStatisticsQuerySchema,
  productRequestsQuerySchema,
  productRequestFormSchema,
  productRequestModerationSchema,
  productRequestCancellationSchema,
} from './product-request.schema';

import {
  adminProductActivationSchema,
  adminProductDraftSchema,
} from './admin-product.schema';

import {
  adminProductCreateSchema,
  adminProductUpdateSchema,
  adminProductDeleteQuerySchema,
  adminProductStatusSchema,
} from './admin-product-mutation.schema';

import {
  adminProductListQuerySchema,
  adminProductSalesQuerySchema,
  adminProductPharmaciesQuerySchema,
  adminProductOptionsQuerySchema,
  adminProductParamsSchema,
} from './admin-product-read.schema';

//===============================================================

const validDraft = {
  status: 'new' as const,
  name: 'Paracetamol',
  article: 'MED-001',
  categoryMode: 'catalog' as const,
  categoryId: '507f1f77bcf86cd799439011',
};

//===============================================================

const validProductImage = {
  name: 'product.webp',
  type: 'image/webp' as const,
  size: 1,
  dataUrl: 'data:image/webp;base64,AA==',
};

//===============================================================

const validSubmission = {
  ...validDraft,
  status: 'new' as const,
  productImage: validProductImage,
  brand: 'HealthCare',
  series: 'Everyday',
  manufacturer: 'Pharmaco',
  releaseForm: 'Tablets',
  activeIngredients: 'Paracetamol',
  activeIngredientCount: 'Paracetamol: 500 mg per tablet',
  fullDescription: 'Complete product description in English. '.repeat(3),
};

//===============================================================

test('New status saves name-only requests without forcing moderation fields', () => {
  const parsed = productRequestFormSchema.safeParse({
    status: 'new',
    name: 'Name only request',
    article: '',
    categoryMode: 'catalog',
  });

  assert.equal(parsed.success, true);

  assert.equal(
    productRequestFormSchema.safeParse({
      status: 'draft',
      name: 'Legacy',
      article: '',
      categoryMode: 'catalog',
    }).success,
    false
  );
});

//===============================================================

test('product request schema rejects article whitespace and category names over 100 characters', () => {
  for (const article of ['AA 11', ' AA-11', 'AA-11 ']) {
    assert.equal(
      productRequestFormSchema.safeParse({ ...validDraft, article }).success,
      false
    );
  }

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      categoryMode: 'custom',
      categoryId: undefined,
      customCategory: 'A'.repeat(101),
    }).success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      categoryMode: 'custom',
      categoryId: undefined,
      customCategory: 'A'.repeat(100),
    }).success,
    true
  );
});

//===============================================================

test('product request schema accepts English draft and submission values', () => {
  assert.equal(productRequestFormSchema.safeParse(validDraft).success, true);

  assert.equal(
    productRequestFormSchema.safeParse(validSubmission).success,
    true
  );
});

//===============================================================

test('product request schema rejects non-English text', () => {
  assert.equal(
    productRequestFormSchema.safeParse({ ...validDraft, name: 'Парацетамол' })
      .success,
    false
  );
});

//===============================================================

test('product request schema enforces field length boundaries', () => {
  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      name: 'A'.repeat(160),
      article: 'A'.repeat(40),
    }).success,

    true
  );

  assert.equal(
    productRequestFormSchema.safeParse({ ...validDraft, name: 'A'.repeat(161) })
      .success,

    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      article: 'A'.repeat(41),
    }).success,

    false
  );
});

//===============================================================

test('product request schema normalizes blank optional text to undefined', () => {
  const parsed = productRequestFormSchema.parse({
    ...validDraft,
    manufacturer: '   ',
    pharmacyComment: '',
  });

  assert.equal(parsed.manufacturer, undefined);
  assert.equal(parsed.pharmacyComment, undefined);
});

//===============================================================

test('New requests may have a partial category, but category combinations remain consistent', () => {
  const partial = {
    ...validDraft,
    categoryMode: 'custom' as const,
    categoryId: undefined,
    customCategory: '',
  };

  assert.equal(productRequestFormSchema.safeParse(partial).success, true);

  assert.equal(
    productRequestFormSchema.safeParse({
      ...partial,
      categoryId: validDraft.categoryId,
    }).success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...partial,
      customCategory: 'Other medicine',
    }).success,
    true
  );
});

//===============================================================

test('owner submission is a separate action, not a status in the Save form', () => {
  assert.equal(productRequestFormSchema.safeParse(validDraft).success, true);

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      status: 'on_moderation',
    }).success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse(validSubmission).success,
    true
  );
});

//===============================================================

test('New Save form allows optional characteristics; submit service validates required fields', () => {
  for (const field of [
    'brand',
    'series',
    'manufacturer',
    'releaseForm',
    'activeIngredients',
    'activeIngredientCount',
  ] as const) {
    assert.equal(
      productRequestFormSchema.safeParse({
        ...validSubmission,
        [field]: undefined,
      }).success,

      true,
      field
    );
  }

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      activeIngredientCount: 'Vitamin C: 500 mg, calcium: 55 mg',
    }).success,
    true
  );
});

//===============================================================

test('About product follows the 100-character boundary', () => {
  assert.equal(
    productRequestFormSchema.safeParse({ ...validDraft, fullDescription: '' })
      .success,
    true
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      fullDescription: 'A'.repeat(99),
    }).success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      fullDescription: 'A'.repeat(100),
    }).success,
    true
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      fullDescription: 'A'.repeat(99),
    }).success,
    false
  );
});

//===============================================================

test('product request schema accepts rich text markdown links and lists', () => {
  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      fullDescription:
        '# Heading\n\n**Bold** text with [link](https://example.com/path?q=test&source=pharmacy).\n\n1. First item\n2. Second item',
    }).success,

    true
  );
});

//===============================================================

test('product request schema enforces image MIME, extension and size', () => {
  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      productImage: { ...validProductImage, size: 0 },
    }).success,

    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,

      productImage: {
        ...validProductImage,
        name: 'product.gif',
        type: 'image/png',
      },
    }).success,

    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      productImage: { ...validProductImage, size: 2 * 1024 * 1024 + 1 },
    }).success,

    false
  );
});

//===============================================================

test('request document limits match pharmacy verification document rules', () => {
  assert.equal(
    PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles,
    PHARMACY_DOCUMENT_RULES.maxFiles
  );

  assert.equal(
    PRODUCT_REQUEST_ATTACHMENT_RULES.maxSizeBytes,
    PHARMACY_DOCUMENT_RULES.maxSizeBytes
  );

  assert.equal(
    PRODUCT_REQUEST_ATTACHMENT_RULES.maxTotalSizeBytes,
    PHARMACY_DOCUMENT_RULES.maxTotalSizeBytes
  );

  assert.deepEqual(
    PRODUCT_REQUEST_ATTACHMENT_RULES.mimeTypes,
    PHARMACY_DOCUMENT_RULES.mimeTypes
  );

  assert.equal(
    PRODUCT_REQUEST_ATTACHMENT_RULES.fileNamePattern.source,
    PHARMACY_DOCUMENT_RULES.fileNamePattern.source
  );
});

//===============================================================

test('product request schema stores attachment data and checks MIME consistency', () => {
  const validFile = {
    name: 'instruction.pdf',
    type: 'application/pdf' as const,
    size: 1,
    dataUrl: 'data:application/pdf;base64,AA==',
  };

  const parsed = productRequestFormSchema.parse({
    ...validSubmission,
    additionalFiles: [validFile],
  });

  assert.equal(parsed.additionalFiles?.[0]?.dataUrl, validFile.dataUrl);

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      additionalFiles: [{ ...validFile, size: 0 }],
    }).success,

    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      additionalFiles: [{ ...validFile, dataUrl: undefined }],
    }).success,

    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,

      additionalFiles: [
        { ...validFile, dataUrl: 'data:image/png;base64,AA==' },
      ],
    }).success,

    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      additionalFiles: [{ ...validFile, size: 2 }],
    }).success,

    false
  );
});

//===============================================================

test('product request moderation schema enforces the admin transition payload', () => {
  assert.equal(
    productRequestModerationSchema.safeParse({ status: 'on_moderation' })
      .success,
    false
  );

  assert.equal(
    productRequestModerationSchema.safeParse({
      status: 'on_moderation',
      reviewState: 'changes_requested',
      reason: 'Please supply a better image.',
    }).success,
    true
  );

  assert.equal(
    productRequestModerationSchema.safeParse({ status: 'rejected' }).success,
    false
  );

  assert.equal(
    productRequestModerationSchema.safeParse({
      status: 'rejected',
      reason: 'The submitted information needs correction.',
    }).success,

    true
  );

  assert.equal(
    productRequestModerationSchema.safeParse({
      status: 'approved',
      productId: '507f1f77bcf86cd799439011',
    }).success,

    true
  );

  assert.equal(
    productRequestModerationSchema.safeParse({
      status: 'on_moderation',
      productId: '507f1f77bcf86cd799439011',
    }).success,

    false
  );

  assert.equal(
    productRequestModerationSchema.safeParse({ status: 'new' }).success,
    false
  );
});

//===============================================================

test('product request accepts stored attachment references without Base64 but rejects ambiguous mixed payloads', () => {
  const file = {
    documentId: '507f1f77bcf86cd799439011',
    name: 'instruction.pdf',
    type: 'application/pdf',
    size: 100,
  };

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      additionalFiles: [file],
    }).success,
    true
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      additionalFiles: [
        { ...file, dataUrl: 'data:application/pdf;base64,AA==' },
      ],
    }).success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      additionalFiles: [{ name: file.name, type: file.type, size: file.size }],
    }).success,
    false
  );
});

//===============================================================

// Admin filtering must not expand the owner-facing request query contract.
test('admin registry supports combined owner, request, date, category and status filters', () => {
  const query = {
    ownerId: '507f1f77bcf86cd799439011',
    requestId: '507f1f77bcf86cd799439012',
    dateFrom: '2026-11-01',
    dateTo: '2026-11-25',
    category: 'medicine',
    status: 'on_moderation',
    page: '2',
    perPage: '50',
  };

  const result = adminProductRequestsQuerySchema.parse(query);

  assert.equal(result.ownerId, query.ownerId);
  assert.equal(result.requestId, query.requestId);
  assert.equal(result.page, 2);
  assert.equal(result.perPage, 50);
  assert.equal(productRequestsQuerySchema.safeParse(query).success, false);

  assert.equal(
    adminProductRequestsQuerySchema.safeParse({ ...query, ownerId: 'invalid' })
      .success,
    false
  );

  assert.equal(
    adminProductRequestsQuerySchema.safeParse({
      ...query,
      dateTo: '2026-10-31',
    }).success,
    false
  );

  assert.equal(
    adminProductRequestsQuerySchema.safeParse({
      ...query,
      categoryMode: 'custom',
    }).success,
    false
  );
});

//===============================================================

test('owner cancellation requires a non-empty reason of at most 1000 characters', () => {
  assert.deepEqual(
    productRequestCancellationSchema.parse({ reason: '  No longer needed  ' }),
    { reason: 'No longer needed' }
  );

  assert.equal(productRequestCancellationSchema.safeParse({}).success, false);

  assert.equal(
    productRequestCancellationSchema.safeParse({ reason: '   ' }).success,
    false
  );

  assert.equal(
    productRequestCancellationSchema.safeParse({ reason: 'x'.repeat(1000) })
      .success,
    true
  );

  assert.equal(
    productRequestCancellationSchema.safeParse({ reason: 'x'.repeat(1001) })
      .success,
    false
  );

  assert.equal(
    productRequestCancellationSchema.safeParse({
      reason: 'valid',
      status: 'approved',
    }).success,
    false
  );
});

//===============================================================

test('admin request statistics accepts only an optional valid owner scope', () => {
  const ownerId = '507f1f77bcf86cd799439011';

  assert.deepEqual(adminProductRequestStatisticsQuerySchema.parse({}), {});

  assert.deepEqual(
    adminProductRequestStatisticsQuerySchema.parse({ ownerId }),
    { ownerId }
  );

  assert.equal(
    adminProductRequestStatisticsQuerySchema.safeParse({ ownerId: 'invalid' })
      .success,
    false
  );

  assert.equal(
    adminProductRequestStatisticsQuerySchema.safeParse({ status: 'new' })
      .success,
    false
  );
});

//===============================================================

test('Admin Product draft reuses request field rules without accepting server-owned values', () => {
  const draft = adminProductDraftSchema.parse({
    name: 'Valid product',
    article: 'med-01',
  });

  assert.equal(draft.article, 'MED-01');
  assert.equal(draft.categoryId, undefined);

  for (const article of [undefined, '', ' ', null]) {
    assert.equal(
      adminProductDraftSchema.safeParse({ name: 'Valid product', article })
        .success,
      false
    );
  }

  assert.equal(
    adminProductDraftSchema.parse({
      name: 'Valid product',
      article: 'med-01',
    }).article,
    'MED-01'
  );

  for (const extra of [
    { status: 'active' },
    { rating: 5 },
    { createdBy: validDraft.categoryId },
    { name: 'Товар' },
    { article: 'MED 01' },
    { article: ' MED-01' },
    { categoryId: 'invalid' },
    { description: 'Short' },
    { description: 'A'.repeat(5001) },
    { noteForAdmin: 'A'.repeat(1501) },
    { categoryId: validDraft.categoryId, customCategory: 'Other' },
    {
      productImage: {
        ...validProductImage,
        dataUrl: '/api/media/507f1f77bcf86cd799439011/large',
      },
    },
  ]) {
    assert.equal(
      adminProductDraftSchema.safeParse({
        name: 'Valid product',
        article: 'MED-01',
        ...extra,
      }).success,
      false,
      JSON.stringify(extra).slice(0, 120)
    );
  }

  assert.equal(
    adminProductDraftSchema.safeParse({
      name: 'Valid product',
      article: 'MED-01',
      description: 'A'.repeat(5000),
    }).success,
    true
  );
});

//===============================================================

test('Admin Product activation requires saved files, a catalog category and all moderation fields', () => {
  const complete = {
    name: 'Valid product',
    article: 'MED-01',
    categoryId: validDraft.categoryId,
    brand: 'Brand',
    series: 'Series',
    manufacturer: 'Manufacturer',
    description: 'A'.repeat(100),

    productImage: {
      name: 'product.webp',
      type: 'image/webp',
      size: 1,
      mediaId: validDraft.categoryId,
    },

    additionalFiles: [
      {
        name: 'instructions.pdf',
        type: 'application/pdf',
        size: 1,
        documentId: validDraft.categoryId,
      },
    ],
  };

  assert.equal(adminProductActivationSchema.safeParse(complete).success, true);

  for (const size of [3 * 1024 * 1024, 10 * 1024 * 1024]) {
    assert.equal(
      adminProductActivationSchema.safeParse({
        ...complete,
        productImage: { ...complete.productImage, size },
      }).success,
      true
    );
  }

  assert.equal(
    adminProductActivationSchema.safeParse({
      ...complete,
      productImage: { ...complete.productImage, size: 10 * 1024 * 1024 + 1 },
    }).success,
    false
  );

  assert.equal(
    adminProductDraftSchema.safeParse({
      name: complete.name,
      article: complete.article,
      productImage: { ...validProductImage, size: 2 * 1024 * 1024 + 1 },
    }).success,
    false
  );

  for (const field of [
    'article',
    'categoryId',
    'brand',
    'series',
    'manufacturer',
    'description',
    'productImage',
    'additionalFiles',
  ]) {
    assert.equal(
      adminProductActivationSchema.safeParse({
        ...complete,
        [field]: undefined,
      }).success,
      false,
      field
    );
  }

  assert.equal(
    adminProductActivationSchema.safeParse({
      ...complete,
      customCategory: 'Other',
    }).success,
    false
  );

  assert.equal(
    adminProductActivationSchema.safeParse({ ...complete, additionalFiles: [] })
      .success,
    false
  );

  assert.equal(
    adminProductActivationSchema.safeParse({
      ...complete,
      productImage: validProductImage,
    }).success,
    false
  );

  assert.equal(
    adminProductActivationSchema.safeParse({
      ...complete,

      additionalFiles: [
        {
          name: 'instructions.pdf',
          type: 'application/pdf',
          size: 1,
          dataUrl: 'data:application/pdf;base64,AA==',
        },
      ],
    }).success,
    false
  );
});

//===============================================================

test('Admin Product read queries have bounded pagination, real dates and strict filters', () => {
  assert.equal(adminProductListQuerySchema.parse({}).perPage, 20);
  assert.equal(adminProductOptionsQuerySchema.parse({}).perPage, 50);

  assert.equal(
    adminProductListQuerySchema.parse({
      ownerId: 'a'.repeat(24),
      categorySlug: 'medical_devices',
      rating: '0-0.9',
    }).rating,
    '0-0.9'
  );

  assert.equal(
    adminProductListQuerySchema.parse({
      limit: '20',
      status: 'new',
      withoutStock: 'true',
    }).perPage,
    20
  );

  for (const query of [
    { status: 'inactive' },
    { perPage: '101' },
    { page: '0' },
    { pharmacyId: 'bad' },
    { ownerId: 'bad' },
    { categorySlug: 'bad slug' },
    { rating: '5-6' },
    { search: { $ne: '' } },
    { createdFrom: '2026-02-30' },
    { updatedFrom: '2026-12-03', updatedTo: '2026-12-02' },
    { eligibleForDeactivation: '1' },
  ]) {
    assert.equal(adminProductListQuerySchema.safeParse(query).success, false);
  }

  assert.equal(
    adminProductParamsSchema.safeParse({ productId: 'bad' }).success,
    false
  );
});

//===============================================================

test('standalone Product writes validate revision and reject client-owned status and request provenance', () => {
  const form = { name: 'Valid product', article: 'MED-01' };
  const revision = '2026-12-03T00:00:00.000Z';

  assert.equal(adminProductCreateSchema.safeParse({ form }).success, true);

  for (const article of [undefined, '', ' ', 'MED 01']) {
    const invalidForm = { ...form, article };

    assert.equal(
      adminProductCreateSchema.safeParse({ form: invalidForm }).success,
      false
    );

    assert.equal(
      adminProductUpdateSchema.safeParse({
        form: invalidForm,
        expectedRevision: revision,
      }).success,
      false
    );
  }

  for (const requestOnlyFields of [
    { customCategory: 'Proposed category' },
    { noteForAdmin: 'Request-only note' },
  ]) {
    assert.equal(
      adminProductCreateSchema.safeParse({
        form: { ...form, ...requestOnlyFields },
      }).success,
      false
    );
  }

  assert.equal(
    adminProductCreateSchema.safeParse({ form: { ...form, status: 'active' } })
      .success,
    false
  );

  assert.equal(
    adminProductCreateSchema.safeParse({
      form: { ...form, sourceRequestId: 'a'.repeat(24) },
    }).success,
    false
  );

  assert.equal(
    adminProductCreateSchema.safeParse({
      form: { ...form, sourceRequestId: 'a'.repeat(24) },
      expectedSourceRevision: revision,
      copySourcePhoto: false,
      sourceDocumentIndexes: [0, 1],
    }).success,
    true
  );

  assert.equal(
    adminProductCreateSchema.safeParse({
      form,
      expectedSourceRevision: revision,
    }).success,
    false
  );

  assert.equal(
    adminProductCreateSchema.safeParse({ form, sourceDocumentIndexes: [] })
      .success,
    false
  );

  assert.equal(
    adminProductCreateSchema.safeParse({
      form: { ...form, sourceRequestId: 'a'.repeat(24) },
      expectedSourceRevision: revision,
      sourceDocumentIndexes: [0, 0],
    }).success,
    false
  );

  assert.equal(adminProductUpdateSchema.safeParse({ form }).success, false);

  assert.equal(
    adminProductUpdateSchema.safeParse({ form, expectedRevision: revision })
      .success,
    true
  );

  assert.equal(
    adminProductDeleteQuerySchema.safeParse({ expectedRevision: 'invalid' })
      .success,
    false
  );
});

//===============================================================

// Published legacy text is compared against the saved row in the service,
// while unknown fields and client-controlled provenance remain rejected.
test('Product update admits unchanged legacy text for service validation only', () => {
  const expectedRevision = '2026-12-03T00:00:00.000Z';

  const form = {
    name: 'Старий товар',
    article: 'MED-01',
    description: 'Короткий опис',
  };

  assert.equal(
    adminProductUpdateSchema.safeParse({ form, expectedRevision }).success,
    true
  );

  assert.equal(adminProductCreateSchema.safeParse({ form }).success, false);

  assert.equal(
    adminProductUpdateSchema.safeParse({
      form,
      expectedRevision,
      discardPublicationField: 'name',
    }).success,
    true
  );

  assert.equal(
    adminProductUpdateSchema.safeParse({
      form,
      expectedRevision,
      discardPublicationField: 'status',
    }).success,
    false
  );

  assert.equal(
    adminProductUpdateSchema.safeParse({
      form,
      expectedRevision,
      discardPublicationField: 'productImage',
      removePhoto: true,
    }).success,
    false
  );

  assert.equal(
    adminProductUpdateSchema.safeParse({
      form: { ...form, additionalFiles: [] },
      expectedRevision,
      discardPublicationField: 'name',
    }).success,
    false
  );

  assert.equal(
    adminProductUpdateSchema.safeParse({
      form: { ...form, status: 'active' },
      expectedRevision,
    }).success,
    false
  );

  assert.equal(
    adminProductUpdateSchema.safeParse({
      form: { ...form, sourceRequestId: 'a'.repeat(24) },
      expectedRevision,
    }).success,
    false
  );
});

//===============================================================

test('Product lifecycle accepts only explicit actions and saved revision; deactivation needs a reason', () => {
  const expectedRevision = '2026-12-01T12:00:00.000Z';

  assert.ok(
    adminProductStatusSchema.safeParse({ action: 'activate', expectedRevision })
      .success
  );

  assert.ok(
    adminProductStatusSchema.safeParse({
      action: 'reactivate',
      expectedRevision,
    }).success
  );

  assert.ok(
    adminProductStatusSchema.safeParse({
      action: 'deactivate',
      expectedRevision,
      reason: 'Sold out',
    }).success
  );

  for (const payload of [
    { action: 'deactivate', expectedRevision },
    { action: 'deactivate', expectedRevision, reason: ' ' },
    { action: 'activate', expectedRevision: 'invalid' },
    { action: 'block', expectedRevision, reason: 'Bypass' },
    { action: 'activate', expectedRevision, status: 'active' },
    { action: 'activate', expectedRevision, sourceRequestId: 'a'.repeat(24) },
  ])
    assert.equal(adminProductStatusSchema.safeParse(payload).success, false);
});

//===============================================================

test('API accepts Markdown tables in product and request descriptions without allowing them in notes', () => {
  const fullDescription =
    'Detailed composition for the test product.\n\n| Ingredient | Amount |\n| --- | --- |\n| A \\| B | 80 mg |\n| Vitamin D3 | 10 mcg |';

  const request = productRequestFormSchema.parse({
    ...validSubmission,
    fullDescription,
  });

  assert.equal(request.fullDescription, fullDescription);

  const product = adminProductDraftSchema.parse({
    name: 'Test product',
    article: 'MED-01',
    description: fullDescription,
  });

  assert.equal(product.description, fullDescription);

  assert.equal(
    adminProductCreateSchema.safeParse({ form: product }).success,
    true
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validSubmission,
      fullDescription,
      pharmacyComment: 'A | B',
    }).success,
    false
  );

  assert.equal(
    adminProductDraftSchema.safeParse({
      name: 'Test product',
      article: 'MED-01',
      description: fullDescription + ' Київ',
    }).success,
    false
  );
});

//===============================================================

test('Admin product sales requires a bounded real date range and an owner for pharmacy scope', () => {
  const valid = {
    dateFrom: '2024-01-01',
    dateTo: '2024-12-31',
    groupBy: 'month',
  };

  assert.equal(adminProductSalesQuerySchema.safeParse(valid).success, true);

  for (const query of [
    {},
    { ...valid, dateTo: '2025-01-01' },
    { ...valid, dateFrom: '2024-02-30' },
    { ...valid, dateTo: '2023-12-31' },
    { ...valid, productId: validDraft.categoryId },
    { ...valid, pharmacyId: validDraft.categoryId },
    { ...valid, scope: 'owner' },
  ])
    assert.equal(adminProductSalesQuerySchema.safeParse(query).success, false);

  assert.equal(
    adminProductSalesQuerySchema.safeParse({
      ...valid,
      ownerId: validDraft.categoryId,
      pharmacyId: validDraft.categoryId,
    }).success,
    true
  );
});

//===============================================================

test('Product Pharmacies requires owner before pharmacy and bounded pagination', () => {
  const id = '507f1f77bcf86cd799439011';

  assert.equal(adminProductPharmaciesQuerySchema.safeParse({}).success, true);

  assert.equal(
    adminProductPharmaciesQuerySchema.safeParse({
      ownerId: id,
      pharmacyId: id,
      page: '2',
      perPage: '50',
    }).success,
    true
  );

  for (const query of [
    { pharmacyId: id },
    { ownerId: 'bad' },
    { page: 0 },
    { perPage: 101 },
    { productId: id },
    { status: 'bad' },
    { stock: 'bad' },
    { settlement: 'Odesa' },
    { dateFrom: '2026-02-30' },
    { dateFrom: '2026-02-01', dateTo: '2026-01-01' },
  ])
    assert.equal(
      adminProductPharmaciesQuerySchema.safeParse(query).success,
      false
    );
});

//===============================================================

test('API accepts numero in product names and descriptions but preserves restrictions elsewhere', () => {
  const name = 'Loratadine Max 10 mg №60';

  const fullDescription =
    `${name}. ${'Complete English product description. '.repeat(3)}`.trim();

  const parsed = productRequestFormSchema.parse({
    ...validSubmission,
    name,
    fullDescription,
  });

  assert.equal(parsed.name, name);
  assert.equal(parsed.fullDescription, fullDescription);

  const product = adminProductDraftSchema.parse({
    name,
    article: 'MED-01',
    description: fullDescription,
  });

  assert.equal(
    adminProductCreateSchema.safeParse({ form: product }).success,
    true
  );

  assert.equal(product.name, name);
  assert.equal(product.description, fullDescription);

  assert.equal(
    adminProductActivationSchema.safeParse({
      ...product,

      categoryId: validDraft.categoryId,
      brand: 'Brand',
      series: 'Series',
      manufacturer: 'Manufacturer',

      productImage: {
        name: 'product.webp',
        type: 'image/webp',
        size: 1,
        mediaId: validDraft.categoryId,
      },

      additionalFiles: [
        {
          name: 'instructions.pdf',
          type: 'application/pdf',
          size: 1,
          documentId: validDraft.categoryId,
        },
      ],
    }).success,
    true
  );

  assert.equal(
    productRequestFormSchema.safeParse({ ...validDraft, name: 'Товар №60' })
      .success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({ ...validDraft, brand: 'Brand №1' })
      .success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({ ...validDraft, article: 'MED-№1' })
      .success,
    false
  );

  assert.equal(
    productRequestFormSchema.safeParse({
      ...validDraft,
      pharmacyComment: 'Note №1',
    }).success,
    false
  );
});
