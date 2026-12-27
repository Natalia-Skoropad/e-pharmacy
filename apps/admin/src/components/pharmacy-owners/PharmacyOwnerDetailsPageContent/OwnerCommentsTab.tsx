'use client';

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

import { MessageSquareText, Trash2, X } from 'lucide-react';

import { PHARMACY_OWNER_ADMIN_COMMENT_MAX_LENGTH } from '@e-pharmacy/config/notes';
import type { AdminPharmacyOwnerComment } from '@e-pharmacy/types/admin';

import { CountLabel } from '@e-pharmacy/ui/data-display';

import {
  CommentComposer,
  CommentsList,
  useToast,
} from '@e-pharmacy/ui/feedback';

import { ConfirmationModal } from '@e-pharmacy/ui/overlays';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  createAdminPharmacyOwnerComment,
  deleteAdminPharmacyOwnerComment,
  getAdminPharmacyOwnerComments,
} from '@/lib/api/browser/admin-pharmacy-owners.api';

import {
  createOwnerRequestSlot,
  readOwnerResource,
  settleOwnerMutation,
} from '@/lib/pharmacy-owners/owner-async-operation';

import {
  requestOwnerResourceRefresh,
  subscribeToOwnerResourceRefresh,
} from '@/lib/pharmacy-owners/owner-resource-refresh';

import css from './OwnerResourceTabs.module.css';

//===================================================================

type ResourceStatus = 'loading' | 'success' | 'error';

//===================================================================

function createCommentRequestId(): string {
  if (!globalThis.crypto?.randomUUID) {
    throw new Error('Secure comment request IDs are unavailable.');
  }

  return globalThis.crypto.randomUUID();
}

//===================================================================

type OwnerCommentsTabProps = Readonly<{
  ownerId: string;
  canManage: boolean;
}>;

//===================================================================

