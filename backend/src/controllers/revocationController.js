const CredentialRecord = require('../models/CredentialRecord');
const {
  checkCredentialStatus,
  revokeCredential,
  sweepExpiredCredentials,
} = require('../services/revocationService');

async function listCredentials(req, res, next) {
  try {
    // Sweep expired credentials dynamically before returning status
    await sweepExpiredCredentials(req.user.id, req.user.role);

    const filter = req.user.role === 'User' ? { userId: req.user.id } : {};
    const credentials = await CredentialRecord.find(filter)
      .sort({ createdAt: -1 })
      .lean();

    return res.json({
      credentials: credentials.map((c) => ({ ...c, id: String(c._id) })),
    });
  } catch (err) {
    return next(err);
  }
}

async function checkCommitment(req, res, next) {
  try {
    const result = await checkCredentialStatus(req.params.commitment);
    return res.json({
      commitment: req.params.commitment,
      allowed: result.allowed,
      status: result.status,
      reason: result.reason,
      expiresAt: result.record ? result.record.expiresAt : null,
      revokedAt: result.record ? result.record.revokedAt : null,
    });
  } catch (err) {
    return next(err);
  }
}

async function revokeById(req, res, next) {
  try {
    const { reason } = req.body || {};
    if (!reason || reason.trim().length < 3) {
      return res.status(400).json({ error: 'A valid revocation reason (min 3 chars) is required' });
    }

    const existing = await CredentialRecord.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ error: 'Credential record not found' });
    }

    if (
      req.user.role === 'User' &&
      String(existing.userId) !== req.user.id
    ) {
      return res.status(403).json({ error: 'Users can only revoke their own credentials' });
    }

    const updated = await revokeCredential({
      credentialId: req.params.id,
      reason: reason.trim(),
      actorId: req.user.id,
      actorRole: req.user.role,
    });

    return res.json({
      message: 'Credential revoked successfully',
      credential: { ...updated.toObject(), id: String(updated._id) },
    });
  } catch (err) {
    return next(err);
  }
}

async function sweepExpired(req, res, next) {
  try {
    const expiredCount = await sweepExpiredCredentials(req.user.id, req.user.role);
    return res.json({ expiredCount });
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listCredentials,
  checkCommitment,
  revokeById,
  sweepExpired,
};
