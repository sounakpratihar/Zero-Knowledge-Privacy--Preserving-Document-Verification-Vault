const crypto = require('crypto');
const User = require('../models/User');
const Organization = require('../models/Organization');
const VaultDocument = require('../models/VaultDocument');
const CredentialRecord = require('../models/CredentialRecord');
const ProofRecord = require('../models/ProofRecord');
const AuditLog = require('../models/AuditLog');
const ApprovalRequest = require('../models/ApprovalRequest');
const { csfleService } = require('../crypto/csfleService');
const { appendAuditEvent, getMerkleSummary } = require('../services/auditService');

async function getDashboardMetrics(req, res, next) {
  try {
    const [
      totalUsers,
      totalDocuments,
      verifiedDocuments,
      pendingDocuments,
      rejectedDocuments,
      expiredDocuments,
      revokedCredentials,
      activeCredentials,
      totalProofs,
      verifiedProofs,
      failedProofs,
      pendingApprovals,
      recentAuditActivities,
      merkleSummary,
    ] = await Promise.all([
      User.countDocuments(),
      VaultDocument.countDocuments(),
      VaultDocument.countDocuments({ status: 'Verified' }),
      VaultDocument.countDocuments({ status: 'Pending' }),
      VaultDocument.countDocuments({ status: 'Rejected' }),
      VaultDocument.countDocuments({ status: 'Expired' }),
      CredentialRecord.countDocuments({ status: 'revoked' }),
      CredentialRecord.countDocuments({ status: 'active' }),
      ProofRecord.countDocuments(),
      ProofRecord.countDocuments({ verified: true }),
      ProofRecord.countDocuments({ verified: false }),
      ApprovalRequest.countDocuments({ status: 'pending' }),
      AuditLog.find().sort({ sequence: -1 }).limit(10).lean(),
      getMerkleSummary(),
    ]);

    return res.json({
      metrics: {
        totalUsers,
        totalDocuments,
        verifiedDocuments,
        pendingVerifications: pendingDocuments,
        rejectedDocuments,
        expiredDocuments,
        revokedCredentials,
        activeCredentials,
        totalProofs,
        successfulProofs: verifiedProofs,
        failedProofs,
        pendingApprovals,
      },
      merkleSummary,
      csfleStatus: csfleService.getStatus(),
      recentAuditActivities: recentAuditActivities.map((a) => ({ ...a, id: String(a._id) })),
    });
  } catch (err) {
    return next(err);
  }
}

async function listUsers(req, res, next) {
  try {
    const users = await User.find({}, {
      passwordHash: 0,
      refreshTokenHash: 0,
      encryptedNationalIdDigest: 0,
    })
      .sort({ createdAt: -1 })
      .lean();

    // Admin sees user accounts without raw sensitive PII fields
    return res.json({
      users: users.map((u) => ({
        id: String(u._id),
        email: u.email,
        role: u.role,
        status: u.status,
        organizationId: u.organizationId ? String(u.organizationId) : null,
        csfleEncryptedNamePresent: Boolean(u.encryptedFullName),
        lastLoginAt: u.lastLoginAt,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    return next(err);
  }
}

async function updateUser(req, res, next) {
  try {
    const { role, status } = req.body || {};
    const user = await User.findById(req.params.id);
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (role && ['User', 'Organization', 'Admin'].includes(role)) {
      user.role = role;
    }
    if (status && ['active', 'suspended'].includes(status)) {
      user.status = status;
    }
    await user.save();

    await appendAuditEvent({
      eventType: 'ADMIN_ACTION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'USER_ACCOUNT_UPDATED',
      resourceType: 'User',
      resourceId: user._id,
      metadata: { role: user.role, status: user.status },
    });

    return res.json({
      user: {
        id: String(user._id),
        email: user.email,
        role: user.role,
        status: user.status,
      },
    });
  } catch (err) {
    return next(err);
  }
}

async function listOrganizations(req, res, next) {
  try {
    const orgs = await Organization.find().sort({ createdAt: -1 }).lean();
    return res.json({
      organizations: orgs.map((o) => ({ ...o, id: String(o._id) })),
    });
  } catch (err) {
    return next(err);
  }
}

async function createOrganization(req, res, next) {
  try {
    const { name, domain, trustLevel } = req.body || {};
    if (!name || !domain) {
      return res.status(400).json({ error: 'name and domain are required' });
    }
    const existing = await Organization.findOne({ domain: domain.toLowerCase() });
    if (existing) {
      return res.status(409).json({ error: 'Organization domain already exists' });
    }
    const org = await Organization.create({
      name: name.trim(),
      domain: domain.toLowerCase().trim(),
      registrationCode: `ORG-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
      status: 'approved',
      trustLevel: trustLevel === 'high_assurance' ? 'high_assurance' : 'standard',
      createdBy: req.user.id,
    });

    await appendAuditEvent({
      eventType: 'ADMIN_ACTION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'ORGANIZATION_CREATED',
      resourceType: 'Organization',
      resourceId: org._id,
      metadata: { domain: org.domain, trustLevel: org.trustLevel },
    });

    return res.status(201).json({ organization: { ...org.toObject(), id: String(org._id) } });
  } catch (err) {
    return next(err);
  }
}

async function updateOrganization(req, res, next) {
  try {
    const { status, trustLevel, allowedCircuits } = req.body || {};
    const org = await Organization.findById(req.params.id);
    if (!org) {
      return res.status(404).json({ error: 'Organization not found' });
    }

    if (status && ['pending', 'approved', 'suspended'].includes(status)) {
      org.status = status;
    }
    if (trustLevel && ['standard', 'high_assurance'].includes(trustLevel)) {
      org.trustLevel = trustLevel;
    }
    if (Array.isArray(allowedCircuits)) {
      org.allowedCircuits = allowedCircuits;
    }
    await org.save();

    await appendAuditEvent({
      eventType: 'ADMIN_ACTION',
      actorId: req.user.id,
      actorRole: req.user.role,
      action: 'ORGANIZATION_UPDATED',
      resourceType: 'Organization',
      resourceId: org._id,
      metadata: { status: org.status, trustLevel: org.trustLevel },
    });

    return res.json({ organization: { ...org.toObject(), id: String(org._id) } });
  } catch (err) {
    return next(err);
  }
}

async function getCsfleStatus(req, res) {
  return res.json(csfleService.getStatus());
}

module.exports = {
  getDashboardMetrics,
  listUsers,
  updateUser,
  listOrganizations,
  createOrganization,
  updateOrganization,
  getCsfleStatus,
};
