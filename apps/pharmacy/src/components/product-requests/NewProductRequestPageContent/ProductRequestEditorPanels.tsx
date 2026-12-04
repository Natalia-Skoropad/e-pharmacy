import {
  ProductEditorPanels,
  type ProductEditorPanelsProps,
  type ProductEditorTab,
} from '@e-pharmacy/ui/product-editor';

import type {
  ProductRequestFormErrors,
  ProductRequestFormValues,
  ProductRequestValidationMode,
} from '@e-pharmacy/validation/product-requests';

//===================================================================

export type ProductRequestEditorTab =
  | ProductEditorTab
  | 'details'
  | 'comments'
  | 'activity';

//===================================================================

export type ProductRequestEditorPanelsProps = Omit<
  ProductEditorPanelsProps,
  | 'variant'
  | 'activeEditorTab'
  | 'values'
  | 'errors'
  | 'validationMode'
  | 'note'
  | 'noteError'
  | 'onNoteChange'
  | 'onDownloadFile'
  | 'updateValue'
> &
  Readonly<{
    activeEditorTab: ProductRequestEditorTab;
    values: ProductRequestFormValues;
    errors: ProductRequestFormErrors;
    validationMode: ProductRequestValidationMode | null;
    requestId?: string;
    cloneSourceRequestId?: string;

    updateValue: <TField extends keyof ProductRequestFormValues>(
      field: TField,
      value: ProductRequestFormValues[TField]
    ) => void;
  }>;

//===================================================================

export function ProductRequestEditorPanels({
  activeEditorTab,
  requestId,
  cloneSourceRequestId,
  values,
  errors,
  updateValue,
  ...props
}: ProductRequestEditorPanelsProps) {
  if (
    activeEditorTab === 'details' ||
    activeEditorTab === 'comments' ||
    activeEditorTab === 'activity'
  ) {
    return null;
  }

  return (
    <ProductEditorPanels
      {...props}
      variant="request"
      activeEditorTab={activeEditorTab}
      values={values}
      errors={errors}
      note={values.pharmacyComment}
      noteError={errors.pharmacyComment}
      onNoteChange={(value) => updateValue('pharmacyComment', value)}
      updateValue={updateValue}
      onDownloadFile={async (file) => {
        if (!file.documentId) return '';

        const sourceId = requestId ?? cloneSourceRequestId;

        return sourceId
          ? `/api/product-requests/${encodeURIComponent(sourceId)}/documents/${encodeURIComponent(file.documentId)}`
          : '';
      }}
    />
  );
}
