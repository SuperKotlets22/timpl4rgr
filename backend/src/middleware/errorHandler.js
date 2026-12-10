const { logError, logAudit } = require('../utils/audit');

class AppError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function notFoundHandler(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', `Маршрут ${req.method} ${req.originalUrl} не найден`));
}

function errorHandler(err, req, res, _next) {
  // Malformed JSON body
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      error: {
        code: 'INVALID_JSON',
        message: 'Некорректный формат JSON в теле запроса',
        status: 400,
      },
    });
  }

  // Known operational error
  if (err instanceof AppError) {
    const body = {
      error: {
        code: err.code,
        message: err.message,
        status: err.status,
      },
    };
    if (err.details) {
      body.error.details = err.details;
    }
    return res.status(err.status).json(body);
  }

  // PostgreSQL unique constraint violation
  if (err && err.code === '23505') {
    return res.status(409).json({
      error: {
        code: 'CONFLICT',
        message: 'Запись с такими уникальными данными уже существует',
        status: 409,
      },
    });
  }

  // PostgreSQL invalid input syntax (e.g. invalid integer)
  if (err && err.code === '22P02') {
    return res.status(400).json({
      error: {
        code: 'INVALID_PARAMETER',
        message: 'Передан некорректный формат параметра',
        status: 400,
      },
    });
  }

  // Unexpected internal error: log on server, never leak stack trace or SQL
  logError('UNHANDLED_SERVER_ERROR', err, req);
  logAudit({
    req,
    userId: req.user ? req.user.id : null,
    username: req.user ? req.user.username : 'anonymous',
    action: 'SERVER_ERROR',
    resource: 'system',
    statusCode: 500,
    details: { path: req.originalUrl, method: req.method },
  }).catch(() => {});

  return res.status(500).json({
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Внутренняя ошибка сервера. Обратитесь к администратору.',
      status: 500,
    },
  });
}

module.exports = {
  AppError,
  notFoundHandler,
  errorHandler,
};
