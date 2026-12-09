import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import sharp from 'sharp';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { MANAGED_PHOTO_MASTER_MAX_BYTES } from '../../constants/shared/validation';

import { httpError } from '../../utils/http/httpError';

import {
  reserveProductPhoto,
  isPublishedProductPhoto,
  removeUnreferencedProductPhoto,
} from './product-photo-lifecycle';

//===================================================================

// Uploaded media is immutable. Persist the master and presentation sizes as
// independent GridFS files, never as base64 in pharmacy/product documents.
export type ManagedPhotoSize = 'thumb' | 'medium' | 'large';

//===================================================================

const DIMENSIONS: Readonly<Record<ManagedPhotoSize, number>> = {
  thumb: 256,
  medium: 768,
  large: 1536,
};

//===================================================================

const MAX_UPLOAD_BYTES = MANAGED_PHOTO_MASTER_MAX_BYTES;
const MEDIA_ID = /^[a-f0-9]{24}$/;

//===================================================================

const DATA_URL =
  /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/i;

//===================================================================

type StoredFileId = InstanceType<typeof mongoose.mongo.ObjectId>;

//===================================================================

function bucket() {
  if (!mongoose.connection.db)
    throw new Error('Media database is not connected.');

  return new mongoose.mongo.GridFSBucket(mongoose.connection.db, {
    bucketName: 'mediaPhotos',
  });
}

//===================================================================

function parseDataUrl(dataUrl: string): Buffer {
  if (dataUrl.length > Math.ceil((MAX_UPLOAD_BYTES * 4) / 3) + 100) {
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Photo exceeds the 10 MB source limit.'
    );
  }

  const match = DATA_URL.exec(dataUrl);

  if (!match)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Expected a JPEG, PNG or WebP photo.'
    );

  const bytes = Buffer.from(match[2], 'base64');

  if (!bytes.length || bytes.length > MAX_UPLOAD_BYTES) {
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Photo exceeds the 10 MB source limit.'
    );
  }

  return bytes;
}

//===================================================================

function mediaName(id: string, size: ManagedPhotoSize | 'master'): string {
  return `${id}-${size}`;
}

//===================================================================

function publicUrl(id: string): string {
  return `/api/media/${id}/large`;
}

//===================================================================

async function writeFile(
  id: string,
  size: ManagedPhotoSize | 'master',
  bytes: Buffer,
  mimeType: string,
  privatePhoto: boolean,
  fileId?: StoredFileId
): Promise<StoredFileId> {
  const options = {
    metadata: {
      photoId: id,
      size,
      contentType: mimeType,

      ...(privatePhoto ? { privateProductPhoto: true } : {}),
    },
  };

  const mediaBucket = bucket();

  const stream = fileId
    ? mediaBucket.openUploadStreamWithId(fileId, mediaName(id, size), options)
    : mediaBucket.openUploadStream(mediaName(id, size), options);

  await new Promise<void>((resolve, reject) => {
    stream.once('finish', resolve);
    stream.once('error', reject);
    stream.end(bytes);
  });

  return stream.id as StoredFileId;
}

//===================================================================

/**
 * Sharp decodes the source once per derivative, keeps the original master,
 * strips EXIF/GPS from public variants and respects orientation. No upscaling.
 * A 96-bit random ID prevents enumerable filenames for pending/unpublished art.
 */
