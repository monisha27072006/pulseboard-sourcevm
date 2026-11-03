const express = require('express');
const router = express.Router();
const Alert = require('../models/Alert');
const { recordAudit } = require('../middleware/audit');

// GET /api/alerts - list, newest first (AlertPing feed)
router.get('/', async (req, res) => {
  try {
    const { type, acknowledged, page = 1, limit = 25 } = req.query;
    const query = {};
    if (type) query.type = type;
    if (acknowledged !== undefined) query.acknowledged = acknowledged === 'true';

    const skip = (Number(page) - 1) * Number(limit);
    const [alerts, total] = await Promise.all([
      Alert.find(query).sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      Alert.countDocuments(query),
    ]);

    res.json({ data: alerts, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/alerts - manually raise an alert (also created automatically by calls/errors routes)
router.post('/', async (req, res) => {
  try {
    const alert = await Alert.create(req.body);
    res.status(201).json(alert);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/alerts/:id/ack
router.patch('/:id/ack', async (req, res) => {
  try {
    const alert = await Alert.findByIdAndUpdate(req.params.id, { acknowledged: true }, { new: true });
    if (!alert) return res.status(404).json({ error: 'Alert not found' });
    await recordAudit(req, 'alert.acknowledged', alert._id, { type: alert.type });
    res.json(alert);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/alerts/unread-count - for the sidebar bell badge
router.get('/unread-count', async (req, res) => {
  try {
    const count = await Alert.countDocuments({ acknowledged: false });
    res.json({ count });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
