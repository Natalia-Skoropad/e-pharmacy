import { Types, type ClientSession } from 'mongoose';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { PRODUCT_REQUEST_ERROR_CODES } from '../../constants/catalog/product-request';

import { Product } from '../../models/catalog/product.model';
import { ProductRequest } from '../../models/catalog/productRequest.model';

import { httpError } from '../../utils/http/httpError';

//===============================================================

export async function getArticleConflict(
  article: string,
  excludeRequestId?: string,
  session?: ClientSession,
  excludeProductId?: string,
  allowOwnApprovedRequest = false
): Promise<string | null> {
  const normalizedArticle = article.trim().toUpperCase();

  if (!normalizedArticle) return null;

  const requestFilter: Record<string, unknown> = {
    article: normalizedArticle,
    status: { $ne: 'rejected' },
  };

  if (excludeRequestId && Types.ObjectId.isValid(excludeRequestId)) {
    requestFilter._id = { $ne: new Types.ObjectId(excludeRequestId) };
  }

  // A published product and its own approved request are one historic relation.
  // Do not exempt pending requests or any request linked to a different product.
  if (excludeProductId && allowOwnApprovedRequest) {
    requestFilter.$nor = [
      { status: 'approved', productId: new Types.ObjectId(excludeProductId) },
    ];
  }

  const productQuery = Product.exists({
    $or: [
      { article: normalizedArticle },
      { 'pendingPublication.article': normalizedArticle },
    ],

    ...(excludeProductId
      ? { _id: { $ne: new Types.ObjectId(excludeProductId) } }
      : {}),
  });

  const requestQuery = ProductRequest.exists(requestFilter);

  // A transaction session must not run operations concurrently.
  const existingProduct = await (session
    ? productQuery.session(session)
    : productQuery);

  const existingRequest = await (session
    ? requestQuery.session(session)
    : requestQuery);

  if (existingProduct) {
    return 'A product with this article already exists in the global catalog.';
  }

  if (existingRequest) {
    return 'Another active product request already uses this article.';
  }

  return null;
}

//===============================================================

export async function assertArticleAvailable(
  article: string,
  excludeRequestId?: string,
  session?: ClientSession,
  excludeProductId?: string,
  allowOwnApprovedRequest = false
): Promise<void> {
  const conflict = await getArticleConflict(
    article,
    excludeRequestId,
    session,
    excludeProductId,
    allowOwnApprovedRequest
  );

  if (conflict) {
    throw httpError(
      HTTP_STATUS.CONFLICT,
      conflict,
      undefined,

      PRODUCT_REQUEST_ERROR_CODES.ARTICLE_CONFLICT
    );
  }
}

//===============================================================

// A pending source draft owns the moderation decision until it is activated or deleted.
export async function assertNoSourceDraft(
  id: string,
  session: ClientSession
): Promise<void> {
  if (
    await Product.exists({ sourceRequestId: id, status: 'new' }).session(
      session
    )
  )
    throw httpError(
      HTTP_STATUS.CONFLICT,
      'A New product already exists for this request. Delete the draft before changing the request.',
      undefined,
      PRODUCT_REQUEST_ERROR_CODES.APPROVAL_PRODUCT_CONFLICT
    );
}
