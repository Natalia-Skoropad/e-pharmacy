import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidElement, type ReactElement, type ReactNode } from 'react';

import { ErrorPage, PageLoader } from '@e-pharmacy/ui/status-pages';
import type { CurrentPharmacySummary } from '@e-pharmacy/types/pharmacies';

import { PharmacyCabinetBoundaryRuntime } from './PharmacyCabinetBoundary';

//===================================================================

function requireElement(
  value: ReactNode
): ReactElement<Record<string, unknown>> {
  assert.equal(isValidElement(value), true);

  return value as ReactElement<Record<string, unknown>>;
}

//===================================================================

const blockedSummary: CurrentPharmacySummary = {
  id: '507f1f77bcf86cd799439011' as CurrentPharmacySummary['id'],
  name: 'Blocked Pharmacy',
  status: 'blocked',
  membershipRole: 'owner',
};

//===================================================================

test('initial summary loading blocks cabinet children', () => {
  const rendered = PharmacyCabinetBoundaryRuntime({
    profile: null,
    isLoading: true,
    error: null,
    onRetry: () => undefined,
    children: 'cabinet-content',
  });

  const element = requireElement(rendered);

  assert.equal(element.type, PageLoader);
  assert.equal(element.props.label, 'Loading pharmacy cabinet...');
});

//===================================================================

test('initial summary failure renders the branded cabinet error instead of children', () => {
  const error = new Error('503');
  const onRetry = () => undefined;

  const rendered = PharmacyCabinetBoundaryRuntime({
    profile: null,
    isLoading: false,
    error,
    onRetry,
    children: 'cabinet-content',
  });

  const element = requireElement(rendered);

  assert.equal(element.type, ErrorPage);
  assert.equal(element.props.title, 'We could not load your pharmacy cabinet');
  assert.equal(element.props.onRetry, onRetry);
  assert.notEqual(element.props.children, 'cabinet-content');
});

//===================================================================

test('blocked and last-known-good summaries keep cabinet children renderable', () => {
  const blockedContent = PharmacyCabinetBoundaryRuntime({
    profile: blockedSummary,
    isLoading: false,
    error: null,
    onRetry: () => undefined,
    children: 'blocked-cabinet-content',
  });

  assert.equal(blockedContent, 'blocked-cabinet-content');

  const backgroundFailureContent = PharmacyCabinetBoundaryRuntime({
    profile: blockedSummary,
    isLoading: false,
    error: new Error('background 503'),
    onRetry: () => undefined,
    children: 'last-known-good-content',
  });

  assert.equal(backgroundFailureContent, 'last-known-good-content');
});

//===================================================================

test('owner with no pharmacies can open personal profile and order registry but not creation', () => {
  const profile = PharmacyCabinetBoundaryRuntime({
    profile: null,
    isLoading: false,
    error: null,
    pathname: '/pharmacy/profile/documents',
    onRetry: () => undefined,
    children: 'personal-profile',
  });

  assert.equal(profile, 'personal-profile');

  const operations = PharmacyCabinetBoundaryRuntime({
    profile: null,
    isLoading: false,
    error: null,
    pathname: '/pharmacy/orders',
    onRetry: () => undefined,
    children: 'orders-without-pharmacy',
  });

  assert.equal(operations, 'orders-without-pharmacy');
});

//===================================================================

test('owner account pages and pharmacy creation bypass ambiguous summary bootstrap', () => {
  for (const pathname of [
    '/pharmacy/profile',
    '/pharmacy/all-products',
    `/pharmacy/all-products/${blockedSummary.id}`,
    `/pharmacy/all-products/product-id-${blockedSummary.id}`,
    '/pharmacy/all-products/status-active/category-vitamins',
    '/pharmacy/pharmacies',
    '/pharmacy/pharmacies/new',
    '/pharmacy/orders',
    '/pharmacy/orders/status-new',
    `/pharmacy/orders/new/pharmacy-id-${blockedSummary.id}`,
    `/pharmacy/orders/pharmacy-id-${blockedSummary.id}`,
    '/pharmacy/pharmacies/507f1f77bcf86cd799439011',
  ]) {
    const content = PharmacyCabinetBoundaryRuntime({
      profile: null,
      isLoading: false,
      error: new Error('PHARMACY_SELECTION_REQUIRED'),
      pathname,
      onRetry: () => undefined,
      children: 'account-scoped-content',
    });

    assert.equal(content, 'account-scoped-content');
  }
});

//===================================================================

