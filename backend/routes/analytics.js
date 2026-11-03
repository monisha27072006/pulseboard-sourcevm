const express = require('express');
const router = express.Router();
const Call = require('../models/Call');
const ErrorLog = require('../models/ErrorLog');
const Alert = require('../models/Alert');

// GET /api/analytics/overview - PulseBoard: total calls, SuccessMeter, SpeedIndex, SpendSight headline numbers
router.get('/overview', async (req, res) => {
  try {
    const [totalCalls, successCount, failedCount, agg, errorCount, openAlerts] = await Promise.all([
      Call.countDocuments(),
      Call.countDocuments({ status: 'success' }),
      Call.countDocuments({ status: { $ne: 'success' } }),
      Call.aggregate([
        {
          $group: {
            _id: null,
            avgLatency: { $avg: '$latencyMs' },
            totalTokens: { $sum: '$totalTokens' },
            totalCost: { $sum: '$costUsd' },
          },
        },
      ]),
      ErrorLog.countDocuments(),
      Alert.countDocuments({ acknowledged: false }),
    ]);

    const stats = agg[0] || { avgLatency: 0, totalTokens: 0, totalCost: 0 };

    res.json({
      totalCalls,
      successCount,
      failedCount,
      successRate: totalCalls ? Number(((successCount / totalCalls) * 100).toFixed(2)) : 0,
      avgLatencyMs: Math.round(stats.avgLatency || 0),
      totalTokens: stats.totalTokens || 0,
      totalCostUsd: Number((stats.totalCost || 0).toFixed(4)),
      totalErrors: errorCount,
      openAlerts,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/analytics/trend?granularity=day&days=30 - TrendLine: usage over time
router.get('/trend', async (req, res) => {
  try {
    const days = Number(req.query.days) || 14;
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const dateFormat = '%Y-%m-%d';
    const trend = await Call.aggregate([
      { $match: { createdAt: { $gte: since } } },
      {
        $group: {
          _id: { $dateToString: { format: dateFormat, date: '$createdAt' } },
          calls: { $sum: 1 },
          tokens: { $sum: '$totalTokens' },
          cost: { $sum: '$costUsd' },
          avgLatency: { $avg: '$latencyMs' },
          failures: { $sum: { $cond: [{ $ne: ['$status', 'success'] }, 1, 0] } },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    res.json(trend.map((d) => ({
      date: d._id,
      calls: d.calls,
      tokens: d.tokens,
      cost: Number((d.cost || 0).toFixed(4)),
      avgLatency: Math.round(d.avgLatency || 0),
      failures: d.failures,
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/analytics/models - ModelArena: side-by-side comparison across models
router.get('/models', async (req, res) => {
  try {
    const comparison = await Call.aggregate([
      {
        $group: {
          _id: '$model',
          calls: { $sum: 1 },
          avgLatency: { $avg: '$latencyMs' },
          totalTokens: { $sum: '$totalTokens' },
          totalCost: { $sum: '$costUsd' },
          successCount: { $sum: { $cond: [{ $eq: ['$status', 'success'] }, 1, 0] } },
        },
      },
      { $sort: { calls: -1 } },
    ]);

    res.json(comparison.map((m) => ({
      model: m._id,
      calls: m.calls,
      avgLatencyMs: Math.round(m.avgLatency || 0),
      totalTokens: m.totalTokens || 0,
      totalCostUsd: Number((m.totalCost || 0).toFixed(4)),
      successRate: m.calls ? Number(((m.successCount / m.calls) * 100).toFixed(2)) : 0,
    })));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;