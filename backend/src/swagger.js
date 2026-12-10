const swaggerSpec = {
  openapi: '3.0.3',
  info: {
    title: 'SecOps Incident Management API',
    version: '1.0.0',
    description:
      'REST API системы учёта и реагирования на инциденты информационной и комплексной безопасности (Лабораторная работа №4 + РГР). Поддерживает JWT-аутентификацию (Access + Refresh), ролевую модель RBAC (user, analyst, admin) и журналирование аудита.',
  },
  servers: [
    { url: '/', description: 'Current host (Nginx Reverse Proxy / Direct)' },
    { url: 'http://217.71.129.139:6113', description: 'Production HTTP via Nginx (NAT 80 -> 6113)' },
    { url: 'https://217.71.129.139:6223', description: 'Production HTTPS via Nginx (NAT 443 -> 6223)' },
    { url: 'http://217.71.129.139:6118', description: 'Direct Backend API (NAT 5000 -> 6118)' },
    { url: 'http://localhost:5000', description: 'Local Development Server' },
  ],
  tags: [
    { name: 'System', description: 'Проверка состояния сервиса и БД' },
    { name: 'Auth', description: 'Регистрация, вход, обновление JWT, профиль' },
    { name: 'Incidents', description: 'CRUD инцидентов безопасности, фильтрация, пагинация, комментарии' },
    { name: 'Admin', description: 'Управление пользователями, ролями и журналом аудита (только admin)' },
  ],
  components: {
    securitySchemes: {
      BearerAuth: {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Введите JWT access token, полученный от POST /api/auth/login',
      },
    },
    schemas: {
      ErrorResponse: {
        type: 'object',
        properties: {
          error: {
            type: 'object',
            properties: {
              code: { type: 'string', example: 'FORBIDDEN' },
              message: { type: 'string', example: 'Недостаточно прав доступа' },
              status: { type: 'integer', example: 403 },
            },
          },
        },
      },
      User: {
        type: 'object',
        properties: {
          id: { type: 'integer', example: 1 },
          username: { type: 'string', example: 'analyst' },
          email: { type: 'string', example: 'analyst@secops.local' },
          fullName: { type: 'string', example: 'Соколов А.В.' },
          role: { type: 'string', enum: ['user', 'analyst', 'admin'] },
          isActive: { type: 'boolean', example: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      IncidentInput: {
        type: 'object',
        required: ['title', 'description', 'location', 'type'],
        properties: {
          title: { type: 'string', example: 'Попытка SQL-инъекции на веб-портале' },
          description: { type: 'string', example: 'Зафиксированы аномальные запросы к /api/auth/login' },
          location: { type: 'string', example: 'Новосибирск, ЦОД №1' },
          category: {
            type: 'string',
            enum: [
              'Информационная безопасность',
              'Сетевая безопасность',
              'Контроль доступа',
              'Физическая безопасность',
            ],
          },
          type: { type: 'string', example: 'Веб-атака (SQLi)' },
          level: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'], default: 'Medium' },
          status: {
            type: 'string',
            enum: ['Автоматически', 'Открыт', 'В работе', 'Решен', 'Ложная тревога', 'Закрыт'],
          },
          date: { type: 'string', format: 'date', example: '2026-12-10' },
          reporter: { type: 'string', example: 'Соколов А.В.' },
          affectedAsset: { type: 'string', example: 'API-PORTAL-PROD' },
          sourceIp: { type: 'string', example: '185.220.101.42' },
        },
      },
      Incident: {
        allOf: [
          { $ref: '#/components/schemas/IncidentInput' },
          {
            type: 'object',
            properties: {
              id: { type: 'integer', example: 1 },
              resolvedAt: { type: 'string', nullable: true },
              createdBy: { type: 'integer', nullable: true },
              creatorName: { type: 'string', nullable: true },
              daysOpen: { type: 'integer', example: 2 },
              isOverdue: { type: 'boolean', example: false },
              createdAt: { type: 'string', format: 'date-time' },
              updatedAt: { type: 'string', format: 'date-time' },
            },
          },
        ],
      },
      Pagination: {
        type: 'object',
        properties: {
          page: { type: 'integer', example: 1 },
          limit: { type: 'integer', example: 10 },
          total: { type: 'integer', example: 25 },
          pages: { type: 'integer', example: 3 },
        },
      },
      AuditLog: {
        type: 'object',
        properties: {
          id: { type: 'integer' },
          userId: { type: 'integer', nullable: true },
          username: { type: 'string' },
          action: { type: 'string', example: 'AUTH_LOGIN_SUCCESS' },
          resource: { type: 'string', example: 'auth' },
          resourceId: { type: 'string', nullable: true },
          statusCode: { type: 'integer', example: 200 },
          ipAddress: { type: 'string' },
          details: { type: 'string', nullable: true },
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
    },
  },
  paths: {
    '/api/health': {
      get: {
        tags: ['System'],
        summary: 'Проверка работоспособности API и соединения с PostgreSQL',
        responses: {
          200: { description: 'Сервис и БД доступны' },
          503: { description: 'БД недоступна', content: { 'application/json': { schema: { $ref: '#/components/schemas/ErrorResponse' } } } },
        },
      },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Регистрация нового пользователя (роль по умолчанию: user)',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['username', 'email', 'fullName', 'password'],
                properties: {
                  username: { type: 'string', example: 'petrov' },
                  email: { type: 'string', example: 'petrov@secops.local' },
                  fullName: { type: 'string', example: 'Петров П.П.' },
                  password: { type: 'string', example: 'StrongPass@123' },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Пользователь создан, выданы JWT access и refresh токены' },
          400: { description: 'Ошибка валидации или слабый пароль' },
          409: { description: 'Логин или email уже заняты' },
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Аутентификация по логину или email и паролю',
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['login', 'password'],
                properties: {
                  login: { type: 'string', example: 'admin' },
                  password: { type: 'string', example: 'Admin@1234' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Успешный вход, возвращены accessToken, refreshToken и объект user' },
          401: { description: 'Неверный логин или пароль' },
          403: { description: 'Учётная запись заблокирована' },
          429: { description: 'Превышен лимит попыток входа (rate limit)' },
        },
      },
    },
    '/api/auth/refresh': {
      post: {
        tags: ['Auth'],
        summary: 'Обновление JWT access token по refresh token (cookie или body)',
        requestBody: {
          required: false,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: { refreshToken: { type: 'string' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Выдана новая пара токенов' },
          401: { description: 'Недействительный или отозванный refresh token' },
        },
      },
    },
    '/api/auth/logout': {
      post: {
        tags: ['Auth'],
        summary: 'Выход из системы (отзыв refresh token и очистка cookie)',
        responses: {
          200: { description: 'Сессия завершена' },
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Получить профиль текущего пользователя (user, analyst, admin)',
        security: [{ BearerAuth: [] }],
        responses: {
          200: { description: 'Данные профиля' },
          401: { description: 'Нет валидного токена' },
        },
      },
      put: {
        tags: ['Auth'],
        summary: 'Обновить ФИО или сменить пароль текущего пользователя',
        security: [{ BearerAuth: [] }],
        requestBody: {
          content: {
            'application/json': {
              schema: {
                type: 'object',
                properties: {
                  fullName: { type: 'string' },
                  currentPassword: { type: 'string' },
                  newPassword: { type: 'string' },
                },
              },
            },
          },
        },
        responses: {
          200: { description: 'Профиль обновлён' },
          400: { description: 'Ошибка валидации или неверный текущий пароль' },
          401: { description: 'Не авторизован' },
        },
      },
    },
    '/api/incidents/stats': {
      get: {
        tags: ['Incidents'],
        summary: 'Сводная статистика инцидентов для дашборда (с учётом роли)',
        security: [{ BearerAuth: [] }],
        responses: {
          200: { description: 'Агрегированные показатели (всего, открыто, просрочено, по уровням)' },
          401: { description: 'Не авторизован' },
        },
      },
    },
    '/api/incidents': {
      get: {
        tags: ['Incidents'],
        summary: 'Список инцидентов с фильтрацией, поиском, сортировкой и пагинацией',
        description: 'Роль `user` получает только собственные заявки; `analyst` и `admin` — все записи.',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 10 } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
          { name: 'status', in: 'query', schema: { type: 'string' } },
          { name: 'level', in: 'query', schema: { type: 'string', enum: ['Low', 'Medium', 'High', 'Critical'] } },
          { name: 'category', in: 'query', schema: { type: 'string' } },
          { name: 'overdue', in: 'query', schema: { type: 'boolean' } },
          { name: 'sortBy', in: 'query', schema: { type: 'string', enum: ['id', 'date', 'title', 'level', 'status', 'created_at'] } },
          { name: 'sortOrder', in: 'query', schema: { type: 'string', enum: ['asc', 'desc'] } },
        ],
        responses: {
          200: {
            description: 'Постраничный список инцидентов',
            content: {
              'application/json': {
                schema: {
                  type: 'object',
                  properties: {
                    data: { type: 'array', items: { $ref: '#/components/schemas/Incident' } },
                    pagination: { $ref: '#/components/schemas/Pagination' },
                  },
                },
              },
            },
          },
          401: { description: 'Не авторизован' },
        },
      },
      post: {
        tags: ['Incidents'],
        summary: 'Создать новый инцидент безопасности (user, analyst, admin)',
        security: [{ BearerAuth: [] }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/IncidentInput' } } },
        },
        responses: {
          201: { description: 'Инцидент создан' },
          400: { description: 'Ошибка валидации или обнаружена XSS-нагрузка' },
          401: { description: 'Не авторизован' },
        },
      },
    },
    '/api/incidents/{id}': {
      get: {
        tags: ['Incidents'],
        summary: 'Получить карточку инцидента и историю изменений/комментариев',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Детали инцидента и список комментариев' },
          401: { description: 'Не авторизован' },
          403: { description: 'Попытка доступа к чужому инциденту (роль user)' },
          404: { description: 'Инцидент не найден' },
        },
      },
      put: {
        tags: ['Incidents'],
        summary: 'Обновить инцидент / изменить статус (analyst, admin; user — только свою заявку без смены статуса)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: { 'application/json': { schema: { $ref: '#/components/schemas/IncidentInput' } } },
        },
        responses: {
          200: { description: 'Инцидент обновлён' },
          400: { description: 'Ошибка валидации' },
          403: { description: 'Недостаточно прав' },
          404: { description: 'Инцидент не найден' },
        },
      },
      delete: {
        tags: ['Incidents'],
        summary: 'Удалить инцидент (только analyst и admin)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Инцидент удалён' },
          403: { description: 'Запрещено для роли user' },
          404: { description: 'Инцидент не найден' },
        },
      },
    },
    '/api/incidents/{id}/comments': {
      post: {
        tags: ['Incidents'],
        summary: 'Добавить комментарий к инциденту (analyst/admin могут одновременно сменить статус)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['comment'],
                properties: {
                  comment: { type: 'string', example: 'Атакующий IP заблокирован на межсетевом экране.' },
                  status: { type: 'string', enum: ['Открыт', 'В работе', 'Решен', 'Ложная тревога', 'Закрыт'] },
                },
              },
            },
          },
        },
        responses: {
          201: { description: 'Комментарий добавлен' },
          400: { description: 'Ошибка валидации или XSS' },
          403: { description: 'Нет прав доступа' },
          404: { description: 'Инцидент не найден' },
        },
      },
    },
    '/api/admin/users': {
      get: {
        tags: ['Admin'],
        summary: 'Список пользователей системы (только admin)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'role', in: 'query', schema: { type: 'string', enum: ['user', 'analyst', 'admin'] } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Список пользователей без хешей паролей' },
          403: { description: 'Доступ только для admin' },
        },
      },
    },
    '/api/admin/users/{id}/role': {
      put: {
        tags: ['Admin'],
        summary: 'Изменить роль пользователя (только admin)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['role'],
                properties: { role: { type: 'string', enum: ['user', 'analyst', 'admin'] } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Роль обновлена' },
          400: { description: 'Некорректная роль или попытка изменить собственную роль' },
          403: { description: 'Доступ только для admin' },
        },
      },
    },
    '/api/admin/users/{id}/status': {
      put: {
        tags: ['Admin'],
        summary: 'Заблокировать / разблокировать пользователя (только admin)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        requestBody: {
          required: true,
          content: {
            'application/json': {
              schema: {
                type: 'object',
                required: ['isActive'],
                properties: { isActive: { type: 'boolean' } },
              },
            },
          },
        },
        responses: {
          200: { description: 'Статус обновлён' },
          403: { description: 'Доступ только для admin' },
        },
      },
    },
    '/api/admin/users/{id}': {
      delete: {
        tags: ['Admin'],
        summary: 'Удалить учётную запись пользователя (только admin)',
        security: [{ BearerAuth: [] }],
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        responses: {
          200: { description: 'Пользователь удалён' },
          403: { description: 'Доступ только для admin' },
        },
      },
    },
    '/api/admin/audit-logs': {
      get: {
        tags: ['Admin'],
        summary: 'Журнал аудита событий безопасности (только admin)',
        security: [{ BearerAuth: [] }],
        parameters: [
          { name: 'page', in: 'query', schema: { type: 'integer', default: 1 } },
          { name: 'limit', in: 'query', schema: { type: 'integer', default: 20 } },
          { name: 'action', in: 'query', schema: { type: 'string' } },
          { name: 'username', in: 'query', schema: { type: 'string' } },
          { name: 'statusCode', in: 'query', schema: { type: 'integer' } },
          { name: 'search', in: 'query', schema: { type: 'string' } },
        ],
        responses: {
          200: { description: 'Постраничный список событий аудита' },
          403: { description: 'Доступ только для admin' },
        },
      },
    },
    '/api/audit-log': {
      get: {
        tags: ['Admin'],
        summary: 'Журнал действий (алиас /api/admin/audit-logs, только admin)',
        security: [{ BearerAuth: [] }],
        responses: {
          200: { description: 'Постраничный список событий аудита' },
          403: { description: 'Доступ только для admin' },
        },
      },
    },
  },
};

module.exports = swaggerSpec;
