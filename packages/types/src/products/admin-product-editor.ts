import type { EntityId } from '../primitives';

import type {
  ProductRequestFile,
  ProductRequestFormPayload,
} from '../product-requests';

//===================================================================

/** Admin draft writes only. Status, provenance checks and file ownership are server-controlled. */
export type AdminProductDraftPayload = Readonly<
  Omit<
    ProductRequestFormPayload,
    | 'status'
    | 'article'
    | 'categoryMode'
    | 'fullDescription'
    | 'pharmacyComment'
  > & {
    article?: string;
    description?: string;
    noteForAdmin?: string;
    sourceRequestId?: EntityId;
  }
>;

//===================================================================

/** Persisted references, not inline uploads or public media URLs. */
export type AdminProductImage = Readonly<{
  name: string;
  type: string;
  size: number;
  mediaId: EntityId;
}>;

//===================================================================

export type AdminProductDocument = Readonly<
  Omit<ProductRequestFile, 'dataUrl' | 'documentId'> & { documentId: EntityId }
>;
