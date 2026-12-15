const AuditLog = require('../models/AuditLog');
const {
  getMerkleSummary,
  getAuditInclusionProof,
  verifyLedgerIntegrity,
} = require('../services/auditService');

async function listAuditLogs(req, res, next) {
  try {
    const limit = Math.min(200, Math.max(1, parseInt(req.query.limit || '50', 10)));
    const eventType = req.query.eventType || null;
    const filter = {};
    if (eventType) filter.eventType = eventType;
    if (req.user.role === 'User') {
      filter.actorId = req.user.id;
    }

    const [logs, merkleSummary] = await Promise.all([
      AuditLog.find(filter).sort({ sequence: -1 }).limit(limit).lean(),
      getMerkleSummary(),
    ]);

    return res.json({
      logs: logs.map((l) => ({ ...l, id: String(l._id) })),
      merkleSummary,
    });
  } catch (err) {
    return next(err);
  }
}

async function verifyIntegrity(req, res, next) {
  try {
    const report = await verifyLedgerIntegrity();
    return res.json(report);
  } catch (err) {
    return next(err);
  }
}

async function getInclusionProofById(req, res, next) {
  try {
    const proof = await getAuditInclusionProof(req.params.id);
    if (!proof) {
      return res.status(404).json({ error: 'Audit record not found' });
    }
    return res.json(proof);
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  listAuditLogs,
  verifyIntegrity,
  getInclusionProofById,
};
