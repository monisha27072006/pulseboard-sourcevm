const express = require('express');
const router = express.Router();
const Agent = require('../models/Agent');

// POST /api/agents - start a new agent run (AgentTrail)
router.post('/', async (req, res) => {
  try {
    const { name, goal, sessionId } = req.body;
    if (!name) return res.status(400).json({ error: 'name is required' });
    const agent = await Agent.create({ name, goal, sessionId, steps: [] });
    res.status(201).json(agent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/agents/:id/steps - append a step (ThoughtPath / ToolTrack). Order builds the FlowMap.
router.post('/:id/steps', async (req, res) => {
  try {
    const agent = await Agent.findById(req.params.id);
    if (!agent) return res.status(404).json({ error: 'Agent not found' });

    const { type, content, toolName, toolInput, toolOutput, durationMs } = req.body;
    if (!type || !content) return res.status(400).json({ error: 'type and content are required' });

    agent.steps.push({
      type, content, toolName, toolInput, toolOutput, durationMs,
      order: agent.steps.length,
    });
    await agent.save();
    res.status(201).json(agent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/agents/:id/complete - close out a run with totals
router.patch('/:id/complete', async (req, res) => {
  try {
    const { status = 'completed', totalTokens = 0, totalCostUsd = 0, durationMs } = req.body;
    const agent = await Agent.findByIdAndUpdate(
      req.params.id,
      { status, totalTokens, totalCostUsd, durationMs },
      { new: true }
    );
    if (!agent) return res.status(404).json({ error: 'Agent not found' });
    res.json(agent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/agents - list runs (AgentTrail table)
router.get('/', async (req, res) => {
  try {
    const { status, page = 1, limit = 25 } = req.query;
    const query = {};
    if (status) query.status = status;

    const skip = (Number(page) - 1) * Number(limit);
    const [agents, total] = await Promise.all([
      Agent.find(query).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)).select('-steps'),
      Agent.countDocuments(query),
    ]);

    res.json({ data: agents, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/agents/:id - full run detail with steps (ThoughtPath timeline + FlowMap)
router.get('/:id', async (req, res) => {
  try {
    const agent = await Agent.findById(req.params.id);
    if (!agent) return res.status(404).json({ error: 'Agent not found' });
    res.json(agent);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
