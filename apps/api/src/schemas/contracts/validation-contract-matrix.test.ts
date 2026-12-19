import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import type { ZodType } from 'zod';

import {
  sharedBankNameSchema,
  sharedBankRecipientNameSchema,
  sharedEmailSchema,
  sharedIbanSchema,
  sharedOrderCommentSchema,
  sharedPasswordSchema,
  sharedPaymentPurposeSchema,
  sharedPharmacyNameSchema,
  sharedPictureUrlSchema,
  sharedRequiredAddressSchema,
  sharedRequiredPhoneSchema,
  sharedReviewCommentSchema,
  sharedUserNameSchema,
  sharedWorkingHoursSchema,
} from '../shared/shared-validation.schema';

import { calendarDateSchema } from '../shared/date.schema';
import { productRequestFormSchema } from '../catalog/product-request.schema';

import {
  adminOrderListQuerySchema,
  adminOrderOptionsQuerySchema,
  adminOrderParamsSchema,
} from '../admin/orders/admin-order-read.schema';

//===============================================================

type ContractName =
  | 'userName'
  | 'pharmacyName'
  | 'bankRecipientName'
  | 'bankName'
  | 'email'
  | 'password'
  | 'phone'
  | 'address'
  | 'reviewComment'
  | 'orderComment'
  | 'paymentPurpose'
  | 'iban'
  | 'workingHours'
  | 'pictureUrl'
  | 'calendarDate'
  | 'productRequestArticle'
  | 'productRequestLongText';

//===============================================================

type ContractCase = Readonly<{
  id: string;
  contract: ContractName;
  input: string;
  valid: boolean;
  normalized?: string;
}>;

type ContractResult = Readonly<{
  valid: boolean;
  normalized?: string;
}>;

//===============================================================

const CONTRACT_NAMES: readonly ContractName[] = [
  'userName',
  'pharmacyName',
  'bankRecipientName',
  'bankName',
  'email',
  'password',
  'phone',
  'address',
  'reviewComment',
  'orderComment',
  'paymentPurpose',
  'iban',
  'workingHours',
  'pictureUrl',
  'calendarDate',
  'productRequestArticle',
  'productRequestLongText',
];

//===============================================================

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

//===============================================================

function isContractName(value: unknown): value is ContractName {
  return (
    typeof value === 'string' &&
    CONTRACT_NAMES.some((contractName) => contractName === value)
  );
}

//===============================================================

function parseContractCase(value: unknown): ContractCase {
  if (
    !isRecord(value) ||
    typeof value.id !== 'string' ||
    !isContractName(value.contract) ||
    typeof value.input !== 'string' ||
    typeof value.valid !== 'boolean' ||
    (value.normalized !== undefined && typeof value.normalized !== 'string')
  ) {
    throw new Error('Invalid backend validation contract case');
  }

  return {
    id: value.id,
    contract: value.contract,
    input: value.input,
    valid: value.valid,

    ...(value.normalized === undefined ? {} : { normalized: value.normalized }),
  };
}

//===============================================================

function readContractFixture(): Record<string, unknown> {
  const fixturePath = path.join(__dirname, 'validation-contract-cases.json');

  const parsed: unknown = JSON.parse(readFileSync(fixturePath, 'utf8'));

  if (!isRecord(parsed) || !Array.isArray(parsed.cases)) {
    throw new Error('Invalid backend validation contract fixture');
  }

  return parsed;
}

//===============================================================

function readContractCases(): ContractCase[] {
  const cases = readContractFixture().cases;

  assert.ok(Array.isArray(cases));

  return cases.map(parseContractCase);
}

//===============================================================

function evaluateStringSchema(schema: ZodType, input: string): ContractResult {
  const result = schema.safeParse(input);

  if (!result.success) return { valid: false };

  return {
    valid: true,

    ...(typeof result.data === 'string' ? { normalized: result.data } : {}),
  };
}

//===============================================================

