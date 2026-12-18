require('dns').setDefaultResultOrder('ipv4first');
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const callRoutes = require('./routes/calls');
const errorRoutes = require('./routes/errors');
const agentRoutes = require('./routes/agents');
const alertRoutes = require('./routes/alerts');
const analyticsRoutes = require('./routes/analytics');
const reportRoutes = require('./routes/reports');
const advancedRoutes = require('./routes/advanced');
const securityRoutes = require('./routes/security');
const evaluationRoutes = require('./routes/evaluations');
const chatRoutes = require('./routes/chat');
const knowledgeGraphRoutes = require('./routes/knowledgeGraph');
const sessionRoutes = require('./routes/sessions');

const app = express();

const configuredOrigins = [
  ...(process.env.FRONTEND_ORIGINS || '').split(','),
  process.env.FRONTEND_URL || '',
].map((origin) => origin.trim()).filter(Boolean);
const allowedOrigins = [...new Set(configuredOrigins.length
  ? configuredOrigins
  : ['http://localhost:5174', 'http://127.0.0.1:5174'])];

app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || allowedOrigins.includes(origin));
  },
  optionsSuccessStatus: 204,
}));
app.use(express.json({ limit: '12mb' }));
app.use(morgan('dev'));

// ThrottleWatch: basic rate limiting on the API surface itself
const limiter = rateLimit({ windowMs: 60 * 1000, max: 300 });
app.use('/api', limiter);

app.get('/api/health', (req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;
  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? 'ok' : 'degraded',
    database: databaseConnected ? 'connected' : 'disconnected',
    uptime: process.uptime(),
  });
});
app.use('/api/arena', require('./routes/arena'));
app.use('/api/sessions', sessionRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/calls', callRoutes);
app.use('/api/errors', errorRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/alerts', alertRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/reports', reportRoutes);
app.use('/api/advanced', advancedRoutes);
app.use('/api/security', securityRoutes);
app.use('/api/evaluations', evaluationRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/knowledge-graph', knowledgeGraphRoutes);

// Centralized error handler -> also writes to ErrorVault via ExceptionEye
const ErrorLog = require('./models/ErrorLog');
app.use((err, req, res, next) => {
  console.error(err.stack);
  ErrorLog.create({
    errorType: 'exception',
    message: err.message,
    stack: err.stack,
    statusCode: 500,
  }).catch(() => {});
  res.status(500).json({ error: 'Internal server error' });
});

const port = Number(process.env.PORT || 5000);
let server;
let shuttingDown = false;

function validateConfiguration() {
  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required. Set it in backend/.env before starting PulseBoard.');
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must be set to a random value of at least 32 characters in backend/.env.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`PORT must be a whole number between 1 and 65535; received "${process.env.PORT}".`);
  }
  if (process.env.NODE_ENV === 'production') {
    const hasProductionOrigin = allowedOrigins.some((origin) => {
      try {
        const hostname = new URL(origin).hostname;
        return hostname !== 'localhost' && hostname !== '127.0.0.1';
      } catch {
        return false;
      }
    });
    if (!hasProductionOrigin) {
      throw new Error('Set FRONTEND_URL or FRONTEND_ORIGINS to include the deployed frontend origin in production.');
    }
  }
}

function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;

  const disconnect = () => {
    mongoose.disconnect()
      .catch((error) => console.error('MongoDB shutdown error:', error.message))
      .finally(() => { process.exitCode = exitCode; });
  };

  if (server?.listening) {
    server.close((error) => {
      if (error) {
        console.error('HTTP server shutdown error:', error.message);
        exitCode = 1;
      }
      disconnect();
    });
  } else {
    disconnect();
  }
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

async function startServer() {
  validateConfiguration();
  await mongoose.connect(process.env.MONGO_URI);
  const _u = process.env.MONGO_URI;
console.log('MONGO_URI check -> type:', typeof _u, '| length:', _u ? _u.length : 0, '| starts with:', JSON.stringify(_u ? _u.slice(0, 14) : ''));
  console.log('MongoDB connected');
  evaluationRoutes.resumePendingRuns();
  chatRoutes.resumePendingMessages();

  server = app.listen(port, '0.0.0.0', () => {
    console.log(`PulseBoard API listening on port ${port}`);
  });
  server.on('error', (error) => {
    if (error.code === 'EADDRINUSE') {
      console.error(
        `Port ${port} is already in use. Another backend may already be running. ` +
        `Check it with: Get-NetTCPConnection -LocalPort ${port} -State Listen | Select-Object LocalAddress,OwningProcess`
      );
    } else {
      console.error('HTTP server startup error:', error.message);
    }
    shutdown(1);
  });
}

startServer().catch((error) => {
  console.error(error.message.startsWith('MONGO_URI') || error.message.startsWith('JWT_SECRET') || error.message.startsWith('PORT')
    ? `Configuration error: ${error.message}`
    : `MongoDB connection error: ${error.message}`);
  shutdown(1);
});
