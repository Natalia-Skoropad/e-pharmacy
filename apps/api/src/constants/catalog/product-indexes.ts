// Named replacements allow the partial unique index to be built and verified
// before the legacy full unique article index is removed.
export const PRODUCT_ARTICLE_INDEX_NAME = 'product_article_nonempty_unique';

export const PRODUCT_SOURCE_REQUEST_INDEX_NAME =
  'product_source_request_unique';

export const PRODUCT_LEGACY_ARTICLE_INDEX_NAME = 'article_1';

//===============================================================

export const PRODUCT_ARTICLE_PARTIAL_FILTER = { article: { $gt: '' } };

//===============================================================

export const PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER = {
  sourceRequestId: { $type: 'objectId' },
};
