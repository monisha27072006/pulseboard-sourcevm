const mongoose = require('mongoose');

/**
 * Alerts collection.
 * Covers: AlertPing (delivery), TokenAlert, BudgetAlert, FailWatch, UptimeAlert.
 */
const alertSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['token_alert', 'budget_alert', 'fail_watch', 'uptime_alert', 'error_notification'],
      required: true,
      index: true,
    },
    severity: { type: String, enum: ['info', 'warning', 'critical'], default: 'warning' },
    title: { type: String, required: true },
    message: { type: String, required: true },
    threshold: { type: Number },
    currentValue: { type: Number },
    acknowledged: { type: Boolean, default: false },
    relatedModel: { type: String },
  },
  { timestamps: true }
);

alertSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Alert', alertSchema);