export async function storeManagedPhoto(
  dataUrl: string,
  privatePhoto = false
): Promise<{ url: string; size: number }> {
  const original = parseDataUrl(dataUrl);

  let metadata: sharp.Metadata;

  try {
    metadata = await sharp(original, {
      limitInputPixels: 30_000_000,
    }).metadata();
  } catch {
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Invalid or unsupported image.');
  }

  if (!['jpeg', 'png', 'webp'].includes(metadata.format ?? '')) {
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Unsupported image encoding.');
  }

  if (
    !metadata.width ||
    !metadata.height ||
    metadata.width * metadata.height > 30_000_000
  ) {
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Invalid image dimensions.');
  }

  const id = randomBytes(12).toString('hex');
  const uploaded: StoredFileId[] = [];

  const reservedIds = privatePhoto
    ? Array.from({ length: 4 }, () => new mongoose.mongo.ObjectId())
    : [];

  if (privatePhoto) await reserveProductPhoto(id, reservedIds);

  let largeBytes = 0;

  try {
    const masterMime =
      metadata.format === 'jpeg'
        ? 'image/jpeg'
        : metadata.format === 'png'
          ? 'image/png'
          : 'image/webp';

    uploaded.push(
      await writeFile(
        id,
        'master',
        original,
        masterMime,
        privatePhoto,
        reservedIds[0]
      )
    );

    for (const size of ['thumb', 'medium', 'large'] as const) {
      const bytes = await sharp(original, { limitInputPixels: 30_000_000 })
        .rotate()
        .resize(DIMENSIONS[size], DIMENSIONS[size], {
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({
          quality: size === 'thumb' ? 78 : size === 'medium' ? 82 : 86,
          effort: 4,
        })
        .toBuffer();

      uploaded.push(
        await writeFile(
          id,
          size,
          bytes,
          'image/webp',
          privatePhoto,
          reservedIds[uploaded.length]
        )
      );

      if (size === 'large') largeBytes = bytes.length;
    }

    return { url: publicUrl(id), size: largeBytes };
  } catch (error) {
    // Partial failed uploads must not leave orphan files.
    if (privatePhoto) {
      // Keep a manifest if compensation fails; offline maintenance can retry.
      await Promise.allSettled([removeUnreferencedProductPhoto(id)]);
    } else {
      await Promise.allSettled(
        uploaded.map((fileId) => bucket().delete(fileId))
      );
    }

    throw error;
  }
}

//===================================================================

export async function readManagedPhoto(
  id: string,
  size: ManagedPhotoSize,
  privatePhoto = false
): Promise<Buffer | null> {
  if (!MEDIA_ID.test(id) || !(size in DIMENSIONS)) return null;

  const mediaBucket = bucket();

  let [file] = await mediaBucket
    .find({
      filename: mediaName(id, size),
      'metadata.privateProductPhoto': privatePhoto ? true : { $ne: true },
    })
    .limit(1)
    .toArray();

  // Only an explicitly committed publication can expose staged variants.
  // Existing public GridFS files retain their original fast path.
  if (!file && !privatePhoto && (await isPublishedProductPhoto(id))) {
    [file] = await mediaBucket
      .find({
        filename: mediaName(id, size),
        'metadata.privateProductPhoto': true,
      })
      .limit(1)
      .toArray();
  }

  if (!file) return null;

  const pieces: Buffer[] = [];

  for await (const chunk of mediaBucket.openDownloadStream(file._id)) {
    pieces.push(Buffer.from(chunk));
  }

  return Buffer.concat(pieces);
}

//===================================================================

export function isManagedPhotoUrl(url: string): boolean {
  return /^\/api\/media\/[a-f0-9]{24}\/(?:thumb|medium|large)$/.test(url);
}

//===================================================================

/** Only private Product media can be removed by this cleanup path. */
export async function removePrivateProductPhoto(id: string): Promise<void> {
  await removeUnreferencedProductPhoto(id);
}

//===================================================================

// New draft IDs have never been public. Copy the trusted private master to a
// fresh immutable ID instead of making any previously known draft URL public.
export async function copyPrivateProductPhoto(
  id: string,
  mimeType: string,
  expectedSize: number
): Promise<string> {
  return (await copyProductPhotoMaster(id, mimeType, expectedSize, true))
    .mediaId;
}

//===================================================================

/** Copy a trusted public request photo into a new private ID, returning master metadata. */
export async function copyPublicRequestPhoto(
  id: string,
  mimeType: string,
  expectedSize: number
): Promise<{ mediaId: string; type: string; size: number }> {
  return copyProductPhotoMaster(id, mimeType, expectedSize, false);
}

//===================================================================

async function copyProductPhotoMaster(
  id: string,
  mimeType: string,
  expectedSize: number,
  privateSource: boolean
): Promise<{ mediaId: string; type: string; size: number }> {
  if (
    !MEDIA_ID.test(id) ||
    !['image/jpeg', 'image/png', 'image/webp'].includes(mimeType) ||
    !Number.isSafeInteger(expectedSize) ||
    expectedSize < 1 ||
    expectedSize > MAX_UPLOAD_BYTES
  )
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Invalid saved product photo.');

  const mediaBucket = bucket();

  const [master] = await mediaBucket
    .find({
      filename: mediaName(id, 'master'),
      'metadata.photoId': id,
      'metadata.privateProductPhoto': privateSource ? true : { $ne: true },
      ...(privateSource ? { 'metadata.contentType': mimeType } : {}),
    })
    .limit(1)
    .toArray();

  const masterType: unknown = master?.metadata?.contentType;

  if (
    !master ||
    master.length < 1 ||
    master.length > MAX_UPLOAD_BYTES ||
    (masterType !== 'image/jpeg' &&
      masterType !== 'image/png' &&
      masterType !== 'image/webp')
  )
    throw httpError(HTTP_STATUS.BAD_REQUEST, 'Saved product photo is missing.');

  // Legacy request records describe the original; managed uploads from the
  // Pharmacy editor describe the large WebP derivative instead. Verify either
  // representation against the same public photo ID, never an unrelated file.
  const matchesMaster =
    masterType === mimeType && master.length === expectedSize;

  if (!matchesMaster) {
    const [large] =
      !privateSource && mimeType === 'image/webp'
        ? await mediaBucket
            .find({
              filename: mediaName(id, 'large'),
              'metadata.photoId': id,
              'metadata.privateProductPhoto': { $ne: true },
              'metadata.contentType': 'image/webp',
              length: expectedSize,
            })
            .limit(1)
            .toArray()
        : [];

    if (!large)
      throw httpError(
        HTTP_STATUS.BAD_REQUEST,
        'Saved product photo is missing.'
      );
  }

  const pieces: Buffer[] = [];

  for await (const chunk of mediaBucket.openDownloadStream(master._id))
    pieces.push(Buffer.from(chunk));

  const bytes = Buffer.concat(pieces);

  if (bytes.length !== master.length)
    throw httpError(
      HTTP_STATUS.BAD_REQUEST,
      'Saved product photo is incomplete.'
    );

  const copy = await storeManagedPhoto(
    `data:${masterType};base64,${bytes.toString('base64')}`,
    true
  );

  return {
    mediaId: copy.url.split('/')[3],
    type: masterType,
    size: bytes.length,
  };
}
