import { Types, type ClientSession, type Connection } from 'mongoose';

import { USER_ROLES } from '../../constants/auth/auth';

import { User } from '../../models/accounts/user.model';
import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { ProductOffer } from '../../models/inventory/productOffer.model';

import { Product } from '../../models/catalog/product.model';
import { OwnerProductSelection } from '../../models/catalog/ownerProductSelection.model';

//===================================================================

type Database = NonNullable<Connection['db']>;

//===================================================================

const id = (value: unknown) =>
  value instanceof Types.ObjectId ? value.toHexString() : '';

//===================================================================

const status = (value: unknown) => (typeof value === 'string' ? value : '');
const date = (value: unknown) => (value instanceof Date ? value : undefined);
const number = (value: unknown) => (typeof value === 'number' ? value : NaN);

//===================================================================

export async function readOwnerCatalogSnapshot(
  db: Database,
  session?: ClientSession
) {
  // Raw projections avoid hydration/defaults masking malformed legacy data.
  // Only product catalog names/articles are read; no personal names, contact details,
  // document contents or connection URI are read.
  const owners = await db
    .collection(User.collection.name)
    .find(
      { role: USER_ROLES.PHARMACY },
      { session, projection: { _id: 1, status: 1 } }
    )
    .toArray();

  const pharmacies = await db
    .collection(Pharmacy.collection.name)
    .find({}, { session, projection: { _id: 1, ownerId: 1, status: 1 } })
    .toArray();

  const products = await db
    .collection(Product.collection.name)
    .find(
      {},
      {
        session,
        projection: { _id: 1, status: 1, name: 1, article: 1, price: 1 },
      }
    )
    .toArray();

  const selections = await db
    .collection(OwnerProductSelection.collection.name)
    .find(
      {},
      {
        session,
        projection: { _id: 1, ownerId: 1, productId: 1, createdAt: 1 },
      }
    )
    .toArray();

  const offers = await db
    .collection(ProductOffer.collection.name)
    .find(
      {},
      {
        session,

        projection: {
          _id: 1,
          productId: 1,
          pharmacyId: 1,
          createdAt: 1,
          price: 1,
          totalQuantity: 1,
          reservedQuantity: 1,
          availableQuantity: 1,
        },
      }
    )
    .toArray();

  const snapshot = {
    owners: owners.map((row) => ({
      id: id(row._id),
      status: status(row.status),
    })),

    pharmacies: pharmacies.map((row) => ({
      id: id(row._id),
      ownerId: id(row.ownerId),
      status: status(row.status),
    })),

    products: products.map((row) => ({
      id: id(row._id),
      status: status(row.status),
    })),

    selections: selections.map((row) => ({
      id: id(row._id),
      ownerId: id(row.ownerId),
      productId: id(row.productId),
      createdAt: date(row.createdAt),
    })),

    offers: offers.map((row) => ({
      id: id(row._id),
      pharmacyId: id(row.pharmacyId),
      productId: id(row.productId),
      createdAt: date(row.createdAt),
      price: number(row.price),
      totalQuantity: number(row.totalQuantity),
      reservedQuantity: number(row.reservedQuantity),
      availableQuantity: number(row.availableQuantity),
    })),
  };

  return { snapshot, products };
}

//===================================================================

export async function readOwnerCatalogUniqueIndexes(db: Database) {
  async function hasUniquePair(
    collectionName: string,
    first: string,
    second: string
  ) {
    const exists = await db
      .listCollections({ name: collectionName }, { nameOnly: true })
      .hasNext();

    if (!exists) return false;

    const indexes = await db.collection(collectionName).indexes();

    return indexes.some((index) => {
      const fields = Object.keys(index.key);

      return (
        index.unique === true &&
        !index.sparse &&
        !index.partialFilterExpression &&
        fields.length === 2 &&
        fields.includes(first) &&
        fields.includes(second) &&
        index.key[first] === 1 &&
        index.key[second] === 1
      );
    });
  }

  return {
    ownerProduct: await hasUniquePair(
      OwnerProductSelection.collection.name,
      'ownerId',
      'productId'
    ),

    pharmacyProduct: await hasUniquePair(
      ProductOffer.collection.name,
      'pharmacyId',
      'productId'
    ),
  };
}
