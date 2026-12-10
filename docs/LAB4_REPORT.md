# Отчёт по Лабораторной работе №4

**Тема:** Проектирование и реализация защищённого REST API, интеграция с SPA-приложением, настройка аутентификации JWT, базы данных PostgreSQL, CI/CD и деплоя.  
**Проект:** **SecOps Portal** — веб-приложение для учёта и реагирования на инциденты информационной и комплексной безопасности (развитие проекта Лабораторной работы №1 `public-security-spa`).

---

## 1. Цель и задачи работы

**Цель:** спроектировать и реализовать полнофункциональное веб-приложение с клиент-серверной архитектурой (SPA + REST API + реляционная СУБД PostgreSQL), механизмами аутентификации и авторизации на базе JWT, защитой от типовых веб-угроз (XSS, CSRF, SQLi, IDOR, brute-force), автоматизированным тестированием в CI/CD и развёртыванием на сервере.

**Решённые задачи:**
1. Спроектирована реляционная схема БД PostgreSQL (5 таблиц) с безопасным хранением паролей (`bcryptjs`).
2. Разработан REST API на **Node.js (Express)** с полным CRUD, пагинацией, фильтрацией, сортировкой, ролевой моделью (`user`, `analyst`, `admin`), единым форматом ошибок и интерактивной документацией **Swagger / OpenAPI 3.0**.
3. Разработано SPA-приложение на **React 18** с роутингом, защитой приватных маршрутов, перехватчиками Axios (`401`/`403` и автообновление токена), toast-уведомлениями и сохранением наработок ЛР1 (генерация PDF-акта по ГОСТ Р 57839-2017, виджет Яндекс.Карт, автостатус).
4. Настроены меры ИБ на уровне клиента, сервера и веб-сервера Nginx.
5. Настроен пайплайн **GitHub Actions** (автотесты API и ИБ на PostgreSQL 16 + проверка сборки фронтенда) и подготовлен деплой на Ubuntu-сервере (1 vCPU, 1 GB RAM за NAT).

---

## 2. Выбор стека технологий и архитектура

| Слой | Технология | Обоснование выбора |
|---|---|---|
| **Frontend (SPA)** | React 18, Vite 6, React Router v6, Axios, `html2pdf.js` | Преемственность с Лабораторной работой №1, сверхбыстрая и лёгкая сборка на Vite (~120 МБ RAM), удобные interceptors Axios |
| **Backend (REST API)** | Node.js 20, Express 4, `pg`, `bcryptjs`, `jsonwebtoken`, `helmet`, `express-validator`, `express-rate-limit`, `swagger-ui-express` | Единый язык JavaScript с фронтендом, низкое потребление памяти (~50–80 МБ RAM), богатая экосистема ИБ-middleware |
| **СУБД** | PostgreSQL 16 (с тюнингом памяти под 1 GB RAM) | Надёжная реляционная СУБД с поддержкой ограничений целостности `CHECK`, внешних ключей и параметризованных запросов |
| **Веб-сервер / Proxy** | Nginx (HTTP `:80` + HTTPS `:443`) | Отдача собранной статики SPA, проксирование `/api` на `127.0.0.1:5000` (исключает проблемы CORS и Mixed Content), SSL-терминация |
| **Тестирование и CI/CD** | Jest, Supertest, GitHub Actions | Автоматический прогон 20 функциональных и ИБ-тестов при каждом `push` |

### Архитектурная схема

```mermaid
flowchart LR
    Client["Браузер пользователя (React SPA)"]
    NAT["NAT проброс портов\n217.71.129.139:6113 -> :80\n217.71.129.139:6223 -> :443\n217.71.129.139:6118 -> :5000"]
    Nginx["Nginx Reverse Proxy\n(Статика SPA + SSL + Security Headers)"]
    API["Express REST API :5000\n(JWT + RBAC + Validation + Swagger)"]
    PG["PostgreSQL 16\n(users, incidents, comments,\naudit_logs, refresh_tokens)"]
    Logs["Файлы логов\nlogs/security_audit.log\nlogs/error.log"]

    Client -->|HTTP / HTTPS| NAT
    NAT --> Nginx
    Nginx -->|"/ (static build)"| Client
    Nginx -->|"/api/*, /docs"| API
    API -->|Параметризованный SQL| PG
    API -->|JSON-lines аудит| Logs
```

