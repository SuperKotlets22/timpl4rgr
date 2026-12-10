const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const cookieParser = require('cookie-parser');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');

const config = require('./config');
const db = require('./db');
const swaggerSpec = require('./swagger');
const authRoutes = require('./routes/auth');
const incidentsRoutes = require('./routes/incidents');
const { adminRouter, getAuditLogsHandler } = require('./routes/admin');
const { authenticate, requireRole } = require('./middleware/auth');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const { logError } = require('./utils/audit');

const app = express();

// Trust Nginx reverse proxy for accurate client IP in audit logs & rate limiter
app.set('trust proxy', 1);

// Security HTTP headers (allow Swagger UI inline styles/scripts cleanly)
app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
  })
);

// CORS configuration supporting Nginx proxy & external NAT ports
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.corsOrigins.includes(origin) || config.corsOrigins.includes('*')) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(cookieParser());

if (config.nodeEnv !== 'test') {
  app.use(morgan('combined'));
}

// Health check endpoint (verifies DB availability)
app.get('/api/health', async (req, res) => {
  try {
    await db.query('SELECT 1');
    return res.status(200).json({
      status: 'ok',
      service: 'secops-backend',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logError('DATABASE_UNAVAILABLE', err, req);
    return res.status(503).json({
      error: {
        code: 'DB_UNAVAILABLE',
        message: 'База данных временно недоступна',
        status: 503,
      },
    });
  }
});

// Swagger / OpenAPI Documentation (available at both /docs and /api/docs)
app.get('/api/openapi.json', (_req, res) => {
  res.json(swaggerSpec);
});
app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { customSiteTitle: 'SecOps API Docs' }));
app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(swaggerSpec, { customSiteTitle: 'SecOps API Docs' }));

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api/incidents', incidentsRoutes);
app.use('/api/admin', adminRouter);
app.get('/api/audit-log', authenticate, requireRole('admin'), getAuditLogsHandler);

// Unified 404 & Error Handlers
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
