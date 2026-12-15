const mongoose = require('mongoose');

const approvalVoteSchema = new mongoose.Schema(
  {
    approverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    approverRole: {
      type: String,
      enum: ['Admin', 'Organization'],
      required: true,
    },
    decision: {
      type: String,
      enum: ['approved', 'rejected'],
      required: true,
    },
    comment: {
      type: String,
      default: '',
      maxlength: 300,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const approvalRequestSchema = new mongoose.Schema(
  {
    requestType: {
      type: String,
      enum: [
        'ENCRYPTED_RECORD_UPDATE',
        'DOCUMENT_STATUS_OVERRIDE',
        'CREDENTIAL_REINSTATEMENT',
        'ORG_TRUST_ELEVATION',
      ],
      required: true,
    },
    targetResourceType: {
      type: String,
      enum: ['VaultDocument', 'CredentialRecord', 'Organization'],
      required: true,
    },
    targetResourceId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    requesterId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    requesterRole: {
      type: String,
      required: true,
    },
    reason: {
      type: String,
      required: true,
      maxlength: 400,
    },
    // Sensitive payload fields stored via CSFLE encryption (never plaintext)
    proposedEncryptedPayload: {
      type: String,
      default: null,
    },
    proposedStatusUpdate: {
      type: String,
      default: null,
    },
    requiredApprovals: {
      type: Number,
      default: 2,
      min: 2,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'executed'],
      default: 'pending',
      index: true,
    },
    approvals: {
      type: [approvalVoteSchema],
      default: [],
    },
    executedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ApprovalRequest', approvalRequestSchema);