---

## 3. Проектирование базы данных (PostgreSQL)

DDL-схема хранится в файле `backend/db/schema.sql`. Используются 5 взаимосвязанных таблиц:

```mermaid
erDiagram
    users ||--o{ incidents : "creates (created_by)"
    users ||--o{ incidents : "assigned (assigned_to)"
    users ||--o{ incident_comments : "writes"
    users ||--o{ audit_logs : "generates"
    users ||--o{ refresh_tokens : "owns"
    incidents ||--o{ incident_comments : "has history"

    users {
        serial id PK
        varchar username UK
        varchar email UK
        varchar full_name
        varchar password_hash
        varchar role "user | analyst | admin"
        boolean is_active
        timestamptz created_at
    }

    incidents {
        serial id PK
        varchar title
        text description
        varchar location
        varchar category
        varchar type
        varchar level "Low | Medium | High | Critical"
        varchar status "Открыт | В работе | Решен | Ложная тревога | Закрыт"
        date date
        varchar reporter
        varchar affected_asset
        varchar source_ip
        varchar resolved_at
        int created_by FK
        int assigned_to FK
        timestamptz created_at
    }

    incident_comments {
        serial id PK
        int incident_id FK
        int user_id FK
        varchar author_name
        text comment
        varchar old_status
        varchar new_status
        timestamptz created_at
    }

    audit_logs {
        serial id PK
        int user_id FK
        varchar username
        varchar action
        varchar resource
        varchar resource_id
        int status_code
        varchar ip_address
        varchar user_agent
        text details
        timestamptz created_at
    }

    refresh_tokens {
        serial id PK
        int user_id FK
        varchar token_hash UK
        timestamptz expires_at
        boolean revoked
        timestamptz created_at
    }
```

**Ключевые особенности схемы:**
- Пароли пользователей хранятся **исключительно** в поле `password_hash` в виде bcrypt-хеша (cost factor = 10, формат `$2a$10$...`).
- Refresh-токены сохраняются в таблице `refresh_tokens` в виде SHA-256 хеша (`token_hash`), что позволяет мгновенно отзывать сессии при выходе или блокировке пользователя.
- Внешние ключи и ограничения `CHECK` обеспечивают целостность данных на уровне СУБД.

---

## 4. Реализация REST API и Swagger / OpenAPI

Серверная часть реализована в каталоге `backend/src/` и слушает порт `5000`.  
Интерактивная документация **Swagger UI** доступна по адресам `/docs` и `/api/docs` (спецификация OpenAPI 3.0 — `/api/openapi.json`).

### Таблица основных эндпоинтов

