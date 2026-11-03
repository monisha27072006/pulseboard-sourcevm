const mongoose = require('mongoose');

/**
 * Advanced: PromptVault (version history) + SplitTest (A/B variants) + FeedbackLoop + QualityScore.
 */
const versionSchema = new mongoose.Schema(
  {
    content: { type: String, required: true },
    versionNumber: { type: Number, required: true },
    notes: { type: String },
    // SplitTest metrics captured per version when used in an experiment
    timesUsed: { type: Number, default: 0 },
    avgQualityScore: { type: Number, default: 0 }, // QualityScore
    feedbackCount: { type: Number, default: 0 }, // FeedbackLoop
    thumbsUp: { type: Number, default: 0 },
    thumbsDown: { type: Number, default: 0 },
  },
  { timestamps: true }
);

const promptSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true },
    description: { type: String },
    versions: [versionSchema],
    activeVersion: { type: Number, default: 1 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Prompt', promptSchema);
