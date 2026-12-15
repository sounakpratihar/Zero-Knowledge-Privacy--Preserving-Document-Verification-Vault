const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema(
  {
    sequence: {
      type: Number,
      required: true,
      unique: true,
      index: true,
    },
    timestamp: {
      type: Date,
      required: true,
      default: Date.now,
    },
    eventType: {
      type: String,
      enum: [
        'DOCUMENT_UPLOAD',
        'DOCUMENT_VERIFICATION',
        'PROOF_GENERATION',
        'PROOF_VERIFICATION',
        'AUTHORIZATION',
        'ADMIN_ACTION',
        'CREDENTIAL_REVOCATION',
        'MULTI_PARTY_APPROVAL',
      ],
      required: true,
      index: true,
    },
    actorId: {
      type: String,
      required: true,
    },
    actorRole: {
      type: String,
      required: true,
    },
    action: {
      type: String,
      required: true,
    },
    resourceType: {
      type: String,
      default: '',
    },
    resourceId: {
      type: String,
      default: '',
    },
    // Sanitized non-PII metadata only
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
    metadataHash: {
      type: String,
      required: true,
    },
    previousHash: {
      type: String,
      required: true,
    },
    recordHash: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    merkleRootAtWrite: {
      type: String,
      required: true,
    },
  },
  { timestamps: false }
);

module.exports = mongoose.model('AuditLog', auditLogSchema);