| Метод | Эндпоинт | Назначение | Доступ (роли) | HTTP-статусы |
|---|---|---|---|---|
| `GET` | `/api/health` | Проверка состояния API и PostgreSQL | Открытый | `200`, `503` |
| `POST` | `/api/auth/register` | Регистрация (назначается роль `user`) | Открытый | `201`, `400`, `409`, `429` |
| `POST` | `/api/auth/login` | Вход по логину/email и паролю, выдача JWT | Открытый | `200`, `400`, `401`, `403`, `429` |
| `POST` | `/api/auth/refresh` | Ротация refresh-токена и выдача нового access JWT | По refresh token | `200`, `401`, `403` |
| `POST` | `/api/auth/logout` | Отзыв refresh-токена и очистка cookie | Открытый / Авторизованный | `200` |
| `GET` | `/api/auth/me` | Получение профиля текущего пользователя | `user`, `analyst`, `admin` | `200`, `401` |
| `PUT` | `/api/auth/me` | Изменение ФИО и смена пароля | `user`, `analyst`, `admin` | `200`, `400`, `401` |
| `GET` | `/api/incidents/stats` | Сводная статистика для дашборда | `user` (свои), `analyst`, `admin` | `200`, `401` |
| `GET` | `/api/incidents` | Список инцидентов (пагинация, фильтры, поиск, сортировка) | `user` (свои), `analyst`, `admin` | `200`, `401` |
| `GET` | `/api/incidents/:id` | Карточка инцидента + история комментариев | `user` (только свой), `analyst`, `admin` | `200`, `400`, `401`, `403`, `404` |
| `POST` | `/api/incidents` | Создание нового инцидента | `user`, `analyst`, `admin` | `201`, `400`, `401` |
| `PUT` | `/api/incidents/:id` | Обновление инцидента / смена статуса | `user` (свой без статуса), `analyst`, `admin` | `200`, `400`, `401`, `403`, `404` |
| `POST` | `/api/incidents/:id/comments` | Добавление комментария (и статуса для `analyst`/`admin`) | `user` (свой), `analyst`, `admin` | `201`, `400`, `401`, `403`, `404` |
| `DELETE` | `/api/incidents/:id` | Удаление инцидента | `analyst`, `admin` | `200`, `400`, `401`, `403`, `404` |
| `GET` | `/api/admin/users` | Список пользователей (без `password_hash`) | `admin` | `200`, `401`, `403` |
| `PUT` | `/api/admin/users/:id/role` | Изменение роли пользователя | `admin` | `200`, `400`, `403`, `404` |
| `PUT` | `/api/admin/users/:id/status` | Блокировка / разблокировка учётной записи | `admin` | `200`, `400`, `403`, `404` |
| `DELETE` | `/api/admin/users/:id` | Удаление пользователя | `admin` | `200`, `400`, `403`, `404` |
| `GET` | `/api/admin/audit-logs` | Журнал аудита безопасности (алиас `/api/audit-log`) | `admin` | `200`, `401`, `403` |

### Единый формат JSON-ошибок (без утечки стектрейсов)

Все ошибки обрабатываются централизованным middleware `backend/src/middleware/errorHandler.js`:
```json
{
  "error": {
    "code": "FORBIDDEN",
    "message": "Недостаточно прав доступа для выполнения данной операции",
    "status": 403
  }
}
```
Непредвиденные ошибки `500` записываются в `backend/logs/error.log` и таблицу `audit_logs`, а клиенту возвращается только обобщённое сообщение без внутренних путей и текста SQL-запросов.

### Пагинация, фильтрация и сортировка

`GET /api/incidents?page=1&limit=10&search=SQL&level=High&status=Открыт&category=Информационная%20безопасность&sortBy=date&sortOrder=desc`

Ответ:
```json
{
  "data": [ { "id": 2, "title": "Попытка SQL-инъекции...", "isOverdue": false } ],
  "pagination": { "page": 1, "limit": 10, "total": 25, "pages": 3 }
}
```
Параметр `sortBy` проходит проверку по строгому белому списку колонок (`SORT_COLUMNS`), что исключает SQL-инъекции в `ORDER BY`.

---

## 5. Реализация SPA-приложения (Frontend)

SPA-приложение находится в каталоге `frontend/` и взаимодействует с API через относительный базовый путь `baseURL: '/api'` (в `frontend/src/api/client.js`). Благодаря проксированию Nginx такой подход полностью устраняет ошибки **CORS** и **Mixed Content** как на `http://217.71.129.139:6113`, так и на `https://217.71.129.139:6223`.

### Маршрутизация и защита роутов

| Маршрут | Страница | Доступ |
|---|---|---|
| `/login` | Вход в систему | Гости (авторизованных перенаправляет на `/dashboard`) |
| `/register` | Регистрация с проверкой сложности пароля | Гости |
| `/dashboard` | Сводная панель с KPI и графиками распределения | `user`, `analyst`, `admin` |
| `/incidents` | Рабочий журнал с фильтрами, поиском, сортировкой и пагинацией | `user` (свои), `analyst`, `admin` |
| `/incidents/new` | Форма создания инцидента | `user`, `analyst`, `admin` |
| `/incidents/:id` | Карточка досье, Яндекс.Карта, ГОСТ PDF, история комментариев | `user` (свой), `analyst`, `admin` |
| `/incidents/:id/edit` | Редактирование инцидента и смена статуса | `user` (свой открытый), `analyst`, `admin` |
| `/profile` | Личный кабинет и смена пароля | `user`, `analyst`, `admin` |
| `/admin` | Управление пользователями, ролями и просмотр `audit_logs` | Только `admin` |

