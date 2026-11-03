const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const axios = require('axios');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { recordAudit } = require('../middleware/audit');

function signToken(user) {
  return jwt.sign(
    { id: user._id, role: user.role, email: user.email },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
}

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body || {};
    if (typeof name !== 'string' || !name.trim() || typeof email !== 'string' || !email.trim() || typeof password !== 'string') {
      return res.status(400).json({ error: 'name, email, and password are required' });
    }
    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const user = await User.create({ name: name.trim(), email: normalizedEmail, password, role: 'user' });
    const token = signToken(user);
    await recordAudit({ user: { email: user.email, role: user.role }, ip: req.ip }, 'user.registered', user._id);
    res.status(201).json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || !email.trim() || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail });
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    const token = signToken(user);
    await recordAudit({ user: { email: user.email, role: user.role }, ip: req.ip }, 'user.login', user._id);
    res.json({ token, user: { id: user._id, name: user.name, email: user.email, role: user.role } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/auth/forgot-password
router.post('/forgot-password', async (req, res) => {
  const { email } = req.body || {};
  if (typeof email !== 'string' || !email.trim()) {
    return res.status(400).json({ error: 'Email is required' });
  }
  if (process.env.NODE_ENV === 'production') {
    return res.status(503).json({ error: 'Password reset email delivery is not configured on this server' });
  }

  try {
    const message = 'If an account exists for that email, a password reset link is ready.';
    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (!user) return res.json({ message });

    const resetToken = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = crypto.createHash('sha256').update(resetToken).digest('hex');
    user.resetTokenExpiry = new Date(Date.now() + 60 * 60 * 1000);
    await user.save();

    const resetUrl = new URL('/reset-password', process.env.FRONTEND_URL || 'http://localhost:5174');
    resetUrl.searchParams.set('token', resetToken);
    res.json({ message, resetLink: resetUrl.toString() });
  } catch (err) {
    console.error('Password reset request failed:', err.message);
    res.status(500).json({ error: 'Could not create a password reset link' });
  }
});

// POST /api/auth/reset-password
router.post('/reset-password', async (req, res) => {
  const { token, password } = req.body || {};
  if (typeof token !== 'string' || !token || typeof password !== 'string' || password.length < 6) {
    return res.status(400).json({ error: 'A reset token and a password of at least 6 characters are required' });
  }

  try {
    const resetTokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const user = await User.findOne({
      resetTokenHash,
      resetTokenExpiry: { $gt: new Date() },
    });
    if (!user) return res.status(400).json({ error: 'That reset link is invalid or has expired' });

    user.password = password;
    user.resetTokenHash = undefined;
    user.resetTokenExpiry = undefined;
    await user.save();
    res.json({ message: 'Password updated successfully' });
  } catch (err) {
    console.error('Password reset failed:', err.message);
    res.status(500).json({ error: 'Could not reset your password' });
  }
});

// POST /api/auth/google
router.post('/google', async (req, res) => {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  if (!clientId || clientId === 'your-google-oauth-web-client-id') {
    return res.status(503).json({ error: 'Google sign-in is not configured on the server' });
  }

  const { credential } = req.body || {};
  if (typeof credential !== 'string' || !credential) {
    return res.status(400).json({ error: 'A Google identity credential is required' });
  }

  let claims;
  try {
    const response = await axios.get('https://oauth2.googleapis.com/tokeninfo', {
      params: { id_token: credential },
      timeout: 5000,
    });
    claims = response.data;
  } catch (err) {
    if (err.response) {
      return res.status(401).json({ error: 'Google identity credential is invalid or expired' });
    }
    console.error('Google credential verification failed:', err.message);
    return res.status(502).json({ error: 'Could not verify your Google account right now' });
  }

  if (!claims || typeof claims !== 'object') {
    return res.status(401).json({ error: 'Google account verification failed' });
  }

  const validIssuer = ['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss);
  const emailVerified = claims.email_verified === true || claims.email_verified === 'true';
  const expiry = Number(claims.exp);
  if (
    claims.aud !== clientId ||
    !validIssuer ||
    typeof claims.sub !== 'string' ||
    !claims.sub ||
    typeof claims.email !== 'string' ||
    !claims.email ||
    !emailVerified ||
    !Number.isFinite(expiry) ||
    expiry <= Math.floor(Date.now() / 1000)
  ) {
    return res.status(401).json({ error: 'Google account verification failed' });
  }

  try {
    const email = claims.email.trim().toLowerCase();
    let user = await User.findOne({ email });
    let created = false;

    if (user) {
      if (user.googleId && user.googleId !== claims.sub) {
        return res.status(409).json({ error: 'This email is already linked to another Google account' });
      }
      if (!user.googleId) {
        user.googleId = claims.sub;
        await user.save();
      }
    } else {
      user = await User.create({
        name: (typeof claims.name === 'string' && claims.name.trim()) || email.split('@')[0],
        email,
        password: crypto.randomBytes(32).toString('hex'),
        googleId: claims.sub,
        role: 'user',
      });
      created = true;
    }

    req.user = { email: user.email, role: user.role };
    await recordAudit(req, 'user.google_login', user._id, { created });

    const token = signToken(user);
    res.json({
      token,
      user: { id: user._id, name: user.name, email: user.email, role: user.role },
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(409).json({ error: 'This Google account is already linked to another user' });
    }
    res.status(500).json({ error: 'Could not sign in with Google' });
  }
});

module.exports = router;
