const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');
const db = require('./db');

const INFOSEC_INCIDENTS = [
  {
    title: 'Попытка подбора паролей SSH (Brute-force)',
    location: 'ЦОД №1, Серверная стойка 4',
    category: 'Сетевая безопасность',
    type: 'Brute-force атака',
    level: 'Critical',
    status: 'В работе',
    date: '2026-12-08',
    reporter: 'Соколов А.В.',
    affected_asset: 'GW-LINUX-01 (217.71.129.139)',
    source_ip: '185.220.101.42',
    description: 'Зафиксировано более 1 200 неудачных попыток входа по SSH за 10 минут. IP-адрес временно заблокирован в fail2ban.',
    owner: 'analyst',
  },
  {
    title: 'Попытка SQL-инъекции на веб-портале',
    location: 'Веб-сервер DMZ, Новосибирск',
    category: 'Информационная безопасность',
    type: 'Веб-атака (SQLi)',
    level: 'High',
    status: 'Открыт',
    date: '2026-12-09',
    reporter: '',
    affected_asset: 'API-PORTAL-PROD',
    source_ip: '91.134.188.19',
    description: 'WAF и журнал Nginx зафиксировали подозрительные параметры запроса UNION SELECT к конечной точке авторизации.',
    owner: 'user',
  },
  {
    title: 'Фишинговая рассылка сотрудникам бухгалтерии',
    location: 'Головной офис, Новосибирск, Красный проспект 35',
    category: 'Информационная безопасность',
    type: 'Фишинг / Социальная инженерия',
    level: 'High',
    status: 'В работе',
    date: '2026-12-03',
    reporter: 'Соколов А.В.',
    affected_asset: 'MAIL-EXCHANGE-02',
    source_ip: '45.141.87.105',
    description: 'Поступило 7 писем с поддельным вложением «Акт сверки.docm» от домена-двойника. Пользователи предупреждены, письма помещены в карантин.',
    owner: 'user',
  },
  {
    title: 'Подключение несанкционированного USB-накопителя',
    location: 'Аэропорт, Служебная зона ИТ',
    category: 'Контроль доступа',
    type: 'Нарушение политики DLP',
    level: 'Medium',
    status: 'Решен',
    date: '2026-12-05',
    reporter: 'Соколов А.В.',
    affected_asset: 'WS-SEC-14',
    source_ip: '10.10.4.27',
    resolved_at: '06.12.2026, 14:20:00',
    description: 'DLP-агент заблокировал монтирование незарегистрированного флеш-накопителя на рабочей станции оператора.',
    owner: 'user',
  },
  {
    title: 'Обнаружен подозрительный XSS-скрипт в форме заявки',
    location: 'Корпоративный портал инцидентов',
    category: 'Информационная безопасность',
    type: 'Веб-атака (XSS)',
    level: 'Medium',
    status: 'Решен',
    date: '2026-12-07',
    reporter: 'Соколов А.В.',
    affected_asset: 'WEB-SPA-FRONTEND',
    source_ip: '194.26.135.88',
    resolved_at: '07.12.2026, 18:45:00',
    description: 'Серверная валидация отклонила попытку внедрения тега <script> в поле описания инцидента. Событие зафиксировано в audit_logs.',
    owner: 'analyst',
  },
];

