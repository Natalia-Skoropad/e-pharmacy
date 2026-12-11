import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { User } from '../../models/accounts/user.model';

import { Product } from '../../models/catalog/product.model';
import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';

import { ProductOffer } from '../../models/inventory/productOffer.model';
import { StockMovement } from '../../models/inventory/stockMovement.model';

import { getTestProductCategoryId } from '../catalog/__tests__/product-category-test.helper';
import { ensureCatalogProductOffer } from '../catalog/product-offer-initialization.service';

import {
  lockActiveProduct,
  withProductInventoryTransaction,
} from '../catalog/product-inventory-lock';

import { createPharmacyDraftService } from './pharmacy-create.service';
import { deleteOwnedPharmacyDraftService } from './pharmacy-owner-delete-draft.service';

//===============================================================

const MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;

//===============================================================

function hasStatus(error: unknown, status: number): boolean {
  return Boolean(
    error &&
    typeof error === 'object' &&
    'status' in error &&
    error.status === status
  );
}

//===============================================================

test(
  'create second / third draft: idempotency, audit, owner isolation and blocked accounts',
  { skip: !MONGODB_URI },

  async () => {
    await mongoose.connect(MONGODB_URI!);

    const userIds: Types.ObjectId[] = [];
    const pharmacyIds: Types.ObjectId[] = [];
    const productId = new Types.ObjectId();

    async function makeOwner(status: 'new' | 'active' | 'blocked') {
      const id = new Types.ObjectId();

      userIds.push(id);

      await User.create({
        _id: id,
        name: 'Draft Tester',
        email: `draft-${status}-${id.toHexString()}@example.com`,
        phone: `+380${String((BigInt('0x' + id.toHexString().slice(-12)) % 900000000n) + 100000000n)}`,
        password: 'fake-hash',
        role: 'pharmacy',
        status,
      });

      return String(id);
    }

    try {
      const owner = await makeOwner('new');
      const secondOwner = await makeOwner('active');
      const blocked = await makeOwner('blocked');
      const manager = await makeOwner('active');

      const oldPharmacy = await Pharmacy.create({
        name: 'Existing Pharmacy',
        ownerId: owner,
        status: 'active',
        managerUserIds: [],
        documents: [],
      });

      pharmacyIds.push(oldPharmacy._id);

      const managed = await Pharmacy.create({
        name: 'Managed Pharmacy',
        ownerId: secondOwner,
        managerUserIds: [manager],
        status: 'new',
        documents: [],
      });

      pharmacyIds.push(managed._id);

      const clientRequestId = randomUUID();

      const first = await createPharmacyDraftService(
        owner,

        {
          clientRequestId,
          name: 'New Pharmacy B',
        },

        randomUUID()
      );

      pharmacyIds.push(new Types.ObjectId(first.pharmacy.id));
      assert.equal(first.replayed, false);
      assert.equal(first.pharmacy.status, 'new');
      assert.deepEqual(first.pharmacy.documents, []);
      assert.equal(first.pharmacy.location, undefined);
      assert.equal(first.pharmacy.bankDetails?.iban, undefined);

      const retry = await createPharmacyDraftService(
        owner,

        {
          clientRequestId,
          name: 'New Pharmacy B',
        },

        randomUUID()
      );

      assert.equal(retry.replayed, true);
      assert.equal(retry.pharmacy.id, first.pharmacy.id);

      await assert.rejects(
        createPharmacyDraftService(
          owner,
          { clientRequestId, name: 'Changed Name' },
          randomUUID()
        ),

        (error) => hasStatus(error, 409)
      );

      // Use a fixture-specific value: contact identifiers are globally
      // reserved across different owners and integration runs.
      const thirdPharmacyEmail = `draft-${owner}@example.com`;

      const third = await createPharmacyDraftService(
        owner,

        {
          clientRequestId: randomUUID(),
          name: 'New Pharmacy C',
          location: { settlement: 'Odesa' },
          email: thirdPharmacyEmail.toUpperCase(),
        },

        randomUUID()
      );

      pharmacyIds.push(new Types.ObjectId(third.pharmacy.id));
      assert.notEqual(third.pharmacy.id, first.pharmacy.id);
      assert.equal(third.pharmacy.location?.settlement, 'Odesa');
      assert.equal(third.pharmacy.location?.region, undefined);
      assert.equal(third.pharmacy.email, thirdPharmacyEmail);

      assert.equal(
        (await Pharmacy.findById(oldPharmacy._id))?.name,
        'Existing Pharmacy'
      );

      assert.equal(await Pharmacy.countDocuments({ ownerId: owner }), 3);

      assert.deepEqual(
        (await Pharmacy.findById(first.pharmacy.id))?.managerUserIds,
        []
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          action: 'pharmacy.created',
          entityId: first.pharmacy.id,
        }),
        1
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          action: 'pharmacy.created',
          scopeEntityId: owner,
          entityId: { $in: [first.pharmacy.id, third.pharmacy.id] },
        }),
        2
      );

      await assert.rejects(
        createPharmacyDraftService(
          blocked,
          { clientRequestId: randomUUID(), name: 'Blocked Pharmacy' },
          randomUUID()
        ),

        (error) => hasStatus(error, 403)
      );

      await assert.rejects(
        createPharmacyDraftService(
          manager,
          { clientRequestId: randomUUID(), name: 'Employee Pharmacy' },
          randomUUID()
        ),

        (error) => hasStatus(error, 403)
      );

      assert.equal(await Pharmacy.countDocuments({ ownerId: manager }), 0);

      // A future inherited, empty offer must not make a draft undeletable.
      const categoryId = await getTestProductCategoryId();

      await Product.create({
        _id: productId,
        name: 'Draft inherited product',
        article: `DRAFT-${String(productId)}`,
        categoryId,
        status: 'active',
        inStock: false,
      });

      await OwnerProductSelection.create({ ownerId: owner, productId });

      await withProductInventoryTransaction(undefined, async (session) => {
        await lockActiveProduct(productId, session);

        for (const pharmacyId of [
          new Types.ObjectId(first.pharmacy.id),
          oldPharmacy._id,
        ]) {
          assert.equal(
            await ensureCatalogProductOffer(
              { productId, pharmacyId, quantity: 0 },
              session
            ),
            true
          );
        }
      });

      assert.equal(await StockMovement.countDocuments({ productId }), 0);

      const draft = await Pharmacy.findById(first.pharmacy.id);

      assert.ok(draft);

      const revision = draft.updatedAt.toISOString();

      const offer = await ProductOffer.findOne({
        productId,
        pharmacyId: draft._id,
      });

      assert.ok(offer);

      await ProductOffer.updateOne(
        { _id: offer._id },
        { $set: { totalQuantity: 1, availableQuantity: 1 } }
      );

      await assert.rejects(
        deleteOwnedPharmacyDraftService(
          owner,
          first.pharmacy.id,
          revision,
          randomUUID()
        ),

        (error) => hasStatus(error, 409)
      );

      await ProductOffer.updateOne(
        { _id: offer._id },
        { $set: { totalQuantity: 0, availableQuantity: 0 } }
      );

      await StockMovement.create({
        productOfferId: offer._id,
        productId,
        pharmacyId: draft._id,
        eventType: 'write_off',
        source: 'pharmacy_stock',
        quantity: 1,
        stockDelta: -1,
        availableDelta: -1,
        reservedDelta: 0,
        stockAfter: 0,
        availableAfter: 0,
        reservedAfter: 0,
        unitPrice: offer.price,
        comment: 'Historical stock movement',
        occurredAt: new Date(),
      });

      await assert.rejects(
        deleteOwnedPharmacyDraftService(
          owner,
          first.pharmacy.id,
          revision,
          randomUUID()
        ),

        (error) => hasStatus(error, 409)
      );

      assert.ok(await Pharmacy.exists({ _id: draft._id }));
      assert.ok(await ProductOffer.exists({ _id: offer._id }));

      // Remove only the test fixture to exercise the independent empty-offer case.
      await StockMovement.deleteMany({ productId });

      assert.deepEqual(
        await deleteOwnedPharmacyDraftService(
          owner,
          first.pharmacy.id,
          revision,
          randomUUID()
        ),
        { deleted: true }
      );

      assert.equal(await Pharmacy.exists({ _id: draft._id }), null);
      assert.equal(await ProductOffer.exists({ _id: offer._id }), null);

      assert.ok(
        await OwnerProductSelection.exists({ ownerId: owner, productId })
      );

      assert.ok(
        await ProductOffer.exists({ pharmacyId: oldPharmacy._id, productId })
      );
    } finally {
      await StockMovement.deleteMany({ productId });
      await ProductOffer.deleteMany({ productId });
      await OwnerProductSelection.deleteMany({ productId });
      await Product.deleteOne({ _id: productId });

      await AdminAuditLog.deleteMany({
        entityId: { $in: pharmacyIds.map(String) },
      });

      await Pharmacy.deleteMany({ _id: { $in: pharmacyIds } });
      await User.deleteMany({ _id: { $in: userIds } });
      await mongoose.disconnect();
    }
  }
);
