import assert from 'node:assert/strict';
import test from 'node:test';

import { PHARMACY_DOCUMENT_RULES } from '../files/pharmacy-document-validation';

import {
  ADMIN_PRODUCT_INITIAL_VALUES,
  isAdminProductActivationValid,
  isAdminProductDraftValid,
  normalizeAdminProductDraft,
  validateAdminProductForm,
} from '../products/admin-product-validation';

import {
  PRODUCT_REQUEST_ATTACHMENT_RULES,
  PRODUCT_REQUEST_IMAGE_RULES,
  PRODUCT_REQUEST_INITIAL_VALUES,
  PRODUCT_REQUEST_LIMITS,
  PRODUCT_REQUEST_VALIDATION_MESSAGES,
  isProductRequestDraftValid,
  isProductRequestSubmissionValid,
  normalizeProductRequestForm,
  normalizeProductRequestLatinInput,
  normalizeProductRequestNameInput,
  normalizeProductRequestArticleInput,
  toProductRequestFileMetadata,
  validateProductRequestAdditionalFiles,
  validateProductRequestForm,
  validateProductRequestImageFile,
  type ProductRequestFormValues,
} from './index';

//=============================================================================

type ProductRequestTextField = Exclude<
  keyof ProductRequestFormValues,
  'categoryMode' | 'categoryId'
>;

//=============================================================================

const FIELD_LIMIT_CASES: ReadonlyArray<
  readonly [ProductRequestTextField, number]
> = [
  ['name', PRODUCT_REQUEST_LIMITS.nameMax],
  ['article', PRODUCT_REQUEST_LIMITS.articleMax],
  ['customCategory', PRODUCT_REQUEST_LIMITS.customCategoryMax],
  ['brand', PRODUCT_REQUEST_LIMITS.brandMax],
  ['series', PRODUCT_REQUEST_LIMITS.seriesMax],
  ['releaseForm', PRODUCT_REQUEST_LIMITS.releaseFormMax],
  ['activeIngredients', PRODUCT_REQUEST_LIMITS.activeIngredientsMax],
  ['activeIngredientCount', PRODUCT_REQUEST_LIMITS.activeIngredientCountMax],
  ['manufacturer', PRODUCT_REQUEST_LIMITS.manufacturerMax],
  ['fullDescription', PRODUCT_REQUEST_LIMITS.fullDescriptionMax],
  ['pharmacyComment', PRODUCT_REQUEST_LIMITS.pharmacyCommentMax],
];

//=============================================================================

const validImage = {
  name: 'product.webp',
  type: 'image/webp',
  size: 1,
  dataUrl: 'data:image/webp;base64,AA==',
} as const;

//=============================================================================

const validModerationContext = {
  productImage: validImage,

  additionalFiles: [
    {
      name: 'instructions.pdf',
      type: 'application/pdf',
      size: 1,
      dataUrl: 'data:application/pdf;base64,AA==',
    },
  ],
} as const;

//=============================================================================

function createDraftValues(
  overrides: Partial<ProductRequestFormValues> = {}
): ProductRequestFormValues {
  return {
    ...PRODUCT_REQUEST_INITIAL_VALUES,
    name: 'Paracetamol',
    article: 'med-001',
    categoryMode: 'catalog',
    categoryId: '507f1f77bcf86cd799439011',
    ...overrides,
  };
}

//=============================================================================

function createSubmissionValues(
  overrides: Partial<ProductRequestFormValues> = {}
): ProductRequestFormValues {
  return createDraftValues({
    brand: 'HealthCare',
    series: 'Everyday',
    manufacturer: 'Pharmaco',
    releaseForm: 'Tablets',
    activeIngredients: 'Paracetamol',
    activeIngredientCount: 'Paracetamol: 500 mg per tablet',
    fullDescription: 'Complete product description in English. '.repeat(3),
    ...overrides,
  });
}

//=============================================================================

function withTextField(
  values: ProductRequestFormValues,
  field: ProductRequestTextField,
  value: string
): ProductRequestFormValues {
  return { ...values, [field]: value };
}

//=============================================================================

test('draft validation requires only a valid name, while moderation requires article and category', () => {
  assert.equal(
    isProductRequestDraftValid(PRODUCT_REQUEST_INITIAL_VALUES),
    false
  );

  assert.equal(isProductRequestDraftValid(createDraftValues()), true);

  assert.equal(
    isProductRequestDraftValid({
      ...PRODUCT_REQUEST_INITIAL_VALUES,
      name: 'Valid draft name',
    }),
    true
  );

  assert.equal(
    isProductRequestSubmissionValid({
      ...PRODUCT_REQUEST_INITIAL_VALUES,
      name: 'Valid draft name',
    }),
    false
  );
});

