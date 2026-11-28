import { Router } from 'express';

import { USER_ROLES } from '../../constants/auth/auth';

import {
  deleteMyPharmacyOwnerDocument,
  downloadMyPharmacyOwnerDocument,
  listMyPharmacyOwnerDocuments,
  uploadMyPharmacyOwnerDocument,
  replaceMyPharmacyOwnerDocument,
} from '../../controllers/owners/pharmacy-owner-document.controller';

import {
  getMyOwnerAuditLog,
  listMyOwnerAuditActors,
  listMyOwnerAuditLogs,
} from '../../controllers/owners/owner-audit.controller';

import {
  createMyPharmacyUserPrivateNote,
  deleteMyPharmacyUserPrivateNote,
  listMyPharmacyUserPrivateNotes,
} from '../../controllers/owners/pharmacy-user-private-note.controller';

import { authenticate } from '../../middlewares/auth/auth.middleware';
import { authorizeRoles } from '../../middlewares/auth/role.middleware';
import { validate } from '../../middlewares/http/validate.middleware';

import {
  pharmacyOwnerDocumentParamsSchema,
  pharmacyOwnerDocumentUploadSchema,
} from '../../schemas/owners/pharmacy-owner-document.schema';

import {
  createPharmacyUserPrivateNoteSchema,
  pharmacyUserPrivateNoteParamsSchema,
  pharmacyUserPrivateNotesQuerySchema,
} from '../../schemas/pharmacies/pharmacy-user-private-note.schema';

import {
  ownerAuditListQuerySchema,
  ownerAuditLogParamsSchema,
  ownerAuditScopeQuerySchema,
} from '../../schemas/owners/owner-audit.schema';

import { ctrlWrapper } from '../../utils/http/ctrlWrapper';

//===============================================================

export const pharmacyOwnerRoutes = Router();

//===============================================================

pharmacyOwnerRoutes.use(authenticate, authorizeRoles(USER_ROLES.PHARMACY));

//===============================================================

pharmacyOwnerRoutes.get(
  '/me/activity',
  validate({ query: ownerAuditListQuerySchema }),
  ctrlWrapper(listMyOwnerAuditLogs)
);

//===============================================================

pharmacyOwnerRoutes.get(
  '/me/activity/actors',
  validate({ query: ownerAuditScopeQuerySchema }),
  ctrlWrapper(listMyOwnerAuditActors)
);

//===============================================================

pharmacyOwnerRoutes.get(
  '/me/activity/:auditLogId',
  validate({
    params: ownerAuditLogParamsSchema,
    query: ownerAuditScopeQuerySchema,
  }),
  ctrlWrapper(getMyOwnerAuditLog)
);

//===============================================================

pharmacyOwnerRoutes.get(
  '/me/documents',
  ctrlWrapper(listMyPharmacyOwnerDocuments)
);

//===============================================================

pharmacyOwnerRoutes.post(
  '/me/documents',
  validate({ body: pharmacyOwnerDocumentUploadSchema }),
  ctrlWrapper(uploadMyPharmacyOwnerDocument)
);

//===============================================================

pharmacyOwnerRoutes.get(
  '/me/documents/:documentId',
  validate({ params: pharmacyOwnerDocumentParamsSchema }),
  ctrlWrapper(downloadMyPharmacyOwnerDocument)
);

//===============================================================

pharmacyOwnerRoutes.delete(
  '/me/documents/:documentId',
  validate({ params: pharmacyOwnerDocumentParamsSchema }),
  ctrlWrapper(deleteMyPharmacyOwnerDocument)
);

//===============================================================

pharmacyOwnerRoutes.put(
  '/me/documents/:documentId',

  validate({
    params: pharmacyOwnerDocumentParamsSchema,
    body: pharmacyOwnerDocumentUploadSchema,
  }),

  ctrlWrapper(replaceMyPharmacyOwnerDocument)
);

//===============================================================

// Personal notes are scoped only to req.user.id, including future employees.
pharmacyOwnerRoutes.get(
  '/me/comments',
  validate({ query: pharmacyUserPrivateNotesQuerySchema }),
  ctrlWrapper(listMyPharmacyUserPrivateNotes)
);

//===============================================================

pharmacyOwnerRoutes.post(
  '/me/comments',
  validate({ body: createPharmacyUserPrivateNoteSchema }),
  ctrlWrapper(createMyPharmacyUserPrivateNote)
);

//===============================================================

pharmacyOwnerRoutes.delete(
  '/me/comments/:commentId',
  validate({ params: pharmacyUserPrivateNoteParamsSchema }),
  ctrlWrapper(deleteMyPharmacyUserPrivateNote)
);
