process.env.NODE_ENV = 'test';
if (!process.env.DATABASE_URL) {
  process.env.TEST_USE_PG_MEM = 'true';
}

const request = require('supertest');
const app = require('../src/app');
const db = require('../src/db');
const { seedDatabase } = require('../src/seed');

let adminToken;
let analystToken;
let userToken;
let userRefreshToken;
let createdIncidentId;
let otherUserIncidentId;
let registeredUserId;

beforeAll(async () => {
  await db.initSchema();
  await seedDatabase();

  const adminLogin = await request(app)
    .post('/api/auth/login')
    .send({ login: 'admin', password: process.env.SEED_ADMIN_PASSWORD || 'Admin@1234' });
  expect(adminLogin.status).toBe(200);
  adminToken = adminLogin.body.accessToken;

  const analystLogin = await request(app)
    .post('/api/auth/login')
    .send({ login: 'analyst', password: process.env.SEED_ANALYST_PASSWORD || 'Analyst@1234' });
  expect(analystLogin.status).toBe(200);
  analystToken = analystLogin.body.accessToken;

  const userLogin = await request(app)
    .post('/api/auth/login')
    .send({ login: 'user@secops.local', password: process.env.SEED_USER_PASSWORD || 'User@1234' });
  expect(userLogin.status).toBe(200);
  userToken = userLogin.body.accessToken;
  userRefreshToken = userLogin.body.refreshToken;
});

afterAll(async () => {
  await db.closePool();
});

describe('1. System Health & OpenAPI / Swagger', () => {
  test('GET /api/health returns 200 and connected database', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.database).toBe('connected');
  });

  test('GET /api/openapi.json returns valid OpenAPI 3 spec', async () => {
    const res = await request(app).get('/api/openapi.json');
    expect(res.status).toBe(200);
    expect(res.body.openapi).toMatch(/^3\./);
    expect(res.body.paths['/api/incidents']).toBeDefined();
    expect(res.body.paths['/api/admin/audit-logs']).toBeDefined();
  });
});

