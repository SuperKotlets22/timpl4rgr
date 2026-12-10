# SecOps Portal — Система учёта и реагирования на инциденты ИБ

Веб-приложение, разработанное на базе 1-й лабораторной работы (`lab1/public-security-spa`) и закрывающее требования **Лабораторной работы №4** (REST API, SPA, JWT, PostgreSQL, безопасность, CI/CD, деплой) и **РГР** (информационная безопасность, 3 роли RBAC, журналирование `audit_logs`, бэкапы, документация).

## Структура репозитория

```text
timpl4rgr-main/
├── backend/                   # Node.js (Express) REST API + PostgreSQL + Swagger + Jest
│   ├── db/schema.sql          # DDL-схема PostgreSQL (5 таблиц)
│   ├── src/                   # Маршруты, middleware (JWT/RBAC/Error), Swagger, Seed
│   ├── tests/                 # Функциональные и ИБ-тесты (20 сценариев)
│   └── Dockerfile             # Лёгкий образ node:20-alpine
├── frontend/                  # React 18 SPA (RBAC, Axios interceptors, ГОСТ PDF, Яндекс.Карта)
├── deploy/
│   ├── nginx/                 # Конфигурации Nginx (native & Docker, HTTP :80 + HTTPS :443)
│   └── systemd/               # Лёгкий systemd-сервис backend (~50-80 МБ RAM)
├── scripts/
│   ├── generate-ssl.sh        # Генерация самоподписанного SSL-сертификата
│   ├── backup.sh              # Резервное копирование PostgreSQL + логов с ротацией
│   └── restore.sh             # Восстановление БД и логов из архива
├── docs/
│   ├── LAB4_REPORT.md         # Полный отчёт по Лабораторной работе №4
│   └── RGR_DOC.md             # Полная документация РГР (ТЗ, архитектура, ИБ, тесты, сопровождение)
├── .github/workflows/ci.yml   # GitHub Actions CI (PostgreSQL 16 + тесты + сборка SPA)
├── docker-compose.yml         # Лёгкий Docker Compose с лимитами памяти под 1 GB RAM
└── lab1/                      # Исходный архив Лабораторной работы №1 (без изменений)
```

## Демо-учётные записи (создаются автоматически)

| Роль | Логин | Email | Пароль | Права |
|---|---|---|---|---|
| **Администратор** | `admin` | `admin@secops.local` | `Admin@1234` | Пользователи, роли, `audit_logs`, все инциденты |
| **Специалист ИБ** | `analyst` | `analyst@secops.local` | `Analyst@1234` | Все инциденты, смена статусов, комментарии, удаление |
| **Пользователь** | `user` | `user@secops.local` | `User@1234` | Только свои заявки, создание новых инцидентов |

## Инфраструктура деплоя (Ubuntu 1 vCPU / 1 GB RAM за NAT)

- **HTTP (SPA + API proxy):** `http://217.71.129.139:6113` (внутренний порт `80`)
- **HTTPS (SPA + API proxy):** `https://217.71.129.139:6223` (внутренний порт `443`, самоподписанный SSL)
- **Swagger / OpenAPI:** `http://217.71.129.139:6113/api/docs` или напрямую `http://217.71.129.139:6118/docs` (внутренний порт `5000`)

> **Важно для 1 GB RAM:** НЕ запускайте `npm run build` фронтенда непосредственно на сервере — собирайте `frontend/build` локально или скачивайте готовый артефакт `secops-spa-build` из GitHub Actions!

## Быстрый старт на сервере (Docker Compose)

```bash
# 1. Сгенерировать самоподписанный SSL-сертификат
chmod +x scripts/*.sh
./scripts/generate-ssl.sh ./deploy/ssl 217.71.129.139

# 2. Загрузить готовый frontend/build (собранный локально или из GitHub Actions)
# 3. Запустить стек (потребление памяти ~180-220 МБ из 1 ГБ)
docker compose up -d --build
```

## Документация

- [Отчёт по Лабораторной работе №4](docs/LAB4_REPORT.md)
- [Документация РГР (ТЗ, архитектура, ИБ, тестирование, эксплуатация)](docs/RGR_DOC.md)
