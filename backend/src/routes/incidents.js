const express = require('express');
const { body, validationResult } = require('express-validator');

const db = require('../db');
const { authenticate, requireRole } = require('../middleware/auth');
const { AppError } = require('../middleware/errorHandler');
const { logAudit } = require('../utils/audit');
const { containsXssPayload, sanitizeText } = require('../utils/sanitize');

const router = express.Router();

const ALLOWED_LEVELS = ['Low', 'Medium', 'High', 'Critical'];
const ALLOWED_STATUSES = ['Открыт', 'В работе', 'Решен', 'Ложная тревога', 'Закрыт'];
const ALLOWED_CATEGORIES = [
  'Информационная безопасность',
  'Сетевая безопасность',
  'Контроль доступа',
  'Физическая безопасность',
];
const SORT_COLUMNS = {
  id: 'i.id',
  date: 'i.date',
  title: 'i.title',
  level: 'i.level',
  status: 'i.status',
  created_at: 'i.created_at',
};

function parsePositiveInt(val) {
  if (!/^\d+$/.test(String(val))) return null;
  const n = parseInt(val, 10);
  return n > 0 ? n : null;
}

function formatDateYMD(val) {
  if (!val) return '';
  if (val instanceof Date) {
    return val.toISOString().slice(0, 10);
  }
  return String(val).slice(0, 10);
}

function mapIncidentRow(row) {
  const dateStr = formatDateYMD(row.date);
  const today = new Date();
  const incDate = dateStr ? new Date(dateStr) : today;
  const diffDays = Math.max(0, Math.floor((today - incDate) / (1000 * 60 * 60 * 24)));
  const isOverdue =
    (row.status === 'Открыт' || row.status === 'В работе') && diffDays >= 5;

  return {
    id: row.id,
    title: row.title,
    description: row.description,
    location: row.location,
    category: row.category,
    type: row.type,
    level: row.level,
    status: row.status,
    date: dateStr,
    reporter: row.reporter || '',
    affectedAsset: row.affected_asset || '',
    sourceIp: row.source_ip || '',
    resolvedAt: row.resolved_at || null,
    createdBy: row.created_by,
    creatorName: row.creator_name || null,
    assignedTo: row.assigned_to,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    daysOpen: diffDays,
    isOverdue,
  };
}

function checkXssFields(payload) {
  const fields = ['title', 'description', 'location', 'type', 'reporter', 'affectedAsset', 'sourceIp', 'category'];
  for (const field of fields) {
    if (payload[field] && containsXssPayload(payload[field])) {
      return field;
    }
  }
  return null;
}

function resolveStatusLogic({ requestedStatus, reporter, existingResolvedAt, role }) {
  // Regular users creating/editing cannot unilaterally close/resolve incidents
  if (role === 'user') {
    return {
      status: 'Открыт',
      resolvedAt: null,
    };
  }

  let finalStatus = requestedStatus || 'Автоматически';
  let finalResolvedAt = existingResolvedAt || null;

  if (finalStatus === 'Решен' || finalStatus === 'Ложная тревога' || finalStatus === 'Закрыт') {
    if (!finalResolvedAt) {
      finalResolvedAt = new Date().toLocaleString('ru-RU');
    }
  } else if (finalStatus === 'Автоматически') {
    // Preserve Lab 1 automatic status logic based on assigned specialist (reporter)
    finalStatus = reporter && reporter.trim() !== '' ? 'В работе' : 'Открыт';
    finalResolvedAt = null;
  } else if (ALLOWED_STATUSES.includes(finalStatus)) {
    finalResolvedAt = null;
  } else {
    finalStatus = reporter && reporter.trim() !== '' ? 'В работе' : 'Открыт';
    finalResolvedAt = null;
  }

  return { status: finalStatus, resolvedAt: finalResolvedAt };
}

// All incident endpoints require valid JWT
router.use(authenticate);