describe('2. Authentication, Password Hashing & Token Lifecycle', () => {
  test('POST /api/auth/register rejects weak password (400)', async () => {
    const res = await request(app).post('/api/auth/register').send({
      username: 'weakuser',
      email: 'weak@secops.local',
      fullName: 'Слабый Пароль',
      password: '12345',
    });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  test('POST /api/auth/register creates user with bcrypt hash and ignores role escalation', async () => {
    const plainPass = 'SecurePass@2026!';
    const res = await request(app).post('/api/auth/register').send({
      username: 'newsecuser',
      email: 'newsecuser@secops.local',
      fullName: 'Петров П.П.',
      password: plainPass,
      role: 'admin', // attempted privilege escalation
    });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
    expect(res.body.accessToken).toBeTruthy();
    registeredUserId = res.body.user.id;

    // Verify password is stored strictly as bcrypt hash, never plaintext
    const dbUser = await db.query('SELECT password_hash FROM users WHERE id = $1', [registeredUserId]);
    expect(dbUser.rows[0].password_hash).not.toBe(plainPass);
    expect(dbUser.rows[0].password_hash).toMatch(/^\$2[aby]\$/);
  });

  test('POST /api/auth/login rejects wrong password with 401 and generic message', async () => {
    const res = await request(app).post('/api/auth/login').send({
      login: 'admin',
      password: 'WrongPassword!99',
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(res.body.error.message).toBe('Неверный логин или пароль');
  });

  test('POST /api/auth/refresh rotates refresh token and issues new access token', async () => {
    const res = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: userRefreshToken });
    expect(res.status).toBe(200);
    expect(res.body.accessToken).toBeTruthy();
    expect(res.body.refreshToken).toBeTruthy();
    expect(res.body.refreshToken).not.toBe(userRefreshToken);

    // Reusing old refresh token must fail (401)
    const reuse = await request(app)
      .post('/api/auth/refresh')
      .send({ refreshToken: userRefreshToken });
    expect(reuse.status).toBe(401);

    userToken = res.body.accessToken;
    userRefreshToken = res.body.refreshToken;
  });

  test('GET /api/incidents without JWT returns 401', async () => {
    const res = await request(app).get('/api/incidents');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  test('GET /api/incidents with tampered JWT returns 401', async () => {
    const res = await request(app)
      .get('/api/incidents')
      .set('Authorization', 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOjF9.invalid_signature');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_TOKEN');
  });
});

describe('3. Incidents CRUD, Filtering, Pagination & RBAC', () => {
  test('POST /api/incidents allows user to create an incident (201)', async () => {
    const res = await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        title: 'Подозрительный трафик на порт 445',
        description: 'Зафиксированы массовые попытки подключения по SMB от неизвестного хоста.',
        location: 'Новосибирск, офис А, этаж 3',
        category: 'Сетевая безопасность',
        type: 'Сканирование портов',
        level: 'High',
        affectedAsset: 'FS-CORP-01',
        sourceIp: '10.20.30.40',
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('Открыт');
    expect(res.body.title).toBe('Подозрительный трафик на порт 445');
    createdIncidentId = res.body.id;
  });

  test('POST /api/incidents by analyst assigns auto-status "В работе" when reporter provided', async () => {
    const res = await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${analystToken}`)
      .send({
        title: 'Аномальная выгрузка базы клиентов',
        description: 'Учётная запись выгрузила 15000 строк за 2 минуты.',
        location: 'ЦОД №1',
        category: 'Информационная безопасность',
        type: 'Утечка данных',
        level: 'Critical',
        status: 'Автоматически',
        reporter: 'Соколов А.В.',
        affectedAsset: 'DB-CRM-01',
      });
    expect(res.status).toBe(201);
    expect(res.body.status).toBe('В работе');
    otherUserIncidentId = res.body.id;
  });

  test('GET /api/incidents supports pagination, search and level filter', async () => {
    const res = await request(app)
      .get('/api/incidents?page=1&limit=5&level=Critical')
      .set('Authorization', `Bearer ${analystToken}`);
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body.data)).toBe(true);
    expect(res.body.pagination.limit).toBe(5);
    expect(res.body.data.every((i) => i.level === 'Critical')).toBe(true);
  });

  test('IDOR protection: user gets 403 when viewing analyst incident', async () => {
    const res = await request(app)
      .get(`/api/incidents/${otherUserIncidentId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  test('RBAC: user cannot change incident status to "Решен" (403)', async () => {
    const res = await request(app)
      .put(`/api/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${userToken}`)
      .send({ status: 'Решен' });
    expect(res.status).toBe(403);
  });

  test('RBAC: analyst can process incident, change status, and add comment', async () => {
    const updateRes = await request(app)
      .put(`/api/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${analystToken}`)
      .send({
        status: 'В работе',
        reporter: 'Соколов А.В.',
      });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.status).toBe('В работе');

    const commentRes = await request(app)
      .post(`/api/incidents/${createdIncidentId}/comments`)
      .set('Authorization', `Bearer ${analystToken}`)
      .send({
        comment: 'Порт 445 закрыт на межсетевом экране, угроза локализована.',
        status: 'Решен',
      });
    expect(commentRes.status).toBe(201);
    expect(commentRes.body.newStatus).toBe('Решен');

    const detailRes = await request(app)
      .get(`/api/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${analystToken}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.status).toBe('Решен');
    expect(detailRes.body.comments.length).toBeGreaterThanOrEqual(2);
  });

  test('RBAC: user cannot delete incident (403), analyst can delete (200)', async () => {
    const forbidden = await request(app)
      .delete(`/api/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${userToken}`);
    expect(forbidden.status).toBe(403);

    const allowed = await request(app)
      .delete(`/api/incidents/${createdIncidentId}`)
      .set('Authorization', `Bearer ${analystToken}`);
    expect(allowed.status).toBe(200);
  });
});

describe('4. Security Testing (SQLi, XSS, RBAC Admin & Audit Logs)', () => {
  test('SQL Injection in login is safely rejected with 401 without error leak', async () => {
    const res = await request(app).post('/api/auth/login').send({
      login: "' OR '1'='1' --",
      password: "' OR '1'='1",
    });
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('INVALID_CREDENTIALS');
  });

  test('SQL Injection in search query and ID parameter is safely handled', async () => {
    const searchRes = await request(app)
      .get("/api/incidents?search=' UNION SELECT username, password_hash FROM users --")
      .set('Authorization', `Bearer ${analystToken}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data).toEqual([]);

    const idRes = await request(app)
      .get('/api/incidents/1;DROP TABLE users;--')
      .set('Authorization', `Bearer ${analystToken}`);
    expect(idRes.status).toBe(400);
    expect(idRes.body.error.code).toBe('INVALID_ID');
  });

  test('XSS payload in incident creation is blocked (400 XSS_DETECTED)', async () => {
    const res = await request(app)
      .post('/api/incidents')
      .set('Authorization', `Bearer ${userToken}`)
      .send({
        title: '<script>alert("XSS")</script> Тест',
        description: 'Попытка внедрения вредоносного скрипта в форму инцидента.',
        location: 'Тестовый стенд',
        type: 'XSS',
        level: 'High',
      });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('XSS_DETECTED');
  });

  test('Admin endpoints reject user and analyst with 403', async () => {
    const userRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${userToken}`);
    expect(userRes.status).toBe(403);

    const analystRes = await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${analystToken}`);
    expect(analystRes.status).toBe(403);

    const aliasRes = await request(app)
      .get('/api/audit-log')
      .set('Authorization', `Bearer ${analystToken}`);
    expect(aliasRes.status).toBe(403);
  });

  test('Admin can list users (no password_hash), change role, block user, and inspect audit_logs', async () => {
    const usersRes = await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(usersRes.status).toBe(200);
    expect(usersRes.body.data.length).toBeGreaterThanOrEqual(4);
    expect(usersRes.body.data[0].password_hash).toBeUndefined();

    const roleRes = await request(app)
      .put(`/api/admin/users/${registeredUserId}/role`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ role: 'analyst' });
    expect(roleRes.status).toBe(200);
    expect(roleRes.body.user.role).toBe('analyst');

    const blockRes = await request(app)
      .put(`/api/admin/users/${registeredUserId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(blockRes.status).toBe(200);
    expect(blockRes.body.user.isActive).toBe(false);

    const auditRes = await request(app)
      .get('/api/admin/audit-logs?limit=50')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(auditRes.status).toBe(200);
    const actions = auditRes.body.data.map((a) => a.action);
    expect(actions).toContain('AUTH_LOGIN_SUCCESS');
    expect(actions).toContain('AUTH_LOGIN_FAILED');
    expect(actions).toContain('ACCESS_DENIED');
    expect(actions).toContain('SECURITY_XSS_ATTEMPT');
    expect(actions).toContain('USER_ROLE_CHANGE');
  });
});
