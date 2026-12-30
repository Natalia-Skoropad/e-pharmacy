import type { AdminAuditDetails, AdminAuditValue } from './admin-audit';

//===================================================================

const FIELD_LABELS: Readonly<Record<string, string>> = {
  event: 'Audit event',
  revision: 'Technical revision (legacy record)',
  editedSections: 'Edited sections (legacy record)',
  photoFingerprint: 'Pharmacy photo',
  productImageFingerprint: 'Product photo fingerprint',
  productImageName: 'Product photo file name',
  additionalFiles: 'Supporting documents',
  pharmacyComment: 'Note for Admin',
  fullDescription: 'About product',
  categoryId: 'Product category ID',
  cancelledBy: 'Cancellation source',
  productRequestId: 'Product request ID',
  orderId: 'Order ID',
  pharmacyId: 'Pharmacy ID',
  clientId: 'Client ID',
  employeeId: 'Employee ID',
  productId: 'Product ID',
  documentList: 'Pharmacy documents',
  reviewState: 'Review status',
  reviewFeedback: 'Administrator feedback',
  blockSource: 'Blocking source',
  statusReason: 'Status reason',
  'location.address': 'Pharmacy address (Pharmacy data)',
  'location.settlement': 'Settlement (Pharmacy data)',
  'location.region': 'Region (Pharmacy data)',
  'location.countryCode': 'Country code (Pharmacy data)',
  'payment.recipientName': 'Recipient name (Payment details)',
  'payment.taxId': 'Tax ID / EDRPOU (Payment details)',
  'payment.iban': 'IBAN (Payment details)',
  'payment.bankName': 'Bank name (Payment details)',
  'payment.receiptEmail': 'Receipt email (Payment details)',
  'payment.paymentPurpose': 'Payment purpose (Payment details)',
  description: 'Description (About pharmacy)',
  shortDescription: 'Short description (Pharmacy data)',
  workingHours: 'Working hours (Pharmacy data)',
  authorName: 'Comment author',
  createdAt: 'Creation date',
  createdByAdminUserId: 'Created by employee',
  createdBy: 'Created by employee',
  ownerUserId: 'Pharmacy owner',
  hasPicture: 'Profile photo',
  exists: 'Record exists',
  text: 'Comment text',
  color: 'Category color',
  name: 'Name',
  size: 'File size',
  type: 'File type',
  status: 'Status',
  orderStatus: 'Status',
  orderProducts: 'Order products',
  deliveryMethod: 'Delivery method',
  paymentMethod: 'Payment method',
  orderComment: 'Comment',
  unitPrice: 'Unit price (₴)',
  quantity: 'Quantity',
  productName: 'Product',
  sortOrder: 'Display order',
  documentCount: 'Number of documents',
  documentMimeTypes: 'Document formats',
  documentSizesBytes: 'Document sizes (bytes)',
  registrationDocuments: 'Registration documents',
  totalDocumentSizeBytes: 'Total document size (bytes)',
  email: 'Email address',
  phone: 'Phone number',
  'bankDetails.recipientName': 'Recipient name (Payment details)',
  'bankDetails.taxId': 'Tax ID / EDRPOU (Payment details)',
  'bankDetails.iban': 'IBAN (Payment details)',
  'bankDetails.bankName': 'Bank name (Payment details)',
  'bankDetails.receiptEmail': 'Receipt email (Payment details)',
  'bankDetails.paymentPurpose': 'Payment purpose (Payment details)',
  positionId: 'Position',
  authorUserId: 'Comment author',
};

//===================================================================

export function getAdminAuditFieldLabel(field: string): string {
  if (/^orderProducts(?:\.\d+)?$/.test(field)) return 'Order products';

  const known = FIELD_LABELS[field];

  if (known) return known;

  const words = field
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_.-]+/g, ' ')
    .replace(/\bids\b/gi, 'IDs')
    .replace(/\bid\b/gi, 'ID')
    .trim();

  return words ? words[0].toUpperCase() + words.slice(1) : field;
}

//===================================================================

export function getAdminAuditFieldsSummary(fields: readonly string[]): string {
  const preview = fields.slice(0, 3).map(getAdminAuditFieldLabel).join(', ');
  const remaining = fields.length - 3;

  return remaining > 0 ? `${preview} … ${remaining} more changes` : preview;
}

//===================================================================

/** Select and order fields for the detail table without modifying audit data. */
export function getAdminAuditDetailFields(
  details: AdminAuditDetails
): readonly string[] {
  if (
    details.entityType === 'pharmacyOwner' &&
    details.action === 'pharmacyOwner.account.created'
  ) {
    // A registration is presented as one account creation. Missing
    // historical snapshot values remain unavailable, not reconstructed.
    return ['email', 'name', 'phone', 'status', 'registrationDocuments'];
  }

  return details.changedFields;
}

//===================================================================

export function getAuditColorSwatch(
  value: AdminAuditValue | undefined
): string | null {
  return typeof value === 'string' &&
    /^#[a-f0-9]{3}(?:[a-f0-9]{3})?(?:[a-f0-9]{2})?$/i.test(value)
    ? value
    : null;
}

//===================================================================

/** User fields and pharmacy fields have different semantic section labels. */
export function getAdminAuditChangedFieldLabel(
  field: string,
  entityType: string
): string {
  if (entityType === 'order' && /^orderProducts(?:\.\d+)?$/.test(field))
    return 'Order products';

  if (entityType === 'pharmacy') {
    const pharmacyDataFields: Record<string, string> = {
      name: 'Pharmacy name (Pharmacy data)',
      phone: 'Phone (Pharmacy data)',
      email: 'Email (Pharmacy data)',
      shortDescription: 'Short description (Pharmacy data)',
      workingHours: 'Working hours (Pharmacy data)',
      imageUrl: 'Pharmacy photo (Pharmacy data)',
      photoFingerprint: 'Pharmacy photo (Pharmacy data)',
    };

    if (pharmacyDataFields[field]) return pharmacyDataFields[field];
  }

  return getAdminAuditFieldLabel(field);
}
