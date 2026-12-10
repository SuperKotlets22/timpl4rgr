const fs = require('fs');
const path = require('path');
const config = require('../config');
const db = require('../db');

function ensureLogDir() {
  if (!fs.existsSync(config.logDir)) {
    fs.mkdirSync(config.logDir, { recursive: true });
  }
}

function getClientIp(req) {
  if (!req) return '';
  const forwarded = req.headers && req.headers['x-forwarded-for'];
  if (forwarded) {
    return String(forwarded).split(',')[0].trim().slice(0, 64);
  }
  return String(req.ip || (req.socket && req.socket.remoteAddress) || '').slice(0, 64);
}

function writeLogLine(filename, payload) {
  try {
    ensureLogDir();
    const logPath = path.join(config.logDir, filename);
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      ...payload,
    });
    fs.appendFileSync(logPath, `${line}\n`, { encoding: 'utf8' });
  } catch (err) {
    // Fallback to stderr without crashing the request
    console.error('[Logger] Failed to write log file:', err.message);
  }
}

async function logAudit({
  req = null,
  userId = null,
  username = 'anonymous',
  action,
  resource = 'system',
  resourceId = null,
  statusCode = 200,
  details = null,
}) {
  const ipAddress = getClientIp(req);
  const userAgent = req && req.headers ? String(req.headers['user-agent'] || '').slice(0, 255) : '';
  const detailsText =
    details === null || details === undefined
      ? null
      : typeof details === 'string'
        ? details
        : JSON.stringify(details);

  // 1. Write to file (security_audit.log)
  writeLogLine('security_audit.log', {
    userId,
    username,
    action,
    resource,
    resourceId: resourceId !== null && resourceId !== undefined ? String(resourceId) : null,
    statusCode,
    ipAddress,
    userAgent,
    details: detailsText,
  });

  // 2. Persist in PostgreSQL audit_logs table
  try {
    await db.query(
      `INSERT INTO audit_logs
        (user_id, username, action, resource, resource_id, status_code, ip_address, user_agent, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [
        userId || null,
        String(username || 'anonymous').slice(0, 80),
        String(action).slice(0, 80),
        String(resource).slice(0, 80),
        resourceId !== null && resourceId !== undefined ? String(resourceId).slice(0, 64) : null,
        statusCode,
        ipAddress,
        userAgent,
        detailsText,
      ]
    );
  } catch (err) {
    writeLogLine('error.log', {
      event: 'AUDIT_DB_WRITE_FAILED',
      message: err.message,
      originalAction: action,
    });
  }
}

function logError(event, error, req = null) {
  writeLogLine('error.log', {
    event,
    message: error ? error.message : 'Unknown error',
    stack: error && config.nodeEnv !== 'production' ? error.stack : undefined,
    method: req ? req.method : undefined,
    path: req ? req.originalUrl : undefined,
    ipAddress: getClientIp(req),
  });
}

module.exports = {
  logAudit,
  logError,
  getClientIp,
};
