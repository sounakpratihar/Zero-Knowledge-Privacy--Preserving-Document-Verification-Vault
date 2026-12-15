const { z } = require('zod');
const ApprovalRequest = require('../models/ApprovalRequest');
const {
  createApprovalRequest,
  submitApprovalVote,
} = require('../services/approvalService');

const createRequestSchema = z.object({
  requestType: z.enum([
    'ENCRYPTED_RECORD_UPDATE',
    'DOCUMENT_STATUS_OVERRIDE',
    'CREDENTIAL_REINSTATEMENT',
    'ORG_TRUST_ELEVATION',
  ]),
  targetResourceType: z.enum(['VaultDocument', 'CredentialRecord', 'Organization']),
  targetResourceId: z.string().min(12),
  reason: z.string().min(5).max(400),
  proposedSensitiveUpdate: z.record(z.any()).optional().nullable(),
  proposedStatusUpdate: z.string().optional().nullable(),
  requiredApprovals: z.number().int().min(2).max(5).optional(),
});

const voteSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  comment: z.string().max(300).optional().default(''),
});

async function listApprovalRequests(req, res, next) {
  try {
    const filter = req.user.role === 'User' ? { requesterId: req.user.id } : {};
    const requests = await ApprovalRequest.find(filter, {
      // Never leak encrypted update blob to list endpoint
      proposedEncryptedPayload: 0,
    })
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      requests: requests.map((r) => ({ ...r, id: String(r._id) })),
    });
  } catch (err) {
    return next(err);
  }
}

async function createRequest(req, res, next) {
  try {
    const parsed = createRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const reqDoc = await createApprovalRequest({
      ...parsed.data,
      requesterId: req.user.id,
      requesterRole: req.user.role,
    });

    return res.status(201).json({
      request: {
        id: String(reqDoc._id),
        requestType: reqDoc.requestType,
        targetResourceType: reqDoc.targetResourceType,
        targetResourceId: String(reqDoc.targetResourceId),
        status: reqDoc.status,
        requiredApprovals: reqDoc.requiredApprovals,
        reason: reqDoc.reason,
        createdAt: reqDoc.createdAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function voteOnRequest(req, res, next) {
  try {
    const parsed = voteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.errors[0].message });
    }

    const updated = await submitApprovalVote({
      requestId: req.params.id,
      approverId: req.user.id,
      approverRole: req.user.role,
      decision: parsed.data.decision,
      comment: parsed.data.comment,
    });

    return res.json({
      message: `Vote recorded (${parsed.data.decision}). Current status: ${updated.status}`,
      request: {
        id: String(updated._id),
        status: updated.status,
        approvals: updated.approvals,
        requiredApprovals: updated.requiredApprovals,
        executedAt: updated.executedAt,
      },
    });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listApprovalRequests,
  createRequest,
  voteOnRequest,
};
