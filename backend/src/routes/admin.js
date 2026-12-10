const express = require('express');
const { body, validationResult } = require('express-validator');

const db = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/audit');

const router = express.Router();

const ALLOWED_ROLES = ['user', 'analyst', 'admin'];

function parsePositiveInt(val) {
  if (!/^\d+$/.test(String(val))) return null;
  const n = parseInt(val, 10);
  return n > 0 ? n : null;
}

// All admin routes require authentication + admin role
router.use(authenticate, requireRole('admin'));

// GET /api/admin/users — list users with search/role filter & pagination
router.get('/users', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    if (req.query.role && ALLOWED_ROLES.includes(req.query.role)) {
      params.push(req.query.role);
      conditions.push(`role = $${params.length}`);
    }

    if (req.query.search && String(req.query.search).trim() !== '') {
      params.push(`%${String(req.query.search).trim()}%`);
      const p = `$${params.length}`;
      conditions.push(`(username ILIKE ${p} OR email ILIKE ${p} OR full_name ILIKE ${p})`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM users ${whereSql}`, params);
    const total = countRes.rows[0].total;

    const dataParams = [...params, limit, offset];
    const rowsRes = await db.query(
      `SELECT id, username, email, full_name, role, is_active, created_at, updated_at
       FROM users
       ${whereSql}
       ORDER BY id ASC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    return res.status(200).json({
      data: rowsRes.rows.map((u) => ({
        id: u.id,
        username: u.username,
        email: u.email,
        fullName: u.full_name,
        role: u.role,
        isActive: u.is_active,
        createdAt: u.created_at,
        updatedAt: u.updated_at,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
});

// PUT /api/admin/users/:id/role — change user role
router.put(
  '/users/:id/role',
  [body('role').isIn(ALLOWED_ROLES).withMessage('Роль должна быть user, analyst или admin')],
  async (req, res, next) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return next(new AppError(400, 'INVALID_ID', 'Некорректный ID пользователя'));

      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return next(new AppError(400, 'VALIDATION_ERROR', errors.array()[0].msg));
      }

      if (id === req.user.id) {
        return next(new AppError(400, 'SELF_ROLE_CHANGE', 'Нельзя изменить собственную роль администратора'));
      }

      const existing = await db.query('SELECT id, username, role FROM users WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return next(new AppError(404, 'USER_NOT_FOUND', 'Пользователь не найден'));
      }

      const newRole = req.body.role;
      const updated = await db.query(
        `UPDATE users SET role = $1, updated_at = NOW() WHERE id = $2
         RETURNING id, username, email, full_name, role, is_active, created_at`,
        [newRole, id]
      );

      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'USER_ROLE_CHANGE',
        resource: 'users',
        resourceId: id,
        statusCode: 200,
        details: {
          targetUser: existing.rows[0].username,
          oldRole: existing.rows[0].role,
          newRole,
        },
      });

      const u = updated.rows[0];
      return res.status(200).json({
        message: 'Роль пользователя обновлена',
        user: {
          id: u.id,
          username: u.username,
          email: u.email,
          fullName: u.full_name,
          role: u.role,
          isActive: u.is_active,
          createdAt: u.created_at,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

// PUT /api/admin/users/:id/status — block / unblock user
router.put(
  '/users/:id/status',
  [body('isActive').isBoolean().withMessage('Поле isActive должно быть булевым')],
  async (req, res, next) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) return next(new AppError(400, 'INVALID_ID', 'Некорректный ID пользователя'));

      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return next(new AppError(400, 'VALIDATION_ERROR', errors.array()[0].msg));
      }

      if (id === req.user.id) {
        return next(new AppError(400, 'SELF_BLOCK', 'Нельзя заблокировать собственную учётную запись'));
      }

      const existing = await db.query('SELECT id, username, is_active FROM users WHERE id = $1', [id]);
      if (existing.rows.length === 0) {
        return next(new AppError(404, 'USER_NOT_FOUND', 'Пользователь не найден'));
      }

      const isActive = Boolean(req.body.isActive);
      const updated = await db.query(
        `UPDATE users SET is_active = $1, updated_at = NOW() WHERE id = $2
         RETURNING id, username, email, full_name, role, is_active, created_at`,
        [isActive, id]
      );

      if (!isActive) {
        await db.query('UPDATE refresh_tokens SET revoked = TRUE WHERE user_id = $1', [id]);
      }

      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'USER_STATUS_CHANGE',
        resource: 'users',
        resourceId: id,
        statusCode: 200,
        details: { targetUser: existing.rows[0].username, isActive },
      });

      const u = updated.rows[0];
      return res.status(200).json({
        message: isActive ? 'Пользователь разблокирован' : 'Пользователь заблокирован',
        user: {
          id: u.id,
          username: u.username,
          email: u.email,
          fullName: u.full_name,
          role: u.role,
          isActive: u.is_active,
          createdAt: u.created_at,
        },
      });
    } catch (err) {
      return next(err);
    }
  }
);

// DELETE /api/admin/users/:id — delete user
router.delete('/users/:id', async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) return next(new AppError(400, 'INVALID_ID', 'Некорректный ID пользователя'));

    if (id === req.user.id) {
      return next(new AppError(400, 'SELF_DELETE', 'Нельзя удалить собственную учётную запись'));
    }

    const existing = await db.query('SELECT id, username FROM users WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return next(new AppError(404, 'USER_NOT_FOUND', 'Пользователь не найден'));
    }

    await db.query('DELETE FROM users WHERE id = $1', [id]);

    await logAudit({
      req,
      userId: req.user.id,
      username: req.user.username,
      action: 'USER_DELETE',
      resource: 'users',
      resourceId: id,
      statusCode: 200,
      details: { targetUser: existing.rows[0].username },
    });

    return res.status(200).json({ message: 'Пользователь удалён', id });
  } catch (err) {
    return next(err);
  }
});

