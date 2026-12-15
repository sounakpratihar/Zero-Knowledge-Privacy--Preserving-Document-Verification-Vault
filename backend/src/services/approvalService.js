const ApprovalRequest = require('../models/ApprovalRequest');
const VaultDocument = require('../models/VaultDocument');
const CredentialRecord = require('../models/CredentialRecord');
const Organization = require('../models/Organization');
const { csfleService } = require('../crypto/csfleService');
const { appendAuditEvent } = require('./auditService');
const env = require('../config/env');

async function createApprovalRequest({
  requestType,
  targetResourceType,
  targetResourceId,
  requesterId,
  requesterRole,
  reason,
  proposedSensitiveUpdate = null,
  proposedStatusUpdate = null,
  requiredApprovals = env.mpaDefaultRequiredApprovals,
}) {
  let proposedEncryptedPayload = null;
  if (proposedSensitiveUpdate && Object.keys(proposedSensitiveUpdate).length > 0) {
    // Encrypt sensitive update payload via MongoDB CSFLE before storing approval request
    proposedEncryptedPayload = await csfleService.encryptField(
      JSON.stringify(proposedSensitiveUpdate),
      'AEAD_AES_256_CBC_HMAC_SHA_512-Random'
    );
  }

  const reqDoc = await ApprovalRequest.create({
    requestType,
    targetResourceType,
    targetResourceId,
    requesterId,
    requesterRole,
    reason,
    proposedEncryptedPayload,
    proposedStatusUpdate,
    requiredApprovals: Math.max(2, Number(requiredApprovals) || 2),
    status: 'pending',
    approvals: [],
  });

  await appendAuditEvent({
    eventType: 'MULTI_PARTY_APPROVAL',
    actorId: requesterId,
    actorRole: requesterRole,
    action: 'APPROVAL_REQUEST_CREATED',
    resourceType: 'ApprovalRequest',
    resourceId: reqDoc._id,
    metadata: {
      requestType,
      targetResourceType,
      targetResourceId: String(targetResourceId),
      requiredApprovals: reqDoc.requiredApprovals,
      hasEncryptedPayload: Boolean(proposedEncryptedPayload),
    },
  });

  return reqDoc;
}

async function applyApprovedRequest(requestDoc, executingActorId, executingActorRole) {
  if (requestDoc.targetResourceType === 'VaultDocument') {
    const doc = await VaultDocument.findById(requestDoc.targetResourceId);
    if (!doc) throw new Error('Target VaultDocument no longer exists');

    if (requestDoc.proposedStatusUpdate) {
      doc.status = requestDoc.proposedStatusUpdate;
      if (requestDoc.proposedStatusUpdate === 'Verified') {
        doc.verifiedBy = executingActorId;
        doc.verifiedAt = new Date();
      }
    }

    if (requestDoc.proposedEncryptedPayload) {
      const decryptedJson = await csfleService.decryptField(requestDoc.proposedEncryptedPayload);
      const parsed = JSON.parse(decryptedJson);
      if (parsed.fullName) {
        doc.encryptedFullName = await csfleService.encryptField(parsed.fullName);
      }
      if (parsed.dateOfBirth) {
        doc.encryptedDateOfBirth = await csfleService.encryptField(parsed.dateOfBirth);
      }
      if (parsed.identifierNumber) {
        doc.encryptedIdentifierNumber = await csfleService.encryptField(
          parsed.identifierNumber,
          'AEAD_AES_256_CBC_HMAC_SHA_512-Deterministic'
        );
      }
      if (parsed.attributes) {
        doc.encryptedAttributesJson = await csfleService.encryptField(JSON.stringify(parsed.attributes));
      }
    }

    await doc.save();
  } else if (requestDoc.targetResourceType === 'CredentialRecord') {
    const cred = await CredentialRecord.findById(requestDoc.targetResourceId);
    if (!cred) throw new Error('Target CredentialRecord no longer exists');
    if (requestDoc.proposedStatusUpdate === 'active') {
      cred.status = 'active';
      cred.revokedAt = null;
      cred.revokedBy = null;
      cred.revocationReason = null;
      cred.history.push({
        action: 'reinstated',
        reason: `Reinstated via multi-party approval ${requestDoc._id}`,
        actorId: executingActorId,
        timestamp: new Date(),
      });
      await cred.save();
    }
  } else if (requestDoc.targetResourceType === 'Organization') {
    const org = await Organization.findById(requestDoc.targetResourceId);
    if (!org) throw new Error('Target Organization no longer exists');
    if (requestDoc.proposedStatusUpdate) {
      org.trustLevel = requestDoc.proposedStatusUpdate === 'high_assurance' ? 'high_assurance' : org.trustLevel;
      if (['pending', 'approved', 'suspended'].includes(requestDoc.proposedStatusUpdate)) {
        org.status = requestDoc.proposedStatusUpdate;
      }
      await org.save();
    }
  }

  requestDoc.status = 'executed';
  requestDoc.executedAt = new Date();
  await requestDoc.save();

  await appendAuditEvent({
    eventType: 'MULTI_PARTY_APPROVAL',
    actorId: executingActorId,
    actorRole: executingActorRole,
    action: 'APPROVAL_REQUEST_EXECUTED',
    resourceType: 'ApprovalRequest',
    resourceId: requestDoc._id,
    metadata: {
      requestType: requestDoc.requestType,
      targetResourceType: requestDoc.targetResourceType,
      targetResourceId: String(requestDoc.targetResourceId),
    },
  });
}