Компонент `ProtectedRoute` перенаправляет неавторизованных пользователей на `/login`, а при нехватке роли отображает экран `403 — Доступ запрещён`.

### Перехватчики Axios (Interceptors) и обработка ошибок

1. **Request interceptor:** автоматически добавляет заголовок `Authorization: Bearer <accessToken>` ко всем исходящим запросам.
2. **Response interceptor:**
   - При получении `401 Unauthorized` автоматически выполняет `POST /api/auth/refresh` (с очередью `failedQueue` для параллельных запросов), обновляет токены и повторяет исходный запрос; при неудаче очищает сессию, выводит toast-уведомление и выполняет редирект на `/login`.
   - При получении `403 Forbidden`, `429 Too Many Requests` или `5xx` выводит понятное всплывающее уведомление через `ToastContext`.

---

## 6. Механизмы безопасности (JWT, XSS, CSRF, пароли)

### 6.1. Сравнение способов хранения JWT: `localStorage` vs `httpOnly cookies`

| Критерий | `localStorage` | `httpOnly Cookie` |
|---|---|---|
| **Доступ из JavaScript** | Да (`window.localStorage`) | Нет (защищено флагом `HttpOnly`) |
| **Устойчивость к XSS** | Уязвим: при наличии XSS злоумышленник может похитить токен | Высокая: JS не может прочитать cookie |
| **Устойчивость к CSRF** | Высокая: браузер не отправляет токен автоматически, требуется заголовок `Authorization` | Требуется защита: `SameSite=Lax/Strict` + CSRF-токен |
| **Удобство работы с REST API / Swagger** | Высокое (Bearer-заголовок) | Требуется `withCredentials: true` и настройка cookie-доменов |

**Выбранный подход в проекте (гибридная схема):**
- Короткоживущий **Access Token** (TTL `30m`) передаётся в заголовке `Authorization: Bearer <token>`, что защищает мутирующие запросы API от CSRF.
- Долгоживущий **Refresh Token** (TTL `7d`) хранится на клиенте в **`httpOnly; SameSite=Lax; Path=/api/auth` cookie** (и ротируется при каждом обновлении с отзывом старого хеша в таблице `refresh_tokens`), что минимизирует окно компрометации и защищает продление сессии.

### 6.2. Защита от XSS и CSRF
- **От XSS:**
  1. Автоматическое экранирование вывода в React JSX (отказ от `dangerouslySetInnerHTML`).
  2. Серверный детектор `containsXssPayload` + санитизация `sanitizeText` (при попытке передать `<script>`, `onerror=`, `javascript:` API возвращает `400 XSS_DETECTED` и пишет событие в `audit_logs`).
  3. Экранирование HTML-сущностей (`escapeHtml`) при формировании PDF-акта ГОСТ.
  4. Заголовки безопасности Nginx (`Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`) и `helmet` на Express.
- **От CSRF:**
  1. Использование заголовка `Authorization: Bearer` для всех защищённых запросов.
  2. Флаги `httpOnly: true` и `sameSite: 'lax'` на refresh-cookie.
  3. Ограничение разрешённых источников в `CORS_ORIGINS`.

### 6.3. Хеширование паролей и защита от подбора
- Используется библиотека `bcryptjs` с криптографической солью (cost factor `10`).
- Серверная проверка сложности пароля (минимум 8 символов, заглавная и строчная буквы, цифра, спецсимвол).
- `express-rate-limit` ограничивает число попыток на `/api/auth/login` и `/api/auth/register` (15 попыток за 15 минут с одного IP) с фиксацией `AUTH_RATE_LIMITED` в журнале аудита.

---

## 7. Настройка CI/CD и автоматическое тестирование

