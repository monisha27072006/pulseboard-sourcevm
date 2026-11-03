const express = require('express');
const router = express.Router();
const ErrorLog = require('../models/ErrorLog');
const Alert = require('../models/Alert');

// POST /api/errors - log an error (ErrorVault). errorType drives TimeoutRadar/ThrottleWatch/ExceptionEye views
router.post('/', async (req, res) => {
  try {
    const { callId, errorType, message, stack, model, statusCode } = req.body;
    if (!errorType || !message) {
      return res.status(400).json({ error: 'errorType and message are required' });
    }

    const errorLog = await ErrorLog.create({ callId, errorType, message, stack, model, statusCode });

    // FailWatch: alert on repeated failures for the same model in the last 10 minutes
    const tenMinAgo = new Date(Date.now() - 10 * 60 * 1000);
    const recentCount = await ErrorLog.countDocuments({
      model, createdAt: { $gte: tenMinAgo },
    });
    if (recentCount >= 5) {
      await Alert.create({
        type: 'fail_watch', severity: 'critical',
        title: 'Repeated failures detected',
        message: `${recentCount} errors for model "${model}" in the last 10 minutes`,
        threshold: 5, currentValue: recentCount, relatedModel: model,
      });
    }

    res.status(201).json(errorLog);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/errors - list, filterable by type (TimeoutRadar / ThrottleWatch / ExceptionEye)
router.get('/', async (req, res) => {
  try {
    const { errorType, resolved, page = 1, limit = 25 } = req.query;
    const query = {};
    if (errorType) query.errorType = errorType;
    if (resolved !== undefined) query.resolved = resolved === 'true';

    const skip = (Number(page) - 1) * Number(limit);
    const [errors, total] = await Promise.all([
      ErrorLog.find(query).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      ErrorLog.countDocuments(query),
    ]);

    res.json({ data: errors, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/errors/:id/resolve
router.patch('/:id/resolve', async (req, res) => {
  try {
    const errorLog = await ErrorLog.findByIdAndUpdate(req.params.id, { resolved: true }, { new: true });
    if (!errorLog) return res.status(404).json({ error: 'Error not found' });
    res.json(errorLog);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/errors/summary - counts by type, for ErrorDigest report + ErrorVault widget
router.get('/summary/breakdown', async (req, res) => {
  try {
    const breakdown = await ErrorLog.aggregate([
      { $group: { _id: '$errorType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]);
    res.json(breakdown);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
