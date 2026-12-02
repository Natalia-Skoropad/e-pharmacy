import type { ManagedPhotoSize } from './managed-photo-url';

//===================================================================

// Shared rendering contract for all three applications. The variant is the
// stored source derivative, while `sizes` is the rendered CSS width (not DPR).
// Next/Image chooses an appropriate DPR-aware srcset candidate from `sizes`.
export const PHOTO_PRESETS = {
  table: {
    mediaSize: 'thumb',
    sizes: '48px',
  },

  search: {
    mediaSize: 'thumb',
    sizes: '64px',
  },

  compact: {
    mediaSize: 'medium',
    sizes: '(min-width: 768px) 180px, 108px',
  },

  panel: {
    mediaSize: 'medium',
    sizes: '(min-width: 768px) 400px, 90vw',
  },

  card: {
    mediaSize: 'medium',
    sizes:
      '(min-width: 1440px) 422px, (min-width: 768px) 340px, min(335px, calc(100vw - 40px))',
  },

  offer: {
    mediaSize: 'medium',
    sizes:
      '(min-width: 1440px) 380px, (min-width: 768px) 322px, min(295px, calc(100vw - 80px))',
  },

  detail: {
    mediaSize: 'large',
    sizes:
      '(min-width: 1440px) 720px, (min-width: 768px) 704px, min(343px, calc(100vw - 32px))',
  },

  hero: {
    mediaSize: 'large',
    sizes:
      '(min-width: 1440px) 520px, (min-width: 768px) 704px, min(335px, calc(100vw - 40px))',
  },
} as const satisfies Record<
  string,
  { mediaSize: ManagedPhotoSize; sizes: string }
>;

//===================================================================

export type PhotoPreset = keyof typeof PHOTO_PRESETS;