Файл `.github/workflows/ci.yml` запускается автоматически на каждый `push` и `pull_request` и включает 2 задания:
1. **`backend-tests`:** поднимает сервисный контейнер `postgres:16-alpine`, применяет схему (`npm run db:init`), заполняет начальные данные (`npm run db:seed`) и запускает `npm test` — 20 автотестов Jest + Supertest, проверяющих CRUD, пагинацию, JWT refresh/revocation, RBAC (`401`/`403`), защиту от IDOR, SQLi, XSS, bcrypt-хеш и запись в `audit_logs`.
2. **`frontend-build`:** устанавливает зависимости и собирает production-бандл React через Vite (`npm run build` в `frontend/build`), публикуя готовый артефакт `secops-spa-build` (чтобы не тратить ресурсы 1 GB RAM сервера на сборку).

---

## 8. Деплой на Ubuntu-сервер (1 vCPU, 1 GB RAM за NAT)

### Проброс портов
- `http://217.71.129.139:6113` → внутренний `:80` (Nginx SPA + `/api` proxy)
- `https://217.71.129.139:6223` → внутренний `:443` (Nginx HTTPS с самоподписанным SSL)
- `http://217.71.129.139:6118/docs` → внутренний `:5000` (Backend API / Swagger)

### Вариант А: Облегчённый Docker Compose (`docker-compose.yml`)
Потребление ОЗУ ограничено: PostgreSQL (`256m`, `shared_buffers=64MB`), Backend (`256m`, `--max-old-space-size=256`), Nginx (`64m`). Статика `frontend/build` собирается локально или в CI и монтируется в Nginx read-only.

```bash
# 1. Генерация самоподписанного SSL-сертификата
chmod +x scripts/*.sh
./scripts/generate-ssl.sh ./deploy/ssl 217.71.129.139

# 2. Копирование собранного frontend/build на сервер и запуск стека
docker compose up -d --build
```

### Вариант Б: Нативный запуск через `systemd` + системный Nginx + PostgreSQL
1. Установить PostgreSQL и Nginx, создать БД `secops_db` и пользователя `secops_user`.
2. Скопировать `backend/` в `/opt/secops/backend`, заполнить `.env` (по образцу `.env.example`), выполнить `npm ci --omit=dev`.
3. Скопировать `deploy/systemd/secops-backend.service` в `/etc/systemd/system/` и запустить `systemctl enable --now secops-backend`.
4. Скопировать `frontend/build/*` в `/var/www/secops-spa/`, применить `deploy/nginx/secops.conf` и перезагрузить Nginx.

### Сценарии проверки работоспособности (для скриншотов в отчёт)
1. Открыть `http://217.71.129.139:6113` → автоматический редирект на `/login`.
2. Войти под `user` / `User@1234` → убедиться, что раздел «Администрирование» скрыт, в журнале видны только собственные заявки, создать заявку.
3. Войти под `analyst` / `Analyst@1234` → открыть все инциденты, воспользоваться фильтрами и пагинацией, изменить статус и добавить комментарий, выгрузить PDF-акт ГОСТ для просроченного инцидента.
4. Войти под `admin` / `Admin@1234` → открыть `/admin`, сменить роль тестовому пользователю, просмотреть записи событий в `audit_logs`.
5. Открыть `http://217.71.129.139:6113/api/docs` (или `:6118/docs`) → продемонстрировать Swagger UI и авторизацию по Bearer JWT.

---

## 9. Выводы

В ходе выполнения Лабораторной работы №4 на базе проекта первой лабораторной работы была разработана полноценная защищённая веб-система **SecOps Portal**. Реализован REST API с PostgreSQL, JWT-аутентификацией с ротацией refresh-токенов, трёхролевой моделью доступа, защитой от XSS/CSRF/SQLi/IDOR и журналированием аудита. Клиентская часть на React интегрирована с API через Axios interceptors и прокси Nginx без проблем CORS и Mixed Content. Автоматизированные тесты в GitHub Actions и оптимизированный под 1 ГБ ОЗУ деплой подтверждают готовность решения к промышленной эксплуатации и защите.
