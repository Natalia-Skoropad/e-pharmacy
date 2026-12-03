import 'dotenv/config';
import mongoose from 'mongoose';

import {
  PRODUCT_ARTICLE_INDEX_NAME,
  PRODUCT_ARTICLE_PARTIAL_FILTER,
  PRODUCT_LEGACY_ARTICLE_INDEX_NAME,
  PRODUCT_SOURCE_REQUEST_INDEX_NAME,
  PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER,
} from '../../../constants/catalog/product-indexes';

import {
  PRODUCT_REQUEST_ARTICLE_PATTERN,
  PRODUCT_REQUEST_LIMITS,
} from '../../../constants/catalog/product-request-validation';

//===================================================================

async function main(): Promise<void> {
  const args = process.argv.slice(2);

  const allowedArgs = [
    '--test-db',
    '--apply',
    '--maintenance-approved',
    '--production-approved',
  ];

  if (args.some((arg) => !allowedArgs.includes(arg)))
    throw new Error('Unknown migration argument.');

  const testDatabase = args.includes('--test-db');
  const apply = args.includes('--apply');

  const uri = (
    testDatabase
      ? process.env.E_PHARMACY_TEST_MONGODB_URI
      : process.env.MONGODB_URI
  )?.trim();

  if (!uri) throw new Error('Selected MongoDB URI is required.');

  if (testDatabase && uri === process.env.MONGODB_URI?.trim())
    throw new Error('Test URI must not equal application URI.');

  if (apply && !args.includes('--maintenance-approved'))
    throw new Error('Stop writers and confirm a backup before applying.');

  if (apply && !testDatabase && !args.includes('--production-approved'))
    throw new Error('Application database requires explicit approval.');

  await mongoose.connect(uri, {
    autoIndex: false,
    autoCreate: false,
    serverSelectionTimeoutMS: 10_000,
  });

  try {
    const db = mongoose.connection.db;

    if (!db) throw new Error('Database connection unavailable.');

    const products = db.collection('products');

    const exists = await db
      .listCollections({ name: 'products' }, { nameOnly: true })
      .hasNext();

    const indexes = exists ? await products.indexes() : [];

    const articleIndexes = indexes.filter(
      (index) => index.key.article === 1 && Object.keys(index.key).length === 1
    );

    const legacy = indexes.find(
      (index) => index.name === PRODUCT_LEGACY_ARTICLE_INDEX_NAME
    );

    const expectedLegacy =
      !legacy ||
      (legacy.key.article === 1 &&
        Object.keys(legacy.key).length === 1 &&
        legacy.unique === true &&
        !legacy.partialFilterExpression &&
        !legacy.sparse &&
        !legacy.collation);

    const unexpectedArticleIndexes = articleIndexes.filter(
      (index) =>
        index.name !== PRODUCT_ARTICLE_INDEX_NAME &&
        index.name !== PRODUCT_LEGACY_ARTICLE_INDEX_NAME &&
        index.unique
    );

    const expected: Array<{
      name: string;
      key: Record<string, 1>;
      filter: Record<string, unknown>;
    }> = [
      {
        name: PRODUCT_ARTICLE_INDEX_NAME,
        key: { article: 1 as const },
        filter: PRODUCT_ARTICLE_PARTIAL_FILTER,
      },
      {
        name: PRODUCT_SOURCE_REQUEST_INDEX_NAME,
        key: { sourceRequestId: 1 as const },
        filter: PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER,
      },
    ];

    function isReady(
      index: (typeof indexes)[number] | undefined,
      spec: (typeof expected)[number]
    ): boolean {
      return Boolean(
        index?.unique === true &&
        !index.sparse &&
        !index.collation &&
        JSON.stringify(index.key) === JSON.stringify(spec.key) &&
        JSON.stringify(index.partialFilterExpression) ===
          JSON.stringify(spec.filter)
      );
    }

    const mismatchedIndexes = expected.filter((spec) => {
      const existing = indexes.find((index) => index.name === spec.name);

      return existing && !isReady(existing, spec);
    });

    // Preview is deliberately read-only. No normalization/backfill: collisions
    // and malformed legacy records must be resolved with a separate decision.
    const invalid = {
      status: 0,
      missingArticle: 0,
      nullArticle: 0,
      emptyArticle: 0,
      invalidArticle: 0,
      publishedWithoutArticle: 0,
      publishedWithoutCategory: 0,
      invalidSource: 0,
    };

    const normalizedArticles = new Set<string>();

    let normalizedCollisions = 0;

    for await (const product of products.find(
      {},
      {
        projection: {
          article: 1,
          status: 1,
          categoryId: 1,
          sourceRequestId: 1,
        },
      }
    )) {
      const article: unknown = product.article;

      if (!['new', 'active', 'blocked'].includes(product.status))
        invalid.status++;

      if (article === undefined) invalid.missingArticle++;
      else if (article === null) invalid.nullArticle++;
      else if (article === '') invalid.emptyArticle++;
      else if (
        typeof article !== 'string' ||
        article.length > PRODUCT_REQUEST_LIMITS.articleMax ||
        !PRODUCT_REQUEST_ARTICLE_PATTERN.test(article)
      )
        invalid.invalidArticle++;

      if (typeof article === 'string' && article.trim()) {
        const normalized = article.trim().toUpperCase();

        if (normalizedArticles.has(normalized)) normalizedCollisions++;

        normalizedArticles.add(normalized);
      }

      if (product.status !== 'new') {
        if (typeof article !== 'string' || !article.trim())
          invalid.publishedWithoutArticle++;

        if (!(product.categoryId instanceof mongoose.mongo.ObjectId))
          invalid.publishedWithoutCategory++;
      }

      if (
        product.sourceRequestId !== undefined &&
        !(product.sourceRequestId instanceof mongoose.mongo.ObjectId)
      )
        invalid.invalidSource++;
    }

    const duplicateSources = await products
      .aggregate([
        { $match: PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER },
        { $group: { _id: '$sourceRequestId', count: { $sum: 1 } } },
        { $match: { count: { $gt: 1 } } },
        { $limit: 1 },
      ])
      .hasNext();

    const inconsistentSources = await products
      .aggregate([
        { $match: PRODUCT_SOURCE_REQUEST_PARTIAL_FILTER },
        {
          $lookup: {
            from: 'productrequests',
            localField: 'sourceRequestId',
            foreignField: '_id',
            as: 'source',
          },
        },
        { $unwind: { path: '$source', preserveNullAndEmptyArrays: true } },
        {
          $match: {
            $expr: {
              $not: [
                {
                  $or: [
                    {
                      $and: [
                        { $eq: ['$status', 'new'] },
                        { $eq: ['$source.status', 'on_moderation'] },
                        { $ne: ['$source.reviewState', 'changes_requested'] },
                        {
                          $eq: [{ $ifNull: ['$source.productId', null] }, null],
                        },
                      ],
                    },
                    {
                      $and: [
                        { $in: ['$status', ['active', 'blocked']] },
                        { $eq: ['$source.status', 'approved'] },
                        { $eq: ['$source.productId', '$_id'] },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
        { $limit: 1 },
      ])
      .hasNext();

    // Existing cross-collection matches may need a later business decision.
    // Report them without changing either collection or silently approving requests.
    const crossCollectionConflicts = await products
      .aggregate([
        { $match: PRODUCT_ARTICLE_PARTIAL_FILTER },
        {
          $lookup: {
            from: 'productrequests',
            localField: 'article',
            foreignField: 'article',
            as: 'requests',
          },
        },
        { $unwind: '$requests' },
        {
          $match: {
            'requests.status': { $ne: 'rejected' },
            $expr: {
              $not: [
                {
                  $or: [
                    {
                      $and: [
                        { $eq: ['$status', 'new'] },
                        { $eq: ['$sourceRequestId', '$requests._id'] },
                      ],
                    },
                    {
                      $and: [
                        { $eq: ['$requests.status', 'approved'] },
                        { $eq: ['$requests.productId', '$_id'] },
                      ],
                    },
                  ],
                },
              ],
            },
          },
        },
        { $count: 'count' },
      ])
      .next();

    const ready =
      !legacy &&
      expected.every((spec) =>
        isReady(
          indexes.find((index) => index.name === spec.name),
          spec
        )
      );

    console.log(
      JSON.stringify({
        database: db.databaseName,
        target: testDatabase ? 'test' : 'application',
        mode: apply ? 'apply' : 'preview',
        ready,

        indexes: indexes.map(
          ({ name, key, unique, partialFilterExpression }) => ({
            name,
            key,
            unique,
            partialFilterExpression,
          })
        ),

        invalid,
        normalizedCollisions,
        duplicateSources,
        inconsistentSources,
        crossCollectionConflicts: crossCollectionConflicts?.count ?? 0,

        unexpectedArticleIndexes: unexpectedArticleIndexes.map(
          (index) => index.name
        ),

        mismatchedIndexes: mismatchedIndexes.map((spec) => spec.name),
        expectedLegacy,
      })
    );

    if (
      !expectedLegacy ||
      unexpectedArticleIndexes.length ||
      mismatchedIndexes.length ||
      invalid.status ||
      invalid.nullArticle ||
      invalid.emptyArticle ||
      invalid.invalidArticle ||
      invalid.publishedWithoutArticle ||
      invalid.publishedWithoutCategory ||
      invalid.invalidSource ||
      normalizedCollisions ||
      duplicateSources ||
      inconsistentSources
    ) {
      throw new Error(
        'Legacy data or unexpected index specification requires manual review; no index changes made.'
      );
    }

    if (!apply || ready) return;

    // Build both replacements before dropping anything. On unsupported MongoDB
    // versions or build failure the original index remains in place.
    for (const spec of expected) {
      if (
        !isReady(
          indexes.find((index) => index.name === spec.name),
          spec
        )
      ) {
        await products.createIndex(spec.key, {
          name: spec.name,
          unique: true,
          partialFilterExpression: spec.filter,
        });
      }
    }

    const built = await products.indexes();

    if (
      !expected.every((spec) =>
        isReady(
          built.find((index) => index.name === spec.name),
          spec
        )
      )
    )
      throw new Error(
        'Replacement indexes not verified; legacy index retained.'
      );

    if (legacy) await products.dropIndex(PRODUCT_LEGACY_ARTICLE_INDEX_NAME);

    const finalIndexes = await products.indexes();

    if (
      finalIndexes.some(
        (index) => index.name === PRODUCT_LEGACY_ARTICLE_INDEX_NAME
      ) ||
      !expected.every((spec) =>
        isReady(
          finalIndexes.find((index) => index.name === spec.name),
          spec
        )
      )
    )
      throw new Error('Index verification failed.');
    console.log(
      JSON.stringify({ migration: 'product-draft-index', status: 'ready' })
    );
  } finally {
    await mongoose.disconnect();
  }
}

//===================================================================

main().catch((error: unknown) => {
  // Never print raw connection errors: they can contain credentials.
  const failure = error as { name?: string; code?: string | number };

  console.error(
    JSON.stringify({
      migration: 'product-draft-index',
      status: 'failed',
      type: failure.name ?? 'Error',
      code: failure.code ?? null,
    })
  );

  process.exitCode = 1;
});