//=============================================================================

test('validation enforces every field boundary without relying on JSX', () => {
  const baseValues = createDraftValues();

  for (const [field, maxLength] of FIELD_LIMIT_CASES) {
    const boundaryErrors = validateProductRequestForm(
      withTextField(baseValues, field, 'A'.repeat(maxLength)),
      'draft'
    );

    const overflowErrors = validateProductRequestForm(
      withTextField(baseValues, field, 'A'.repeat(maxLength + 1)),
      'draft'
    );

    assert.equal(boundaryErrors[field], undefined, `${field} boundary`);
    assert.ok(overflowErrors[field], `${field} overflow`);
  }
});

//=============================================================================

test('validation rejects non-English product text without changing it', () => {
  const values = createDraftValues({
    name: 'Парацетамол',
    fullDescription: 'Опис українською мовою.',
  });

  const errors = validateProductRequestForm(values, 'draft');
  const payload = normalizeProductRequestForm(values, 'new');

  assert.ok(errors.name);
  assert.ok(errors.fullDescription);
  assert.equal(payload.name, 'Парацетамол');
  assert.equal(payload.fullDescription, 'Опис українською мовою.');
});

//=============================================================================

test('name-only draft payload omits empty optional category ID', () => {
  const payload = normalizeProductRequestForm(
    { ...PRODUCT_REQUEST_INITIAL_VALUES, name: 'Name only request' },
    'new'
  );

  assert.equal(payload.status, 'new');
  assert.equal(payload.name, 'Name only request');
  assert.equal(payload.article, '');
  assert.equal(payload.categoryMode, 'catalog');
  assert.equal(payload.categoryId, undefined);
  assert.equal(payload.additionalFiles, undefined);

  // Empty categoryId previously failed the server's optional MongoDB ID schema.
  assert.equal(
    Object.prototype.hasOwnProperty.call(
      JSON.parse(JSON.stringify(payload)),
      'categoryId'
    ),
    false
  );
});

//=============================================================================

test('catalog category mode requires a category id without hardcoded membership checks', () => {
  const missingCategory = validateProductRequestForm(
    createDraftValues({ categoryId: '   ' }),
    'draft'
  );

  const dynamicCategory = validateProductRequestForm(
    createDraftValues({ categoryId: 'future-category-id-from-db' }),
    'draft'
  );

  assert.equal(missingCategory.categoryId, undefined);

  assert.ok(
    validateProductRequestForm(
      createDraftValues({ categoryId: '   ' }),
      'moderation'
    ).categoryId
  );

  assert.equal(dynamicCategory.categoryId, undefined);
});

//=============================================================================

test('validation rejects an unsupported category mode', () => {
  const values = createDraftValues();

  Reflect.set(values, 'categoryMode', 'unsupported');

  assert.ok(validateProductRequestForm(values, 'draft').categoryMode);
});

//=============================================================================

test('custom category is required only in custom category mode', () => {
  const missingCustomCategory = validateProductRequestForm(
    createDraftValues({
      categoryMode: 'custom',
      categoryId: '',
      customCategory: '   ',
    }),
    'draft'
  );

  const catalogCategory = validateProductRequestForm(
    createDraftValues({ customCategory: '' }),
    'draft'
  );

  assert.equal(missingCustomCategory.customCategory, undefined);

  assert.ok(
    validateProductRequestForm(
      createDraftValues({
        categoryMode: 'custom',
        categoryId: '',
        customCategory: '',
      }),
      'moderation'
    ).customCategory
  );

  assert.equal(catalogCategory.customCategory, undefined);
});

//=============================================================================

test('moderation validation requires essentials, photo and supporting documents', () => {
  assert.equal(isProductRequestSubmissionValid(createDraftValues()), false);

  assert.equal(
    isProductRequestSubmissionValid(createSubmissionValues(), {
      ...validModerationContext,
    }),
    true
  );
});

//=============================================================================

test('a new draft can omit documents but moderation cannot', () => {
  const valid = createSubmissionValues();

  assert.equal(
    validateProductRequestForm(valid, 'draft', { additionalFiles: [] })
      .additionalFiles,
    undefined
  );

  assert.ok(
    validateProductRequestForm(valid, 'moderation', {
      productImage: validImage,
      additionalFiles: [],
    }).additionalFiles
  );

  assert.equal(
    validateProductRequestForm(valid, 'moderation', validModerationContext)
      .additionalFiles,
    undefined
  );
});

