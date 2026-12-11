import { PackagePlus, X } from 'lucide-react';

import { ConfirmationModal } from '@e-pharmacy/ui/overlays';

import css from './OwnerAddProductConfirmation.module.css';

//===================================================================

/** Shared owner-wide confirmation for the catalog list and product details. */
export function OwnerAddProductConfirmation({
  isOpen,
  productName,
  isLoading = false,
  onConfirm,
  onCancel,
}: Readonly<{
  isOpen: boolean;
  productName?: string;
  isLoading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}>) {
  return (
    <ConfirmationModal
      isOpen={isOpen}
      eyebrow="ALL PRODUCTS"
      title="Add product to your catalog?"
      description={
        <div className={css.copy}>
          {productName ? (
            <p>
              <strong>{productName}</strong> will be added to your Own products
              catalog.
            </p>
          ) : null}
          <p>
            All your existing and future pharmacies inherit this product,
            regardless of status. Existing prices, stock and history are
            preserved.
          </p>
        </div>
      }
      confirmLabel="Add product"
      cancelLabel="Cancel"
      confirmIconLeft={<PackagePlus size={17} aria-hidden="true" />}
      cancelIconLeft={<X size={17} aria-hidden="true" />}
      isLoading={isLoading}
      closeOnBackdrop={!isLoading}
      closeOnEscape={!isLoading}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />
  );
}
