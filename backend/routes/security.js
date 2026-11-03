const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const AuditLog = require('../models/AuditLog');
const User = require('../models/User');
const { requireAuth, requireRole } = require('../middleware/auth');
const { recordAudit } = require('../middleware/audit');

// ---------- KeyVault ----------

// POST /api/security/keys - generate a new API key. Raw key returned once only.
router.post('/keys', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { label } = req.body;
    if (!label) return res.status(400).json({ error: 'label is required' });

    const { raw, hash, preview } = ApiKey.generateRawKey();
    const key = await ApiKey.create({ label, keyHash: hash, keyPreview: preview, createdBy: req.user.id });

    await recordAudit(req, 'api_key.created', key._id, { label });
    res.status(201).json({ id: key._id, label: key.label, keyPreview: key.keyPreview, rawKey: raw, createdAt: key.createdAt });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /api/security/keys - list keys (never returns raw values or hashes)
router.get('/keys', requireAuth, async (req, res) => {
  try {
    const keys = await ApiKey.find().select('-keyHash').sort({ createdAt: -1 });
    res.json(keys);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/security/keys/:id/revoke
router.patch('/keys/:id/revoke', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const key = await ApiKey.findByIdAndUpdate(req.params.id, { revoked: true }, { new: true }).select('-keyHash');
    if (!key) return res.status(404).json({ error: 'Key not found' });
    await recordAudit(req, 'api_key.revoked', key._id, { label: key.label });
    res.json(key);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- AccessTier (user/role management) ----------

// GET /api/security/users - admin only
router.get('/users', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const users = await User.find().select('-password').sort({ createdAt: -1 });
    res.json(users);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// PATCH /api/security/users/:id/role - promote/demote
router.patch('/users/:id/role', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { role } = req.body;
    if (!['admin', 'user'].includes(role)) return res.status(400).json({ error: 'role must be admin or user' });
    const user = await User.findByIdAndUpdate(req.params.id, { role }, { new: true }).select('-password');
    if (!user) return res.status(404).json({ error: 'User not found' });
    await recordAudit(req, 'user.role_changed', user._id, { newRole: role });
    res.json(user);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- AuditTrail ----------

// GET /api/security/audit - list audit entries (admin only)
router.get('/audit', requireAuth, requireRole('admin'), async (req, res) => {
  try {
    const { page = 1, limit = 50 } = req.query;
    const skip = (Number(page) - 1) * Number(limit);
    const [logs, total] = await Promise.all([
      AuditLog.find().sort({ createdAt: -1 }).skip(skip).limit(Number(limit)),
      AuditLog.countDocuments(),
    ]);
    res.json({ data: logs, total, page: Number(page), pages: Math.ceil(total / limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

module.exports = router;