test('order cards and comment activity tabs bypass selected-pharmacy bootstrap in another browser tab', () => {
  const orderId = '507f1f77bcf86cd799439011';
  const base = `/pharmacy/orders/details/order-id-${orderId}`;

  for (const pathname of [
    base,
    `${base}/delivery-method`,
    `${base}/payment-method`,
    `${base}/comments`,
    `${base}/history`,
    `/pharmacy/clients/${orderId}/activity`,
    `/pharmacy/clients/${orderId}/activity/actor-id-${orderId}`,
    `/pharmacy/products/${orderId}/activity`,
    `/pharmacy/products/${orderId}/activity/section-own-products/change-type-own-product-comment-created/actor-id-${orderId}`,
  ]) {
    for (const state of [
      { isLoading: true, error: null },
      { isLoading: false, error: new Error('PHARMACY_SELECTION_REQUIRED') },
      { isLoading: false, error: null },
    ]) {
      assert.equal(
        PharmacyCabinetBoundaryRuntime({
          profile: null,
          ...state,
          pathname,
          onRetry: () => undefined,
          children: 'order-loading-skeleton',
        }),

        'order-loading-skeleton',
        `${pathname} must render its own order skeleton independent of selection`
      );
    }
  }
});

//===================================================================

test('All products and owner product requests bypass selected-pharmacy summary during loading, failure and empty ownership', () => {
  for (const pathname of [
    '/pharmacy/all-products',
    `/pharmacy/all-products/${blockedSummary.id}`,
    `/pharmacy/all-products/product-id-${blockedSummary.id}`,
    '/pharmacy/all-products/date-from-2026-11-01/status-active',
    '/pharmacy/product-requests',
    `/pharmacy/product-requests/${blockedSummary.id}`,
    '/pharmacy/product-requests/new',
    `/pharmacy/product-requests/request-id-${blockedSummary.id}/status-new`,
  ]) {
    for (const state of [
      { isLoading: true, error: null },
      { isLoading: false, error: new Error('PHARMACY_SELECTION_REQUIRED') },
      { isLoading: false, error: null },
    ]) {
      assert.equal(
        PharmacyCabinetBoundaryRuntime({
          profile: null,
          ...state,
          pathname,
          onRetry: () => undefined,
          children: 'global-admin-catalog',
        }),

        'global-admin-catalog',
        `${pathname} should not depend on selected-pharmacy summary`
      );
    }
  }

  const operationalError = PharmacyCabinetBoundaryRuntime({
    profile: null,
    isLoading: false,
    error: new Error('PHARMACY_SELECTION_REQUIRED'),
    pathname: '/pharmacy/orders/new',
    onRetry: () => undefined,
    children: 'orders',
  });

  assert.equal(requireElement(operationalError).type, ErrorPage);
});

//===================================================================

// Dashboard owner-scoped reads are independent of the selected pharmacy summary.
test('dashboard and filtered dashboard render without a selected pharmacy summary', () => {
  for (const pathname of [
    '/pharmacy/dashboard',
    '/pharmacy/dashboard/pharmacy-id-507f1f77bcf86cd799439011',
  ]) {
    assert.equal(
      PharmacyCabinetBoundaryRuntime({
        profile: null,
        isLoading: true,
        error: null,
        pathname,
        onRetry: () => undefined,
        children: 'dashboard-content',
      }),
      'dashboard-content'
    );
  }
});

//===================================================================

test('owner settings render their own resources without a selected pharmacy summary', () => {
  for (const pathname of [
    '/pharmacy/settings/positions',
    '/pharmacy/settings/positions/position-pharmacist/per-page-50',
    '/pharmacy/settings/activity',
    '/pharmacy/settings/employees',
  ]) {
    for (const state of [
      { isLoading: true, error: null },
      { isLoading: false, error: new Error('PHARMACY_SELECTION_REQUIRED') },
      { isLoading: false, error: null },
    ]) {
      assert.equal(
        PharmacyCabinetBoundaryRuntime({
          profile: null,
          ...state,
          pathname,
          onRetry: () => undefined,
          children: 'settings-content',
        }),

        'settings-content',
        `${pathname} must not depend on the selected pharmacy summary`
      );
    }
  }

  assert.equal(
    requireElement(
      PharmacyCabinetBoundaryRuntime({
        profile: null,
        isLoading: false,
        error: new Error('PHARMACY_SELECTION_REQUIRED'),
        pathname: '/pharmacy/settings-other',
        onRetry: () => undefined,
        children: 'unrelated-content',
      })
    ).type,

    ErrorPage
  );
});