//=============================================================================

test('optional characteristics may be omitted for moderation', () => {
  const values = createSubmissionValues({
    releaseForm: '',
    activeIngredients: '',
    activeIngredientCount: '',
  });

  const errors = validateProductRequestForm(values, 'moderation', {
    ...validModerationContext,
  });

  assert.deepEqual(errors, {});

  assert.equal(
    isProductRequestSubmissionValid(values, validModerationContext),
    true
  );
});

//=============================================================================

test('brand, series and manufacturer are required for moderation, not drafts', () => {
  const complete = createSubmissionValues();
  const requiredFields = ['brand', 'series', 'manufacturer'] as const;

  for (const field of requiredFields) {
    const values = { ...complete, [field]: '' };

    assert.equal(isProductRequestDraftValid(values), true, `${field} draft`);

    assert.ok(
      validateProductRequestForm(values, 'moderation', {
        ...validModerationContext,
      })[field],
      `${field} moderation`
    );
  }

  const descriptions = ['Vitamin C: 500 mg', 'Calcium: 55 mg'];

  for (const value of descriptions) {
    assert.equal(
      validateProductRequestForm(
        { ...complete, activeIngredientCount: value },
        'moderation',
        validModerationContext
      ).activeIngredientCount,
      undefined
    );
  }

  assert.equal(
    normalizeProductRequestForm(complete, 'new').activeIngredientCount,
    'Paracetamol: 500 mg per tablet'
  );
});

//=============================================================================

test('product draft normalization uses Latin initial capitals and uppercase article', () => {
  const normalized = normalizeProductRequestForm(
    createDraftValues({
      name: 'medicine',
      article: 'aa-11-pp',
      customCategory: 'test category',
      brand: 'healthcare',
      series: 'daily',
    }),
    'new'
  );

  assert.equal(normalized.name, 'Medicine');
  assert.equal(normalized.article, 'AA-11-PP');
  assert.equal(normalized.brand, 'Healthcare');
  assert.equal(normalized.series, 'Daily');

  assert.ok(
    validateProductRequestForm(createDraftValues({ name: 'Товар' }), 'draft')
      .name
  );

  assert.equal(PRODUCT_REQUEST_LIMITS.customCategoryMax, 100);
});

//=============================================================================

test('Latin product text input rejects Cyrillic and preserves spaces between words', () => {
  assert.equal(
    normalizeProductRequestLatinInput('medicine gloves'),
    'Medicine gloves'
  );

  assert.equal(normalizeProductRequestLatinInput('medicine '), 'Medicine ');

  assert.equal(
    normalizeProductRequestLatinInput('витаміни Vitamin C 500 mg'),
    'Vitamin C 500 mg'
  );

  assert.equal(normalizeProductRequestLatinInput('крем'), '');
  assert.equal(normalizeProductRequestArticleInput('aa-11-пп'), 'AA-11-');
  assert.equal(normalizeProductRequestArticleInput('aa 11'), 'AA 11');

  assert.equal(
    normalizeProductRequestLatinInput('calcium: 55 mg; vitamin C: 500 mg'),
    'Calcium: 55 mg; vitamin C: 500 mg'
  );
});

//=============================================================================

test('articles reject every kind of whitespace with a specific format error', () => {
  const draft = createDraftValues();

  for (const article of ['AA 11', ' AA-11', 'AA-11 ', 'AA\t11', 'AA\n11']) {
    assert.match(
      validateProductRequestForm({ ...draft, article }, 'draft').article ?? '',
      /without spaces/
    );

    assert.equal(isProductRequestDraftValid({ ...draft, article }), false);
  }

  assert.equal(
    validateProductRequestForm({ ...draft, article: 'AA-11_PP' }, 'draft')
      .article,
    undefined
  );
});

//=============================================================================

test('optional ingredient count enforces Latin-only text and 200 character limit', () => {
  const base = createSubmissionValues();

  assert.equal(
    validateProductRequestForm(
      { ...base, activeIngredientCount: 'Кальцій 55 мг' },
      'draft'
    ).activeIngredientCount !== undefined,
    true
  );

  assert.equal(
    validateProductRequestForm(
      { ...base, activeIngredientCount: 'A'.repeat(201) },
      'draft'
    ).activeIngredientCount !== undefined,
    true
  );

  for (const field of [
    'releaseForm',
    'activeIngredients',
    'activeIngredientCount',
  ] as const) {
    const values = { ...base, [field]: '' };

    assert.equal(
      validateProductRequestForm(values, 'moderation', {
        ...validModerationContext,
      })[field],
      undefined
    );
  }
});

