const mongoose = require('mongoose');

/**
 * Agent Monitoring collection.
 * Covers: AgentTrail (execution history), ThoughtPath (reasoning steps),
 * ToolTrack (tool/API calls), FlowMap (workflow graph edges).
 */
const stepSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['thought', 'tool_call', 'observation', 'final'], required: true },
    content: { type: String, required: true },
    toolName: { type: String }, // ToolTrack
    toolInput: { type: mongoose.Schema.Types.Mixed },
    toolOutput: { type: mongoose.Schema.Types.Mixed },
    durationMs: { type: Number },
    order: { type: Number, required: true },
  },
  { _id: false }
);

const agentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    goal: { type: String },
    status: {
      type: String,
      enum: ['running', 'completed', 'failed'],
      default: 'running',
      index: true,
    },
    steps: [stepSchema], // ThoughtPath + ToolTrack combined, ordered -> renders as FlowMap
    totalTokens: { type: Number, default: 0 },
    totalCostUsd: { type: Number, default: 0 },
    durationMs: { type: Number },
    sessionId: { type: String, index: true },
  },
  { timestamps: true }
);

agentSchema.index({ createdAt: -1 });

module.exports = mongoose.model('Agent', agentSchema);
