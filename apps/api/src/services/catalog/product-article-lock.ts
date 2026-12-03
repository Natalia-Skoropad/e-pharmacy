import type { ClientSession } from 'mongoose';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { PRODUCT_REQUEST_ERROR_CODES } from '../../constants/catalog/product-request';

import {
  PRODUCT_REQUEST_ARTICLE_PATTERN,
  PRODUCT_REQUEST_LIMITS,
} from '../../constants/catalog/product-request-validation';

import { httpError } from '../../utils/http/httpError';
import { hasMongoDuplicateKeyCode } from '../../utils/database/mongoError';

import { ProductArticleGuard } from '../../models/catalog/productArticleGuard.model';

//===================================================================

/** Normalize only valid articles. Empty draft articles have no lock. */
export function getProductArticleLockKeys(
  articles: readonly (string | undefined)[]
): string[] {
  const keys = new Set<string>();

  for (const article of articles) {
    if (article === undefined || article === '') continue;

    const normalized = article.toUpperCase();

    if (
      normalized.length > PRODUCT_REQUEST_LIMITS.articleMax ||
      !PRODUCT_REQUEST_ARTICLE_PATTERN.test(normalized)
    ) {
      throw new Error('Invalid product article lock key.');
    }

    keys.add(normalized);
  }

  return [...keys].sort();
}

//===================================================================

/**
 * All Product and ProductRequest article-changing writers must use this in
 * the SAME transaction, before authoritative conflict reads. On a concurrent
 * first insertion, E11000 requires abort/retry of the entire transaction (or
 * a 409); never proceed without the lock. Wiring all writers is 15.5/15.7.
 */
export async function lockProductArticles(
  session: ClientSession,
  articles: readonly (string | undefined)[]
): Promise<void> {
  if (!session.inTransaction())
    throw new Error('Article locks require an active transaction.');

  for (const article of getProductArticleLockKeys(articles)) {
    try {
      await ProductArticleGuard.updateOne(
        { _id: article },
        { $inc: { revision: 1 } },
        { upsert: true, session }
      );
    } catch (error) {
      if (hasMongoDuplicateKeyCode(error)) {
        throw httpError(
          HTTP_STATUS.CONFLICT,
          'Another operation is changing this article. Refresh and try again.',
          undefined,
          PRODUCT_REQUEST_ERROR_CODES.ARTICLE_CONFLICT
        );
      }

      throw error;
    }
  }
}