//=============================================================================

test('About product requires 100 characters when populated, but draft can be blank', () => {
  const valid = createSubmissionValues();
  const short = 'A'.repeat(PRODUCT_REQUEST_LIMITS.fullDescriptionMin - 1);
  const exact = 'A'.repeat(PRODUCT_REQUEST_LIMITS.fullDescriptionMin);

  assert.equal(
    validateProductRequestForm(createDraftValues(), 'draft').fullDescription,
    undefined
  );

  assert.equal(
    validateProductRequestForm({ ...valid, fullDescription: short }, 'draft')
      .fullDescription,
    PRODUCT_REQUEST_VALIDATION_MESSAGES.limits.fullDescriptionMin
  );

  assert.equal(
    validateProductRequestForm(
      { ...valid, fullDescription: short },
      'moderation',
      validModerationContext
    ).fullDescription,
    PRODUCT_REQUEST_VALIDATION_MESSAGES.limits.fullDescriptionMin
  );

  assert.equal(
    validateProductRequestForm(
      { ...valid, fullDescription: exact },
      'moderation',
      validModerationContext
    ).fullDescription,
    undefined
  );
});

//=============================================================================

test('request attachments share pharmacy document limits and formats', () => {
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

  assert.deepEqual(
    PRODUCT_REQUEST_ATTACHMENT_RULES.extensions,
    PHARMACY_DOCUMENT_RULES.extensions
  );
});

//=============================================================================

test('full description validation accepts rich-text markdown controls', () => {
  const values = createSubmissionValues({
    fullDescription:
      '# Heading 1\n\n## Heading 2\n\n### Heading 3\n\n**Bold** and *italic* text.\n\n- Bullet item\n\n1. Numbered item\n\n[Product guide](https://example.com/help?q=device&source=pharmacy)',
  });

  assert.equal(
    isProductRequestSubmissionValid(values, validModerationContext),
    true
  );
});

//=============================================================================

test('product image validation checks MIME, extension and size', () => {
  assert.equal(validateProductRequestImageFile(validImage), '');

  assert.notEqual(
    validateProductRequestImageFile({ ...validImage, size: 0 }),
    ''
  );

  assert.notEqual(
    validateProductRequestImageFile({
      name: 'product.gif',
      type: 'image/gif',
      size: 100,
    }),
    ''
  );

  assert.notEqual(
    validateProductRequestImageFile({
      name: 'product.gif',
      type: 'image/png',
      size: 100,
    }),
    ''
  );

  assert.notEqual(
    validateProductRequestImageFile({
      ...validImage,
      size: PRODUCT_REQUEST_IMAGE_RULES.maxSizeBytes + 1,
    }),
    ''
  );
});

//=============================================================================

test('additional file validation checks count, MIME, size and data URL', () => {
  const validFile = {
    name: 'instruction.pdf',
    type: 'application/pdf',
    size: 1,
    dataUrl: 'data:application/pdf;base64,AA==',
  } as const;

  assert.equal(validateProductRequestAdditionalFiles([validFile]), '');

  assert.notEqual(
    validateProductRequestAdditionalFiles([{ ...validFile, size: 0 }]),
    ''
  );

  assert.notEqual(
    validateProductRequestAdditionalFiles(
      [{ ...validFile, dataUrl: undefined }],
      { requireDataUrl: true }
    ),
    ''
  );

  assert.notEqual(
    validateProductRequestAdditionalFiles(
      Array.from(
        { length: PRODUCT_REQUEST_ATTACHMENT_RULES.maxFiles + 1 },
        () => validFile
      )
    ),
    ''
  );

  assert.notEqual(
    validateProductRequestAdditionalFiles([
      { name: 'archive.zip', type: 'application/zip', size: 100 },
    ]),
    ''
  );

  assert.notEqual(
    validateProductRequestAdditionalFiles([
      {
        ...validFile,
        size: PRODUCT_REQUEST_ATTACHMENT_RULES.maxSizeBytes + 1,
      },
    ]),
    ''
  );

  assert.notEqual(
    validateProductRequestAdditionalFiles([
      { ...validFile, dataUrl: 'data:image/png;base64,AA==' },
    ]),
    ''
  );

  assert.notEqual(
    validateProductRequestAdditionalFiles([{ ...validFile, size: 2 }]),
    ''
  );
});

