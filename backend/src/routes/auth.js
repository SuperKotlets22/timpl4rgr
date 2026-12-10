const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { body, validationResult } = require('express-validator');

const config = require('../config');
const db = require('../db');
const { authenticate } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/audit');
const { isStrongPassword, sanitizeText, containsXssPayload } = require('../utils/sanitize');

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: config.authRateLimitWindowMs,
  max: config.nodeEnv === 'test' ? 1000 : config.authRateLimitMax,
  standardHeaders: true,
  legacyHeaders: false,
  handler: async (req, res) => {
    await logAudit({
      req,
      username: (req.body && req.body.login) || 'anonymous',
      action: 'AUTH_RATE_LIMITED',
      resource: 'auth',
      statusCode: 429,
      details: 'Превышен лимит попыток аутентификации',
    });
    res.status(429).json({
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Слишком много попыток входа. Повторите позже.',
        status: 429,
      },
    });
  },
});

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateAccessToken(user) {
  return jwt.sign(
    {
      sub: user.id,
      username: user.username,
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: config.jwtAccessExpiresIn }
  );
}

async function issueRefreshToken(user) {
  const jti = crypto.randomBytes(16).toString('hex');
  const refreshToken = jwt.sign(
    {
      sub: user.id,
      type: 'refresh',
      jti,
    },
    config.jwtRefreshSecret,
    { expiresIn: config.jwtRefreshExpiresIn }
  );

  const decoded = jwt.decode(refreshToken);
  const expiresAt = new Date(decoded.exp * 1000);
  const tokenHash = hashToken(refreshToken);

  await db.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, revoked)
     VALUES ($1, $2, $3, FALSE)`,
    [user.id, tokenHash, expiresAt.toISOString()]
  );

  return refreshToken;
}

function setRefreshCookie(res, refreshToken) {
  res.cookie('refreshToken', refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/api/auth',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  });
}

function formatUser(u) {
  return {
    id: u.id,
    username: u.username,
    email: u.email,
    fullName: u.full_name,
    role: u.role,
    isActive: u.is_active,
    createdAt: u.created_at,
  };
}

// POST /api/auth/register
router.post(
  '/register',
  authLimiter,
  [
    body('username')
      .trim()
      .isLength({ min: 3, max: 50 })
      .withMessage('Логин должен содержать от 3 до 50 символов')
      .matches(/^[a-zA-Z0-9._-]+$/)
      .withMessage('Логин может содержать только латинские буквы, цифры и символы . _ -'),
    body('email').trim().isEmail().withMessage('Укажите корректный email').normalizeEmail(),
    body('fullName')
      .trim()
      .isLength({ min: 2, max: 120 })
      .withMessage('Укажите ФИО (от 2 до 120 символов)'),
    body('password').custom((val) => {
      if (!isStrongPassword(val)) {
        throw new Error(
          'Пароль должен содержать минимум 8 символов, заглавную и строчную буквы, цифру и спецсимвол'
        );
      }
      return true;
    }),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return next(
          new AppError(
            400,
            'VALIDATION_ERROR',
            errors.array()[0].msg,
            errors.array().map((e) => ({ field: e.path, message: e.msg }))
          )
        );
      }

      if (containsXssPayload(req.body.fullName) || containsXssPayload(req.body.username)) {
        await logAudit({
          req,
          username: req.body.username,
          action: 'SECURITY_XSS_ATTEMPT',
          resource: 'auth/register',
          statusCode: 400,
          details: 'Попытка XSS при регистрации',
        });
        return next(new AppError(400, 'VALIDATION_ERROR', 'Обнаружено недопустимое HTML/JS содержимое'));
      }

      const username = sanitizeText(req.body.username, 50);
      const email = String(req.body.email).toLowerCase().trim();
      const fullName = sanitizeText(req.body.fullName, 120);
      const password = req.body.password;

      const existing = await db.query(
        'SELECT id FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2)',
        [username, email]
      );
      if (existing.rows.length > 0) {
        return next(
          new AppError(409, 'USER_EXISTS', 'Пользователь с таким логином или email уже зарегистрирован')
        );
      }

      const passwordHash = await bcrypt.hash(password, 10);

      // Always assign 'user' role on self-registration (prevents privilege escalation)
      const inserted = await db.query(
        `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, 'user', TRUE)
         RETURNING id, username, email, full_name, role, is_active, created_at`,
        [username, email, fullName, passwordHash]
      );

      const user = inserted.rows[0];
      const accessToken = generateAccessToken(user);
      const refreshToken = await issueRefreshToken(user);
      setRefreshCookie(res, refreshToken);

      await logAudit({
        req,
        userId: user.id,
        username: user.username,
        action: 'AUTH_REGISTER',
        resource: 'users',
        resourceId: user.id,
        statusCode: 201,
        details: { role: user.role },
      });

      return res.status(201).json({
        message: 'Регистрация успешно завершена',
        accessToken,
        refreshToken,
        user: formatUser(user),
      });
    } catch (err) {
      return next(err);
    }
  }
);

// POST /api/auth/login
router.post(
  '/login',
  authLimiter,
  [
    body('login').trim().notEmpty().withMessage('Введите логин или email'),
    body('password').notEmpty().withMessage('Введите пароль'),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return next(new AppError(400, 'VALIDATION_ERROR', errors.array()[0].msg));
      }

      const loginValue = String(req.body.login).trim();
      const password = String(req.body.password);

      const userRes = await db.query(
        `SELECT id, username, email, full_name, password_hash, role, is_active, created_at
         FROM users
         WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)`,
        [loginValue]
      );

      if (userRes.rows.length === 0) {
        await logAudit({
          req,
          username: loginValue.slice(0, 80),
          action: 'AUTH_LOGIN_FAILED',
          resource: 'auth',
          statusCode: 401,
          details: 'Неверные учётные данные',
        });
        return next(new AppError(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль'));
      }

      const user = userRes.rows[0];
      const isMatch = await bcrypt.compare(password, user.password_hash);
      if (!isMatch) {
        await logAudit({
          req,
          userId: user.id,
          username: user.username,
          action: 'AUTH_LOGIN_FAILED',
          resource: 'auth',
          statusCode: 401,
          details: 'Неверный пароль',
        });
        return next(new AppError(401, 'INVALID_CREDENTIALS', 'Неверный логин или пароль'));
      }

      if (!user.is_active) {
        await logAudit({
          req,
          userId: user.id,
          username: user.username,
          action: 'AUTH_LOGIN_BLOCKED',
          resource: 'auth',
          statusCode: 403,
          details: 'Учётная запись заблокирована',
        });
        return next(
          new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись заблокирована администратором')
        );
      }

      const accessToken = generateAccessToken(user);
      const refreshToken = await issueRefreshToken(user);
      setRefreshCookie(res, refreshToken);

      await logAudit({
        req,
        userId: user.id,
        username: user.username,
        action: 'AUTH_LOGIN_SUCCESS',
        resource: 'auth',
        resourceId: user.id,
        statusCode: 200,
        details: { role: user.role },
      });

      return res.status(200).json({
        message: 'Вход выполнен успешно',
        accessToken,
        refreshToken,
        user: formatUser(user),
      });
    } catch (err) {
      return next(err);
    }
  }
);

// POST /api/auth/refresh
router.post('/refresh', async (req, res, next) => {
  try {
    const incomingToken =
      (req.cookies && req.cookies.refreshToken) ||
      (req.body && req.body.refreshToken) ||
      null;

    if (!incomingToken) {
      return next(new AppError(401, 'REFRESH_TOKEN_MISSING', 'Отсутствует refresh-токен'));
    }

    let payload;
    try {
      payload = jwt.verify(incomingToken, config.jwtRefreshSecret);
    } catch (_err) {
      return next(new AppError(401, 'INVALID_REFRESH_TOKEN', 'Недействительный или истёкший refresh-токен'));
    }

    const tokenHash = hashToken(incomingToken);
    const tokenRes = await db.query(
      'SELECT id, user_id, revoked, expires_at FROM refresh_tokens WHERE token_hash = $1',
      [tokenHash]
    );

    if (tokenRes.rows.length === 0 || tokenRes.rows[0].revoked) {
      await logAudit({
        req,
        userId: payload.sub,
        action: 'AUTH_REFRESH_FAILED',
        resource: 'auth',
        statusCode: 401,
        details: 'Попытка использования отозванного refresh-токена',
      });
      return next(new AppError(401, 'REFRESH_TOKEN_REVOKED', 'Сессия завершена. Войдите заново.'));
    }

    const userRes = await db.query(
      'SELECT id, username, email, full_name, role, is_active, created_at FROM users WHERE id = $1',
      [payload.sub]
    );
    if (userRes.rows.length === 0 || !userRes.rows[0].is_active) {
      return next(new AppError(403, 'ACCOUNT_DISABLED', 'Учётная запись недоступна'));
    }

    // Rotate refresh token
    await db.query('UPDATE refresh_tokens SET revoked = TRUE WHERE id = $1', [tokenRes.rows[0].id]);

    const user = userRes.rows[0];
    const accessToken = generateAccessToken(user);
    const newRefreshToken = await issueRefreshToken(user);
    setRefreshCookie(res, newRefreshToken);

    await logAudit({
      req,
      userId: user.id,
      username: user.username,
      action: 'AUTH_REFRESH',
      resource: 'auth',
      statusCode: 200,
    });

    return res.status(200).json({
      accessToken,
      refreshToken: newRefreshToken,
      user: formatUser(user),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/auth/logout
router.post('/logout', async (req, res, next) => {
  try {
    const incomingToken =
      (req.cookies && req.cookies.refreshToken) ||
      (req.body && req.body.refreshToken) ||
      null;

    if (incomingToken) {
      const tokenHash = hashToken(incomingToken);
      await db.query('UPDATE refresh_tokens SET revoked = TRUE WHERE token_hash = $1', [tokenHash]);
    }

    res.clearCookie('refreshToken', { path: '/api/auth' });

    await logAudit({
      req,
      userId: req.user ? req.user.id : null,
      username: req.user ? req.user.username : 'anonymous',
      action: 'AUTH_LOGOUT',
      resource: 'auth',
      statusCode: 200,
    });

    return res.status(200).json({ message: 'Выход выполнен успешно' });
  } catch (err) {
    return next(err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  return res.status(200).json({ user: formatUser(req.user) });
});

// PUT /api/auth/me (update profile / password)
router.put(
  '/me',
  authenticate,
  [
    body('fullName').optional().trim().isLength({ min: 2, max: 120 }),
    body('newPassword')
      .optional()
      .custom((val) => {
        if (!isStrongPassword(val)) {
          throw new Error(
            'Новый пароль должен содержать минимум 8 символов, заглавную и строчную буквы, цифру и спецсимвол'
          );
        }
        return true;
      }),
  ],
  async (req, res, next) => {
    try {
      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return next(new AppError(400, 'VALIDATION_ERROR', errors.array()[0].msg));
      }

      if (req.body.fullName && containsXssPayload(req.body.fullName)) {
        await logAudit({
          req,
          userId: req.user.id,
          username: req.user.username,
          action: 'SECURITY_XSS_ATTEMPT',
          resource: 'auth/me',
          statusCode: 400,
        });
        return next(new AppError(400, 'VALIDATION_ERROR', 'Недопустимые символы в ФИО'));
      }

      if (req.body.newPassword) {
        if (!req.body.currentPassword) {
          return next(new AppError(400, 'VALIDATION_ERROR', 'Укажите текущий пароль'));
        }
        const cur = await db.query('SELECT password_hash FROM users WHERE id = $1', [req.user.id]);
        const valid = await bcrypt.compare(req.body.currentPassword, cur.rows[0].password_hash);
        if (!valid) {
          return next(new AppError(400, 'INVALID_PASSWORD', 'Текущий пароль указан неверно'));
        }
        const newHash = await bcrypt.hash(req.body.newPassword, 10);
        await db.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [
          newHash,
          req.user.id,
        ]);
        await logAudit({
          req,
          userId: req.user.id,
          username: req.user.username,
          action: 'AUTH_PASSWORD_CHANGED',
          resource: 'users',
          resourceId: req.user.id,
          statusCode: 200,
        });
      }

      if (req.body.fullName) {
        const cleanName = sanitizeText(req.body.fullName, 120);
        await db.query('UPDATE users SET full_name = $1, updated_at = NOW() WHERE id = $2', [
          cleanName,
          req.user.id,
        ]);
      }

      const updated = await db.query(
        'SELECT id, username, email, full_name, role, is_active, created_at FROM users WHERE id = $1',
        [req.user.id]
      );

      return res.status(200).json({
        message: 'Профиль обновлён',
        user: formatUser(updated.rows[0]),
      });
    } catch (err) {
      return next(err);
    }
  }
);

module.exports = router;
