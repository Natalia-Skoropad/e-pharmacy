'use client';

import { useState } from 'react';
import Image, { type ImageProps } from 'next/image';
import clsx from 'clsx';

import { chooseSeedImageSize, normalizeImageSource } from '../image-source';

import {
  chooseManagedPhotoSize,
  isPrivateProductPhotoUrl,
  type ManagedPhotoSize,
} from '../managed-photo-url';

import css from './ShimmerImage.module.css';

//===============================================================

type Props = Omit<ImageProps, 'fill' | 'alt'> & {
  alt: string;
  className?: string;
  wrapClassName?: string;
  as?: 'div' | 'span';
  mediaSize?: ManagedPhotoSize;
};

//===============================================================

function ShimmerImage({ mediaSize = 'medium', ...props }: Props) {
  const originalSource = normalizeImageSource(
    typeof props.src === 'string'
      ? chooseManagedPhotoSize(props.src, mediaSize)
      : props.src
  );

  const seedSource =
    typeof originalSource === 'string'
      ? chooseSeedImageSize(originalSource, mediaSize)
      : originalSource;

  const sourceKey =
    typeof originalSource === 'string'
      ? JSON.stringify([originalSource, seedSource])
      : 'default' in originalSource
        ? originalSource.default.src
        : originalSource.src;

  // A reused table row or preview must not retain the previous photo's load
  // state or failed derivative. Remount only when the resolved source changes.
  return (
    <ShimmerImageContent
      key={sourceKey}
      {...props}
      originalSource={originalSource}
      seedSource={seedSource}
    />
  );
}

//===============================================================

type ContentProps = Omit<Props, 'mediaSize'> & {
  originalSource: ImageProps['src'];
  seedSource: ImageProps['src'];
};

//===============================================================

function ShimmerImageContent({
  className,
  wrapClassName,
  onLoad,
  onError,
  alt,
  as = 'div',
  originalSource,
  seedSource,
  ...props
}: ContentProps) {
  const [loaded, setLoaded] = useState(false);
  const [failedSeedUrl, setFailedSeedUrl] = useState<string | null>(null);

  const imageSource =
    seedSource === failedSeedUrl ? originalSource : seedSource;

  const Wrap = as;

  return (
    <Wrap className={clsx(css.wrap, wrapClassName)}>
      <Image
        {...props}
        unoptimized={
          props.unoptimized ||
          (typeof imageSource === 'string' &&
            isPrivateProductPhotoUrl(imageSource))
        }
        src={imageSource}
        alt={alt}
        fill
        className={clsx(css.img, className)}
        onLoad={(event) => {
          setLoaded(true);
          onLoad?.(event);
        }}
        onError={(event) => {
          // WebP derivatives are deployed with the API; keep the original PNG
          // usable during staggered deployments or a temporary asset failure.
          if (
            typeof seedSource === 'string' &&
            seedSource !== originalSource &&
            failedSeedUrl !== seedSource
          ) {
            setFailedSeedUrl(seedSource);
            setLoaded(false);
            return;
          }
          setLoaded(true);
          onError?.(event);
        }}
      />

      <span
        className={clsx(
          css.skeleton,
          (loaded || props.priority) && css.skeletonOff
        )}
        aria-hidden="true"
      />
    </Wrap>
  );
}

export default ShimmerImage;
export { ShimmerImage };
