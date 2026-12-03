import type { Request } from 'express';

import { HTTP_STATUS } from '../../constants/http/httpStatus';

import { getAdminProductAccess } from '../../services/admin/catalog/admin-product-access';
import { getPublicProductCategoriesService } from '../../services/catalog/product-category.service';

import type { ValidatedResponse } from '../../types/http/validated-request';
import { sendSuccessResponse } from '../../utils/http/apiResponse';

//===============================================================

export function getAdminProductAccessByAdmin(
  req: Request,
  res: ValidatedResponse
): void {
  res.setHeader('Cache-Control', 'no-store');

  sendSuccessResponse({
    res,
    statusCode: HTTP_STATUS.OK,
    data: getAdminProductAccess(req.adminAuthorization),
  });
}

//===============================================================

export async function getAdminProductCategoriesByAdmin(
  _req: Request,
  res: ValidatedResponse
): Promise<void> {
  const data = await getPublicProductCategoriesService();

  res.setHeader('Cache-Control', 'no-store');
  sendSuccessResponse({ res, statusCode: HTTP_STATUS.OK, data });
}
