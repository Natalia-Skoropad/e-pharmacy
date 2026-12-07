import type { ClientSession } from 'mongoose';

import { OwnerProductSelection } from '../../../models/catalog/ownerProductSelection.model';
import { ProductRequest } from '../../../models/catalog/productRequest.model';

import { ProductOffer } from '../../../models/inventory/productOffer.model';
import { StockMovement } from '../../../models/inventory/stockMovement.model';

import { Order } from '../../../models/orders/order.model';
import { ProductReview } from '../../../models/reviews/productReview.model';
import { Client } from '../../../models/clients/client.model';
import { ProductAdminComment } from '../../../models/admin/comments/productAdminComment.model';
import { PharmacyNote } from '../../../models/pharmacies/pharmacyNote.model';

//===================================================================

// Shared read-only eligibility and transactional delete guard.
export async function hasAdminProductDeleteDependencies(
  id: string,
  session?: ClientSession
): Promise<boolean> {
  return Boolean(
    (await ProductOffer.exists({ productId: id }).session(session ?? null)) ||
    (await StockMovement.exists({ productId: id }).session(session ?? null)) ||
    (await OwnerProductSelection.exists({ productId: id }).session(
      session ?? null
    )) ||
    (await ProductRequest.exists({ productId: id }).session(session ?? null)) ||
    (await Order.exists({ 'items.productId': id }).session(session ?? null)) ||
    (await ProductReview.exists({ productId: id }).session(session ?? null)) ||
    (await Client.exists({ favoriteProductIds: id }).session(
      session ?? null
    )) ||
    (await ProductAdminComment.exists({ productId: id }).session(
      session ?? null
    )) ||
    (await PharmacyNote.exists({
      entityType: 'product',
      entityId: id,
    }).session(session ?? null))
  );
}
