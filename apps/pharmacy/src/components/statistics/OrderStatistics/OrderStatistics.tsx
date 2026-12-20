import { ORDER_STATUS_PRESENTATION } from '@e-pharmacy/config/presentation';

import {
  OrderStatusCards,
  type OrderStatusCardsProps,
} from '@e-pharmacy/ui/statistics';

//===================================================================

export type OrderStatisticsProps = Omit<
  OrderStatusCardsProps,
  'statusPresentation'
>;

//===================================================================

// Keep Pharmacy's presentation configuration at the application boundary.
// Both cabinets render the same shared cards.
export function OrderStatistics(props: OrderStatisticsProps) {
  return (
    <OrderStatusCards
      {...props}
      statusPresentation={ORDER_STATUS_PRESENTATION}
    />
  );
}

export default OrderStatistics;
