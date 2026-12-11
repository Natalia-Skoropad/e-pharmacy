import assert from 'node:assert/strict';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Order } from '../../models/orders/order.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import { Product } from '../../models/catalog/product.model';
import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { StockMovement } from '../../models/inventory/stockMovement.model';

import type { HttpError } from '../../types/http/errors';
import { initialDemoOfferPrice } from '../../utils/catalog/demo-offer-price';

import { createManagerOrderService } from '../orders/order-manager-orders.service';
import { seedIntegrationPharmacyActors } from '../__tests__/fixtures/pharmacy-integration-actors.helper';

import {
  lockActiveProduct,
  withProductInventoryTransaction,
} from './product-inventory-lock';

import {
  addProductToOwnerCatalogService,
  removeProductFromOwnerCatalogService,
} from './product-management.service';

import { ensureCatalogProductOffer } from './product-offer-initialization.service';
import { getTestProductCategoryId } from './__tests__/product-category-test.helper';

//===================================================================

const TEST_MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;
const shouldSkip = !TEST_MONGODB_URI;

//===================================================================

function getTestMongoUri(): string {
  if (!TEST_MONGODB_URI) {
    throw new Error(
      'E_PHARMACY_TEST_MONGODB_URI is required for Mongo integration tests.'
    );
  }

  return TEST_MONGODB_URI;
}

//===================================================================

function getPhoneSuffix(seed: string): string {
  return String(Number.parseInt(seed.slice(-6), 16) % 10_000_000).padStart(
    7,
    '0'
  );
}

//===================================================================

test(
  'product offer mutations remain consistent under concurrent add and order/remove races',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const medicineCategoryId = await getTestProductCategoryId();

    const suffix = new Types.ObjectId().toHexString().toUpperCase();
    const ownerId = new Types.ObjectId();
    const pharmacyId = new Types.ObjectId();
    const productId = new Types.ObjectId();
    const clientId = new Types.ObjectId();
    const phoneSuffix = getPhoneSuffix(suffix);

    await seedIntegrationPharmacyActors([ownerId]);

    await Promise.all([
      Pharmacy.create({
        _id: pharmacyId,
        ownerId,
        managerUserIds: [],
        documents: [],
        name: `Atomic Pharmacy ${suffix.slice(-8)}`,
        status: 'active',
      }),

      Product.create({
        _id: productId,
        name: `Atomic Product ${suffix.slice(-8)}`,
        article: `AT-${suffix.slice(-12)}`,
        categoryId: medicineCategoryId,
        status: 'active',
        inStock: true,
      }),

      User.create({
        _id: clientId,
        name: 'Atomic Test Client',
        email: `atomic-${suffix.toLowerCase()}@example.com`,
        password: 'test-password-hash',
        role: 'client',
        status: 'active',
        phone: `+38050${phoneSuffix}`,
        isDefaultPharmacyClient: true,
        defaultClientPharmacyId: pharmacyId,
      }),
    ]);

    try {
      const addResults = await Promise.allSettled([
        addProductToOwnerCatalogService(
          productId.toString(),
          ownerId.toString()
        ),

        addProductToOwnerCatalogService(
          productId.toString(),
          ownerId.toString()
        ),
      ]);

      assert.equal(
        addResults.filter((result) => result.status === 'fulfilled').length,
        2
      );

      assert.equal(
        await OwnerProductSelection.countDocuments({ ownerId, productId }),
        1
      );

      assert.equal(
        await ProductOffer.countDocuments({ productId, pharmacyId }),
        1
      );

      const offer = await ProductOffer.findOne({ productId, pharmacyId }).lean<{
        _id: Types.ObjectId;
        price: number;
      } | null>();

      assert.ok(offer);

      assert.equal(
        offer.price,
        initialDemoOfferPrice(String(productId), String(pharmacyId))
      );

      assert.equal(
        await StockMovement.countDocuments({
          productOfferId: offer._id,
          unitPrice: offer.price,
        }),
        1
      );

      assert.equal(
        await StockMovement.countDocuments({
          productOfferId: offer._id,
          eventType: 'arrival',
        }),
        1
      );

      const originalOffer = await ProductOffer.findById(offer._id).lean();

      await withProductInventoryTransaction(undefined, async (session) => {
        await lockActiveProduct(productId, session);

        assert.equal(
          await ensureCatalogProductOffer(
            { productId, pharmacyId, legacyPrice: 1, quantity: 0 },
            session
          ),
          false
        );
      });

      assert.deepEqual(
        await ProductOffer.findById(offer._id).lean(),
        originalOffer
      );

      assert.equal(
        await StockMovement.countDocuments({ productOfferId: offer._id }),
        1
      );

      // Even initial stock before any customer order prevents owner-wide removal.
      await assert.rejects(
        () =>
          removeProductFromOwnerCatalogService(
            productId.toString(),
            ownerId.toString()
          ),

        (error: HttpError) =>
          error.status === 409 &&
          error.code === 'PRODUCT_MANAGEMENT_HAS_REMAINING_STOCK'
      );

      assert.ok(await ProductOffer.exists({ _id: offer._id }));

      assert.equal(
        await StockMovement.countDocuments({ productOfferId: offer._id }),
        1
      );

      const [removeResult, orderResult] = await Promise.allSettled([
        removeProductFromOwnerCatalogService(
          productId.toString(),
          ownerId.toString()
        ),

        createManagerOrderService(
          { id: ownerId.toString(), role: 'pharmacy' },
          {
            clientRequestId: '89cf0a15-d61e-4d8b-94b6-c2b9cbeb81cb',
            clientId: clientId.toString(),
            items: [{ productOfferId: offer._id.toString(), quantity: 1 }],
            paymentMethod: 'cash',
            deliveryMethod: 'pickup',
            comment: '',
          }
        ),
      ]);

      assert.notEqual(
        removeResult.status === 'fulfilled' &&
          orderResult.status === 'fulfilled',

        true,
        'remove and order creation must not both commit for the same offer'
      );

      const persistedOffer = await ProductOffer.findById(offer._id).lean();

      const relatedOrder = await Order.findOne({
        'items.productOfferId': offer._id,
      }).lean();

      if (orderResult.status === 'fulfilled') {
        assert.ok(
          persistedOffer,
          'committed order must retain its product offer'
        );

        assert.ok(relatedOrder, 'committed order must be persisted');
        assert.equal(removeResult.status, 'rejected');
      } else if (removeResult.status === 'fulfilled') {
        assert.equal(persistedOffer, null);
        assert.equal(relatedOrder, null);
      } else {
        assert.fail(
          'one of the concurrent order/remove operations must commit'
        );
      }
    } finally {
      const offers = await ProductOffer.find({ productId, pharmacyId })
        .select('_id')
        .lean<Array<{ _id: Types.ObjectId }>>();

      const offerIds = offers.map((offer) => offer._id);

      await Promise.all([
        AdminAuditLog.deleteMany({
          entityType: 'order',
          pharmacyId: String(pharmacyId),
        }),

        Order.deleteMany({ pharmacyId }),
        StockMovement.deleteMany({ productId, pharmacyId }),
        ProductOffer.deleteMany({ productId, pharmacyId }),
        OwnerProductSelection.deleteMany({ ownerId, productId }),
        Product.deleteOne({ _id: productId }),
        Pharmacy.deleteOne({ _id: pharmacyId }),
        User.deleteMany({ _id: { $in: [ownerId, clientId] } }),

        ...(offerIds.length
          ? [StockMovement.deleteMany({ productOfferId: { $in: offerIds } })]
          : []),
      ]);

      await mongoose.disconnect();
    }
  }
);
