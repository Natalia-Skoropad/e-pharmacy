import { ProductRequestCategoryLabel } from '@e-pharmacy/ui/cabinet';

import type { ProductRequestRowViewModel } from '@/lib/product-requests/admin-product-requests';

//===================================================================

// Same category chip as the Pharmacy request list and overview.
export function AdminProductRequestCategory({
  request,
}: Readonly<{
  request: Pick<
    ProductRequestRowViewModel,
    'categoryMode' | 'category' | 'customCategory'
  >;
}>) {
  const custom = request.categoryMode === 'custom' && !request.category;

  const name = (
    custom ? request.customCategory : request.category?.name
  )?.trim();

  return (
    <ProductRequestCategoryLabel
      name={name}
      icon={request.category ? (request.category.icon ?? 'pill') : undefined}
      custom={custom}
    />
  );
}
