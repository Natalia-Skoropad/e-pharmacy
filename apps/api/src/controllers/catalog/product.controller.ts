import type { Request } from 'express';

import { USER_ROLES } from '../../constants/auth/auth';
import { HTTP_STATUS } from '../../constants/http/httpStatus';

import type {
  CreateProductReviewInput,
  ModerateProductReviewInput,
  PendingProductReviewsQuery,
  ProductFiltersQuery,
  ProductIdParams,
  ProductStockMovementsQuery,
  ProductReviewParams,
  ManagedProductsQuery,
  PublicProductsQuery,
} from '../../schemas/catalog/product.schema';

import {
  getFavoriteProductIdsService,
  getFavoriteProductsService,
  getProductDetailsService,
  getProductFiltersService,
  getProductsService,
  setFavoriteProductService,
} from '../../services/catalog/product-public.service';

import {
  addProductToOwnerCatalogService,
  getManagedProductDetailsService,
  getManagedProductPhotoService,
  getManagedProductFiltersService,
  getManagedProductStatisticsService,
  getManagedProductsService,
  removeProductFromOwnerCatalogService,
} from '../../services/catalog/product-management.service';

import {
  createProductReviewService,
  getManagedProductReviewsService,
  getPendingProductReviewsService,
  getProductReviewsService,
  moderateProductReviewService,
} from '../../services/catalog/product-reviews.service';

import { getProductStockMovementsService } from '../../services/inventory/stock-movement-read.service';

import { sendSuccessResponse } from '../../utils/http/apiResponse';
import { httpError } from '../../utils/http/httpError';

import type { ValidatedResponse } from '../../types/http/validated-request';

//===============================================================

export async function getProductFilters(
  _req: Request,
  res: ValidatedResponse<unknown, unknown, ProductFiltersQuery>
): Promise<void> {
  const { query } = res.locals.validated;
  const data = await getProductFiltersService(query);

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getProducts(
  req: Request,
  res: ValidatedResponse<unknown, unknown, PublicProductsQuery>
): Promise<void> {
  const { query } = res.locals.validated;

  const data = await getProductsService(
    query,
    req.user?.role === USER_ROLES.CLIENT ? req.user.id : undefined
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getManagedProductStatistics(
  req: Request,
  res: ValidatedResponse
): Promise<void> {
  const data = await getManagedProductStatisticsService(
    {
      userId: req.user?.id ?? '',
      role: req.user?.role,
    },
    req.query.ownerCatalog === 'true'
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getManagedProducts(
  req: Request,
  res: ValidatedResponse<unknown, unknown, ManagedProductsQuery>
): Promise<void> {
  const { query } = res.locals.validated;

  const data = await getManagedProductsService(
    query,
    {
      userId: req.user?.id ?? '',
      role: req.user?.role,
    },
    { includeOffers: true }
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getManagedProductFilters(
  req: Request,
  res: ValidatedResponse<unknown, unknown, ProductFiltersQuery>
): Promise<void> {
  const data = await getManagedProductFiltersService(
    res.locals.validated.query,
    req.user?.id ?? ''
  );

  res.setHeader('Cache-Control', 'private, no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getManagedProductPhoto(
  req: Request,

  res: ValidatedResponse<
    unknown,
    { productId: string; mediaId: string; size: 'thumb' | 'medium' | 'large' }
  >
): Promise<void> {
  const { productId, mediaId, size } = res.locals.validated.params;

  const bytes = await getManagedProductPhotoService(
    productId,
    mediaId,
    size,
    req.user?.id ?? ''
  );

  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Content-Disposition', 'inline');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(HTTP_STATUS.OK).send(bytes);
}

//===============================================================

export async function getManagedProductDetails(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;

  const data = await getManagedProductDetailsService(
    productId,
    {
      userId: req.user?.id ?? '',
      role: req.user?.role,
    },
    req.query.ownerCatalog === 'true'
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getManagedProductReviews(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;

  const data = await getManagedProductReviewsService(
    productId,
    { userId: req.user?.id ?? '', role: req.user?.role },
    req.query.ownerCatalog === 'true'
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getFavoriteProductIds(
  req: Request,
  res: ValidatedResponse
): Promise<void> {
  const data = await getFavoriteProductIdsService(req.user?.id ?? '');

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getFavoriteProducts(
  req: Request,
  res: ValidatedResponse<unknown, unknown, PublicProductsQuery>
): Promise<void> {
  const { query } = res.locals.validated;
  const data = await getFavoriteProductsService(query, req.user?.id ?? '');

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getProductDetails(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;

  const data = await getProductDetailsService(
    productId,
    req.user?.role === USER_ROLES.CLIENT ? req.user.id : undefined
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getProductStockMovements(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams, ProductStockMovementsQuery>
): Promise<void> {
  const { productId } = res.locals.validated.params;
  const { pharmacyId } = res.locals.validated.query;

  const data = await getProductStockMovementsService(
    productId,
    req.user?.id ?? '',
    pharmacyId
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function addProductToMyPharmacy(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;

  if (req.query.ownerCatalog !== 'true') {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Products can only be added to or removed from the owner catalog.'
    );
  }

  const data = await addProductToOwnerCatalogService(
    productId,
    req.user?.id ?? ''
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function removeProductFromMyPharmacy(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;

  if (req.query.ownerProducts !== 'true') {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Products can only be added to or removed from the owner catalog.'
    );
  }

  const data = await removeProductFromOwnerCatalogService(
    productId,
    req.user?.id ?? ''
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getPendingProductReviews(
  _req: Request,
  res: ValidatedResponse<unknown, unknown, PendingProductReviewsQuery>
): Promise<void> {
  const { query } = res.locals.validated;
  const data = await getPendingProductReviewsService(query);

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function getProductReviews(
  _req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;
  const data = await getProductReviewsService(productId);

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function createProductReview(
  req: Request,
  res: ValidatedResponse<CreateProductReviewInput, ProductIdParams>
): Promise<void> {
  const { body, params } = res.locals.validated;

  const data = await createProductReviewService(params.productId, {
    userId: req.user?.id ?? '',
    userName: req.user?.name ?? 'Client',
    rating: body.rating,
    comment: body.comment,
  });

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.CREATED, data });
}

//===============================================================

export async function moderateProductReview(
  req: Request,
  res: ValidatedResponse<ModerateProductReviewInput, ProductReviewParams>
): Promise<void> {
  const { body, params } = res.locals.validated;

  const data = await moderateProductReviewService(
    params.productId,
    params.reviewId,
    {
      status: body.status,
      reason: body.reason,
      moderatorId: req.user?.id ?? '',
    }
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//===============================================================

export async function setFavoriteProduct(
  req: Request,
  res: ValidatedResponse<unknown, ProductIdParams>
): Promise<void> {
  const { productId } = res.locals.validated.params;

  const data = await setFavoriteProductService(
    productId,
    req.user?.id ?? '',
    req.method === 'PUT'
  );

  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
