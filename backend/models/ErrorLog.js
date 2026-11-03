const mongoose = require('mongoose');

/**
 * Error Monitoring collection.
 * Covers: ErrorVault, TimeoutRadar, ThrottleWatch, ExceptionEye.
 * RetryLoop is tracked on the Call document (retryCount); AlertPing consumes this collection.
 */
const errorLogSchema = new mongoose.Schema(
  {
    callId: { type: mongoose.Schema.Types.ObjectId, ref: 'Call' },
    errorType: {
      type: String,
      enum: ['timeout', 'rate_limit', 'exception', 'api_error', 'validation'],
      required: true,
      index: true,
    },
    message: { type: String, required: true },
    stack: { type: String },
    model: { type: String },
    statusCode: { type: Number },
    resolved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

errorLogSchema.index({ createdAt: -1 });
errorLogSchema.index({ errorType: 1, createdAt: -1 });

module.exports = mongoose.model('ErrorLog', errorLogSchema);
