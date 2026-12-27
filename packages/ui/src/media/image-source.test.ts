import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

import { chooseSeedImageSize, normalizeImageSource } from './image-source';

import {
  chooseManagedPhotoSize,
  isPublicManagedPhotoUrl,
} from './managed-photo-url';

import { PHOTO_PRESETS } from './photo-presets';

//===================================================================

test('normalizes absolute seed image URLs to the current application origin', () => {
  assert.equal(
    normalizeImageSource(
      'http://localhost:3000/images/seed/pharmacies/pharmacy-021.png'
    ),
    '/images/seed/pharmacies/pharmacy-021.png'
  );

  assert.equal(
    normalizeImageSource(
      'https://old-client.example.com/images/seed/pharmacies/pharmacy-001.png'
    ),
    '/images/seed/pharmacies/pharmacy-001.png'
  );
});

//===================================================================

test('keeps non-seed image sources unchanged', () => {
  assert.equal(
    normalizeImageSource('https://images.unsplash.com/photo.jpg'),
    'https://images.unsplash.com/photo.jpg'
  );

  assert.equal(
    normalizeImageSource('/images/profile/client.png'),
    '/images/profile/client.png'
  );
});

//===================================================================

test('selects the correct managed photo derivative and preserves old sources', () => {
  const image = '/api/media/0123456789abcdef01234567/large';

  assert.equal(
    chooseManagedPhotoSize(image, 'thumb'),
    '/api/media/0123456789abcdef01234567/thumb'
  );

  assert.equal(
    chooseManagedPhotoSize(image, 'medium'),
    '/api/media/0123456789abcdef01234567/medium'
  );

  assert.equal(chooseManagedPhotoSize(image, 'large'), image);

  // Only the actual public BFF derivative may use the server optimizer.
  for (const size of ['thumb', 'medium', 'large'] as const) {
    assert.equal(
      isPublicManagedPhotoUrl(chooseManagedPhotoSize(image, size)),
      true
    );
  }

  assert.equal(
    isPublicManagedPhotoUrl(image.replace('/large', '/master')),
    false
  );

  assert.equal(isPublicManagedPhotoUrl(`https://example.com${image}`), false);
  assert.equal(isPublicManagedPhotoUrl('data:image/png;base64,AA=='), false);

  const privatePhoto = `/api/products/${'a'.repeat(24)}/photo/${'b'.repeat(24)}/large`;

  assert.equal(isPublicManagedPhotoUrl(privatePhoto), false);

  assert.equal(
    chooseManagedPhotoSize(privatePhoto, 'thumb'),
    privatePhoto.replace('/large', '/thumb')
  );

  assert.equal(
    chooseManagedPhotoSize('data:image/png;base64,AA==', 'thumb'),
    'data:image/png;base64,AA=='
  );

  assert.equal(
    chooseManagedPhotoSize('https://example.com/image.webp', 'medium'),
    'https://example.com/image.webp'
  );
});

//===================================================================

test('selects WebP derivatives for legacy catalog seed photos only', () => {
  const oldProduct = '/images/seed/products/product-021.png';
  const oldPharmacy = '/images/seed/pharmacies/pharmacy-002.png';

  assert.equal(
    chooseSeedImageSize(oldProduct, 'thumb'),
    '/images/seed/products/product-021-thumb.webp'
  );

  assert.equal(
    chooseSeedImageSize(oldPharmacy, 'medium'),
    '/images/seed/pharmacies/pharmacy-002-medium.webp'
  );

  assert.equal(
    chooseSeedImageSize(oldPharmacy, 'large'),
    '/images/seed/pharmacies/pharmacy-002-large.webp'
  );

  assert.equal(
    chooseSeedImageSize('/images/seed/clients/client-002.png', 'thumb'),
    '/images/seed/clients/client-002.png'
  );

  assert.equal(
    chooseSeedImageSize('/api/media/0123456789abcdef01234567/large', 'thumb'),
    '/api/media/0123456789abcdef01234567/large'
  );
});

//===================================================================

test('shared photo presets select compact sources for table/search and large sources for details', () => {
  assert.equal(PHOTO_PRESETS.table.mediaSize, 'thumb');
  assert.equal(PHOTO_PRESETS.search.mediaSize, 'thumb');
  assert.equal(PHOTO_PRESETS.compact.mediaSize, 'medium');
  assert.equal(PHOTO_PRESETS.panel.mediaSize, 'medium');
  assert.equal(PHOTO_PRESETS.card.mediaSize, 'medium');
  assert.equal(PHOTO_PRESETS.offer.mediaSize, 'medium');
  assert.equal(PHOTO_PRESETS.detail.mediaSize, 'large');
  assert.equal(PHOTO_PRESETS.hero.mediaSize, 'large');
  assert.equal(PHOTO_PRESETS.table.sizes, '48px');
  assert.equal(PHOTO_PRESETS.search.sizes, '64px');

  for (const preset of ['card', 'offer', 'detail', 'hero'] as const) {
    assert.match(
      PHOTO_PRESETS[preset].sizes,
      /^\(min-width: 1440px\) \d+px, \(min-width: 768px\) \d+px, min\(\d+px, calc\(100vw - \d+px\)\)$/
    );
  }

  for (const preset of Object.values(PHOTO_PRESETS)) {
    assert.doesNotMatch(preset.sizes, /max-width/);
  }
});

//===================================================================

test('image loading and derivative fallback state are isolated by resolved photo identity', () => {
  const source = readFileSync(
    new URL('./ShimmerImage/ShimmerImage.tsx', import.meta.url),
    'utf8'
  );

  const styles = readFileSync(
    new URL('./ShimmerImage/ShimmerImage.module.css', import.meta.url),
    'utf8'
  );

  assert.match(source, /JSON\.stringify\(\[originalSource, seedSource\]\)/);
  assert.match(source, /<ShimmerImageContent\s+key=\{sourceKey\}/);
  assert.match(source, /function ShimmerImageContent[\s\S]*?useState\(false\)/);

  assert.match(
    source,
    /seedSource === failedSeedUrl \? originalSource : seedSource/
  );

  assert.match(source, /setFailedSeedUrl\(seedSource\)/);
  assert.match(styles, /\.skeletonOff::after\s*\{[^}]*animation:\s*none/);
});

//===================================================================

test('shared table image preview has a fixed flex basis and cannot shrink in narrow comment rows', () => {
  const styles = readFileSync(
    new URL(
      './TableImagePreview/TableImagePreview.module.css',
      import.meta.url
    ),
    'utf8'
  );

  assert.match(styles, /flex:\s*0\s+0\s+var\(--table-image-preview-size\)/);
  assert.match(styles, /min-width:\s*var\(--table-image-preview-size\)/);
});
