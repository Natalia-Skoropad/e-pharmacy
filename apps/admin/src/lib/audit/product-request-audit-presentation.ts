// Compatibility entrypoint; the audit contract is shared by both cabinets.
export {
  type ProductRequestAuditStatus,
  type ProductRequestAuditCategory,
  type ProductRequestAuditRow,
  getProductRequestAuditFieldLabels,
  getProductRequestAuditRows,
  getProductRequestAuditReason,
} from '@e-pharmacy/validation/audit';