//=============================================================================

test('normalization trims values, uppercases article and removes empty optional fields', () => {
  const payload = normalizeProductRequestForm(
    createSubmissionValues({
      article: ' med-001 ',
      customCategory: '  Not used  ',
      fullDescription: '  Complete English description.  ',
      pharmacyComment: '   ',
    }),
    'new',
    validModerationContext
  );

  assert.equal(payload.article, 'MED-001');
  assert.equal(payload.categoryMode, 'catalog');
  assert.equal(payload.categoryId, '507f1f77bcf86cd799439011');
  assert.equal(payload.customCategory, undefined);
  assert.equal(payload.fullDescription, 'Complete English description.');
  assert.equal(payload.pharmacyComment, undefined);
});

//=============================================================================

test('normalization keeps custom category separate from catalog category ids', () => {
  const payload = normalizeProductRequestForm(
    createDraftValues({
      categoryMode: 'custom',
      categoryId: '',
      customCategory: '  Veterinary care  ',
    }),
    'new'
  );

  assert.equal(payload.categoryMode, 'custom');
  assert.equal(payload.categoryId, undefined);
  assert.equal(payload.customCategory, 'Veterinary care');
});

//=============================================================================

test('file metadata infers MIME and preserves actual file data', () => {
  const file = toProductRequestFileMetadata({
    name: 'instruction.pdf',
    type: '',
    size: 1,
    dataUrl: 'data:application/pdf;base64,AA==',
  });

  assert.equal(file.type, 'application/pdf');
  assert.equal(file.dataUrl, 'data:application/pdf;base64,AA==');
});

//=============================================================================

test('persisted product request attachment references need no inline Base64', () => {
  const documentId = '507f1f77bcf86cd799439011';

  const file = {
    documentId,
    name: 'support.pdf',
    type: 'application/pdf',
    size: 2048,
  };

  assert.equal(
    validateProductRequestAdditionalFiles([file], { requireDataUrl: true }),
    ''
  );

  assert.deepEqual(toProductRequestFileMetadata(file), file);

  assert.notEqual(
    validateProductRequestAdditionalFiles(
      [
        {
          name: file.name,
          type: file.type,
          size: file.size,
        },
      ],
      { requireDataUrl: true }
    ),
    ''
  );
});

//===================================================================

// Stage 15.2 uses the same editor validation instead of maintaining a second field list.

test('Admin product drafts require a valid name and article and omit other empty catalog fields', () => {
  const draft = {
    ...ADMIN_PRODUCT_INITIAL_VALUES,
    name: 'New product',
    article: 'abc-1',
  };

  assert.equal(isAdminProductDraftValid(draft), true);
  assert.equal(isAdminProductDraftValid({ ...draft, article: '' }), false);
  assert.equal(isAdminProductDraftValid({ ...draft, article: ' ' }), false);
  assert.equal(isAdminProductDraftValid({ ...draft, name: '' }), false);
  assert.equal(isAdminProductDraftValid({ ...draft, name: 'Товар' }), false);
  assert.equal(isAdminProductDraftValid({ ...draft, article: 'ABC 1' }), false);

  assert.equal(
    isAdminProductDraftValid({ ...draft, article: ' ABC-1' }),
    false
  );

  assert.equal(
    isAdminProductDraftValid({ ...draft, fullDescription: 'Too short' }),
    false
  );

  assert.equal(
    isAdminProductDraftValid({ ...draft, noteForAdmin: 'A'.repeat(1501) }),
    false
  );

  assert.equal(
    isAdminProductDraftValid({ ...draft, categoryId: 'invalid' }),
    false
  );

  const payload = normalizeAdminProductDraft(draft);

  assert.equal(payload.name, 'New product');
  assert.equal(payload.article, 'ABC-1');
  assert.equal(payload.categoryId, undefined);
  assert.equal('status' in payload, false);
});

//===================================================================