// Shared handler for GET /api/admin/audit-logs and GET /api/audit-log
async function getAuditLogsHandler(req, res, next) {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10) || 20));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    if (req.query.action && String(req.query.action).trim() !== '') {
      params.push(String(req.query.action).trim());
      conditions.push(`action = $${params.length}`);
    }

    if (req.query.username && String(req.query.username).trim() !== '') {
      params.push(`%${String(req.query.username).trim()}%`);
      conditions.push(`username ILIKE $${params.length}`);
    }

    if (req.query.statusCode && /^\d+$/.test(String(req.query.statusCode))) {
      params.push(parseInt(req.query.statusCode, 10));
      conditions.push(`status_code = $${params.length}`);
    }

    if (req.query.search && String(req.query.search).trim() !== '') {
      params.push(`%${String(req.query.search).trim()}%`);
      const p = `$${params.length}`;
      conditions.push(`(username ILIKE ${p} OR action ILIKE ${p} OR resource ILIKE ${p} OR details ILIKE ${p})`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM audit_logs ${whereSql}`, params);
    const total = countRes.rows[0].total;

    const dataParams = [...params, limit, offset];
    const rowsRes = await db.query(
      `SELECT id, user_id, username, action, resource, resource_id, status_code, ip_address, user_agent, details, created_at
       FROM audit_logs
       ${whereSql}
       ORDER BY created_at DESC, id DESC
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    return res.status(200).json({
      data: rowsRes.rows.map((r) => ({
        id: r.id,
        userId: r.user_id,
        username: r.username,
        action: r.action,
        resource: r.resource,
        resourceId: r.resource_id,
        statusCode: r.status_code,
        ipAddress: r.ip_address,
        userAgent: r.user_agent,
        details: r.details,
        createdAt: r.created_at,
      })),
      pagination: {
        page,
        limit,
        total,
        pages: Math.max(1, Math.ceil(total / limit)),
      },
    });
  } catch (err) {
    return next(err);
  }
}

router.get('/audit-logs', getAuditLogsHandler);

module.exports = {
  adminRouter: router,
  getAuditLogsHandler,
};