async function seedDatabase() {
  await db.initSchema();

  const demoUsers = [
    {
      username: 'admin',
      email: 'admin@secops.local',
      full_name: 'Администратор СИБ',
      password: process.env.SEED_ADMIN_PASSWORD || 'Admin@1234',
      role: 'admin',
    },
    {
      username: 'analyst',
      email: 'analyst@secops.local',
      full_name: 'Соколов А.В. (Специалист ИБ)',
      password: process.env.SEED_ANALYST_PASSWORD || 'Analyst@1234',
      role: 'analyst',
    },
    {
      username: 'user',
      email: 'user@secops.local',
      full_name: 'Иванов И.И.',
      password: process.env.SEED_USER_PASSWORD || 'User@1234',
      role: 'user',
    },
  ];

  const userIds = {};
  for (const u of demoUsers) {
    const existing = await db.query('SELECT id FROM users WHERE username = $1', [u.username]);
    if (existing.rows.length > 0) {
      userIds[u.username] = existing.rows[0].id;
    } else {
      const hash = await bcrypt.hash(u.password, 10);
      const inserted = await db.query(
        `INSERT INTO users (username, email, full_name, password_hash, role, is_active)
         VALUES ($1, $2, $3, $4, $5, TRUE)
         RETURNING id`,
        [u.username, u.email, u.full_name, hash, u.role]
      );
      userIds[u.username] = inserted.rows[0].id;
    }
  }

  const countRes = await db.query('SELECT COUNT(*)::int AS cnt FROM incidents');
  if (countRes.rows[0].cnt > 0) {
    return { seededUsers: Object.keys(userIds).length, seededIncidents: 0 };
  }

  let seededIncidents = 0;

  // 1. Insert InfoSec incidents
  for (const inc of INFOSEC_INCIDENTS) {
    const ownerId = userIds[inc.owner] || userIds.user;
    const assignedId = inc.reporter ? userIds.analyst : null;
    const res = await db.query(
      `INSERT INTO incidents
        (title, description, location, category, type, level, status, date, reporter, affected_asset, source_ip, resolved_at, created_by, assigned_to)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
       RETURNING id`,
      [
        inc.title,
        inc.description,
        inc.location,
        inc.category,
        inc.type,
        inc.level,
        inc.status,
        inc.date,
        inc.reporter || '',
        inc.affected_asset || '',
        inc.source_ip || '',
        inc.resolved_at || null,
        ownerId,
        assignedId,
      ]
    );
    seededIncidents += 1;

    await db.query(
      `INSERT INTO incident_comments (incident_id, user_id, author_name, comment, old_status, new_status)
       VALUES ($1, $2, $3, $4, NULL, $5)`,
      [
        res.rows[0].id,
        ownerId,
        inc.owner === 'analyst' ? 'Соколов А.В. (Специалист ИБ)' : 'Иванов И.И.',
        'Инцидент зарегистрирован в системе учёта ИБ.',
        inc.status,
      ]
    );
  }

  // 2. Import legacy Lab 1 incidents from lab1/public-security-spa/db.json
  const lab1DbPath = path.resolve(__dirname, '../../lab1/public-security-spa/db.json');
  if (fs.existsSync(lab1DbPath)) {
    try {
      const raw = JSON.parse(fs.readFileSync(lab1DbPath, 'utf8'));
      const lab1Incidents = Array.isArray(raw.incidents) ? raw.incidents : [];
      for (let i = 0; i < lab1Incidents.length; i += 1) {
        const item = lab1Incidents[i];
        const ownerId = i % 3 === 0 ? userIds.user : userIds.analyst;
        const status = ['Открыт', 'В работе', 'Решен', 'Ложная тревога', 'Закрыт'].includes(item.status)
          ? item.status
          : 'Открыт';
        const level = ['Low', 'Medium', 'High', 'Critical'].includes(item.level) ? item.level : 'Medium';
        await db.query(
          `INSERT INTO incidents
            (title, description, location, category, type, level, status, date, reporter, affected_asset, source_ip, resolved_at, created_by, assigned_to)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
          [
            item.title,
            item.description || '',
            item.location || 'Объект безопасности',
            'Физическая безопасность',
            item.type || 'Инцидент безопасности',
            level,
            status,
            item.date || '2026-05-30',
            item.reporter || '',
            item.location || '',
            '',
            status === 'Решен' || status === 'Закрыт' ? `${item.date || '2026-05-30'} 18:00` : null,
            ownerId,
            item.reporter ? userIds.analyst : null,
          ]
        );
        seededIncidents += 1;
      }
    } catch (err) {
      console.warn('[Seed] Could not import lab1 db.json:', err.message);
    }
  }

  return { seededUsers: Object.keys(userIds).length, seededIncidents };
}

if (require.main === module) {
  seedDatabase()
    .then((res) => {
      console.log(
        `[Seed] Completed: ${res.seededUsers} users ensured, ${res.seededIncidents} incidents inserted.`
      );
    })
    .catch((err) => {
      console.error('[Seed] Error:', err);
      process.exitCode = 1;
    })
    .finally(() => db.closePool());
}

module.exports = { seedDatabase };
