'use client';

import { type ReactNode, useId, useRef } from 'react';
import clsx from 'clsx';

import Button, {
  type ButtonSize,
  type ButtonVariant,
} from '../../primitives/Button/Button';

import ModalBase from '../ModalBase/ModalBase';
import ModalRoot from '../ModalRoot/ModalRoot';

import css from './ConfirmationModal.module.css';

//===================================================================

export type ConfirmationModalProps = {
  title: ReactNode;
  eyebrow?: string;
  text?: ReactNode;
  description?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  isOpen?: boolean;
  isLoading?: boolean;
  confirmButtonClassName?: string;
  cancelButtonClassName?: string;
  dialogClassName?: string;
  confirmButtonVariant?: ButtonVariant;
  destructive?: boolean;
  cancelButtonVariant?: ButtonVariant;
  confirmIconLeft?: ReactNode;
  cancelIconLeft?: ReactNode;
  buttonSize?: ButtonSize;
  closeOnBackdrop?: boolean;
  closeOnEscape?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
};

//===================================================================

function ConfirmationModal({
  title,
  eyebrow,
  text,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  isOpen = true,
  isLoading = false,
  confirmButtonClassName,
  cancelButtonClassName,
  dialogClassName,
  confirmButtonVariant = 'primary',
  destructive = false,
  cancelButtonVariant = 'secondary',
  confirmIconLeft,
  cancelIconLeft,
  buttonSize = 'md',
  closeOnBackdrop = true,
  closeOnEscape = true,
  onConfirm,
  onCancel,
}: ConfirmationModalProps) {
  const titleId = useId();
  const descriptionId = useId();
  const cancelButtonRef = useRef<HTMLButtonElement | null>(null);
  const modalDescription = description ?? text;

  if (!isOpen) return null;

  return (
    <ModalRoot>
      <ModalBase
        isOpen={isOpen}
        dialogClassName={clsx(css.confirmationDialog, dialogClassName)}
        labelledBy={titleId}
        describedBy={modalDescription ? descriptionId : undefined}
        initialFocusRef={cancelButtonRef}
        closeOnBackdrop={closeOnBackdrop}
        closeOnEscape={closeOnEscape}
        onClose={onCancel}
      >
        {eyebrow ? <span className={css.eyebrow}>{eyebrow}</span> : null}
        <h2 className={css.title} id={titleId}>
          {title}
        </h2>

        {modalDescription ? (
          <div className={css.text} id={descriptionId}>
            {modalDescription}
          </div>
        ) : null}

        <div className={css.actions}>
          <Button
            type="button"
            className={
              destructive
                ? [css.dangerConfirmButton, confirmButtonClassName]
                    .filter(Boolean)
                    .join(' ')
                : confirmButtonClassName
            }
            variant={confirmButtonVariant}
            size={buttonSize}
            iconLeft={confirmIconLeft}
            isLoading={isLoading}
            disabled={isLoading}
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>

          <Button
            ref={cancelButtonRef}
            type="button"
            className={cancelButtonClassName}
            variant={cancelButtonVariant}
            size={buttonSize}
            iconLeft={cancelIconLeft}
            disabled={isLoading}
            onClick={onCancel}
          >
            {cancelLabel}
          </Button>
        </div>
      </ModalBase>
    </ModalRoot>
  );
}

export default ConfirmationModal;
export { ConfirmationModal };
