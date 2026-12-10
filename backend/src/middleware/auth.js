const jwt = require('jsonwebtoken');
const config = require('../config');
const db = require('../db');
const { AppError } = require('./errorHandler');
const { logAudit } = require('../utils/audit');

async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      await logAudit({
        req,
        action: 'AUTH_UNAUTHORIZED',
        resource: req.baseUrl || req.path,
        statusCode: 401,
        details: 'Отсутствует токен авторизации',
      });
      return next(new AppError(401, 'UNAUTHORIZED', 'Требуется аутентификация (Bearer JWT)'));
    }

    let payload;
    try {
      payload = jwt.verify(token, config.jwtSecret);
    } catch (err) {
      const isExpired = err.name === 'TokenExpiredError';
      await logAudit({
        req,
        action: 'AUTH_TOKEN_INVALID',
        resource: req.baseUrl || req.path,
        statusCode: 401,
        details: isExpired ? 'Истёк срок действия токена' : 'Недействительная подпись токена',
      });
      return next(
        new AppError(
          401,
          isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
          isExpired
            ? 'Срок действия токена истёк. Обновите сессию или войдите заново.'
            : 'Недействительный токен авторизации.'
        )
      );
    }

    const userRes = await db.query(
      'SELECT id, username, email, full_name, role, is_active, created_at FROM users WHERE id = $1',
      [payload.sub]
    );

    if (userRes.rows.length === 0) {
      return next(new AppError(401, 'USER_NOT_FOUND', 'Учётная запись пользователя не найдена'));
    }

    const user = userRes.rows[0];
    if (!user.is_active) {
      await logAudit({
        req,
        userId: user.id,
        username: user.username,
        action: 'AUTH_BLOCKED_ACCOUNT',
        resource: req.baseUrl || req.path,
        statusCode: 403,
        details: 'Попытка доступа заблокированной учётной записи',
      });
      return next(new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись заблокирована администратором'));
    }

    req.user = user;
    return next();
  } catch (err) {
    return next(err);
  }
}

function requireRole(...allowedRoles) {
  return async (req, res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Требуется аутентификация'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'ACCESS_DENIED',
        resource: req.originalUrl,
        statusCode: 403,
        details: {
          requiredRoles: allowedRoles,
          actualRole: req.user.role,
          method: req.method,
        },
      });
      return next(
        new AppError(
          403,
          'FORBIDDEN',
          'Недостаточно прав доступа для выполнения данной операции'
        )
      );
    }
    return next();
  };
}

module.exports = {
  authenticate,
  requireRole,
};
