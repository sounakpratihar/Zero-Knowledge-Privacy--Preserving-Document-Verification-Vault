const mongoose = require('mongoose');

const revocationHistoryItemSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      enum: ['issued', 'revoked', 'expired', 'reinstated'],
      required: true,
    },
    reason: {
      type: String,
      required: true,
    },
    actorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const credentialRecordSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'VaultDocument',
      required: true,
      index: true,
    },
    circuitType: {
      type: String,
      enum: [
        'age_verification',
        'identity_verification',
        'accreditation_verification',
        'eligibility_verification',
      ],
      required: true,
    },
    credentialCommitment: {
      type: String,
      required: true,
      unique: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['active', 'revoked', 'expired'],
      default: 'active',
      index: true,
    },
    issuedAt: {
      type: Date,
      default: Date.now,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
    revokedAt: {
      type: Date,
      default: null,
    },
    revokedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    revocationReason: {
      type: String,
      default: null,
    },
    history: {
      type: [revocationHistoryItemSchema],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CredentialRecord', credentialRecordSchema);
