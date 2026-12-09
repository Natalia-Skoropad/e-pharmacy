import type {
  AdminProductDetail,
  AdminProductStatusPayload,
} from '@e-pharmacy/types/products';

import { validateAdminProductForm } from '@e-pharmacy/validation/products';

import { productEditorValues } from './admin-product-editor';

//===============================================================

export type ProductStatusAction =
  | AdminProductStatusPayload['action']
  | 'delete';

//===============================================================

const fieldLabels: Record<string, string> = {
  name: 'Product name',
  article: 'Product article',
  categoryId: 'Active catalog category',
  categoryMode: 'Active catalog category',
  customCategory: 'Resolve the custom category',
  brand: 'Brand',
  series: 'Series / Line',
  manufacturer: 'Manufacturer',
  productImage: 'Product photo',
  additionalFiles: 'Documents',
  description: 'About product',
  fullDescription: 'About product',
  noteForAdmin: 'Note for Admin',
  releaseForm: 'Release form',
  activeIngredients: 'Active ingredients',
  activeIngredientCount: 'Active ingredient count',
};

//===============================================================

export function productActivationProblems(
  detail: AdminProductDetail
): string[] {
  const errors = validateAdminProductForm(
    productEditorValues(detail),
    'activation',
    {
      hasProductImage: Boolean(detail.productImage),
      productImage: detail.productImage,
      storedProductImage: true,
      additionalFiles: detail.additionalFiles,
    }
  );

  const fields = [...detail.missingActivationFields, ...Object.keys(errors)];

  if (
    detail.status === 'blocked' &&
    detail.productImage &&
    !detail.privatePhotoAvailable &&
    detail.imageUrl !== `/api/media/${detail.productImage.mediaId}/large`
  )
    fields.push('productImage');

  return [...new Set(fields.map((field) => fieldLabels[field] ?? field))];
}

//===============================================================

export function productDeactivationProblems(
  detail: AdminProductDetail
): string[] {
  const problems = [
    detail.stockQuantity !== 0 ? `Stock quantity: ${detail.stockQuantity}` : '',

    detail.reservedQuantity !== 0
      ? `Reserved quantity: ${detail.reservedQuantity}`
      : '',

    detail.newOrders !== 0 ? `New orders: ${detail.newOrders}` : '',

    detail.inProgressOrders !== 0
      ? `In progress orders: ${detail.inProgressOrders}`
      : '',

    detail.invalidBalances !== 0
      ? `Invalid stock balances: ${detail.invalidBalances}`
      : '',
  ].filter(Boolean);

  return !detail.eligibleForDeactivation && !problems.length
    ? ['The product is not eligible for deactivation. Reload saved data.']
    : problems;
}

//===============================================================

export function getProductStatusActions(
  detail: AdminProductDetail,
  canEdit: boolean,
  canDelete: boolean,
  unavailable: string,
  deleteUnavailable: string = unavailable
) {
  const actions: {
    action: ProductStatusAction;
    label: string;
    problems: string[];
  }[] = [];

  if (canEdit && detail.canEdit) {
    if (detail.status === 'active')
      actions.push({
        action: 'publish',
        label: 'Publish changes on website',
        problems: unavailable
          ? [unavailable]
          : detail.hasUnpublishedChanges
            ? []
            : ['There are no saved unpublished changes.'],
      });

    const action =
      detail.status === 'new'
        ? 'activate'
        : detail.status === 'active'
          ? 'deactivate'
          : 'reactivate';

    const label =
      action === 'activate'
        ? 'Activate product'
        : action === 'deactivate'
          ? 'Deactivate product'
          : 'Reactivate product';

    actions.push({
      action,
      label,

      problems: unavailable
        ? [unavailable]
        : action === 'deactivate'
          ? productDeactivationProblems(detail)
          : productActivationProblems(detail),
    });
  }

  if (canDelete && detail.canDelete && detail.status === 'new')
    actions.push({
      action: 'delete',
      label: 'Delete product',

      problems: deleteUnavailable
        ? [deleteUnavailable]
        : detail.hasDeleteDependencies
          ? ['This product has dependent business records.']
          : [],
    });

  return actions;
}
