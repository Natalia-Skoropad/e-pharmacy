'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { MessageSquareText, Trash2, X } from 'lucide-react';

import type { AdminClientComment } from '@e-pharmacy/types/admin';

import { CountLabel } from '@e-pharmacy/ui/data-display';
import { RowsPerPageSelect } from '@e-pharmacy/ui/forms';

import {
  CommentComposer,
  CommentsList,
  useToast,
} from '@e-pharmacy/ui/feedback';

import { PaginationView } from '@e-pharmacy/ui/navigation';
import { ConfirmationModal } from '@e-pharmacy/ui/overlays';

import {
  ProfileResourceState,
  ProfileSectionHeader,
} from '@e-pharmacy/ui/profile';

import {
  createAdminClientComment,
  deleteAdminClientComment,
  getAdminClientComments,
} from '@/lib/api/browser/admin-clients.api';

import {
  buildAdminClientCommentsPath,
  parseAdminClientCommentsSegments,
  type AdminClientCommentsState,
} from '@/lib/clients/admin-client-comments-path';

import css from './AdminClientDetailsPlaceholder.module.css';

//===================================================================

const MAX_LENGTH = 1000;

//===================================================================

type Snapshot = Readonly<{
  comments: readonly AdminClientComment[];
  error: boolean;
}>;

//===================================================================

export function ClientCommentsTab({
  clientId,
  canManage,
}: Readonly<{ clientId: string; canManage: boolean }>) {
  const toast = useToast();
  const pathname = usePathname();
  const state = parseAdminClientCommentsSegments(pathname.split('/').slice(5));
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [retry, setRetry] = useState(0);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<AdminClientComment | null>(null);
  const mutation = useRef<AbortController | null>(null);

  const request = useRef<{ text: string; clientRequestId: string } | null>(
    null
  );

  const comments = snapshot?.comments ?? [];
  const totalPages = Math.max(1, Math.ceil(comments.length / state.perPage));
  const page = Math.min(state.page, totalPages);

  const items = comments.slice(
    (page - 1) * state.perPage,
    page * state.perPage
  );

  const busy = saving || Boolean(deletingId);

  const navigate = (next: AdminClientCommentsState) => {
    window.history.pushState(
      null,
      '',
      buildAdminClientCommentsPath(clientId, next)
    );
  };

  useEffect(() => {
    const controller = new AbortController();

    void getAdminClientComments(clientId, { signal: controller.signal })
      .then(({ comments }) => {
        if (!controller.signal.aborted) setSnapshot({ comments, error: false });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSnapshot({ comments: [], error: true });
      });

    return () => controller.abort();
  }, [clientId, retry]);

  useEffect(() => () => mutation.current?.abort(), [clientId]);

  useEffect(() => {
    if (snapshot && !snapshot.error && page !== state.page) {
      window.history.replaceState(
        null,
        '',
        buildAdminClientCommentsPath(clientId, { page, perPage: state.perPage })
      );
    }
  }, [clientId, page, snapshot, state.page, state.perPage]);

  const reload = () => {
    setSnapshot(null);
    setRetry((value) => value + 1);
  };

  const handleCreate = async () => {
    const text = draft.trim();

    if (
      !canManage ||
      !snapshot ||
      snapshot.error ||
      !text ||
      text.length > MAX_LENGTH ||
      mutation.current
    )
      return;

    const controller = new AbortController();

    mutation.current = controller;
    setSaving(true);

    try {
      if (request.current?.text !== text)
        request.current = {
          text,
          clientRequestId: globalThis.crypto.randomUUID(),
        };

      await createAdminClientComment(clientId, request.current, {
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      request.current = null;
      setDraft('');
      navigate({ ...state, page: 1 });
      reload();
      toast.success('Comment was added.');
    } catch {
      if (!controller.signal.aborted)
        toast.error('Could not add the comment. Please try again.');
    } finally {
      if (mutation.current === controller) mutation.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (
      !canManage ||
      !selected ||
      !snapshot ||
      snapshot.error ||
      mutation.current
    )
      return;

    const controller = new AbortController();

    mutation.current = controller;
    setDeletingId(selected.id);

    try {
      await deleteAdminClientComment(clientId, selected.id, {
        signal: controller.signal,
      });

      if (controller.signal.aborted) return;

      setSelected(null);
      reload();
      toast.success('Comment was deleted.');
    } catch {
      if (!controller.signal.aborted)
        toast.error('Could not delete the comment. Please try again.');
    } finally {
      if (mutation.current === controller) mutation.current = null;
      if (!controller.signal.aborted) setDeletingId(null);
    }
  };

  return (
    <section
      className={css.informationStack}
      aria-labelledby="client-comments-title"
    >
      <ProfileSectionHeader
        title="Comments"
        titleId="client-comments-title"
        description="Private Admin notes about this client. Clients and pharmacies cannot see these comments."
        icon={<MessageSquareText size={22} />}
      />

      {canManage ? (
        <CommentComposer
          id="client-admin-comment"
          label="New comment"
          placeholder="Write an internal comment about this client..."
          value={draft}
          maxLength={MAX_LENGTH}
          disabled={!snapshot || snapshot.error || busy}
          isSaving={saving}
          onValueChange={(value) => {
            request.current = null;
            setDraft(value.slice(0, MAX_LENGTH));
          }}
          onSubmit={() => void handleCreate()}
        />
      ) : (
        <p className={css.commentPermissionNote}>
          You can review comments, but your current permissions do not allow
          creating or deleting them.
        </p>
      )}

      <div className={css.commentToolbar}>
        <RowsPerPageSelect
          id="admin-client-comments-rows"
          value={state.perPage}
          onChange={(perPage) => navigate({ perPage, page: 1 })}
        />

        {snapshot && !snapshot.error && (
          <CountLabel
            shown={items.length}
            total={comments.length}
            label="comments"
            fullWidthOnMobile
          />
        )}
      </div>

      {!snapshot ? (
        <ProfileResourceState
          variant="loading"
          title="Loading comments"
          description="Please wait while private Admin notes are loaded."
        />
      ) : snapshot.error ? (
        <ProfileResourceState
          variant="error"
          title="Comments could not be loaded"
          description="Please try again to view private Admin notes."
          onRetry={reload}
          retryLabel="Retry comments"
          sideActionOnDesktop
        />
      ) : (
        <>
          <CommentsList
            items={items}
            title={null}
            commentTitle="Admin comment"
            emptyTitle="No Admin comments yet."
            emptyText="Private Admin notes will appear here."
            emptyVariant="resource"
            deletingId={deletingId}
            deleteDisabled={busy}
            onDelete={canManage ? setSelected : undefined}
          />

          {totalPages > 1 && (
            <PaginationView
              currentPage={page}
              totalPages={totalPages}
              ariaLabel="Comments pagination"
              onPageChange={(page) => navigate({ ...state, page })}
            />
          )}
        </>
      )}

      <ConfirmationModal
        isOpen={canManage && Boolean(selected)}
        title="Delete this comment?"
        eyebrow="Comments"
        description="The comment will be permanently removed. The deletion itself remains recorded in Activity history."
        confirmLabel="Delete comment"
        cancelLabel="Keep comment"
        destructive
        confirmIconLeft={<Trash2 size={17} aria-hidden="true" />}
        cancelIconLeft={<X size={17} aria-hidden="true" />}
        confirmButtonClassName={css.commentDangerConfirmButton}
        isLoading={Boolean(deletingId)}
        onConfirm={() => void handleDelete()}
        onCancel={() => {
          if (!deletingId) setSelected(null);
        }}
      />
    </section>
  );
}
