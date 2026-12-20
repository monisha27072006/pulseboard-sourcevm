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

// Render (and most hosts) sit behind a reverse proxy. Needed for correct client IPs
// and for express-rate-limit to work without validation warnings.
app.set('trust proxy', 1);

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

// Cleans values pasted into dashboards: trims spaces/newlines (including Windows \r),
// removes wrapping quotes, and removes an accidental "KEY=" prefix.
function cleanEnvValue(value, keyName) {
  const stripQuotes = (text) => text.replace(/^["'\s]+|["'\s]+$/g, '');
  let cleaned = stripQuotes(String(value || ''));
  if (keyName) {
    const prefix = new RegExp(`^${keyName}\\s*=\\s*`, 'i');
    cleaned = stripQuotes(cleaned.replace(prefix, ''));
  }
  return cleaned;
}

function getMongoUri() {
  return cleanEnvValue(process.env.MONGO_URI, 'MONGO_URI');
}

function normalizeOrigin(origin) {
  // Origins must have no trailing slash and no path, e.g. https://app.onrender.com
  return cleanEnvValue(origin).replace(/\/+$/, '');
}

// ---------------------------------------------------------------------------
// CORS
// ---------------------------------------------------------------------------

const configuredOrigins = [
  ...(process.env.FRONTEND_ORIGINS || '').split(','),
  process.env.FRONTEND_URL || '',
]
  .map(normalizeOrigin)
  .filter(Boolean);

const allowedOrigins = [
  ...new Set(
    configuredOrigins.length
      ? configuredOrigins
      : ['http://localhost:5174', 'http://127.0.0.1:5174']
  ),
];

app.use(
  cors({
    origin(origin, callback) {
      // Allow non-browser requests (no Origin header) and any configured origin.
      callback(null, !origin || allowedOrigins.includes(origin));
    },
    optionsSuccessStatus: 204,
  })
);

app.use(express.json({ limit: '12mb' }));
app.use(morgan('dev'));

// ThrottleWatch: basic rate limiting on the API surface itself
const limiter = rateLimit({
  windowMs: 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', limiter);
app.get('/', (req, res) => {
  res.json({ name: 'PulseBoard API', status: 'running', health: '/api/health' });
});
app.head('/', (req, res) => res.sendStatus(200));
// ---------------------------------------------------------------------------
// Routes
// ---------------------------------------------------------------------------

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

// Unknown API routes -> JSON 404 (instead of an HTML error page)
app.use('/api', (req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Centralized error handler -> also writes to ErrorVault via ExceptionEye
const ErrorLog = require('./models/ErrorLog');
// eslint-disable-next-line no-unused-vars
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

// ---------------------------------------------------------------------------
// Startup / shutdown
// ---------------------------------------------------------------------------

const port = Number(process.env.PORT || 5000);
let server;
let shuttingDown = false;

console.log('ORIGINS ->', JSON.stringify({
  FRONTEND_URL: process.env.FRONTEND_URL,
  FRONTEND_ORIGINS: process.env.FRONTEND_ORIGINS,
  allowedOrigins,
}));
function validateConfiguration() {
  const mongoUri = getMongoUri();

  if (!mongoUri) {
    throw new Error(
      'MONGO_URI is required. Set it in backend/.env locally, or as an environment variable on Render.'
    );
  }
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) {
    throw new Error(
      'MONGO_URI must start with mongodb:// or mongodb+srv:// . ' +
        'On Render set Key = MONGO_URI and Value = the connection string only (no quotes, no "MONGO_URI=").'
    );
  }
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.trim().length < 32) {
    throw new Error(
      'JWT_SECRET must be set to a random value of at least 32 characters in backend/.env or Render environment.'
    );
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `PORT must be a whole number between 1 and 65535; received "${process.env.PORT}".`
    );
  }
  if (process.env.NODE_ENV === 'production') {
    const hasProductionOrigin = allowedOrigins.some((origin) => {
      try {
        const { hostname } = new URL(origin);
        return hostname !== 'localhost' && hostname !== '127.0.0.1';
      } catch {
        return false;
      }
    });
    if (!hasProductionOrigin) {
      throw new Error(
        'Set FRONTEND_URL or FRONTEND_ORIGINS to include the deployed frontend origin in production.'
      );
    }
  }
}

function shutdown(exitCode) {
  if (shuttingDown) return;
  shuttingDown = true;
  let finalExitCode = exitCode;

  // Safety net: never hang forever during shutdown.
  setTimeout(() => process.exit(finalExitCode), 10000).unref();

  const disconnect = () => {
    mongoose
      .disconnect()
      .catch((error) => console.error('MongoDB shutdown error:', error.message))
      .finally(() => {
        process.exitCode = finalExitCode;
      });
  };

  if (server && server.listening) {
    server.close((error) => {
      if (error) {
        console.error('HTTP server shutdown error:', error.message);
        finalExitCode = 1;
      }
      disconnect();
    });
  } else {
    disconnect();
  }
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});

async function startServer() {
  validateConfiguration();

  const mongoUri = getMongoUri();
  await mongoose.connect(mongoUri, { serverSelectionTimeoutMS: 10000 });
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
  const isConfigError =
    error.message.startsWith('MONGO_URI') ||
    error.message.startsWith('JWT_SECRET') ||
    error.message.startsWith('PORT') ||
    error.message.startsWith('Set FRONTEND');

  console.error(
    isConfigError
      ? `Configuration error: ${error.message}`
      : `MongoDB connection error: ${error.message}`
  );
  shutdown(1);
});