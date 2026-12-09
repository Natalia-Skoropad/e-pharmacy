import { app } from './app';
import { env } from './config/env';
import { connectDB } from './db/connectDB';

import { Product } from './models/catalog/product.model';
import { reportProductDraftIndexState } from './services/catalog/product-draft-index-diagnostics';
import { logger } from './utils/logging/logger';

//===============================================================

async function startServer(): Promise<void> {
  await connectDB();

  // Let the current schema finish its normal index initialization before the
  // read-only check. A stale index is not repaired during server startup.
  try {
    await Product.init();
  } catch {
    logger.error('Product index initialization failed');
  }

  await reportProductDraftIndexState('startup');

  app.listen(env.PORT, () => {
    logger.info(`API is running on http://localhost:${env.PORT}`);
  });
}

//===============================================================

void startServer();
