import { Router } from 'express';
import { z } from 'zod';

import {
  addProductToMyPharmacy,
  createProductReview,
  getFavoriteProductIds,
  getFavoriteProducts,
  getPendingProductReviews,
  getManagedProductDetails,
  getManagedProductPhoto,
  getManagedProductFilters,
  getManagedProductReviews,
  getManagedProductStatistics,
  getManagedProducts,
  moderateProductReview,
  removeProductFromMyPharmacy,
  getProductDetails,
  getProductFilters,
  getProductReviews,
  getProductStockMovements,
  getProducts,
  setFavoriteProduct,
} from '../../controllers/catalog/product.controller';

import { USER_ROLES } from '../../constants/auth/auth';

import {
  authenticate,
  optionalAuthenticate,
} from '../../middlewares/auth/auth.middleware';

import { reviewRateLimit } from '../../middlewares/security/rateLimit.middleware';
import { authorizeRoles } from '../../middlewares/auth/role.middleware';
import { validate } from '../../middlewares/http/validate.middleware';

import {
  createProductReviewSchema,
  moderateProductReviewSchema,
  pendingProductReviewsQuerySchema,
  productFiltersQuerySchema,
  productIdParamsSchema,
  productStockMovementsQuerySchema,
  productReviewParamsSchema,
  managedProductsQuerySchema,
  publicProductsQuerySchema,
} from '../../schemas/catalog/product.schema';

import { ctrlWrapper } from '../../utils/http/ctrlWrapper';

//===============================================================

export const productRoutes = Router();

//===============================================================

productRoutes.get(
  '/',
  optionalAuthenticate,

  validate({
    query: publicProductsQuerySchema,
  }),

  ctrlWrapper(getProducts)
);

//=================================================================================

productRoutes.get(
  '/filters',
  validate({ query: productFiltersQuerySchema }),
  ctrlWrapper(getProductFilters)
);

//=================================================================================

productRoutes.get(
  '/management',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY, USER_ROLES.ADMIN),
  validate({ query: managedProductsQuerySchema }),
  ctrlWrapper(getManagedProducts)
);

//=================================================================================

productRoutes.get(
  '/management/statistics',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY),
  ctrlWrapper(getManagedProductStatistics)
);

//=================================================================================

productRoutes.get(
  '/management/filters',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY),
  validate({ query: productFiltersQuerySchema }),
  ctrlWrapper(getManagedProductFilters)
);

//=================================================================================

productRoutes.get(
  '/management/:productId',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY, USER_ROLES.ADMIN),
  validate({ params: productIdParamsSchema }),
  ctrlWrapper(getManagedProductDetails)
);

//=================================================================================

productRoutes.get(
  '/management/:productId/photo/:mediaId/:size',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY),

  validate({
    params: z
      .object({
        productId: z.string().regex(/^[a-f0-9]{24}$/),
        mediaId: z.string().regex(/^[a-f0-9]{24}$/),
        size: z.enum(['thumb', 'medium', 'large']),
      })
      .strict(),
  }),

  ctrlWrapper(getManagedProductPhoto)
);

//=================================================================================

productRoutes.get(
  '/management/:productId/reviews',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY, USER_ROLES.ADMIN),
  validate({ params: productIdParamsSchema }),
  ctrlWrapper(getManagedProductReviews)
);

//=================================================================================

productRoutes.get(
  '/favorites/ids',
  authenticate,
  authorizeRoles(USER_ROLES.CLIENT),
  ctrlWrapper(getFavoriteProductIds)
);

//=================================================================================

productRoutes.get(
  '/favorites',
  authenticate,
  authorizeRoles(USER_ROLES.CLIENT),

  validate({
    query: publicProductsQuerySchema,
  }),

  ctrlWrapper(getFavoriteProducts)
);

//=================================================================================

productRoutes.get(
  '/reviews/pending',
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),

  validate({
    query: pendingProductReviewsQuerySchema,
  }),

  ctrlWrapper(getPendingProductReviews)
);

//=================================================================================

productRoutes.post(
  '/:productId/my-pharmacy',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY),

  validate({
    params: productIdParamsSchema,
  }),

  ctrlWrapper(addProductToMyPharmacy)
);

//=================================================================================

productRoutes.delete(
  '/:productId/my-pharmacy',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY),

  validate({
    params: productIdParamsSchema,
  }),

  ctrlWrapper(removeProductFromMyPharmacy)
);

//=================================================================================

productRoutes.get(
  '/:productId/stock-movements',
  authenticate,
  authorizeRoles(USER_ROLES.PHARMACY),

  validate({
    params: productIdParamsSchema,
    query: productStockMovementsQuerySchema,
  }),

  ctrlWrapper(getProductStockMovements)
);

//=================================================================================

productRoutes.get(
  '/:productId/reviews',

  validate({
    params: productIdParamsSchema,
  }),

  ctrlWrapper(getProductReviews)
);

//=================================================================================

productRoutes.post(
  '/:productId/reviews',
  reviewRateLimit,
  authenticate,
  authorizeRoles(USER_ROLES.CLIENT),

  validate({
    params: productIdParamsSchema,
    body: createProductReviewSchema,
  }),

  ctrlWrapper(createProductReview)
);

//=================================================================================

productRoutes.patch(
  '/:productId/reviews/:reviewId/moderation',
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),

  validate({
    params: productReviewParamsSchema,
    body: moderateProductReviewSchema,
  }),

  ctrlWrapper(moderateProductReview)
);

//=================================================================================

productRoutes.put(
  '/:productId/favorite',
  authenticate,
  authorizeRoles(USER_ROLES.CLIENT),

  validate({
    params: productIdParamsSchema,
  }),

  ctrlWrapper(setFavoriteProduct)
);

//=================================================================================

productRoutes.delete(
  '/:productId/favorite',
  authenticate,
  authorizeRoles(USER_ROLES.CLIENT),

  validate({
    params: productIdParamsSchema,
  }),

  ctrlWrapper(setFavoriteProduct)
);

//=================================================================================

productRoutes.get(
  '/:productId',
  optionalAuthenticate,

  validate({
    params: productIdParamsSchema,
  }),

  ctrlWrapper(getProductDetails)
);