export function OwnerCommentsTab({
  ownerId,
  canManage,
}: OwnerCommentsTabProps) {
  const toast = useToast();

  const [comments, setComments] = useState<
    readonly AdminPharmacyOwnerComment[]
  >([]);

  const [loadedOwnerId, setLoadedOwnerId] = useState<string | null>(null);
  const [status, setStatus] = useState<ResourceStatus>('loading');
  const [loadError, setLoadError] = useState('');
  const [draft, setDraftState] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [commentToDelete, setCommentToDelete] =
    useState<AdminPharmacyOwnerComment | null>(null);

  const [reloadVersion, setReloadVersion] = useState(0);

  const [reads] = useState(createOwnerRequestSlot);
  const [mutations] = useState(createOwnerRequestSlot);

  const createRequestRef = useRef<{
    text: string;
    clientRequestId: string;
  } | null>(null);

  const effectiveStatus: ResourceStatus =
    loadedOwnerId === ownerId ? status : 'loading';

  const applyComments = useCallback(
    (nextComments: readonly AdminPharmacyOwnerComment[]) => {
      setComments(nextComments);
      setLoadedOwnerId(ownerId);
      setLoadError('');
      setStatus('success');
    },
    [ownerId]
  );

  const retryComments = useCallback(() => {
    reads.cancel();
    setStatus('loading');
    setLoadError('');
    setCommentToDelete(null);
    setReloadVersion((value) => value + 1);
  }, [reads]);

  useEffect(
    () =>
      subscribeToOwnerResourceRefresh(ownerId, (resource) => {
        if (resource === 'comments') retryComments();
      }),
    [ownerId, retryComments]
  );

  useLayoutEffect(() => () => mutations.cancel(), [mutations]);

  useEffect(() => {
    const request = reads.start();

    void readOwnerResource(
      request,
      (signal) => getAdminPharmacyOwnerComments(ownerId, { signal }),
      (response) => applyComments(response.comments),

      () => {
        setLoadedOwnerId(ownerId);
        setLoadError('Could not load manager comments. Please try again.');
        setStatus('error');
      }
    );

    return request.cancel;
  }, [applyComments, ownerId, reads, reloadVersion]);

  const setDraft = useCallback((value: string) => {
    createRequestRef.current = null;
    setDraftState(value.slice(0, PHARMACY_OWNER_ADMIN_COMMENT_MAX_LENGTH));
  }, []);

  const handleCreate = async () => {
    const text = draft.trim();

    if (
      !canManage ||
      !text ||
      isSaving ||
      deletingId ||
      effectiveStatus !== 'success' ||
      mutations.isPending()
    )
      return;

    const existing = createRequestRef.current;

    let request: { text: string; clientRequestId: string };

    try {
      request =
        existing?.text === text
          ? existing
          : { text, clientRequestId: createCommentRequestId() };
    } catch {
      toast.error('Could not prepare the comment. Please try again.');
      return;
    }

    createRequestRef.current = request;

    const operation = mutations.start();

    setIsSaving(true);

    try {
      // Allow a dispatched write to settle after navigation. Only its current
      // owner/tab may update local state; a confirmed write invalidates any
      // newly mounted view of that same owner.
      const result = await settleOwnerMutation(() =>
        createAdminPharmacyOwnerComment(ownerId, request)
      );

      if (!result.confirmed) {
        if (operation.isCurrent()) {
          // An uncertain write keeps its original idempotency key for retry.
          toast.error('Could not add the comment. Please try again.');
        }

        return;
      }

      if (operation.isCurrent()) {
        createRequestRef.current = null;
        setDraftState('');
        toast.success('Comment was added.');
      }

      requestOwnerResourceRefresh(ownerId, 'comments');
    } finally {
      if (operation.isCurrent()) setIsSaving(false);

      operation.finish();
    }
  };

  const handleDelete = async () => {
    const comment = commentToDelete;

    if (
      !canManage ||
      !comment ||
      deletingId ||
      isSaving ||
      effectiveStatus !== 'success' ||
      mutations.isPending()
    )
      return;

    setCommentToDelete(null);
    setDeletingId(comment.id);

    const operation = mutations.start();

    try {
      const result = await settleOwnerMutation(() =>
        deleteAdminPharmacyOwnerComment(ownerId, comment.id)
      );

      if (!result.confirmed) {
        if (operation.isCurrent()) {
          toast.error('Could not delete the comment. Please try again.');
        }

        return;
      }

      if (operation.isCurrent()) toast.success('Comment was deleted.');

      requestOwnerResourceRefresh(ownerId, 'comments');
    } finally {
      if (operation.isCurrent()) setDeletingId(null);
      operation.finish();
    }
  };

  return (
    <section
      className={css.resourceCard}
      aria-labelledby="owner-comments-title"
    >
      <ProfileSectionHeader
        title="Comments"
        titleId="owner-comments-title"
        description="Internal Admin comments about this pharmacy owner. The owner cannot see these notes."
        icon={<MessageSquareText size={22} />}
        action={
          effectiveStatus !== 'error' ? (
            <CountLabel
              shown={effectiveStatus === 'loading' ? 0 : comments.length}
              total={effectiveStatus === 'loading' ? 0 : comments.length}
              label="comments"
              fullWidthOnMobile
            />
          ) : null
        }
      />

      {canManage ? (
        <CommentComposer
          id="pharmacy-owner-admin-comment"
          label="New comment"
          placeholder="Write an internal comment about this pharmacy owner..."
          value={draft}
          maxLength={PHARMACY_OWNER_ADMIN_COMMENT_MAX_LENGTH}
          disabled={effectiveStatus !== 'success' || Boolean(deletingId)}
          isSaving={isSaving}
          onValueChange={setDraft}
          onSubmit={() => void handleCreate()}
        />
      ) : (
        <p className={css.permissionNote}>
          You can review comments, but your current permissions do not allow
          creating or deleting them.
        </p>
      )}

      {effectiveStatus === 'loading' ? (
        <ProfileResourceState
          variant="loading"
          title="Loading comments"
          description="Please wait while internal comments are loaded."
        />
      ) : effectiveStatus === 'error' ? (
        <ProfileResourceState
          variant="error"
          title="Comments could not be loaded"
          description={loadError}
          retryLabel="Retry comments"
          onRetry={retryComments}
        />
      ) : (
        <CommentsList
          items={comments}
          title={null}
          commentTitle="Manager comment"
          emptyTitle="No manager comments yet."
          emptyText="No manager comments yet. The comment drawer is waiting patiently."
          emptyVariant="resource"
          deletingId={deletingId}
          deleteDisabled={isSaving}
          onDelete={canManage ? setCommentToDelete : undefined}
        />
      )}

      <ConfirmationModal
        isOpen={Boolean(commentToDelete)}
        title="Delete this comment?"
        eyebrow="Comments"
        description="The comment will be permanently removed. The deletion itself remains recorded in Activity history."
        confirmLabel="Delete comment"
        cancelLabel="Keep comment"
        confirmIconLeft={<Trash2 size={17} aria-hidden="true" />}
        cancelIconLeft={<X size={17} aria-hidden="true" />}
        destructive
        confirmButtonClassName={css.dangerConfirmButton}
        isLoading={Boolean(deletingId)}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deletingId) setCommentToDelete(null);
        }}
      />
    </section>
  );
}
