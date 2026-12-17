import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import type { ValidatedResponse } from '../../types/http/validated-request';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

import type {
  AdminProductReadQuery,
  AdminProductSalesQuery,
  AdminProductPharmaciesQuery,
  AdminProductStatisticsQuery,
} from '../../schemas/catalog/admin-product-read.schema';

import type {
  AdminProductClientsQuery,
  AdminClientOptionsQuery,
} from '../../schemas/clients/admin-client-read.schema';

import {
  listAdminProductClientsService,
  listAdminProductClientOptionsService,
} from '../../services/admin/clients/admin-client-read.service';

import {
  assertAdminProductOperation,
  getAdminProductAccess,
} from '../../services/admin/catalog/admin-product-access';

import {
  listAdminProductsService,
  getAdminProductStatisticsService,
  getAdminProductDetailService,
  listAdminProductCategoryOptions,
  listAdminProductPharmacyOptions,
} from '../../services/admin/catalog/admin-product-read.service';

import { getAdminProductPharmaciesService } from '../../services/admin/catalog/admin-product-pharmacies.service';
import { getAdminProductSalesService } from '../../services/admin/catalog/admin-product-sales.service';

//=================================================================================

type ReadResponse = ValidatedResponse<unknown, unknown, AdminProductReadQuery>;

//=================================================================================

function assertScopeAccess(req: Request, query: AdminProductStatisticsQuery) {
  if (query.ownerId)
    assertAdminProductOperation(req.adminAuthorization, 'canViewOwners');

  if (query.pharmacyId)
    assertAdminProductOperation(req.adminAuthorization, 'canViewPharmacies');
}

//=================================================================================

async function readList(req: Request, res: ReadResponse, optionsOnly: boolean) {
  const query = res.locals.validated.query;

  assertScopeAccess(req, query);

  const data = await listAdminProductsService(query, optionsOnly);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function listAdminProducts(req: Request, res: ReadResponse) {
  await readList(req, res, false);
}

//=================================================================================

export async function getAdminProductOptions(req: Request, res: ReadResponse) {
  await readList(req, res, true);
}

//=================================================================================

export async function getAdminProductStatistics(
  req: Request,
  res: ValidatedResponse<unknown, unknown, AdminProductStatisticsQuery>
) {
  const scope = res.locals.validated.query;

  assertScopeAccess(req, scope);

  const data = await getAdminProductStatisticsService(scope);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductDetail(
  req: Request,
  res: ValidatedResponse<unknown, { productId: string }>
) {
  const access = getAdminProductAccess(req.adminAuthorization);

  const data = await getAdminProductDetailService(
    res.locals.validated.params.productId,
    access.canViewRequests,
    access.canEdit,
    access.canActivateFromRequest,
    access.canDelete,
    access.canDeleteFromRequest,
    access.canViewActivity
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductCategoryOptions(
  req: Request,
  res: ReadResponse
) {
  const query = res.locals.validated.query;

  assertScopeAccess(req, query);

  const data = await listAdminProductCategoryOptions(query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductPharmacyOptions(
  req: Request,
  res: ReadResponse
) {
  assertScopeAccess(req, res.locals.validated.query);

  const data = await listAdminProductPharmacyOptions(
    res.locals.validated.query
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductSales(
  req: Request,
  res: ValidatedResponse<unknown, { productId: string }, AdminProductSalesQuery>
) {
  const { params, query } = res.locals.validated;

  assertScopeAccess(req, query);

  const data = await getAdminProductSalesService(params.productId, query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductPharmacies(
  req: Request,

  res: ValidatedResponse<
    unknown,
    { productId: string },
    AdminProductPharmaciesQuery
  >
) {
  const { params, query } = res.locals.validated;

  assertScopeAccess(req, query);

  const data = await getAdminProductPharmaciesService(params.productId, query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductClients(
  req: Request,

  res: ValidatedResponse<
    unknown,
    { productId: string },
    AdminProductClientsQuery
  >
) {
  const { params, query } = res.locals.validated;

  assertScopeAccess(req, query);

  const data = await listAdminProductClientsService(params.productId, query);

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}

//=================================================================================

export async function getAdminProductClientOptions(
  req: Request,

  res: ValidatedResponse<
    unknown,
    { productId: string },
    AdminClientOptionsQuery
  >
) {
  const { params, query } = res.locals.validated;

  assertScopeAccess(req, query);

  const data = await listAdminProductClientOptionsService(
    params.productId,
    query
  );

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
