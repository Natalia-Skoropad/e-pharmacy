import { Types } from 'mongoose';

import { HTTP_STATUS } from '../../constants/http/httpStatus';
import { httpError } from '../../utils/http/httpError';
import type { OrderSalesStatisticsQuery } from '../../schemas/orders/order.schema';

import { getOrderSalesStatisticsForPharmaciesService } from '../orders/order-sales-statistics.service';

import { getOwnedClientPharmacyIds } from './client-owner-scope';
import { getClientByIdService } from './client-registry.service';
import { loadClientOrderStatistics } from './client-order-statistics';

//===============================================================

/** Resolve the persisted owner scope first; never use the selected pharmacy. */
async function getClientAnalyticsScope(
  userId: string,
  clientId: string,
  selectedPharmacyId?: string
) {
  const { client } = await getClientByIdService(userId, clientId, true);
  const ownedIds = await getOwnedClientPharmacyIds(userId);

  if (
    selectedPharmacyId &&
    !ownedIds.some((id) => String(id) === selectedPharmacyId.toLowerCase())
  ) {
    throw httpError(
      HTTP_STATUS.FORBIDDEN,
      'Pharmacy does not belong to this owner.'
    );
  }

  const pharmacyIds = client.isDefault
    ? ownedIds.filter((id) => String(id) === client.pharmacyId)
    : ownedIds;

  return {
    clientObjectId: new Types.ObjectId(clientId),

    pharmacyIds: pharmacyIds.filter(
      (id) =>
        !selectedPharmacyId || String(id) === selectedPharmacyId.toLowerCase()
    ),
  };
}

//===============================================================

/** Includes zero values for every status when a client has no orders. */
export async function getClientOrderStatisticsService(
  userId: string,
  clientId: string,
  pharmacyId?: string
) {
  const { clientObjectId, pharmacyIds } = await getClientAnalyticsScope(
    userId,
    clientId,
    pharmacyId
  );

  return loadClientOrderStatistics(clientObjectId, {
    kind: 'pharmacies',
    pharmacyIds,
  });
}

//===============================================================

export async function getClientSalesStatisticsService(
  userId: string,
  clientId: string,
  query: OrderSalesStatisticsQuery
) {
  const { pharmacyIds } = await getClientAnalyticsScope(
    userId,
    clientId,
    query.pharmacyId
  );

  return getOrderSalesStatisticsForPharmaciesService(
    pharmacyIds.map(String),
    query,
    clientId
  );
}
