# Игры для двоих — образ для любого хостинга с Docker (VPS, Timeweb Cloud, Render, Railway, Fly.io…)
# Сборка:  docker build -t two-player-games .
# Запуск:  docker run -d --name games -p 3000:3000 -v games-data:/app/data --restart unless-stopped two-player-games
FROM node:22-alpine

ENV NODE_ENV=production \
    PORT=3000 \
    ROOMS_FILE=/app/data/rooms.json

WORKDIR /app

# Сначала только зависимости: слой кэшируется, пока не меняется package-lock.json
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force

COPY server.js ./
COPY src ./src
COPY public ./public

# data/ — сохранённые комнаты (переживают перезапуск); подключите сюда том, чтобы переживали и пересоздание контейнера
RUN mkdir -p /app/data && chown node:node /app/data
USER node

EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/healthz" >/dev/null || exit 1

# node — первый процесс в контейнере: SIGTERM от «docker stop» сохраняет комнаты и закрывает соединения
CMD ["node", "server.js"]
