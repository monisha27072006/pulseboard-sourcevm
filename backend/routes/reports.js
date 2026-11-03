const express = require('express');
const router = express.Router();
const { Parser } = require('json2csv');
const Call = require('../models/Call');
const ErrorLog = require('../models/ErrorLog');

// GET /api/reports/usage - UsageBrief: JSON summary of usage in a date range
router.get('/usage', async (req, res) => {
  try {
    const { from, to } = req.query;
    const query = {};
    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(from);
      if (to) query.createdAt.$lte = new Date(to);
    }
    const calls = await Call.find(query);
    const byModel = {};
    for (const c of calls) {
      byModel[c.model] = byModel[c.model] || { calls: 0, tokens: 0, cost: 0 };
      byModel[c.model].calls += 1;
      byModel[c.model].tokens += c.totalTokens;
      byModel[c.model].cost += c.costUsd;
    }
    res.json({ totalCalls: calls.length, byModel });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/performance - PerfReport: latency percentiles
router.get('/performance', async (req, res) => {
  try {
    const calls = await Call.find().select('latencyMs model').sort({ latencyMs: 1 });
    if (!calls.length) return res.json({ p50: 0, p90: 0, p99: 0, count: 0 });
    const latencies = calls.map((c) => c.latencyMs);
    const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor((p / 100) * latencies.length))];
    res.json({ p50: pct(50), p90: pct(90), p99: pct(99), count: latencies.length });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/errors - ErrorDigest
router.get('/errors', async (req, res) => {
  try {
    const breakdown = await ErrorLog.aggregate([
      { $group: { _id: '$errorType', count: { $sum: 1 } } },
    ]);
    res.json(breakdown);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/reports/export/calls.csv - ExportHub: CSV export of call logs
router.get('/export/calls.csv', async (req, res) => {
  try {
    const calls = await Call.find().sort({ createdAt: -1 }).limit(5000).lean();
    const fields = ['_id', 'model', 'status', 'promptTokens', 'completionTokens', 'totalTokens', 'latencyMs', 'costUsd', 'createdAt'];
    const parser = new Parser({ fields });
    const csv = parser.parse(calls);
    res.header('Content-Type', 'text/csv');
    res.attachment('calls-export.csv');
    res.send(csv);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
