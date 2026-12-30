import assert from 'node:assert/strict';
import { createHash, randomInt } from 'node:crypto';
import test from 'node:test';
import mongoose, { Types } from 'mongoose';

import { ADMIN_AUDIT_ACTIONS } from '../../constants/admin/audit/admin-audit';
import { ADMIN_PERMISSIONS } from '../../constants/admin/access/admin-permissions';

import { PHARMACY_DOCUMENT_RULES } from '../../constants/pharmacies/pharmacy-document-validation';

import { AdminAuditLog } from '../../models/audit/adminAuditLog.model';
import { Client } from '../../models/clients/client.model';

import { Pharmacy } from '../../models/pharmacies/pharmacy.model';
import { PharmacyPaymentIdentifier } from '../../models/pharmacies/pharmacyPaymentIdentifier.model';
import { PharmacyDocumentFile } from '../../models/pharmacies/pharmacyDocumentFile.model';

import { PharmacyOwnerDocument } from '../../models/owners/pharmacyOwnerDocument.model';
import { PharmacyRegistrationUploadSession } from '../../models/owners/pharmacyRegistrationUploadSession.model';

import { Session } from '../../models/accounts/session.model';
import { User } from '../../models/accounts/user.model';

import type { PharmacyVerificationDocumentMetadata } from '../../types/pharmacies/pharmacy';
import { comparePassword, hashPassword } from '../../utils/auth/password';

import {
  getPharmacyOwnerDocumentContentService,
  listPharmacyOwnerDocumentsService,
} from '../owners/pharmacy-owner-document.service';

import { getAdminAuditLogService } from '../admin/audit/admin-audit-read.service';
import { updatePharmacyStatusByAdminService } from '../admin/pharmacies/admin.service';

import { getAdminPharmacyOwnerActivityDetailsService } from '../admin/owners/admin-pharmacy-owner-activity.service';
import { getAdminPharmacyOwnerDetailService } from '../admin/owners/admin-pharmacy-owner-detail.service';

import {
  createPrivatePharmacyDocumentUploadService,
  createRegistrationPharmacyDocumentUploadService,
  createRegistrationPharmacyDocumentUploadSessionService,
  getPrivatePharmacyDocumentContentService,
} from '../pharmacies/pharmacy-document.service';

import {
  getMyPharmacyProfileService,
  updateMyPharmacyProfileService,
} from '../pharmacies/pharmacy-owner-profile.service';

import {
  sendMyPharmacyForVerificationService,
  submitMyPharmacyModerationService,
} from '../pharmacies/pharmacy-moderation.service';

import { moderationReadyPharmacyFields } from '../__tests__/fixtures/pharmacy-moderation-ready.helper';

import { loginUserService } from './auth-login.service';

import {
  refreshAuthSessionService,
  revokeAllUserSessionsByRefreshTokensService,
  revokeSessionByRefreshTokenService,
} from './auth-sessions.service';

import { registerUserService } from './auth-register.service';

import {
  requestPasswordResetService,
  resetPasswordService,
  updateUserPasswordService,
} from './auth-password.service';

import {
  getUserByIdService,
  updateUserProfileService,
} from './auth-profile.service';

//===============================================================

const TEST_MONGODB_URI = process.env.E_PHARMACY_TEST_MONGODB_URI;
const shouldSkip = !TEST_MONGODB_URI;

//===============================================================

function getTestMongoUri(): string {
  if (!TEST_MONGODB_URI) {
    throw new Error(
      'E_PHARMACY_TEST_MONGODB_URI is required for Mongo integration tests.'
    );
  }

  return TEST_MONGODB_URI;
}

//===============================================================

function uniqueIdentity(prefix: string) {
  const suffix = new Types.ObjectId().toHexString();

  const maxEmailPrefixLength = 64 - suffix.length - '-@example.com'.length;

  return {
    email: `${prefix.slice(0, maxEmailPrefixLength)}-${suffix}@example.com`,
    phone: `+380${randomInt(100_000_000, 1_000_000_000)}`,
  };
}

//===============================================================

async function cleanup(email: string): Promise<void> {
  const user = await User.findOne({ email }).lean<{
    _id: Types.ObjectId;
  } | null>();

  if (!user) return;

  const pharmacyIds = await Pharmacy.distinct('_id', { ownerId: user._id });

  const registrationUploadSessionIds = await PharmacyDocumentFile.find({
    uploadedByUserId: user._id,
    registrationUploadSessionId: { $exists: true },
  }).distinct('registrationUploadSessionId');

  await Promise.all([
    AdminAuditLog.deleteMany({
      $or: [
        { actorUserId: user._id },
        { entityId: String(user._id) },
        { scopeEntityId: String(user._id) },
      ],
    }),

    Client.deleteMany({ userId: user._id }),
    Pharmacy.deleteMany({ ownerId: user._id }),
    PharmacyPaymentIdentifier.deleteMany({ pharmacyId: { $in: pharmacyIds } }),
    Session.deleteMany({ userId: user._id }),
    PharmacyDocumentFile.deleteMany({ uploadedByUserId: user._id }),
    PharmacyOwnerDocument.deleteMany({ ownerUserId: user._id }),

    PharmacyRegistrationUploadSession.deleteMany({
      _id: { $in: registrationUploadSessionIds },
    }),
  ]);

  await User.deleteOne({ _id: user._id });
}

//===============================================================

