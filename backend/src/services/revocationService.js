const CredentialRecord = require('../models/CredentialRecord');
const VaultDocument = require('../models/VaultDocument');
const { appendAuditEvent } = require('./auditService');

async function registerCredential({
  userId,
  documentId,
  circuitType,
  credentialCommitment,
  expiresAt,
  actorId,
  actorRole,
}) {
  const existing = await CredentialRecord.findOne({ credentialCommitment });
  if (existing) {
    return existing;
  }

  const record = await CredentialRecord.create({
    userId,
    documentId,
    circuitType,
    credentialCommitment,
    status: 'active',
    issuedAt: new Date(),
    expiresAt: new Date(expiresAt),
    history: [
      {
        action: 'issued',
        reason: 'Credential commitment registered in revocation registry',
        actorId: actorId || userId,
        timestamp: new Date(),
      },
    ],
  });

  await appendAuditEvent({
    eventType: 'CREDENTIAL_REVOCATION',
    actorId: actorId || userId,
    actorRole: actorRole || 'User',
    action: 'CREDENTIAL_REGISTERED',
    resourceType: 'CredentialRecord',
    resourceId: record._id,
    metadata: {
      circuitType,
      commitmentPrefix: `${credentialCommitment.slice(0, 12)}...`,
      expiresAt: record.expiresAt,
    },
  });

  return record;
}

/**
 * Checks revocation and expiration status of a credential commitment before accepting any ZK proof.
 * Automatically transitions expired credentials to `expired` status.
 */
async function checkCredentialStatus(credentialCommitment) {
  const record = await CredentialRecord.findOne({ credentialCommitment });
  if (!record) {
    return {
      allowed: false,
      status: 'unregistered',
      reason: 'Credential commitment is not registered in the Vault Credential Registry',
      record: null,
    };
  }

  if (record.status === 'revoked') {
    return {
      allowed: false,
      status: 'revoked',
      reason: `Credential was revoked (${record.revocationReason || 'no reason provided'})`,
      record,
    };
  }

  const now = new Date();
  if (record.status === 'expired' || record.expiresAt <= now) {
    if (record.status !== 'expired') {
      record.status = 'expired';
      record.history.push({
        action: 'expired',
        reason: 'Credential passed its expiration timestamp',
        actorId: null,
        timestamp: now,
      });
      await record.save();

      await VaultDocument.updateOne(
        { _id: record.documentId, status: { $ne: 'Rejected' } },
        { $set: { status: 'Expired' } }
      );
    }

    return {
      allowed: false,
      status: 'expired',
      reason: `Credential expired on ${record.expiresAt.toISOString()}`,
      record,
    };
  }

  // Also check parent VaultDocument status
  const doc = await VaultDocument.findById(record.documentId).lean();
  if (doc && doc.status === 'Rejected') {
    return {
      allowed: false,
      status: 'revoked',
      reason: 'Associated vault document has been rejected',
      record,
    };
  }

  return {
    allowed: true,
    status: 'active',
    reason: 'Credential is active and non-expired',
    record,
  };
}

async function revokeCredential({ credentialId, reason, actorId, actorRole }) {
  const record = await CredentialRecord.findById(credentialId);
  if (!record) {
    throw new Error('Credential record not found');
  }
  if (record.status === 'revoked') {
    throw new Error('Credential is already revoked');
  }

  record.status = 'revoked';
  record.revokedAt = new Date();
  record.revokedBy = actorId;
  record.revocationReason = reason;
  record.history.push({
    action: 'revoked',
    reason,
    actorId,
    timestamp: record.revokedAt,
  });
  await record.save();

  await appendAuditEvent({
    eventType: 'CREDENTIAL_REVOCATION',
    actorId,
    actorRole,
    action: 'CREDENTIAL_REVOKED',
    resourceType: 'CredentialRecord',
    resourceId: record._id,
    metadata: {
      circuitType: record.circuitType,
      reason,
      commitmentPrefix: `${record.credentialCommitment.slice(0, 12)}...`,
    },
  });

  return record;
}

async function sweepExpiredCredentials(actorId = 'system', actorRole = 'System') {
  const now = new Date();
  const expiredCandidates = await CredentialRecord.find({
    status: 'active',
    expiresAt: { $lte: now },
  });

  let updated = 0;
  for (const rec of expiredCandidates) {
    rec.status = 'expired';
    rec.history.push({
      action: 'expired',
      reason: 'Automated expiration sweep',
      actorId: null,
      timestamp: now,
    });
    await rec.save();
    await VaultDocument.updateOne({ _id: rec.documentId }, { $set: { status: 'Expired' } });
    updated++;
  }

  if (updated > 0) {
    await appendAuditEvent({
      eventType: 'CREDENTIAL_REVOCATION',
      actorId,
      actorRole,
      action: 'EXPIRED_CREDENTIALS_SWEPT',
      resourceType: 'CredentialRecord',
      resourceId: 'batch',
      metadata: { expiredCount: updated },
    });
  }

  return updated;
}

module.exports = {
  registerCredential,
  checkCredentialStatus,
  revokeCredential,
  sweepExpiredCredentials,
};
