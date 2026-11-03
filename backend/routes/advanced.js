const express = require('express');
const router = express.Router();
const Prompt = require('../models/Prompt');
const Call = require('../models/Call');

// ---------- PromptVault ----------

// POST /api/advanced/prompts - create a prompt with its first version
router.post('/prompts', async (req, res) => {
  try {
    const { name, description, content } = req.body;
    if (!name || !content) return res.status(400).json({ error: 'name and content are required' });
    const prompt = await Prompt.create({
      name, description, versions: [{ content, versionNumber: 1 }], activeVersion: 1,
    });
    res.status(201).json(prompt);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/advanced/prompts/:id/versions - add a new version (PromptVault history)
router.post('/prompts/:id/versions', async (req, res) => {
  try {
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ error: 'Prompt not found' });
    const versionNumber = prompt.versions.length + 1;
    prompt.versions.push({ content: req.body.content, notes: req.body.notes, versionNumber });
    await prompt.save();
    res.status(201).json(prompt);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/prompts', async (req, res) => {
  try {
    const prompts = await Prompt.find().sort({ updatedAt: -1 });
    res.json(prompts);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- SplitTest (A/B testing across two prompt versions) ----------

// POST /api/advanced/prompts/:id/splittest - record a run result for a specific version
router.post('/prompts/:id/splittest', async (req, res) => {
  try {
    const { versionNumber, qualityScore = 0 } = req.body;
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ error: 'Prompt not found' });

    const version = prompt.versions.find((v) => v.versionNumber === versionNumber);
    if (!version) return res.status(404).json({ error: 'Version not found' });

    const prevTotal = version.avgQualityScore * version.timesUsed;
    version.timesUsed += 1;
    version.avgQualityScore = (prevTotal + qualityScore) / version.timesUsed; // QualityScore rolling avg

    await prompt.save();
    res.json(prompt);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- FeedbackLoop ----------

// POST /api/advanced/prompts/:id/feedback - thumbs up/down on a version
router.post('/prompts/:id/feedback', async (req, res) => {
  try {
    const { versionNumber, thumbsUp } = req.body;
    const prompt = await Prompt.findById(req.params.id);
    if (!prompt) return res.status(404).json({ error: 'Prompt not found' });
    const version = prompt.versions.find((v) => v.versionNumber === versionNumber);
    if (!version) return res.status(404).json({ error: 'Version not found' });

    version.feedbackCount += 1;
    if (thumbsUp) version.thumbsUp += 1;
    else version.thumbsDown += 1;

    await prompt.save();
    res.json(prompt);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- BenchAuto ----------

// GET /api/advanced/benchmark - automatic benchmark: compares models on recent calls
router.get('/benchmark', async (req, res) => {
  try {
    const results = await Call.aggregate([
      { $match: { status: 'success' } },
      {
        $group: {
          _id: '$model',
          avgLatency: { $avg: '$latencyMs' },
          avgCost: { $avg: '$costUsd' },
          avgTokens: { $avg: '$totalTokens' },
          sampleSize: { $sum: 1 },
        },
      },
    ]);

    // Guard against null averages (happens when a field is missing on some docs)
    const clean = results.map((r) => ({
      _id: r._id,
      avgLatency: r.avgLatency || 0,
      avgCost: r.avgCost || 0,
      avgTokens: r.avgTokens || 0,
      sampleSize: r.sampleSize,
    }));

    const maxLatency = Math.max(...clean.map((r) => r.avgLatency), 1);
    const maxCost = Math.max(...clean.map((r) => r.avgCost), 0.0001);

    const scored = clean.map((r) => ({
      model: r._id,
      avgLatencyMs: Math.round(r.avgLatency),
      avgCostUsd: Number(r.avgCost.toFixed(5)),
      avgTokens: Math.round(r.avgTokens),
      sampleSize: r.sampleSize,
      benchScore: Number((100 - ((r.avgLatency / maxLatency) * 50 + (r.avgCost / maxCost) * 50)).toFixed(1)),
    })).sort((a, b) => b.benchScore - a.benchScore);

    res.json(scored);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;