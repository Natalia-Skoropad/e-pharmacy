'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@e-pharmacy/auth/react';
import { isApiError } from '@e-pharmacy/api-client/transport';
import type { AdminProductDetail } from '@e-pharmacy/types/products';

import { getAdminProductDetail } from '@/lib/api/browser/admin-products.api';

import {
  resolveAdminProductDetailRoute,
  type ProductDetailTab,
} from '@/lib/products/admin-products-paths';

import { canAdmin } from '@/lib/permissions/can-admin';
import { ADMIN_PERMISSIONS } from '@/lib/permissions/admin-permissions';

import { useAdminAuthorization } from '@/providers/AdminAuthorizationProvider';

import {
  AdminProductDetailLoading,
  AdminProductEditor,
} from './AdminCreateProduct';

//===============================================================

export function AdminProductDetails({
  productId,
  initialTab,
}: Readonly<{ productId: string; initialTab: ProductDetailTab }>) {
  const { user } = useAuth();
  const { access } = useAdminAuthorization();
  const mayEdit = canAdmin(access, ADMIN_PERMISSIONS.products.edit);
  const mayDelete = canAdmin(access, ADMIN_PERMISSIONS.products.delete);
  const mayViewActivity = canAdmin(access, ADMIN_PERMISSIONS.audit.view);

  const mayViewSource = canAdmin(
    access,
    ADMIN_PERMISSIONS.productRequests.view
  );

  const mayModerateSource =
    mayViewSource &&
    canAdmin(access, ADMIN_PERMISSIONS.productRequests.moderate);

  return user?.id ? (
    <ProductDetailResource
      key={`${user.id}:${productId}:${mayEdit}:${mayViewSource}:${mayModerateSource}:${mayDelete}:${mayViewActivity}`}
      productId={productId}
      initialTab={initialTab}
      mayEdit={mayEdit}
      mayDelete={mayDelete}
      mayViewActivity={mayViewActivity}
    />
  ) : null;
}

//===============================================================

function ProductDetailResource({
  productId,
  initialTab,
  mayEdit,
  mayDelete,
  mayViewActivity,
}: Readonly<{
  productId: string;
  initialTab: ProductDetailTab;
  mayEdit: boolean;
  mayDelete: boolean;
  mayViewActivity: boolean;
}>) {
  const pathname = usePathname();

  const tab =
    resolveAdminProductDetailRoute(pathname.split('/').slice(3))?.tab ??
    initialTab;

  const [attempt, setAttempt] = useState(0);

  const [resource, setResource] = useState<{
    attempt: number;
    detail?: AdminProductDetail;
    error?: string;
  } | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    void getAdminProductDetail(productId, { signal: controller.signal })
      .then((detail) => {
        if (detail.id !== productId) throw new Error('Unexpected product ID.');
        if (!controller.signal.aborted) setResource({ attempt, detail });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;

        const status = isApiError(error) ? error.httpStatus : undefined;

        setResource((previous) => ({
          attempt,

          detail:
            status === 403 || status === 404 ? undefined : previous?.detail,

          error:
            status === 404
              ? 'Product not found'
              : status === 403
                ? 'Permission required'
                : 'Could not load product',
        }));
      });

    return () => controller.abort();
  }, [productId, attempt]);

  // Resource tabs have independent permissions and requests. Keep the same
  // mounted resource panel while the product header hydrates.
  if (
    tab === 'comments' ||
    tab === 'statistics' ||
    tab === 'pharmacies' ||
    tab === 'clients' ||
    tab === 'related-orders' ||
    (tab === 'activity' && mayViewActivity)
  ) {
    const detail = resource?.detail;
    const error = resource?.attempt === attempt ? resource.error : undefined;
    const loading = resource?.attempt !== attempt;

    return (
      <AdminProductEditor
        key={`${productId}:${attempt}:${tab}`}
        detail={detail}
        initialTab={tab}
        resourceProductId={productId}
        resourceCanManage={mayEdit}
        resourceError={error}
        canEdit={Boolean(mayEdit && detail?.canEdit && !loading && !error)}
        canDelete={Boolean(
          mayDelete && detail?.canDelete && !loading && !error
        )}
        mayViewActivity={mayViewActivity}
        reloadState={loading ? 'loading' : error ? 'error' : undefined}
        onReload={() => setAttempt((value) => value + 1)}
      />
    );
  }

  if (!resource?.detail)
    return (
      <AdminProductDetailLoading
        productId={productId}
        initialTab={initialTab}
        mayViewActivity={mayViewActivity}
        error={
          resource?.attempt === attempt
            ? (resource.error ?? 'Could not load product')
            : undefined
        }
        onRetry={() => setAttempt((value) => value + 1)}
      />
    );

  const reloadState =
    resource.attempt !== attempt
      ? 'loading'
      : resource.error
        ? 'error'
        : undefined;

  return (
    <AdminProductEditor
      key={`${productId}:${resource.detail.updatedAt}:${resource.attempt}:${tab}`}
      detail={resource.detail}
      initialTab={tab}
      canEdit={mayEdit && resource.detail.canEdit && !reloadState}
      canDelete={mayDelete && resource.detail.canDelete && !reloadState}
      mayViewActivity={mayViewActivity}
      reloadState={reloadState}
      onReload={() => setAttempt((value) => value + 1)}
    />
  );
}
