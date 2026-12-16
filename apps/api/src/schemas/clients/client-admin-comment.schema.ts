import { z } from 'zod';

import { PRIVATE_COMMENT_MAX_LENGTH } from '../../constants/shared/private-comment';

import { mongoIdSchema } from '../shared/index';

//===============================================================

export const createClientAdminCommentSchema = z
  .object({
    text: z.string().trim().min(1).max(PRIVATE_COMMENT_MAX_LENGTH),
    clientRequestId: z.string().trim().uuid(),
  })

  .strict();

//===============================================================

export const clientAdminCommentParamsSchema = z
  .object({
    clientId: mongoIdSchema,
    commentId: mongoIdSchema,
  })

  .strict();

//===============================================================

export type CreateClientAdminCommentInput = z.infer<
  typeof createClientAdminCommentSchema
>;

export type ClientAdminCommentParams = z.infer<
  typeof clientAdminCommentParamsSchema
>;

//===============================================================

export type AdminClientCommentTargetParams = { clientId: string };