test(
  'registration rolls User back when Client creation fails',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('client-rollback');
    const originalCreate = Client.create.bind(Client);

    try {
      Client.create = (async () => {
        throw new Error('forced client profile failure');
      }) as typeof Client.create;

      await assert.rejects(
        () =>
          registerUserService({
            name: 'Client Rollback',
            email: identity.email,
            phone: identity.phone,
            password: 'SecurePassword123!',
            role: 'client',
          }),
        /forced client profile failure/
      );

      assert.equal(await User.exists({ email: identity.email }), null);
    } finally {
      Client.create = originalCreate as typeof Client.create;

      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'registration rolls User and Owner documents back when document claim fails',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('pharmacy-rollback');

    try {
      await assert.rejects(() =>
        registerUserService({
          name: 'Pharmacy Rollback',
          email: identity.email,
          phone: identity.phone,
          password: 'SecurePassword123!',
          role: 'pharmacy',

          pharmacyDocuments: [
            {
              documentId: new Types.ObjectId().toHexString(),
              claimToken: 'a'.repeat(64),
            },
          ],
        })
      );

      assert.equal(await User.exists({ email: identity.email }), null);
      assert.equal(await Pharmacy.exists({ email: identity.email }), null);
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'session creation failure does not roll back a committed registration',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('session-failure');
    const originalSave = Session.prototype.save;

    try {
      // Session creation uses `new Session(...).save()` in auth-sessions.service.ts.
      // Force that write path to fail so the assertion exercises recovery.
      Session.prototype.save = (async () => {
        throw new Error('forced session failure');
      }) as typeof Session.prototype.save;

      await assert.rejects(
        () =>
          registerUserService({
            name: 'Session Failure',
            email: identity.email,
            phone: identity.phone,
            password: 'SecurePassword123!',
            role: 'client',
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_REGISTRATION_SESSION_FAILED'
      );

      const user = await User.findOne({ email: identity.email });

      assert.ok(user);
      assert.ok(await Client.exists({ userId: user._id }));

      const audits = await AdminAuditLog.find({
        scopeEntityId: String(user._id),
        action: ADMIN_AUDIT_ACTIONS.CLIENT_ACCOUNT_CREATED,
      }).lean();

      assert.equal(audits.length, 1);
      assert.equal(String(audits[0]?.actorUserId), String(user._id));
      assert.equal(audits[0]?.scopeEntityType, 'client');
      assert.deepEqual(audits[0]?.before, {});

      assert.deepEqual(audits[0]?.after, {
        status: 'active',
        name: 'Session Failure',
        email: identity.email,
        phone: identity.phone,
        address: null,
      });
    } finally {
      Session.prototype.save = originalSave;
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'concurrent duplicate email registration creates one identity only',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('duplicate-email');

    try {
      const results = await Promise.allSettled([
        registerUserService({
          name: 'Duplicate A',
          email: identity.email,
          phone: identity.phone,
          password: 'SecurePassword123!',
          role: 'client',
        }),

        registerUserService({
          name: 'Duplicate B',
          email: identity.email,
          phone: `+380${new Types.ObjectId().toHexString().slice(-9).replace(/[a-f]/gi, '2')}`,
          password: 'SecurePassword123!',
          role: 'client',
        }),
      ]);

      assert.equal(
        results.filter((result) => result.status === 'fulfilled').length,
        1
      );

      assert.equal(await User.countDocuments({ email: identity.email }), 1);
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'concurrent duplicate phone registration creates one identity only',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('duplicate-phone');
    const secondEmail = uniqueIdentity('duplicate-phone-b').email;

    try {
      const results = await Promise.allSettled([
        registerUserService({
          name: 'Phone A',
          email: identity.email,
          phone: identity.phone,
          password: 'SecurePassword123!',
          role: 'client',
        }),

        registerUserService({
          name: 'Phone B',
          email: secondEmail,
          phone: identity.phone,
          password: 'SecurePassword123!',
          role: 'client',
        }),
      ]);

      assert.equal(
        results.filter((result) => result.status === 'fulfilled').length,
        1
      );

      assert.equal(await User.countDocuments({ phone: identity.phone }), 1);
    } finally {
      await cleanup(identity.email);
      await cleanup(secondEmail);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'password change and revoke-all roll back together when session update fails',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('password-rollback');
    const oldPassword = 'SecurePassword123!';
    const newPassword = 'SecurePassword456!';
    const originalUpdateMany = Session.updateMany;

    try {
      const user = await User.create({
        name: 'Password Rollback',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword(oldPassword),
        role: 'client',
      });

      await Client.create({ userId: user._id });

      Object.defineProperty(Session, 'updateMany', {
        configurable: true,
        writable: true,

        value: async () => {
          throw new Error('forced revoke failure');
        },
      });

      await assert.rejects(
        () =>
          updateUserPasswordService(String(user._id), {
            currentPassword: oldPassword,
            newPassword,
          }),
        /forced revoke failure/
      );

      const persisted = await User.findById(user._id).select('+password');

      assert.ok(persisted);

      assert.equal(
        await comparePassword(oldPassword, persisted.password),
        true
      );

      assert.equal(
        await comparePassword(newPassword, persisted.password),
        false
      );
    } finally {
      Object.defineProperty(Session, 'updateMany', {
        configurable: true,
        writable: true,
        value: originalUpdateMany,
      });

      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'one reset token has exactly one successful concurrent consumer',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('reset-race');

    const token =
      new Types.ObjectId().toHexString() + new Types.ObjectId().toHexString();

    const tokenHash = createHash('sha256').update(token).digest('hex');

    try {
      const user = await User.create({
        name: 'Reset Race',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'client',
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: new Date(Date.now() + 60_000),
      });

      await Client.create({ userId: user._id });

      const results = await Promise.allSettled([
        resetPasswordService({ token, newPassword: 'RacePassword111!' }),
        resetPasswordService({ token, newPassword: 'RacePassword222!' }),
      ]);

      assert.equal(
        results.filter((result) => result.status === 'fulfilled').length,
        1
      );

      assert.equal(
        results.filter((result) => result.status === 'rejected').length,
        1
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'password change revokes refresh tokens from all existing devices',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('refresh-revoke');
    const oldPassword = 'SecurePassword123!';

    try {
      const user = await User.create({
        name: 'Refresh Revoke',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword(oldPassword),
        role: 'client',
      });

      await Client.create({ userId: user._id });

      const first = await loginUserService({
        email: identity.email,
        password: oldPassword,
        application: 'client',
      });

      const second = await loginUserService({
        email: identity.email,
        password: oldPassword,
        application: 'client',
      });

      await updateUserPasswordService(String(user._id), {
        currentPassword: oldPassword,
        newPassword: 'SecurePassword456!',
      });

      await assert.rejects(() =>
        refreshAuthSessionService(first.tokens.refreshToken)
      );

      await assert.rejects(() =>
        refreshAuthSessionService(second.tokens.refreshToken)
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'login does not enumerate unknown accounts, wrong passwords or wrong applications',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('login-enumeration');
    const pharmacyIdentity = uniqueIdentity('login-enumeration-pharmacy');
    const password = 'SecurePassword123!';

    try {
      const user = await User.create({
        name: 'Login Enumeration',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword(password),
        role: 'client',
      });

      await Client.create({ userId: user._id });

      await User.create({
        name: 'Login Enumeration Pharmacy',
        email: pharmacyIdentity.email,
        phone: pharmacyIdentity.phone,
        password: await hashPassword(password),
        role: 'pharmacy',
      });

      const attempts = [
        () =>
          loginUserService({
            email: `unknown-${identity.email}`,
            password: 'WrongPassword123!',
            application: 'client',
          }),

        () =>
          loginUserService({
            email: identity.email,
            password: 'WrongPassword123!',
            application: 'client',
          }),

        () =>
          loginUserService({
            email: identity.email,
            password,
            application: 'pharmacy',
          }),

        () =>
          loginUserService({
            email: pharmacyIdentity.email,
            password,
            application: 'client',
          }),
      ];

      for (const attempt of attempts) {
        await assert.rejects(
          attempt,

          (error: unknown) =>
            error instanceof Error &&
            'status' in error &&
            'code' in error &&
            error.status === 401 &&
            error.code === 'AUTH_INVALID_CREDENTIALS'
        );
      }

      user.status = 'blocked';

      await user.save();

      await assert.rejects(
        () =>
          loginUserService({
            email: identity.email,
            password: 'WrongPassword123!',
            application: 'client',
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_INVALID_CREDENTIALS'
      );

      await assert.rejects(
        () =>
          loginUserService({
            email: identity.email,
            password,
            application: 'client',
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_USER_BLOCKED'
      );
    } finally {
      await cleanup(identity.email);
      await cleanup(pharmacyIdentity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'reading a missing pharmacy profile reports integrity failure without auto-creating one',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('missing-pharmacy-profile');

    try {
      const user = await User.create({
        name: 'Missing Pharmacy Profile',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      await assert.rejects(
        () => getMyPharmacyProfileService(String(user._id)),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'PHARMACY_PROFILE_MISSING'
      );

      assert.equal(await Pharmacy.exists({ ownerId: user._id }), null);
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'owner without a pharmacy can update their profile with owner-scoped audit',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('owner-no-pharmacy-profile');

    try {
      const owner = await User.create({
        name: 'Owner Before',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
        status: 'new',
      });

      const updated = await updateUserProfileService(
        String(owner._id),
        {
          name: 'Owner After',
          expectedRevision: owner.updatedAt.toISOString(),
        },
        `owner-profile-${new Types.ObjectId().toHexString()}`
      );

      assert.equal(updated.name, 'Owner After');
      assert.equal(await Pharmacy.exists({ ownerId: owner._id }), null);

      const audits = await AdminAuditLog.find({
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_PROFILE_UPDATED,
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: String(owner._id),
      }).lean();

      assert.equal(audits.length, 1);
      assert.deepEqual(audits[0]?.changedFields, ['name']);
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy profile document attachment is status-checked and atomic with the Pharmacy update',
  { skip: shouldSkip },

  async (context) => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('profile-document-atomicity');
    const content = Buffer.from('%PDF-1.4');
    const originalFindOneAndUpdate = Pharmacy.findOneAndUpdate;

    try {
      const user = await User.create({
        name: 'Profile Document Atomicity',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ownerId: user._id,
        managerUserIds: [],
        name: 'Atomicity Test Pharmacy',
        phone: user.phone,
        email: user.email,
        documents: [],
        status: 'new',
      });

      const uploaded = await createPrivatePharmacyDocumentUploadService(
        String(user._id),

        {
          name: 'atomic-license.pdf',
          size: content.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
        }
      );

      pharmacy.status = 'on_verification';

      await pharmacy.save();

      await assert.rejects(
        () =>
          updateMyPharmacyProfileService(String(user._id), {
            documents: [{ documentId: uploaded.document.id }],
            expectedRevision: pharmacy.updatedAt.toISOString(),
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'PHARMACY_PROFILE_LOCKED'
      );

      let stored = await PharmacyDocumentFile.findById(uploaded.document.id);

      assert.ok(stored?.expiresAt);
      assert.equal(stored.attachedAt, undefined);

      pharmacy.status = 'new';

      await pharmacy.save();

      Pharmacy.findOneAndUpdate = (async () => {
        throw new Error('forced pharmacy profile write failure');
      }) as unknown as typeof Pharmacy.findOneAndUpdate;

      await assert.rejects(
        () =>
          updateMyPharmacyProfileService(String(user._id), {
            documents: [{ documentId: uploaded.document.id }],
            expectedRevision: pharmacy.updatedAt.toISOString(),
          }),
        /forced pharmacy profile write failure/
      );

      stored = await PharmacyDocumentFile.findById(uploaded.document.id);
      assert.ok(stored?.expiresAt);
      assert.equal(stored.attachedAt, undefined);

      assert.equal(
        await AdminAuditLog.countDocuments({
          entityId: String(pharmacy._id),
          action: ADMIN_AUDIT_ACTIONS.PHARMACY_PROFILE_UPDATED,
        }),
        0
      );

      Pharmacy.findOneAndUpdate = originalFindOneAndUpdate;

      // Keep the upload alive according to MongoDB's real clock, while
      // testing an expired upload according to the service's clock.
      // This prevents the TTL monitor from deleting the fixture between reads.
      const expiresAt = new Date(Date.now() + 10 * 60_000);
      const expiryUpdate = await PharmacyDocumentFile.updateOne(
        { _id: uploaded.document.id },
        { $set: { expiresAt } }
      );

      assert.equal(expiryUpdate.matchedCount, 1);

      context.mock.timers.enable({
        apis: ['Date'],
        now: expiresAt.getTime() + 60_000,
      });

      try {
        await assert.rejects(
          () =>
            updateMyPharmacyProfileService(String(user._id), {
              documents: [{ documentId: uploaded.document.id }],
              expectedRevision: pharmacy.updatedAt.toISOString(),
            }),
          /One or more pharmacy documents are unavailable/
        );

        stored = await PharmacyDocumentFile.findById(uploaded.document.id);
        assert.ok(stored?.expiresAt);
        assert.equal(stored.expiresAt.getTime(), expiresAt.getTime());
        assert.ok(stored.expiresAt.getTime() < Date.now());
        assert.equal(stored.attachedAt, undefined);

        await assert.rejects(
          () =>
            getPrivatePharmacyDocumentContentService(
              String(user._id),
              uploaded.document.id
            ),
          /Pharmacy document was not found/
        );
      } finally {
        context.mock.timers.reset();
      }

      // With the real clock restored, the same upload is still valid.
      assert.ok(expiresAt.getTime() > Date.now());

      const saved = await updateMyPharmacyProfileService(String(user._id), {
        documents: [{ documentId: uploaded.document.id }],
        expectedRevision: pharmacy.updatedAt.toISOString(),
      });

      assert.equal(saved.pharmacy.documents.length, 1);
      assert.equal(saved.pharmacy.documents[0]?.id, uploaded.document.id);

      stored = await PharmacyDocumentFile.findById(uploaded.document.id);
      assert.ok(stored?.attachedAt);
      assert.equal(stored.expiresAt, undefined);

      const profileAudits = await AdminAuditLog.find({
        entityId: String(pharmacy._id),
        action: ADMIN_AUDIT_ACTIONS.PHARMACY_PROFILE_UPDATED,
      }).lean();

      assert.equal(profileAudits.length, 1);

      assert.equal(
        profileAudits[0]?.entityLabelSnapshot,
        'Atomicity Test Pharmacy'
      );
    } finally {
      Pharmacy.findOneAndUpdate = originalFindOneAndUpdate;

      await cleanup(identity.email);
      await PharmacyDocumentFile.deleteMany({ name: 'atomic-license.pdf' });
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy registration creates an owner with private documents and no Pharmacy',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('owner-document-storage');
    const content = Buffer.from('%PDF-1.4 owner evidence');

    let uploadedDocumentId: string | null = null;
    let registrationUploadSessionId: string | undefined;

    const originalCreate = AdminAuditLog.create;

    try {
      const uploadSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      registrationUploadSessionId = uploadSession.uploadSessionId;

      const uploaded = await createRegistrationPharmacyDocumentUploadService({
        name: 'owner-evidence.pdf',
        size: content.byteLength,
        type: 'application/pdf',
        dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
        uploadSessionId: uploadSession.uploadSessionId,
        uploadToken: uploadSession.uploadToken,
      });

      uploadedDocumentId = uploaded.document.id;

      const registrationInput = {
        name: 'Document Storage',
        email: identity.email,
        phone: identity.phone,
        password: 'SecurePassword123!',
        role: 'pharmacy' as const,

        pharmacyDocuments: [
          { documentId: uploaded.document.id, claimToken: uploaded.claimToken },
        ],
      };

      // If the consolidated audit cannot be saved, registration must roll
      // back both the account and the transfer of its private documents.
      const failedRequestId = `owner-registration-failed-${new Types.ObjectId().toHexString()}`;

      AdminAuditLog.create = (async () => {
        throw new Error('forced owner registration audit failure');
      }) as typeof AdminAuditLog.create;

      await assert.rejects(
        () =>
          registerUserService(registrationInput, undefined, failedRequestId),
        /forced owner registration audit failure/
      );

      AdminAuditLog.create = originalCreate;
      assert.equal(await User.exists({ email: identity.email }), null);

      assert.equal(
        await PharmacyOwnerDocument.exists({ _id: uploaded.document.id }),
        null
      );

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: uploaded.document.id })
      );

      assert.ok(
        await PharmacyRegistrationUploadSession.exists({
          _id: uploadSession.uploadSessionId,
        })
      );

      assert.equal(
        await AdminAuditLog.exists({ requestId: failedRequestId }),
        null
      );

      const registration = await registerUserService(registrationInput);

      assert.equal(registration.user.role, 'pharmacy');
      assert.equal(registration.user.status, 'new');

      assert.equal(
        await Pharmacy.exists({ ownerId: registration.user.id }),
        null
      );

      assert.equal(await Client.exists({ userId: registration.user.id }), null);

      const docs = await listPharmacyOwnerDocumentsService(
        registration.user.id
      );

      assert.equal(docs.length, 1);
      assert.equal(docs[0]?.id, uploaded.document.id);

      const downloaded = await getPharmacyOwnerDocumentContentService(
        registration.user.id,
        uploaded.document.id
      );

      assert.deepEqual(Buffer.from(downloaded.content), content);
      assert.equal(downloaded.document.type, 'application/pdf');

      assert.equal(
        await PharmacyDocumentFile.exists({ _id: uploaded.document.id }),
        null
      );

      assert.equal(
        await PharmacyRegistrationUploadSession.exists({
          _id: uploadSession.uploadSessionId,
        }),
        null
      );

      const audits = await AdminAuditLog.find({
        scopeEntityType: 'pharmacyOwner',
        scopeEntityId: registration.user.id,
      }).lean();

      assert.equal(audits.length, 1);

      const audit = audits[0];

      assert.ok(audit);

      assert.equal(
        audit.action,
        ADMIN_AUDIT_ACTIONS.PHARMACY_OWNER_ACCOUNT_CREATED
      );

      assert.equal(audit.entityType, 'pharmacyOwner');
      assert.equal(audit.entityId, registration.user.id);
      assert.equal(String(audit.actorUserId), registration.user.id);

      assert.equal(
        audit.requestId,
        `service-registration:${registration.user.id}`
      );

      const expectedAfter = {
        status: 'new',
        name: 'Document Storage',
        email: identity.email,
        phone: identity.phone,
        registrationDocuments: ['owner-evidence.pdf'],
        documentCount: 1,
        documentMimeTypes: ['application/pdf'],
        documentSizesBytes: [String(content.byteLength)],
        totalDocumentSizeBytes: content.byteLength,
      };

      assert.deepEqual(audit.before, { documentCount: 0 });
      assert.deepEqual(audit.after, expectedAfter);
      assert.deepEqual(audit.changedFields, Object.keys(expectedAfter).sort());

      // The owner detail reuses the consolidated registration event without
      // creating an artificial status-change audit or exposing document data.
      const ownerDetail = await getAdminPharmacyOwnerDetailService(
        registration.user.id,

        {
          userId: new Types.ObjectId().toHexString(),
          status: 'active',
          isPlatformOwner: false,
          permissions: [ADMIN_PERMISSIONS.pharmacyOwners.view],
        }
      );

      assert.equal(audit.actorNameSnapshot, registrationInput.name);

      assert.deepEqual(ownerDetail.statusActivity, {
        created: true,
        before: null,
        after: 'new',
        actorName: audit.actorNameSnapshot,
        reason: null,
        createdAt: audit.createdAt.toISOString(),
      });

      assert.equal(
        await AdminAuditLog.countDocuments({
          scopeEntityType: 'pharmacyOwner',
          scopeEntityId: registration.user.id,
        }),
        1
      );

      // Both read paths expose document metadata in the same account-created
      // event, using the existing Changes snapshot contract.
      const globalDetails = await getAdminAuditLogService(String(audit._id));

      const ownerDetails = await getAdminPharmacyOwnerActivityDetailsService(
        registration.user.id,
        String(audit._id)
      );

      assert.deepEqual(globalDetails.after, expectedAfter);
      assert.deepEqual(globalDetails.before, audit.before);
      assert.deepEqual(globalDetails.changedFields, audit.changedFields);
      assert.deepEqual(ownerDetails, globalDetails);

      assert.doesNotMatch(
        JSON.stringify(globalDetails),
        /sha256|base64|dataUrl|content|binary/i
      );

      assert.doesNotMatch(
        JSON.stringify(audits),
        /sha256|base64|dataUrl|content|binary/i
      );

      await assert.rejects(() =>
        registerUserService({
          name: 'Replayed Claim',
          email: uniqueIdentity('replay').email,
          phone: uniqueIdentity('replay-phone').phone,
          password: 'SecurePassword123!',
          role: 'pharmacy',

          pharmacyDocuments: [
            {
              documentId: uploaded.document.id,
              claimToken: uploaded.claimToken,
            },
          ],
        })
      );
    } finally {
      AdminAuditLog.create = originalCreate;
      await cleanup(identity.email);

      if (uploadedDocumentId) {
        await PharmacyDocumentFile.deleteOne({ _id: uploadedDocumentId });
      }

      if (registrationUploadSessionId) {
        await PharmacyRegistrationUploadSession.deleteOne({
          _id: registrationUploadSessionId,
        });
      }

      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy document upload rejects MIME and size spoofing',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const content = Buffer.from('%PDF-1.4');

    let uploadSessionId: string | undefined;

    try {
      const uploadSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      uploadSessionId = uploadSession.uploadSessionId;

      await assert.rejects(() =>
        createRegistrationPharmacyDocumentUploadService({
          name: 'license.png',
          size: content.byteLength,
          type: 'image/png',
          dataUrl: `data:image/png;base64,${content.toString('base64')}`,
          uploadSessionId: uploadSession.uploadSessionId,
          uploadToken: uploadSession.uploadToken,
        })
      );

      await assert.rejects(() =>
        createRegistrationPharmacyDocumentUploadService({
          name: 'license.pdf',
          size: content.byteLength + 1,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
          uploadSessionId: uploadSession.uploadSessionId,
          uploadToken: uploadSession.uploadToken,
        })
      );
    } finally {
      if (uploadSessionId) {
        await PharmacyRegistrationUploadSession.deleteOne({
          _id: uploadSessionId,
        });
      }

      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'registration upload sessions enforce file-count, aggregate-byte and expiry quotas',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const content = Buffer.from('%PDF-1.4');
    const uploadSessionIds: string[] = [];

    try {
      const countSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      uploadSessionIds.push(countSession.uploadSessionId);

      await assert.rejects(() =>
        createRegistrationPharmacyDocumentUploadService({
          name: 'wrong-token.pdf',
          size: content.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
          uploadSessionId: countSession.uploadSessionId,
          uploadToken: '0'.repeat(64),
        })
      );

      for (
        let index = 0;
        index < PHARMACY_DOCUMENT_RULES.maxFiles;
        index += 1
      ) {
        await createRegistrationPharmacyDocumentUploadService({
          name: `license-${index}.pdf`,
          size: content.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
          uploadSessionId: countSession.uploadSessionId,
          uploadToken: countSession.uploadToken,
        });
      }

      await assert.rejects(() =>
        createRegistrationPharmacyDocumentUploadService({
          name: 'license-seventh.pdf',
          size: content.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
          uploadSessionId: countSession.uploadSessionId,
          uploadToken: countSession.uploadToken,
        })
      );

      const bytesSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      uploadSessionIds.push(bytesSession.uploadSessionId);

      await PharmacyRegistrationUploadSession.updateOne(
        { _id: bytesSession.uploadSessionId },
        {
          $set: {
            uploadedBytes:
              PHARMACY_DOCUMENT_RULES.maxTotalSizeBytes -
              content.byteLength +
              1,
          },
        }
      );

      await assert.rejects(() =>
        createRegistrationPharmacyDocumentUploadService({
          name: 'over-total.pdf',
          size: content.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
          uploadSessionId: bytesSession.uploadSessionId,
          uploadToken: bytesSession.uploadToken,
        })
      );

      const expiredSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      uploadSessionIds.push(expiredSession.uploadSessionId);

      await PharmacyRegistrationUploadSession.updateOne(
        { _id: expiredSession.uploadSessionId },
        { $set: { expiresAt: new Date(Date.now() - 1_000) } }
      );

      await assert.rejects(() =>
        createRegistrationPharmacyDocumentUploadService({
          name: 'expired.pdf',
          size: content.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
          uploadSessionId: expiredSession.uploadSessionId,
          uploadToken: expiredSession.uploadToken,
        })
      );
    } finally {
      await PharmacyDocumentFile.deleteMany({
        registrationUploadSessionId: { $in: uploadSessionIds },
      });

      await PharmacyRegistrationUploadSession.deleteMany({
        _id: { $in: uploadSessionIds },
      });

      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy registration rejects document claims from different upload sessions atomically',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('cross-upload-session');
    const content = Buffer.from('%PDF-1.4');
    const uploadSessionIds: string[] = [];
    const documentIds: string[] = [];

    try {
      const firstSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      const secondSession =
        await createRegistrationPharmacyDocumentUploadSessionService();

      uploadSessionIds.push(
        firstSession.uploadSessionId,
        secondSession.uploadSessionId
      );

      const first = await createRegistrationPharmacyDocumentUploadService({
        name: 'first-license.pdf',
        size: content.byteLength,
        type: 'application/pdf',
        dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
        uploadSessionId: firstSession.uploadSessionId,
        uploadToken: firstSession.uploadToken,
      });

      const second = await createRegistrationPharmacyDocumentUploadService({
        name: 'second-license.pdf',
        size: content.byteLength,
        type: 'application/pdf',
        dataUrl: `data:application/pdf;base64,${content.toString('base64')}`,
        uploadSessionId: secondSession.uploadSessionId,
        uploadToken: secondSession.uploadToken,
      });

      documentIds.push(first.document.id, second.document.id);

      await assert.rejects(() =>
        registerUserService({
          name: 'Cross Upload Session',
          email: identity.email,
          phone: identity.phone,
          password: 'SecurePassword123!',
          role: 'pharmacy',

          pharmacyDocuments: [
            { documentId: first.document.id, claimToken: first.claimToken },
            { documentId: second.document.id, claimToken: second.claimToken },
          ],
        })
      );

      assert.equal(await User.exists({ email: identity.email }), null);
      assert.equal(await Pharmacy.exists({ email: identity.email }), null);

      const storedDocuments = await PharmacyDocumentFile.find({
        _id: { $in: documentIds },
      });

      assert.equal(storedDocuments.length, 2);

      for (const document of storedDocuments) {
        assert.equal(document.claimedByPharmacyId, undefined);
        assert.equal(document.uploadedByUserId, undefined);
        assert.ok(document.expiresAt);
      }

      assert.equal(
        await PharmacyRegistrationUploadSession.countDocuments({
          _id: { $in: uploadSessionIds },
        }),
        2
      );
    } finally {
      await PharmacyDocumentFile.deleteMany({ _id: { $in: documentIds } });

      await PharmacyRegistrationUploadSession.deleteMany({
        _id: { $in: uploadSessionIds },
      });

      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'private pharmacy document replacement and removal use server document IDs',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('document-replace');
    const firstContent = Buffer.from('%PDF-1.4');
    const secondContent = Buffer.from('%PDF-1.5');

    try {
      const user = await User.create({
        name: 'Document Replace',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ownerId: user._id,
        managerUserIds: [],
        name: 'Document Replacement Pharmacy',
        phone: identity.phone,
        email: identity.email,
        documents: [],
        status: 'new',
      });

      const first = await createPrivatePharmacyDocumentUploadService(
        String(user._id),

        {
          name: 'first.pdf',
          size: firstContent.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${firstContent.toString('base64')}`,
        }
      );

      const second = await createPrivatePharmacyDocumentUploadService(
        String(user._id),

        {
          name: 'second.pdf',
          size: secondContent.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${secondContent.toString('base64')}`,
        }
      );

      const firstUpdate = await updateMyPharmacyProfileService(
        String(user._id),

        {
          documents: [{ documentId: first.document.id }],
          expectedRevision: pharmacy.updatedAt.toISOString(),
        }
      );

      const secondUpdate = await updateMyPharmacyProfileService(
        String(user._id),

        {
          documents: [{ documentId: second.document.id }],
          expectedRevision: firstUpdate.pharmacy.updatedAt,
        }
      );

      let persisted = await Pharmacy.findById(pharmacy._id);

      assert.deepEqual(
        persisted?.documents.map(
          (document: PharmacyVerificationDocumentMetadata) => document.id
        ),

        [second.document.id]
      );

      assert.equal(
        await PharmacyDocumentFile.exists({ _id: first.document.id }),
        null
      );

      const storedSecondDocument = await PharmacyDocumentFile.findById(
        second.document.id
      );

      assert.ok(storedSecondDocument?.attachedAt);
      assert.equal(storedSecondDocument?.expiresAt, undefined);

      await updateMyPharmacyProfileService(String(user._id), {
        documents: [],
        expectedRevision: secondUpdate.pharmacy.updatedAt,
      });

      persisted = await Pharmacy.findById(pharmacy._id);
      assert.deepEqual(persisted?.documents, []);

      assert.equal(
        await PharmacyDocumentFile.exists({ _id: second.document.id }),
        null
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'active pharmacy document drafts keep approved files and delete superseded pending files',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('document-pending-replace');
    const approvedContent = Buffer.from('%PDF-1.4');
    const firstPendingContent = Buffer.from('%PDF-1.5');
    const secondPendingContent = Buffer.from('%PDF-1.6');

    try {
      const user = await User.create({
        name: 'Document Pending Replace',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ...moderationReadyPharmacyFields(identity),
        ownerId: user._id,
        managerUserIds: [],
        name: 'Pending Document Pharmacy',
        phone: identity.phone,
        email: identity.email,
        documents: [],
        status: 'new',
      });

      const approved = await createPrivatePharmacyDocumentUploadService(
        String(user._id),

        {
          name: 'approved.pdf',
          size: approvedContent.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${approvedContent.toString('base64')}`,
        }
      );

      const initial = await updateMyPharmacyProfileService(String(user._id), {
        documents: [{ documentId: approved.document.id }],
        expectedRevision: pharmacy.updatedAt.toISOString(),
      });

      const activePharmacy = await Pharmacy.findByIdAndUpdate(
        pharmacy._id,

        {
          $set: {
            status: 'active',
            approvedAt: new Date(),
            activatedAt: new Date(),
          },
        },
        { returnDocument: 'after' }
      );

      assert.ok(activePharmacy);

      const firstPending = await createPrivatePharmacyDocumentUploadService(
        String(user._id),

        {
          name: 'pending-first.pdf',
          size: firstPendingContent.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${firstPendingContent.toString('base64')}`,
        }
      );

      const firstPendingUpdate = await updateMyPharmacyProfileService(
        String(user._id),

        {
          documents: [{ documentId: firstPending.document.id }],
          expectedRevision: activePharmacy.updatedAt.toISOString(),
        }
      );

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: approved.document.id })
      );

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: firstPending.document.id })
      );

      const secondPending = await createPrivatePharmacyDocumentUploadService(
        String(user._id),

        {
          name: 'pending-second.pdf',
          size: secondPendingContent.byteLength,
          type: 'application/pdf',
          dataUrl: `data:application/pdf;base64,${secondPendingContent.toString('base64')}`,
        }
      );

      const secondPendingUpdate = await updateMyPharmacyProfileService(
        String(user._id),

        {
          documents: [{ documentId: secondPending.document.id }],
          expectedRevision: firstPendingUpdate.pharmacy.updatedAt,
        }
      );

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: approved.document.id })
      );

      assert.equal(
        await PharmacyDocumentFile.exists({ _id: firstPending.document.id }),
        null
      );

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: secondPending.document.id })
      );

      // An active pharmacy may save an incomplete unpublished document draft.
      // It cannot be submitted for moderation until required documents exist.
      // Clearing pending files must never delete the approved binary.
      const clearedPendingUpdate = await updateMyPharmacyProfileService(
        String(user._id),
        {
          documents: [],
          expectedRevision: secondPendingUpdate.pharmacy.updatedAt,
        }
      );

      assert.deepEqual(
        clearedPendingUpdate.pharmacy.pendingModeration?.documents,
        []
      );

      assert.deepEqual(
        (await Pharmacy.findById(pharmacy._id))?.documents?.map(
          (document: PharmacyVerificationDocumentMetadata) => document.id
        ),
        [approved.document.id]
      );

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: approved.document.id })
      );

      assert.equal(
        await PharmacyDocumentFile.exists({ _id: secondPending.document.id }),
        null
      );

      // Saving an incomplete draft is allowed, but sending that draft for
      // approval must reject it before any published data can be affected.
      await assert.rejects(
        () =>
          submitMyPharmacyModerationService(String(user._id), {
            changes: {},
            expectedRevision: clearedPendingUpdate.pharmacy.updatedAt,
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'PHARMACY_PROFILE_INCOMPLETE'
      );

      // Reverting the proposal to the approved document is valid, with the
      // latest revision, and does not remove the published binary.
      await updateMyPharmacyProfileService(String(user._id), {
        documents: [{ documentId: approved.document.id }],
        expectedRevision: clearedPendingUpdate.pharmacy.updatedAt,
      });

      assert.ok(
        await PharmacyDocumentFile.exists({ _id: approved.document.id })
      );

      assert.equal(
        await PharmacyDocumentFile.exists({ _id: secondPending.document.id }),
        null
      );

      const persisted = await Pharmacy.findById(pharmacy._id);

      assert.deepEqual(
        persisted?.documents.map(
          (document: PharmacyVerificationDocumentMetadata) => document.id
        ),

        [approved.document.id]
      );

      assert.deepEqual(
        persisted?.pendingModeration?.documents.map(
          (document: PharmacyVerificationDocumentMetadata) => document.id
        ),
        [approved.document.id]
      );

      assert.equal(initial.pharmacy.documents[0]?.id, approved.document.id);
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy activation rolls back when default User creation fails',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const adminIdentity = uniqueIdentity('activation-user-admin');
    const ownerIdentity = uniqueIdentity('activation-user-rollback');
    const conflictIdentity = uniqueIdentity('activation-user-conflict');

    let conflictEmail = '';

    try {
      const owner = await User.create({
        name: 'Activation Owner',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ownerId: owner._id,
        name: 'Activation Rollback Pharmacy',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        status: 'on_verification',
      });

      const admin = await User.create({
        name: 'Activation Transaction Admin',
        email: adminIdentity.email,
        phone: adminIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'admin',
      });

      conflictEmail = `walk-in+${String(pharmacy._id)}@e-pharmacy.local`;

      await User.create({
        name: 'Default Email Conflict',
        email: conflictEmail,
        phone: conflictIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'client',
      });

      await assert.rejects(() =>
        updatePharmacyStatusByAdminService(
          String(pharmacy._id),

          {
            status: 'active',
            reason: 'Approve verification',
            expectedRevision: pharmacy.updatedAt.toISOString(),
          },

          String(admin._id)
        )
      );

      const persisted = await Pharmacy.findById(pharmacy._id).lean<{
        status: string;
        approvedAt?: Date;
        activatedAt?: Date;
      } | null>();

      assert.equal(persisted?.status, 'on_verification');
      assert.equal(persisted?.approvedAt, undefined);
      assert.equal(persisted?.activatedAt, undefined);

      assert.equal(
        await User.exists({
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: pharmacy._id,
        }),
        null
      );
    } finally {
      await User.deleteMany({
        email: {
          $in: [ownerIdentity.email, conflictIdentity.email, conflictEmail],
        },
      });

      await Pharmacy.deleteMany({ email: ownerIdentity.email });
      await cleanup(adminIdentity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy activation rolls back User and pharmacy status when Client creation fails',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const adminIdentity = uniqueIdentity('activation-admin');
    const ownerIdentity = uniqueIdentity('activation-client-rollback');
    const originalFindOneAndUpdate = Client.findOneAndUpdate;

    try {
      const owner = await User.create({
        name: 'Activation Client Rollback',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ownerId: owner._id,
        name: 'Activation Client Rollback Pharmacy',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        status: 'on_verification',
      });

      const admin = await User.create({
        name: 'Activation Transaction Admin',
        email: adminIdentity.email,
        phone: adminIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'admin',
      });

      Object.defineProperty(Client, 'findOneAndUpdate', {
        configurable: true,
        writable: true,

        value: async () => {
          throw new Error('forced default client creation failure');
        },
      });

      await assert.rejects(
        () =>
          updatePharmacyStatusByAdminService(
            String(pharmacy._id),

            {
              status: 'active',
              reason: 'Approved',
              expectedRevision: pharmacy.updatedAt.toISOString(),
            },

            String(admin._id)
          ),
        /forced default client creation failure/
      );

      const persisted = await Pharmacy.findById(pharmacy._id).lean<{
        status: string;
      } | null>();

      assert.equal(persisted?.status, 'on_verification');

      assert.equal(
        await User.exists({
          isDefaultPharmacyClient: true,
          defaultClientPharmacyId: pharmacy._id,
        }),
        null
      );
    } finally {
      Object.defineProperty(Client, 'findOneAndUpdate', {
        configurable: true,
        writable: true,
        value: originalFindOneAndUpdate,
      });

      await cleanup(ownerIdentity.email);
      await cleanup(adminIdentity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'logout revokes only the current refresh session while logout-all revokes every device',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('logout-lifecycle');
    const password = 'SecurePassword123!';

    try {
      const user = await User.create({
        name: 'Logout Lifecycle',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword(password),
        role: 'client',
      });

      await Client.create({ userId: user._id });

      const first = await loginUserService({
        email: identity.email,
        password,
        application: 'client',
      });

      const second = await loginUserService({
        email: identity.email,
        password,
        application: 'client',
      });

      await revokeSessionByRefreshTokenService(first.tokens.refreshToken);

      await assert.rejects(() =>
        refreshAuthSessionService(first.tokens.refreshToken)
      );

      await refreshAuthSessionService(second.tokens.refreshToken);

      await revokeAllUserSessionsByRefreshTokensService([
        second.tokens.refreshToken,
      ]);

      await assert.rejects(() =>
        refreshAuthSessionService(second.tokens.refreshToken)
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'refresh rotation is race-safe, bounded by an absolute lifetime, and revokes reuse after grace',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('refresh-rotation');
    const password = 'SecurePassword123!';

    try {
      const user = await User.create({
        name: 'Refresh Rotation',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword(password),
        role: 'client',
      });

      await Client.create({ userId: user._id });

      const login = await loginUserService({
        email: identity.email,
        password,
        application: 'client',
      });

      const before = await Session.findOne({ userId: user._id }).select(
        '+refreshTokenHash +previousRefreshTokenHash absoluteExpiresAt expiresAt'
      );

      assert.ok(before?.absoluteExpiresAt);

      const absoluteBefore = before.absoluteExpiresAt.getTime();

      const [firstRefresh, parallelRefresh] = await Promise.all([
        refreshAuthSessionService(login.tokens.refreshToken),
        refreshAuthSessionService(login.tokens.refreshToken),
      ]);

      assert.notEqual(
        firstRefresh.tokens.refreshToken,
        login.tokens.refreshToken
      );

      assert.equal(
        parallelRefresh.tokens.refreshToken,
        firstRefresh.tokens.refreshToken
      );

      const after = await Session.findById(before._id).select(
        '+refreshTokenHash +previousRefreshTokenHash previousRefreshTokenValidUntil absoluteExpiresAt expiresAt'
      );

      assert.ok(after?.absoluteExpiresAt);
      assert.equal(after.absoluteExpiresAt.getTime(), absoluteBefore);
      assert.ok(after.expiresAt <= after.absoluteExpiresAt);

      assert.equal(
        after.refreshTokenHash,

        createHash('sha256')
          .update(firstRefresh.tokens.refreshToken)
          .digest('hex')
      );

      assert.equal(
        after.previousRefreshTokenHash,
        createHash('sha256').update(login.tokens.refreshToken).digest('hex')
      );

      await Session.updateOne(
        { _id: after._id },
        {
          $set: {
            previousRefreshTokenValidUntil: new Date(Date.now() - 1_000),
          },
        }
      );

      await assert.rejects(
        () =>
          refreshAuthSessionService(login.tokens.refreshToken, undefined, [
            login.tokens.refreshToken,
            firstRefresh.tokens.refreshToken,
          ]),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_SESSION_INVALID'
      );

      const afterStaleCookie = await Session.findById(after._id).select(
        'revokedAt'
      );

      assert.equal(afterStaleCookie?.revokedAt, undefined);

      const secondRotation = await refreshAuthSessionService(
        firstRefresh.tokens.refreshToken
      );

      const afterSecondRotation = await Session.findById(after._id).select(
        'revokedAt +previousRefreshTokenHash previousRefreshTokenValidUntil'
      );

      assert.equal(afterSecondRotation?.revokedAt, undefined);

      assert.equal(
        afterSecondRotation?.previousRefreshTokenHash,

        createHash('sha256')
          .update(firstRefresh.tokens.refreshToken)
          .digest('hex')
      );

      await Session.updateOne(
        { _id: after._id },
        {
          $set: {
            previousRefreshTokenValidUntil: new Date(Date.now() - 1_000),
          },
        }
      );

      await assert.rejects(
        () => refreshAuthSessionService(firstRefresh.tokens.refreshToken),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_SESSION_REVOKED'
      );

      await assert.rejects(
        () => refreshAuthSessionService(secondRotation.tokens.refreshToken),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_SESSION_REVOKED'
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'profile update cannot mass-assign role or status',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('profile-mass-assignment');

    try {
      const user = await User.create({
        name: 'Profile Security',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'client',
        status: 'active',
      });

      await Client.create({ userId: user._id });

      await updateUserProfileService(String(user._id), {
        name: 'Updated Profile Security',
        expectedRevision: user.updatedAt.toISOString(),
        role: 'admin',
        status: 'blocked',
      } as never);

      const persisted = await User.findById(user._id).lean<{
        name: string;
        role: string;
        status: string;
      } | null>();

      assert.equal(persisted?.name, 'Updated Profile Security');
      assert.equal(persisted?.role, 'client');
      assert.equal(persisted?.status, 'active');
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'stale client profile revisions cannot overwrite a newer saved profile',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('profile-revision-conflict');

    try {
      const user = await User.create({
        name: 'Initial Profile',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'client',
        status: 'active',
      });

      await Client.create({ userId: user._id });

      const initialRevision = user.updatedAt.toISOString();

      const newer = await updateUserProfileService(String(user._id), {
        name: 'Saved In Tab B',
        expectedRevision: initialRevision,
      });

      assert.equal(newer.name, 'Saved In Tab B');
      assert.notEqual(newer.revision, initialRevision);

      await assert.rejects(
        () =>
          updateUserProfileService(String(user._id), {
            name: 'Stale Tab A',
            expectedRevision: initialRevision,
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'AUTH_PROFILE_CONFLICT'
      );

      const persisted = await User.findById(user._id).lean<{
        name: string;
      } | null>();

      assert.equal(persisted?.name, 'Saved In Tab B');

      // A no-op and a stale write must not create additional audit entries.
      await updateUserProfileService(String(user._id), {
        name: 'Saved In Tab B',
        expectedRevision: newer.revision,
      });

      const audits = await AdminAuditLog.find({
        scopeEntityType: 'client',
        scopeEntityId: String(user._id),
        action: ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
      }).lean();

      assert.equal(audits.length, 1);
      assert.equal(String(audits[0]?.actorUserId), String(user._id));
      assert.deepEqual(audits[0]?.before, { name: 'Initial Profile' });
      assert.deepEqual(audits[0]?.after, { name: 'Saved In Tab B' });
      assert.deepEqual(audits[0]?.changedFields, ['name']);
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'active pharmacy moderation submission atomically stores pending changes and transitions status',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('moderation-lifecycle');

    try {
      const owner = await User.create({
        name: 'Moderation Lifecycle',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ...moderationReadyPharmacyFields(identity),
        ownerId: owner._id,
        name: 'Moderation Lifecycle Pharmacy',
        status: 'active',
        approvedAt: new Date(),
        activatedAt: new Date(),
      });

      const submitted = await submitMyPharmacyModerationService(
        String(owner._id),
        {
          changes: { description: 'Pending description' },
          expectedRevision: pharmacy.updatedAt.toISOString(),
        }
      );

      assert.equal(submitted.pharmacy.description, 'Approved description');
      assert.equal(submitted.pharmacy.status, 'on_moderation');

      assert.equal(
        submitted.pharmacy.pendingModeration?.description,
        'Pending description'
      );

      const persisted = await Pharmacy.findById(pharmacy._id).lean<{
        description?: string;
        status: string;
        pendingModeration?: { description?: string };
      } | null>();

      assert.equal(persisted?.description, 'Approved description');
      assert.equal(persisted?.status, 'on_moderation');

      assert.equal(
        persisted?.pendingModeration?.description,
        'Pending description'
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'active pharmacy location stays approved until the atomic pending location is approved',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const ownerIdentity = uniqueIdentity('location-moderation-owner');
    const adminIdentity = uniqueIdentity('location-moderation-admin');

    try {
      const owner = await User.create({
        name: 'Location Moderation Owner',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const admin = await User.create({
        name: 'Location Moderation Admin',
        email: adminIdentity.email,
        phone: adminIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'admin',
      });

      const pharmacy = await Pharmacy.create({
        ...moderationReadyPharmacyFields(ownerIdentity),
        ownerId: owner._id,
        managerUserIds: [],
        name: 'Location Moderation Pharmacy',

        location: {
          address: '36 Bolharskykh Opolchentsiv Street',
          settlement: 'Odesa',
          region: 'Odesa region',
          countryCode: 'UA',
        },

        status: 'active',
        approvedAt: new Date(),
        activatedAt: new Date(),
      });

      const drafted = await updateMyPharmacyProfileService(String(owner._id), {
        location: { settlement: 'Bolhrad' },
        expectedRevision: pharmacy.updatedAt.toISOString(),
      });

      assert.equal(drafted.pharmacy.location?.settlement, 'Odesa');

      assert.deepEqual(drafted.pharmacy.pendingModeration?.location, {
        address: '36 Bolharskykh Opolchentsiv Street',
        settlement: 'Bolhrad',
        region: 'Odesa region',
        countryCode: 'UA',
      });

      let persisted = await Pharmacy.findById(pharmacy._id).lean();

      assert.equal(persisted?.location?.settlement, 'Odesa');

      assert.equal(
        persisted?.pendingModeration?.location?.settlement,
        'Bolhrad'
      );

      const submitted = await submitMyPharmacyModerationService(
        String(owner._id),

        {
          changes: {},
          expectedRevision: drafted.pharmacy.updatedAt,
        }
      );

      assert.equal(submitted.pharmacy.status, 'on_moderation');
      assert.equal(submitted.pharmacy.location?.settlement, 'Odesa');

      assert.equal(
        submitted.pharmacy.pendingModeration?.location?.settlement,
        'Bolhrad'
      );

      const approved = await updatePharmacyStatusByAdminService(
        String(pharmacy._id),

        {
          status: 'active',
          reason: 'Approved updated address',
          expectedRevision: submitted.pharmacy.updatedAt,
        },

        String(admin._id)
      );

      assert.equal(approved.location?.settlement, 'Bolhrad');
      assert.equal(approved.location?.region, 'Odesa region');
      assert.equal(approved.pendingModeration, undefined);

      persisted = await Pharmacy.findById(pharmacy._id).lean();
      assert.equal(persisted?.location?.settlement, 'Bolhrad');
      assert.equal(persisted?.pendingModeration, undefined);
    } finally {
      await cleanup(ownerIdentity.email);
      await cleanup(adminIdentity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'stale pharmacy profile revisions cannot overwrite newer pending moderation data',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('pharmacy-profile-revision-conflict');

    try {
      const owner = await User.create({
        name: 'Pharmacy Revision Owner',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ...moderationReadyPharmacyFields(identity),
        ownerId: owner._id,
        name: 'Revision Pharmacy',
        email: identity.email,
        phone: identity.phone,
        status: 'active',
        approvedAt: new Date(),
        activatedAt: new Date(),
      });

      const initialRevision = pharmacy.updatedAt.toISOString();

      const newer = await updateMyPharmacyProfileService(String(owner._id), {
        description: 'Saved in Tab B',
        expectedRevision: initialRevision,
      });

      assert.equal(
        newer.pharmacy.pendingModeration?.description,
        'Saved in Tab B'
      );

      await assert.rejects(
        () =>
          updateMyPharmacyProfileService(String(owner._id), {
            description: 'Stale Tab A',
            expectedRevision: initialRevision,
          }),

        (error: unknown) =>
          error instanceof Error &&
          'code' in error &&
          error.code === 'PHARMACY_PROFILE_CONFLICT'
      );

      const persisted = await Pharmacy.findById(pharmacy._id).lean<{
        pendingModeration?: { description?: string | null };
      } | null>();

      assert.equal(persisted?.pendingModeration?.description, 'Saved in Tab B');
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy managers can read the profile but cannot edit verification data or submit moderation',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const ownerIdentity = uniqueIdentity('profile-owner');
    const managerIdentity = uniqueIdentity('profile-manager');

    try {
      const owner = await User.create({
        name: 'Profile Owner',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const manager = await User.create({
        name: 'Profile Manager',
        email: managerIdentity.email,
        phone: managerIdentity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const membershipPharmacy = await Pharmacy.create({
        ownerId: owner._id,
        managerUserIds: [manager._id],
        name: 'Membership Pharmacy',
        email: ownerIdentity.email,
        phone: ownerIdentity.phone,
        status: 'active',
        approvedAt: new Date(),
        activatedAt: new Date(),

        bankDetails: {
          recipientName: 'Membership Pharmacy LLC',
          taxId: '12345678',
          iban: 'UA123456789012345678901234567',
          bankName: 'Example Bank',
          paymentPurpose: 'Payment for medicines',
          receiptEmail: ownerIdentity.email,
        },

        pendingModeration: {
          description: 'Owner-only pending change',
        },
      });

      const managerProfile = await getMyPharmacyProfileService(
        String(manager._id)
      );

      assert.equal(managerProfile.pharmacy.membershipRole, 'manager');
      assert.equal(managerProfile.pharmacy.bankDetails, undefined);
      assert.deepEqual(managerProfile.pharmacy.documents, []);
      assert.equal(managerProfile.pharmacy.pendingModeration, undefined);

      await assert.rejects(
        () =>
          updateMyPharmacyProfileService(String(manager._id), {
            description: 'Manager must not change this',
            expectedRevision: membershipPharmacy.updatedAt.toISOString(),
          }),

        (error: unknown) =>
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'PHARMACY_OWNER_REQUIRED'
      );

      await assert.rejects(
        () => sendMyPharmacyForVerificationService(String(manager._id)),

        (error: unknown) =>
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'PHARMACY_OWNER_REQUIRED'
      );

      const ownerProfile = await getMyPharmacyProfileService(String(owner._id));

      assert.equal(ownerProfile.pharmacy.membershipRole, 'owner');

      assert.equal(
        ownerProfile.pharmacy.bankDetails?.recipientName,
        'Membership Pharmacy LLC'
      );

      assert.equal(
        ownerProfile.pharmacy.pendingModeration?.description,
        'Owner-only pending change'
      );
    } finally {
      await cleanup(ownerIdentity.email);
      await cleanup(managerIdentity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'pharmacy profiles already under review reject repeated submission explicitly',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('repeat-moderation-submit');

    try {
      const owner = await User.create({
        name: 'Repeat Submit Owner',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword('SecurePassword123!'),
        role: 'pharmacy',
      });

      const pharmacy = await Pharmacy.create({
        ownerId: owner._id,
        name: 'Repeat Submit Pharmacy',
        email: identity.email,
        phone: identity.phone,
        status: 'on_verification',
      });

      await assert.rejects(
        () => sendMyPharmacyForVerificationService(String(owner._id)),

        (error: unknown) =>
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'PHARMACY_PROFILE_ALREADY_SUBMITTED'
      );

      const onModeration = await Pharmacy.findByIdAndUpdate(
        pharmacy._id,

        {
          $set: {
            status: 'on_moderation',
            pendingModeration: { description: 'Already submitted' },
          },
        },

        { returnDocument: 'after' }
      );

      assert.ok(onModeration);

      await assert.rejects(
        () =>
          submitMyPharmacyModerationService(String(owner._id), {
            changes: {},
            expectedRevision: onModeration.updatedAt.toISOString(),
          }),

        (error: unknown) =>
          typeof error === 'object' &&
          error !== null &&
          'code' in error &&
          error.code === 'PHARMACY_PROFILE_ALREADY_SUBMITTED'
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'client registration and profile changes roll back when audit persistence fails',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('client-audit-rollback');
    const originalCreate = AdminAuditLog.create;

    try {
      AdminAuditLog.create = (async () => {
        throw new Error('forced audit failure');
      }) as typeof AdminAuditLog.create;

      await assert.rejects(
        () =>
          registerUserService({
            name: 'Client Audit Rollback',
            email: identity.email,
            phone: identity.phone,
            password: 'SecurePassword123!',
            role: 'client',
          }),
        /forced audit failure/
      );
      assert.equal(await User.exists({ email: identity.email }), null);

      AdminAuditLog.create = originalCreate;

      const registration = await registerUserService({
        name: 'Client Audit Rollback',
        email: identity.email,
        phone: identity.phone,
        password: 'SecurePassword123!',
        role: 'client',
      });

      const user = await User.findById(registration.user.id);

      assert.ok(user);

      AdminAuditLog.create = (async () => {
        throw new Error('forced audit failure');
      }) as typeof AdminAuditLog.create;

      await assert.rejects(
        () =>
          updateUserProfileService(String(user._id), {
            name: 'Should Not Persist',
            expectedRevision: user.updatedAt.toISOString(),
          }),
        /forced audit failure/
      );

      const persisted = await User.findById(user._id);

      assert.equal(persisted?.name, 'Client Audit Rollback');

      assert.equal(
        persisted?.updatedAt.toISOString(),
        user.updatedAt.toISOString()
      );

      assert.equal(
        await AdminAuditLog.countDocuments({
          scopeEntityId: String(user._id),
          action: ADMIN_AUDIT_ACTIONS.CLIENT_PROFILE_UPDATED,
        }),
        0
      );
    } finally {
      AdminAuditLog.create = originalCreate;
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);

//===============================================================

test(
  'Walk-in markers deny login, existing sessions and password recovery',
  { skip: shouldSkip },

  async () => {
    await mongoose.connect(getTestMongoUri());

    const identity = uniqueIdentity('walk-in-auth');
    const password = 'SecurePassword123!';
    const token = new Types.ObjectId().toHexString().repeat(3);
    const tokenHash = createHash('sha256').update(token).digest('hex');

    const hasStatus = (status: number) => (error: unknown) =>
      (error as { status?: number }).status === status;

    try {
      const user = await User.create({
        name: 'Walk In Auth Guard',
        email: identity.email,
        phone: identity.phone,
        password: await hashPassword(password),
        role: 'client',
        status: 'active',
      });

      const input = {
        email: identity.email,
        password,
        application: 'client' as const,
      };

      const existing = await loginUserService(input);

      // Simulate a historical row with the binding but without the boolean.
      await User.updateOne(
        { _id: user._id },
        {
          $set: {
            isDefaultPharmacyClient: false,
            defaultClientPharmacyId: new Types.ObjectId(),
            resetPasswordTokenHash: tokenHash,
            resetPasswordExpiresAt: new Date(Date.now() + 60_000),
          },
        }
      );

      await assert.rejects(loginUserService(input), hasStatus(401));

      await assert.rejects(
        getUserByIdService(String(user._id)),
        hasStatus(401)
      );

      await assert.rejects(
        getUserByIdService(String(user._id), { includePictureUrl: false }),
        hasStatus(401)
      );

      await assert.rejects(
        refreshAuthSessionService(existing.tokens.refreshToken),
        hasStatus(401)
      );

      await requestPasswordResetService({
        email: identity.email,
        application: 'client',
      });

      const persisted = await User.findById(user._id).select(
        '+resetPasswordTokenHash'
      );

      assert.equal(persisted?.resetPasswordTokenHash, tokenHash);

      await assert.rejects(
        resetPasswordService({ token, newPassword: 'AnotherPassword123!' }),
        hasStatus(400)
      );

      await assert.rejects(
        updateUserPasswordService(String(user._id), {
          currentPassword: password,
          newPassword: 'AnotherPassword123!',
        }),

        hasStatus(401)
      );

      // Also reject the ordinary Walk-in boolean when the binding is absent.
      await User.updateOne(
        { _id: user._id },
        {
          $set: { isDefaultPharmacyClient: true },
          $unset: { defaultClientPharmacyId: '' },
        }
      );

      await assert.rejects(loginUserService(input), hasStatus(401));

      await assert.rejects(
        getUserByIdService(String(user._id)),
        hasStatus(401)
      );

      await assert.rejects(
        resetPasswordService({ token, newPassword: 'AnotherPassword123!' }),
        hasStatus(400)
      );
    } finally {
      await cleanup(identity.email);
      await mongoose.disconnect();
    }
  }
);
