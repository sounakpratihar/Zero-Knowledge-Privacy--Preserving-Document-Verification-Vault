const mongoose = require('mongoose');

const organizationSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    domain: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      unique: true,
    },
    registrationCode: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'suspended'],
      default: 'pending',
      index: true,
    },
    trustLevel: {
      type: String,
      enum: ['standard', 'high_assurance'],
      default: 'standard',
    },
    allowedCircuits: {
      type: [String],
      default: [
        'age_verification',
        'identity_verification',
        'accreditation_verification',
        'eligibility_verification',
      ],
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Organization', organizationSchema);