test('Admin activation shares moderation requirements and disallows an unresolved custom category', () => {
  const { pharmacyComment, ...request } = createSubmissionValues();
  const form = { ...request, noteForAdmin: '' };

  assert.equal(
    isAdminProductDraftValid({
      ...form,
      noteForAdmin: pharmacyComment || 'Request note',
    }),
    false
  );

  assert.equal(
    isAdminProductActivationValid(form, validModerationContext),
    true
  );

  const missing = validateAdminProductForm(
    ADMIN_PRODUCT_INITIAL_VALUES,
    'activation'
  );

  for (const field of [
    'name',
    'article',
    'categoryId',
    'productImage',
    'additionalFiles',
    'brand',
    'series',
    'manufacturer',
    'fullDescription',
  ]) {
    assert.ok(field in missing, field);
  }

  const custom = {
    ...form,
    categoryMode: 'custom' as const,
    categoryId: '',
    customCategory: 'Other category',
  };

  assert.equal(isAdminProductDraftValid(custom), false);

  assert.equal(
    isAdminProductActivationValid(custom, validModerationContext),
    false
  );

  assert.equal(
    isAdminProductActivationValid(form, {
      ...validModerationContext,
      additionalFiles: [],
    }),
    false
  );

  assert.equal(
    isAdminProductActivationValid(form, {
      ...validModerationContext,
      productImage: null,
    }),
    false
  );

  const text = 'A'.repeat(5000);

  const payload = normalizeAdminProductDraft({
    ...form,
    fullDescription: text,
    noteForAdmin: 'Internal note',
  });

  assert.equal(payload.article, 'MED-001');
  assert.equal(payload.description, text);
  assert.equal(payload.noteForAdmin, undefined);
  assert.equal(payload.customCategory, undefined);

  assert.equal(
    isAdminProductDraftValid({ ...form, fullDescription: `${text}A` }),
    false
  );
});

//===================================================================

test('Markdown tables survive request and product description validation and normalization', () => {
  const fullDescription =
    'Detailed composition for this test product.\n\n| Ingredient | Amount |\n| --- | --- |\n| Vitamin C | 80 mg |\n| A \\| B | 5 mg |';

  const request = createSubmissionValues({ fullDescription });

  assert.equal(
    isProductRequestSubmissionValid(request, validModerationContext),
    true
  );

  assert.equal(
    normalizeProductRequestForm(request, 'new').fullDescription,
    fullDescription
  );

  const { pharmacyComment, ...fields } = request;
  const form = { ...fields, noteForAdmin: '' };

  assert.equal(isAdminProductDraftValid(form), true);

  assert.equal(
    isAdminProductActivationValid(form, validModerationContext),
    true
  );

  assert.equal(normalizeAdminProductDraft(form).description, fullDescription);
  assert.notEqual(pharmacyComment, undefined);

  assert.equal(
    isProductRequestSubmissionValid(
      { ...request, pharmacyComment: 'Note | pipe' },
      validModerationContext
    ),
    false
  );

  assert.equal(
    isAdminProductDraftValid({
      ...form,
      fullDescription: `${fullDescription}\nКирилиця`,
    }),
    false
  );

  assert.equal(
    isAdminProductDraftValid({
      ...form,
      fullDescription: fullDescription + 'A'.repeat(5000),
    }),
    false
  );
});

//===================================================================

test('numero is accepted only in product names and descriptions and survives the controlled input', () => {
  const name = 'Loratadine Max 10 mg №60';

  const fullDescription =
    `### ${name}\n\n${'Complete English product description. '.repeat(3)}`.trim();

  assert.equal(
    normalizeProductRequestNameInput('loratadine Max 10 mg №60'),
    name
  );

  assert.equal(
    normalizeProductRequestNameInput('Ло Loratadine №60'),
    'Loratadine №60'
  );

  assert.equal(normalizeProductRequestLatinInput('Tablets №60'), 'Tablets 60');

  const request = createSubmissionValues({ name, fullDescription });

  assert.equal(
    isProductRequestSubmissionValid(request, validModerationContext),
    true
  );

  const { pharmacyComment, ...fields } = request;
  const form = { ...fields, noteForAdmin: '' };

  assert.equal(isAdminProductDraftValid(form), true);

  assert.equal(
    isAdminProductActivationValid(form, validModerationContext),
    true
  );

  assert.equal(normalizeAdminProductDraft(form).name, name);
  assert.equal(normalizeAdminProductDraft(form).description, fullDescription);

  assert.ok(
    validateProductRequestForm({ ...request, brand: 'Brand №1' }, 'draft').brand
  );

  assert.ok(
    validateProductRequestForm({ ...request, name: 'Товар №60' }, 'draft').name
  );

  assert.ok(
    validateProductRequestForm(
      { ...request, pharmacyComment: 'Note №1' },
      'draft'
    ).pharmacyComment
  );

  assert.ok(
    validateProductRequestForm({ ...request, article: 'MED-№1' }, 'draft')
      .article
  );

  assert.equal(typeof pharmacyComment, 'string');
});
