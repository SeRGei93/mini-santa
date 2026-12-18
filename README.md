# 🎅 Mini Santa — Telegram Mini App

Self-hosted игра **«Тайный Санта»** в формате Telegram Mini App с уютным новогодним дизайном, вишлистами, правилами исключений пар, анимацией распаковки подарка и анонимным чатом.

## Возможности
- **Вход без регистрации** — автоматическая авторизация через Telegram `initData` (HMAC-SHA256).
- **Комнаты и приглашения** — создание комнат (бюджет, дата обмена, описание) и вход по диплинку `t.me/<bot>/<app>?startapp=room_<CODE>` или коду.
- **Вишлист** — «Что хочу», «Чего не дарить» и до 10 ссылок на конкретные товары (после жеребьёвки заполненный вишлист фиксируется, а пустой можно заполнить один раз — Тайный Санта получит уведомление в боте).
- **Исключения пар** — организатор задаёт запрещённые пары (односторонние или взаимные), алгоритм с бэктрекингом находит валидную жеребьёвку.
- **Распаковка подарка** — анимация открытия подарка с `HapticFeedback`.
- **Анонимный чат** — 2 отдельных канала: *«Подопечному (ты как Санта)»* и *«Моему Санте»* + уведомления от бота в личку.
- **Dev-режим для браузера** — встроенный переключатель 4 тестовых пользователей и кнопка добавления демо-участников.

## Стек
- **Backend + Bot:** Node.js, TypeScript, Fastify, SQLite (`better-sqlite3`), `grammY`, Zod
- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Framer Motion

---

## Локальный запуск (Dev-режим в браузере)

```bash
cp .env.example .env
npm install
npm rebuild better-sqlite3 esbuild
npm test
npm run build
npm start
```

Открой `http://localhost:3000` — вверху появится панель **Dev** для переключения между Алисой, Борисом, Верой и Глебом. Внутри комнаты можно нажать **«[Dev] Добавить демо-участников»**, провести жеребьёвку и проверить распаковку + анонимный чат.

Для разработки с HMR:
```bash
npm run dev:server   # терминал 1
npm run dev:web      # терминал 2
```

---

## Деплой в Dokploy (GHCR-pull, без сборки на сервере)

Как и в `shop-assistant`, сервер Dokploy ничего не компилирует: GitHub Actions собирает `linux/amd64` образ и пушит в `ghcr.io/sergei93/mini-santa`, после чего дёргает вебхук Dokploy.

### 1. Настройка в `@BotFather`
1. `/newbot` → получи `BOT_TOKEN` и `BOT_USERNAME` (без `@`).
2. `/newapp` → выбери бота, укажи короткое имя (например `app`) и URL будущего домена `https://santa.yourdomain.com`.

### 2. GitHub Actions → GHCR
1. Запушь репозиторий в `main` — workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) соберёт `ghcr.io/sergei93/mini-santa:latest` и `sha-<short>`.
2. Если пакет в GHCR приватный — в Dokploy должен быть добавлен Registry `ghcr.io` с PAT (`read:packages`).

### 3. Compose-сервис в Dokploy
1. **Create → Compose** → Provider **GitHub** → `SeRGei93/mini-santa`, ветка `main`, Compose Path: `docker-compose.dokploy.yml`.
2. Вкладка **Environment**:
   ```dotenv
   IMAGE_TAG=latest
   BOT_TOKEN=123456:ABC...
   BOT_USERNAME=your_santa_bot
   MINI_APP_SHORT_NAME=app
   MINI_APP_URL=https://santa.yourdomain.com
   ```
3. Вкладка **Domains**:
   - Host: `santa.yourdomain.com`
   - Service: `app`
   - Path: `/`
   - Container Port: `3000`
   - HTTPS: **Let's Encrypt**
4. Нажми **Deploy**.
5. *(Опционально, для авто-редеплоя при пуше в `main`)* Скопируй **Deploy Webhook URL** из Dokploy и добавь в GitHub репозитории в **Settings → Secrets → Actions → `DOKPLOY_DEPLOY_WEBHOOK`**.

### Откат версии
Чтобы откатиться на конкретный коммит, укажи в Environment `IMAGE_TAG=sha-<short>` и нажми **Deploy**. База SQLite хранится в отдельном volume `santa_data` и переживает пересоздание контейнера.