// GET /api/incidents/stats — dashboard summary scoped by role
router.get('/stats', async (req, res, next) => {
  try {
    const isScopedUser = req.user.role === 'user';
    const whereClause = isScopedUser ? 'WHERE created_by = $1' : '';
    const params = isScopedUser ? [req.user.id] : [];

    const allRes = await db.query(
      `SELECT id, title, status, level, category, date, location, reporter, created_at
       FROM incidents ${whereClause}
       ORDER BY created_at DESC`,
      params
    );

    const rows = allRes.rows;
    const byStatus = { Открыт: 0, 'В работе': 0, Решен: 0, 'Ложная тревога': 0, Закрыт: 0 };
    const byLevel = { Low: 0, Medium: 0, High: 0, Critical: 0 };
    const byCategory = {};
    let overdueCount = 0;

    const today = new Date();
    for (const r of rows) {
      byStatus[r.status] = (byStatus[r.status] || 0) + 1;
      byLevel[r.level] = (byLevel[r.level] || 0) + 1;
      byCategory[r.category] = (byCategory[r.category] || 0) + 1;

      const dStr = formatDateYMD(r.date);
      const diffDays = dStr ? Math.floor((today - new Date(dStr)) / (1000 * 60 * 60 * 24)) : 0;
      if ((r.status === 'Открыт' || r.status === 'В работе') && diffDays >= 5) {
        overdueCount += 1;
      }
    }

    return res.status(200).json({
      total: rows.length,
      openCount: (byStatus['Открыт'] || 0) + (byStatus['В работе'] || 0),
      resolvedCount: (byStatus['Решен'] || 0) + (byStatus['Закрыт'] || 0),
      overdueCount,
      criticalHighCount: (byLevel.Critical || 0) + (byLevel.High || 0),
      byStatus,
      byLevel,
      byCategory,
      recent: rows.slice(0, 5).map(mapIncidentRow),
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/incidents — list with filtering, search, sorting, pagination
router.get('/', async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page || '1', 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit || '10', 10) || 10));
    const offset = (page - 1) * limit;

    const conditions = [];
    const params = [];

    // Role isolation: regular users can only list their own incidents
    if (req.user.role === 'user') {
      params.push(req.user.id);
      conditions.push(`i.created_by = $${params.length}`);
    }

    if (req.query.status && ALLOWED_STATUSES.includes(req.query.status)) {
      params.push(req.query.status);
      conditions.push(`i.status = $${params.length}`);
    }

    if (req.query.level && ALLOWED_LEVELS.includes(req.query.level)) {
      params.push(req.query.level);
      conditions.push(`i.level = $${params.length}`);
    }

    if (req.query.category && ALLOWED_CATEGORIES.includes(req.query.category)) {
      params.push(req.query.category);
      conditions.push(`i.category = $${params.length}`);
    }

    if (req.query.search && String(req.query.search).trim() !== '') {
      const searchPattern = `%${String(req.query.search).trim()}%`;
      params.push(searchPattern);
      const p = `$${params.length}`;
      conditions.push(
        `(i.title ILIKE ${p} OR i.description ILIKE ${p} OR i.location ILIKE ${p} OR i.type ILIKE ${p} OR i.affected_asset ILIKE ${p} OR i.reporter ILIKE ${p})`
      );
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const sortCol = SORT_COLUMNS[req.query.sortBy] || 'i.id';
    const sortOrder = String(req.query.sortOrder || 'desc').toLowerCase() === 'asc' ? 'ASC' : 'DESC';

    const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM incidents i ${whereSql}`, params);
    const total = countRes.rows[0].total;
    const pages = Math.max(1, Math.ceil(total / limit));

    const dataParams = [...params, limit, offset];
    const dataRes = await db.query(
      `SELECT i.*, u.full_name AS creator_name
       FROM incidents i
       LEFT JOIN users u ON u.id = i.created_by
       ${whereSql}
       ORDER BY ${sortCol} ${sortOrder}
       LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`,
      dataParams
    );

    let items = dataRes.rows.map(mapIncidentRow);
    if (req.query.overdue === 'true') {
      items = items.filter((item) => item.isOverdue);
    }

    return res.status(200).json({
      data: items,
      pagination: {
        page,
        limit,
        total,
        pages,
      },
    });
  } catch (err) {
    return next(err);
  }
});

// GET /api/incidents/:id — incident detail + comment/status history
router.get('/:id', async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return next(new AppError(400, 'INVALID_ID', 'Идентификатор инцидента должен быть положительным числом'));
    }

    const incRes = await db.query(
      `SELECT i.*, u.full_name AS creator_name
       FROM incidents i
       LEFT JOIN users u ON u.id = i.created_by
       WHERE i.id = $1`,
      [id]
    );

    if (incRes.rows.length === 0) {
      return next(new AppError(404, 'INCIDENT_NOT_FOUND', 'Инцидент не найден'));
    }

    const incident = incRes.rows[0];

    // IDOR protection: user can only inspect their own incidents
    if (req.user.role === 'user' && incident.created_by !== req.user.id) {
      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'ACCESS_DENIED',
        resource: 'incidents',
        resourceId: id,
        statusCode: 403,
        details: 'Попытка прямого доступа к чужому инциденту (IDOR)',
      });
      return next(new AppError(403, 'FORBIDDEN', 'Нет прав для просмотра данного инцидента'));
    }

    const commentsRes = await db.query(
      `SELECT id, incident_id, user_id, author_name, comment, old_status, new_status, created_at
       FROM incident_comments
       WHERE incident_id = $1
       ORDER BY created_at ASC`,
      [id]
    );

    return res.status(200).json({
      ...mapIncidentRow(incident),
      comments: commentsRes.rows.map((c) => ({
        id: c.id,
        userId: c.user_id,
        authorName: c.author_name,
        comment: c.comment,
        oldStatus: c.old_status,
        newStatus: c.new_status,
        createdAt: c.created_at,
      })),
    });
  } catch (err) {
    return next(err);
  }
});

// POST /api/incidents — create incident (user, analyst, admin)
router.post(
  '/',
  [
    body('title').trim().isLength({ min: 3, max: 200 }).withMessage('Заголовок должен быть от 3 до 200 символов'),
    body('description').trim().isLength({ min: 5, max: 3000 }).withMessage('Описание должно быть от 5 до 3000 символов'),
    body('location').trim().isLength({ min: 2, max: 255 }).withMessage('Укажите объект/локацию (от 2 до 255 символов)'),
    body('type').trim().isLength({ min: 2, max: 120 }).withMessage('Укажите тип угрозы'),
    body('level').optional().isIn(ALLOWED_LEVELS).withMessage('Недопустимый уровень критичности'),
    body('category').optional().isIn(ALLOWED_CATEGORIES).withMessage('Недопустимая категория инцидента'),
    body('date')
      .optional({ values: 'falsy' })
      .matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage('Дата должна быть в формате YYYY-MM-DD'),
    body('sourceIp')
      .optional({ values: 'falsy' })
      .matches(/^[0-9a-fA-F.:]{3,45}$/)
      .withMessage('Укажите корректный IP-адрес источника'),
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

      const xssField = checkXssFields(req.body);
      if (xssField) {
        await logAudit({
          req,
          userId: req.user.id,
          username: req.user.username,
          action: 'SECURITY_XSS_ATTEMPT',
          resource: 'incidents',
          statusCode: 400,
          details: { field: xssField },
        });
        return next(
          new AppError(
            400,
            'XSS_DETECTED',
            `Обнаружено потенциально опасное HTML/JS содержимое в поле "${xssField}"`
          )
        );
      }

      const title = sanitizeText(req.body.title, 200);
      const description = sanitizeText(req.body.description, 3000);
      const location = sanitizeText(req.body.location, 255);
      const type = sanitizeText(req.body.type, 120);
      const category = ALLOWED_CATEGORIES.includes(req.body.category)
        ? req.body.category
        : 'Информационная безопасность';
      const level = ALLOWED_LEVELS.includes(req.body.level) ? req.body.level : 'Medium';
      const date = req.body.date || new Date().toISOString().slice(0, 10);
      const reporter = req.user.role === 'user' ? '' : sanitizeText(req.body.reporter || '', 120);
      const affectedAsset = sanitizeText(req.body.affectedAsset || '', 150);
      const sourceIp = sanitizeText(req.body.sourceIp || '', 45);

      const { status, resolvedAt } = resolveStatusLogic({
        requestedStatus: req.body.status,
        reporter,
        existingResolvedAt: req.body.resolvedAt || null,
        role: req.user.role,
      });

      const inserted = await db.query(
        `INSERT INTO incidents
          (title, description, location, category, type, level, status, date, reporter, affected_asset, source_ip, resolved_at, created_by, assigned_to)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         RETURNING *`,
        [
          title,
          description,
          location,
          category,
          type,
          level,
          status,
          date,
          reporter,
          affectedAsset,
          sourceIp,
          resolvedAt,
          req.user.id,
          req.user.role !== 'user' && reporter ? req.user.id : null,
        ]
      );

      const created = inserted.rows[0];

      await db.query(
        `INSERT INTO incident_comments (incident_id, user_id, author_name, comment, old_status, new_status)
         VALUES ($1, $2, $3, $4, NULL, $5)`,
        [created.id, req.user.id, req.user.full_name, 'Инцидент зарегистрирован в системе.', status]
      );

      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'INCIDENT_CREATE',
        resource: 'incidents',
        resourceId: created.id,
        statusCode: 201,
        details: { title, level, status },
      });

      return res.status(201).json(mapIncidentRow({ ...created, creator_name: req.user.full_name }));
    } catch (err) {
      return next(err);
    }
  }
);

// PUT /api/incidents/:id — update incident (analyst/admin: all fields & status; user: own open incident fields only)
router.put(
  '/:id',
  [
    body('title').optional().trim().isLength({ min: 3, max: 200 }).withMessage('Заголовок от 3 до 200 символов'),
    body('description').optional().trim().isLength({ min: 5, max: 3000 }).withMessage('Описание от 5 до 3000 символов'),
    body('location').optional().trim().isLength({ min: 2, max: 255 }),
    body('type').optional().trim().isLength({ min: 2, max: 120 }),
    body('level').optional().isIn(ALLOWED_LEVELS).withMessage('Недопустимый уровень критичности'),
    body('category').optional().isIn(ALLOWED_CATEGORIES).withMessage('Недопустимая категория'),
    body('date')
      .optional({ values: 'falsy' })
      .matches(/^\d{4}-\d{2}-\d{2}$/)
      .withMessage('Дата должна быть в формате YYYY-MM-DD'),
    body('sourceIp')
      .optional({ values: 'falsy' })
      .matches(/^[0-9a-fA-F.:]{3,45}$/)
      .withMessage('Некорректный IP-адрес'),
  ],
  async (req, res, next) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        return next(new AppError(400, 'INVALID_ID', 'Некорректный идентификатор инцидента'));
      }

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

      const xssField = checkXssFields(req.body);
      if (xssField) {
        await logAudit({
          req,
          userId: req.user.id,
          username: req.user.username,
          action: 'SECURITY_XSS_ATTEMPT',
          resource: 'incidents',
          resourceId: id,
          statusCode: 400,
          details: { field: xssField },
        });
        return next(
          new AppError(
            400,
            'XSS_DETECTED',
            `Обнаружено потенциально опасное HTML/JS содержимое в поле "${xssField}"`
          )
        );
      }

      const existingRes = await db.query('SELECT * FROM incidents WHERE id = $1', [id]);
      if (existingRes.rows.length === 0) {
        return next(new AppError(404, 'INCIDENT_NOT_FOUND', 'Инцидент не найден'));
      }
      const existing = existingRes.rows[0];

      // RBAC & ownership check
      if (req.user.role === 'user') {
        if (existing.created_by !== req.user.id) {
          await logAudit({
            req,
            userId: req.user.id,
            username: req.user.username,
            action: 'ACCESS_DENIED',
            resource: 'incidents',
            resourceId: id,
            statusCode: 403,
            details: 'Попытка изменения чужого инцидента',
          });
          return next(new AppError(403, 'FORBIDDEN', 'Вы можете редактировать только свои заявки'));
        }
        if (req.body.status && req.body.status !== existing.status && req.body.status !== 'Автоматически') {
          await logAudit({
            req,
            userId: req.user.id,
            username: req.user.username,
            action: 'ACCESS_DENIED',
            resource: 'incidents',
            resourceId: id,
            statusCode: 403,
            details: 'Пользователь попытался изменить статус инцидента',
          });
          return next(
            new AppError(403, 'FORBIDDEN', 'Изменение статуса доступно только специалисту ИБ или администратору')
          );
        }
      }

      const title = req.body.title !== undefined ? sanitizeText(req.body.title, 200) : existing.title;
      const description =
        req.body.description !== undefined ? sanitizeText(req.body.description, 3000) : existing.description;
      const location =
        req.body.location !== undefined ? sanitizeText(req.body.location, 255) : existing.location;
      const type = req.body.type !== undefined ? sanitizeText(req.body.type, 120) : existing.type;
      const category =
        req.body.category && ALLOWED_CATEGORIES.includes(req.body.category)
          ? req.body.category
          : existing.category;
      const level =
        req.body.level && ALLOWED_LEVELS.includes(req.body.level) ? req.body.level : existing.level;
      const date = req.body.date || formatDateYMD(existing.date);
      const affectedAsset =
        req.body.affectedAsset !== undefined
          ? sanitizeText(req.body.affectedAsset, 150)
          : existing.affected_asset;
      const sourceIp =
        req.body.sourceIp !== undefined ? sanitizeText(req.body.sourceIp, 45) : existing.source_ip;

      const reporter =
        req.user.role === 'user'
          ? existing.reporter
          : req.body.reporter !== undefined
            ? sanitizeText(req.body.reporter, 120)
            : existing.reporter;

      let status = existing.status;
      let resolvedAt = existing.resolved_at;

      if (req.user.role !== 'user') {
        const resolved = resolveStatusLogic({
          requestedStatus: req.body.status !== undefined ? req.body.status : existing.status,
          reporter,
          existingResolvedAt: req.body.resolvedAt !== undefined ? req.body.resolvedAt : existing.resolved_at,
          role: req.user.role,
        });
        status = resolved.status;
        resolvedAt = resolved.resolvedAt;
      }

      const updatedRes = await db.query(
        `UPDATE incidents
         SET title = $1, description = $2, location = $3, category = $4, type = $5,
             level = $6, status = $7, date = $8, reporter = $9, affected_asset = $10,
             source_ip = $11, resolved_at = $12, updated_at = NOW()
         WHERE id = $13
         RETURNING *`,
        [
          title,
          description,
          location,
          category,
          type,
          level,
          status,
          date,
          reporter,
          affectedAsset,
          sourceIp,
          resolvedAt,
          id,
        ]
      );

      if (status !== existing.status) {
        await db.query(
          `INSERT INTO incident_comments (incident_id, user_id, author_name, comment, old_status, new_status)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [
            id,
            req.user.id,
            req.user.full_name,
            `Статус изменён с «${existing.status}» на «${status}».`,
            existing.status,
            status,
          ]
        );
      }

      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'INCIDENT_UPDATE',
        resource: 'incidents',
        resourceId: id,
        statusCode: 200,
        details: { oldStatus: existing.status, newStatus: status, reporter },
      });

      return res.status(200).json(mapIncidentRow(updatedRes.rows[0]));
    } catch (err) {
      return next(err);
    }
  }
);

