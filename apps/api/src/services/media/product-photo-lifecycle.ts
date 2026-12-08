import mongoose, { type ClientSession } from 'mongoose';

import { Product } from '../../models/catalog/product.model';

//===================================================================

// A durable manifest precedes every Product upload, including its chunk IDs.
// Publication is a Mongo document write in the same transaction as Product.
// Once published, immutable variants are retained for historical order snapshots.
type FileId = InstanceType<typeof mongoose.mongo.ObjectId>;

//===================================================================

type PhotoManifest = {
  _id: string;
  fileIds: FileId[];
  createdAt: Date;
  publishedAt?: Date;
  productId?: string;
};

//===================================================================

function database() {
  if (!mongoose.connection.db)
    throw new Error('Media database is not connected.');

  return mongoose.connection.db;
}

//===================================================================

function manifests() {
  return database().collection<PhotoManifest>('productPhotoManifests');
}

//===================================================================

export async function reserveProductPhoto(id: string, fileIds: FileId[]) {
  if (
    !/^[a-f0-9]{24}$/.test(id) ||
    !fileIds.length ||
    fileIds.length > 4 ||
    new Set(fileIds.map((fileId) => fileId.toHexString())).size !==
      fileIds.length
  )
    throw new Error('Invalid Product photo manifest.');

  await manifests().insertOne({ _id: id, fileIds, createdAt: new Date() });
}

//===================================================================

export async function publishProductPhoto(
  id: string,
  productId: string,
  session: ClientSession
) {
  const manifest = await manifests().findOne(
    { _id: id, publishedAt: { $exists: false } },
    { session }
  );

  if (!manifest || manifest.fileIds.length !== 4)
    throw new Error('Product photo manifest is missing.');

  const count = await database()
    .collection('mediaPhotos.files')
    .countDocuments(
      {
        _id: { $in: manifest.fileIds },
        'metadata.photoId': id,
        'metadata.privateProductPhoto': true,
      },
      { session }
    );

  if (count !== 4) throw new Error('Product photo variants are incomplete.');

  const result = await manifests().updateOne(
    { _id: id, publishedAt: { $exists: false } },
    { $set: { productId, publishedAt: new Date() } },
    { session }
  );

  if (result.matchedCount !== 1)
    throw new Error('Product photo publication conflict.');
}

//===================================================================

export async function isPublishedProductPhoto(id: string): Promise<boolean> {
  return Boolean(
    await manifests().findOne(
      { _id: id, publishedAt: { $type: 'date' } },
      { projection: { _id: 1 } }
    )
  );
}

//===================================================================

async function hasProductReference(id: string): Promise<boolean> {
  return Boolean(
    await Product.exists({
      $or: [
        { 'productImage.mediaId': id },
        { 'pendingPublication.productImage.mediaId': id },
        {
          imageUrl: {
            $in: ['thumb', 'medium', 'large'].map(
              (size) => `/api/media/${id}/${size}`
            ),
          },
        },
      ],
    })
  );
}

//===================================================================

/** Only for unreferenced private media after a known outcome, or stopped writers.
 * Never deletes a public photo, even if the current Product no longer refers to it. */
export async function removeUnreferencedProductPhoto(
  id: string
): Promise<boolean> {
  if (!/^[a-f0-9]{24}$/.test(id)) return false;

  if ((await isPublishedProductPhoto(id)) || (await hasProductReference(id)))
    return false;

  const db = database();
  const manifest = await manifests().findOne({ _id: id });

  if (manifest && Object.hasOwn(manifest, 'publishedAt')) return false;

  const bucket = new mongoose.mongo.GridFSBucket(db, {
    bucketName: 'mediaPhotos',
  });

  const files = await bucket
    .find({
      'metadata.photoId': id,
      'metadata.privateProductPhoto': true,
    })
    .toArray();

  // Manifest IDs also include streams interrupted before their files document
  // was written. Do not delete unrelated or public files on a mismatched manifest.
  const ids = manifest?.fileIds ?? files.map((file) => file._id);

  for (const fileId of ids) {
    const file = await db
      .collection('mediaPhotos.files')
      .findOne({ _id: fileId });

    if (
      file &&
      (file.metadata?.photoId !== id ||
        file.metadata?.privateProductPhoto !== true)
    )
      throw new Error('Product photo manifest does not match stored file.');
  }

  // Upgrade Stage 15.5a orphans to a durable manifest before deleting files.
  // Otherwise interruption after files deletion would lose the chunk IDs.
  if (!manifest && ids.length) await reserveProductPhoto(id, ids);

  for (const fileId of ids) {
    // Keep manifest until both collections are clean, so interruption is retryable.
    await db.collection('mediaPhotos.files').deleteOne({ _id: fileId });
    await db.collection('mediaPhotos.chunks').deleteMany({ files_id: fileId });
  }

  await manifests().deleteOne({ _id: id, publishedAt: { $exists: false } });

  return true;
}

//===================================================================

/** Offline maintenance only. Never scan or reclaim legacy public media. */
export async function reconcilePrivateProductPhotos(
  apply: boolean,
  cutoff: Date
) {
  const db = database();
  const candidates = new Set<string>();

  for await (const row of manifests().find({
    createdAt: { $lt: cutoff },
    publishedAt: { $exists: false },
  }))
    candidates.add(row._id);

  // Include private files written by Stage 15.5a, which had no manifest.
  const legacy = db.collection('mediaPhotos.files').find(
    {
      'metadata.privateProductPhoto': true,
      uploadDate: { $lt: cutoff },
    },
    { projection: { 'metadata.photoId': 1 } }
  );

  for await (const row of legacy) {
    const id: unknown = row.metadata?.photoId;

    if (typeof id === 'string' && /^[a-f0-9]{24}$/.test(id)) candidates.add(id);
  }

  let eligible = 0;
  let removed = 0;

  for (const id of candidates) {
    if ((await isPublishedProductPhoto(id)) || (await hasProductReference(id)))
      continue;

    const manifest = await manifests().findOne({ _id: id });

    if (
      manifest &&
      (Object.hasOwn(manifest, 'publishedAt') || manifest.createdAt >= cutoff)
    )
      continue;

    eligible++;

    if (apply && (await removeUnreferencedProductPhoto(id))) removed++;
  }

  return { candidates: candidates.size, eligible, removed };
}
