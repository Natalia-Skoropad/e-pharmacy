import { History } from 'lucide-react';

import { ProfileSectionHeader } from '@e-pharmacy/ui/profile';
import { StatusBanner } from '@e-pharmacy/ui/statistics';

import { PRODUCT_REQUEST_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import {
  createPharmacyNote,
  deletePharmacyNote,
  getPharmacyNotes,
} from '@/lib/api/browser';

import type { ProductRequestDetailsViewModel } from '@/lib/product-requests/product-requests';

import { EntityComments } from '@/components/comments/EntityComments';
import { ScopedOwnerActivity } from '@/components/settings/ActivitySettings/ActivitySettings';

import type { ProductRequestEditorTab } from './ProductRequestEditorPanels';

import css from './ProductRequestDetailSections.module.css';

//===================================================================

type ProductRequestDetailSectionsProps = Readonly<{
  activeEditorTab: ProductRequestEditorTab;
  request: ProductRequestDetailsViewModel | null;
  requestId?: string;
  commentsTotal: number;
  onCommentsTotalChange: (total: number) => void;
}>;

//===================================================================

export function ProductRequestDetailSections({
  activeEditorTab,
  request,
  requestId,
  commentsTotal,
  onCommentsTotalChange,
}: ProductRequestDetailSectionsProps) {
  return (
    <>
      {activeEditorTab === 'comments' ? (
        requestId ? (
          <EntityComments
            entityKey={`product-request:${requestId}`}
            presentation="profile"
            showCountWhileLoading
            title="Comments"
            description="Private working notes about this product request, visible to authorized pharmacy staff."
            emptyTitle="No internal comments yet"
            emptyText="Internal product request comments will appear here."
            initialTotal={commentsTotal}
            isEditable={
              request?.status === 'new' ||
              (request?.status === 'on_moderation' &&
                request.reviewState === 'changes_requested')
            }
            load={(page, options) =>
              getPharmacyNotes('product_request', requestId, page, options)
            }
            create={(text, options) =>
              createPharmacyNote(
                'product_request',
                requestId,
                text,
                options.clientRequestId,
                options
              )
            }
            remove={(id, options) =>
              deletePharmacyNote('product_request', requestId, id, options)
            }
            onTotalChange={onCommentsTotalChange}
          />
        ) : (
          <section className={css.detailPanel}>
            <StatusBanner
              {...PRODUCT_REQUEST_STATUS_PRESENTATION.new}
              title="Comments are not available yet"
              message="Save the request as a draft first. Private pharmacy comments will become available after the draft is created."
            />
          </section>
        )
      ) : null}

      {activeEditorTab === 'activity' && requestId ? (
        <section
          className={css.detailPanel}
          aria-labelledby="request-history-title"
        >
          <ProfileSectionHeader
            title="Activity history"
            titleId="request-history-title"
            icon={<History size={22} aria-hidden="true" />}
            description="Review recorded changes to this product request."
          />
          <ScopedOwnerActivity key={requestId} productRequestId={requestId} />
        </section>
      ) : null}
    </>
  );
}