// POST /api/incidents/:id/comments — add comment (and optional status change for analyst/admin)
router.post(
  '/:id/comments',
  [body('comment').trim().isLength({ min: 2, max: 1500 }).withMessage('Комментарий должен быть от 2 до 1500 символов')],
  async (req, res, next) => {
    try {
      const id = parsePositiveInt(req.params.id);
      if (!id) {
        return next(new AppError(400, 'INVALID_ID', 'Некорректный идентификатор инцидента'));
      }

      const errors = validationResult(req);
      if (!errors.isEmpty()) {
        return next(new AppError(400, 'VALIDATION_ERROR', errors.array()[0].msg));
      }

      if (containsXssPayload(req.body.comment)) {
        await logAudit({
          req,
          userId: req.user.id,
          username: req.user.username,
          action: 'SECURITY_XSS_ATTEMPT',
          resource: 'incident_comments',
          resourceId: id,
          statusCode: 400,
        });
        return next(new AppError(400, 'XSS_DETECTED', 'Комментарий содержит недопустимый HTML/JS код'));
      }

      const incRes = await db.query('SELECT * FROM incidents WHERE id = $1', [id]);
      if (incRes.rows.length === 0) {
        return next(new AppError(404, 'INCIDENT_NOT_FOUND', 'Инцидент не найден'));
      }
      const inc = incRes.rows[0];

      if (req.user.role === 'user' && inc.created_by !== req.user.id) {
        await logAudit({
          req,
          userId: req.user.id,
          username: req.user.username,
          action: 'ACCESS_DENIED',
          resource: 'incident_comments',
          resourceId: id,
          statusCode: 403,
        });
        return next(new AppError(403, 'FORBIDDEN', 'Нет прав для комментирования данного инцидента'));
      }

      const cleanComment = sanitizeText(req.body.comment, 1500);
      let oldStatus = null;
      let newStatus = null;

      if (
        req.body.status &&
        req.user.role !== 'user' &&
        ALLOWED_STATUSES.includes(req.body.status) &&
        req.body.status !== inc.status
      ) {
        oldStatus = inc.status;
        newStatus = req.body.status;
        const resolvedAt =
          newStatus === 'Решен' || newStatus === 'Ложная тревога' || newStatus === 'Закрыт'
            ? inc.resolved_at || new Date().toLocaleString('ru-RU')
            : null;
        await db.query(
          'UPDATE incidents SET status = $1, resolved_at = $2, updated_at = NOW() WHERE id = $3',
          [newStatus, resolvedAt, id]
        );
      }

      const inserted = await db.query(
        `INSERT INTO incident_comments (incident_id, user_id, author_name, comment, old_status, new_status)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING *`,
        [id, req.user.id, req.user.full_name, cleanComment, oldStatus, newStatus]
      );

      await logAudit({
        req,
        userId: req.user.id,
        username: req.user.username,
        action: 'INCIDENT_COMMENT',
        resource: 'incidents',
        resourceId: id,
        statusCode: 201,
        details: { oldStatus, newStatus },
      });

      const c = inserted.rows[0];
      return res.status(201).json({
        id: c.id,
        userId: c.user_id,
        authorName: c.author_name,
        comment: c.comment,
        oldStatus: c.old_status,
        newStatus: c.new_status,
        createdAt: c.created_at,
      });
    } catch (err) {
      return next(err);
    }
  }
);

// DELETE /api/incidents/:id — analyst and admin only
router.delete('/:id', requireRole('analyst', 'admin'), async (req, res, next) => {
  try {
    const id = parsePositiveInt(req.params.id);
    if (!id) {
      return next(new AppError(400, 'INVALID_ID', 'Некорректный идентификатор инцидента'));
    }

    const existing = await db.query('SELECT id, title FROM incidents WHERE id = $1', [id]);
    if (existing.rows.length === 0) {
      return next(new AppError(404, 'INCIDENT_NOT_FOUND', 'Инцидент не найден'));
    }

    await db.query('DELETE FROM incidents WHERE id = $1', [id]);

    await logAudit({
      req,
      userId: req.user.id,
      username: req.user.username,
      action: 'INCIDENT_DELETE',
      resource: 'incidents',
      resourceId: id,
      statusCode: 200,
      details: { title: existing.rows[0].title },
    });

    return res.status(200).json({ message: 'Инцидент удалён', id });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