async function submitApprovalVote({ requestId, approverId, approverRole, decision, comment = '' }) {
  if (!['Admin', 'Organization'].includes(approverRole)) {
    const err = new Error('Only Admin or Organization reviewers can vote on approval requests');
    err.statusCode = 403;
    throw err;
  }

  const requestDoc = await ApprovalRequest.findById(requestId);
  if (!requestDoc) {
    const err = new Error('Approval request not found');
    err.statusCode = 404;
    throw err;
  }

  if (requestDoc.status !== 'pending') {
    const err = new Error(`Approval request is already ${requestDoc.status}`);
    err.statusCode = 400;
    throw err;
  }

  if (String(requestDoc.requesterId) === String(approverId)) {
    const err = new Error('Self-approval is prohibited by Multi-Party Authorization policy');
    err.statusCode = 403;
    throw err;
  }

  const alreadyVoted = requestDoc.approvals.some((v) => String(v.approverId) === String(approverId));
  if (alreadyVoted) {
    const err = new Error('You have already recorded a decision on this approval request');
    err.statusCode = 409;
    throw err;
  }

  requestDoc.approvals.push({
    approverId,
    approverRole,
    decision,
    comment,
    timestamp: new Date(),
  });

  if (decision === 'rejected') {
    requestDoc.status = 'rejected';
    await requestDoc.save();

    await appendAuditEvent({
      eventType: 'MULTI_PARTY_APPROVAL',
      actorId: approverId,
      actorRole: approverRole,
      action: 'APPROVAL_VOTE_REJECTED',
      resourceType: 'ApprovalRequest',
      resourceId: requestDoc._id,
      metadata: { commentPresent: Boolean(comment) },
    });
    return requestDoc;
  }

  const approvedCount = requestDoc.approvals.filter((v) => v.decision === 'approved').length;
  await appendAuditEvent({
    eventType: 'MULTI_PARTY_APPROVAL',
    actorId: approverId,
    actorRole: approverRole,
    action: 'APPROVAL_VOTE_GRANTED',
    resourceType: 'ApprovalRequest',
    resourceId: requestDoc._id,
    metadata: {
      approvedCount,
      requiredApprovals: requestDoc.requiredApprovals,
    },
  });

  if (approvedCount >= requestDoc.requiredApprovals) {
    requestDoc.status = 'approved';
    await requestDoc.save();
    await applyApprovedRequest(requestDoc, approverId, approverRole);
  } else {
    await requestDoc.save();
  }

  return requestDoc;
}

module.exports = {
  createApprovalRequest,
  submitApprovalVote,
};