function evaluateProductRequestCase(
  contractCase: ContractCase
): ContractResult {
  const payload = {
    status: 'new' as const,
    name: 'Product',
    categoryMode: 'catalog' as const,
    categoryId: '507f1f77bcf86cd799439011',

    ...(contractCase.contract === 'productRequestArticle'
      ? { article: contractCase.input }
      : { article: 'MED-001', fullDescription: contractCase.input }),
  };

  const result = productRequestFormSchema.safeParse(payload);

  if (!result.success) return { valid: false };

  return {
    valid: true,

    normalized:
      contractCase.contract === 'productRequestArticle'
        ? result.data.article
        : result.data.fullDescription,
  };
}

//===============================================================

function evaluateContractCase(contractCase: ContractCase): ContractResult {
  switch (contractCase.contract) {
    case 'userName':
      return evaluateStringSchema(sharedUserNameSchema, contractCase.input);

    case 'pharmacyName':
      return evaluateStringSchema(sharedPharmacyNameSchema, contractCase.input);

    case 'bankRecipientName':
      return evaluateStringSchema(
        sharedBankRecipientNameSchema,
        contractCase.input
      );

    case 'bankName':
      return evaluateStringSchema(sharedBankNameSchema, contractCase.input);

    case 'email':
      return evaluateStringSchema(sharedEmailSchema, contractCase.input);

    case 'password':
      return evaluateStringSchema(sharedPasswordSchema, contractCase.input);

    case 'phone':
      return evaluateStringSchema(
        sharedRequiredPhoneSchema,
        contractCase.input
      );

    case 'address':
      return evaluateStringSchema(
        sharedRequiredAddressSchema,
        contractCase.input
      );

    case 'reviewComment':
      return evaluateStringSchema(
        sharedReviewCommentSchema,
        contractCase.input
      );

    case 'orderComment':
      return evaluateStringSchema(sharedOrderCommentSchema, contractCase.input);

    case 'paymentPurpose':
      return evaluateStringSchema(
        sharedPaymentPurposeSchema,
        contractCase.input
      );

    case 'iban':
      return evaluateStringSchema(sharedIbanSchema, contractCase.input);

    case 'workingHours':
      return evaluateStringSchema(sharedWorkingHoursSchema, contractCase.input);

    case 'pictureUrl':
      return evaluateStringSchema(sharedPictureUrlSchema, contractCase.input);

    case 'calendarDate':
      return evaluateStringSchema(calendarDateSchema, contractCase.input);

    case 'productRequestArticle':

    case 'productRequestLongText':
      return evaluateProductRequestCase(contractCase);
  }
}

//===============================================================

for (const contractCase of readContractCases()) {
  test(`backend contract: ${contractCase.id}`, () => {
    const result = evaluateContractCase(contractCase);

    assert.equal(result.valid, contractCase.valid);

    if (contractCase.normalized !== undefined && result.valid) {
      assert.equal(result.normalized, contractCase.normalized);
    }
  });
}

//===============================================================

test('Backend Admin Orders strict query and normalization contract matrix', () => {
  const cases = readContractFixture().adminOrderQueryCases;

  assert.ok(Array.isArray(cases) && cases.length > 0);

  for (const entry of cases) {
    assert.ok(isRecord(entry));
    assert.equal(typeof entry.id, 'string');

    assert.ok(
      entry.kind === 'list' ||
        entry.kind === 'options' ||
        entry.kind === 'params'
    );

    assert.ok(
      Object.hasOwn(entry, 'input') && Object.hasOwn(entry, 'expected')
    );

    const result =
      entry.kind === 'list'
        ? adminOrderListQuerySchema.safeParse(entry.input)
        : entry.kind === 'options'
          ? adminOrderOptionsQuerySchema.safeParse(entry.input)
          : adminOrderParamsSchema.safeParse(entry.input);

    assert.equal(result.success, entry.expected !== null, String(entry.id));

    if (result.success)
      assert.deepEqual(result.data, entry.expected, String(entry.id));
  }
});
