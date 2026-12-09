import { Product } from '../../models/catalog/product.model';

import { inspectProductDraftIndexes } from '../../utils/catalog/product-draft-indexes';
import { logger } from '../../utils/logging/logger';

//===================================================================

/** Read only. Never repair or drop indexes from the running application.
 * The approved maintenance migration owns all legacy-index removal. */
export async function reportProductDraftIndexState(
  trigger: 'startup' | 'draft-conflict',
  requestId?: string
): Promise<void> {
  const context = {
    trigger,
    requestId,
    database: Product.db.name,
    collection: Product.collection.name,
  };

  try {
    const state = inspectProductDraftIndexes(
      await Product.collection.indexes()
    );

    const meta = { ...context, ...state };

    if (!state.ready || trigger === 'draft-conflict') {
      logger.error('Product draft index verification', meta);
    } else {
      logger.info('Product draft indexes ready', meta);
    }
  } catch {
    // Do not log raw database errors, connection strings or document data.
    logger.error('Product draft index verification unavailable', context);
  }
}
