# Запуск на хостинге

Сайт и игровой сервер — одно Node.js-приложение (`server.js`): оно отдаёт страницы из `public/` и держит WebSocket-соединения игроков.

## Что нужно от хостинга

- **Node.js 18 или новее** (рекомендуется 22), или Docker.
- **Постоянно работающий процесс.** Обычный PHP-хостинг и «бессерверные» функции не подойдут: комнаты живут в памяти процесса.
- **Поддержка WebSocket.** У большинства VPS и облачных платформ она есть; за nginx нужны две строки (см. `deploy/nginx.conf`).
- **HTTPS.** Без него не работают «Поделиться», копирование ссылки и установка на домашний экран.
- **Ровно один экземпляр приложения.** Не включайте автомасштабирование на несколько копий: игроки одной комнаты должны попасть на один процесс.

Памяти хватит минимальной: 256–512 МБ.

## Переменные окружения

| Переменная | По умолчанию | Зачем |
|---|---|---|
| `PORT` | `3000` | Порт. Облачные платформы обычно задают его сами. |
| `HOST` | все интерфейсы | `127.0.0.1`, если перед приложением стоит nginx на той же машине. |
| `PUBLIC_URL` | из запроса | Адрес сайта, например `https://games.example.com`. Нужен для превью ссылок в мессенджерах; без него адрес берётся из заголовков запроса. |
| `ROOMS_FILE` | `data/rooms.json` | Куда сохранять комнаты, чтобы перезапуск не обрывал партии. |
| `PERSIST` | включено | `0` — не сохранять комнаты. |
| `PERSIST_INTERVAL_MS` | `20000` | Как часто сохранять комнаты, если что-то изменилось. |

## Вариант 1. Docker (VPS или облако с Docker)

```bash
docker build -t two-player-games .
docker run -d --name games --restart unless-stopped \
  -p 3000:3000 -v games-data:/app/data \
  -e PUBLIC_URL=https://games.example.com \
  two-player-games
```

Том `games-data` хранит комнаты, чтобы они пережили обновление контейнера. Проверка работы: `curl http://localhost:3000/healthz` должен ответить `ok`. В образе уже есть HEALTHCHECK.

Обновление: `git pull`, затем снова `docker build` и пересоздание контейнера. При остановке сервер сохраняет комнаты и закрывает соединения кодом «перезапуск», а клиенты сами переподключаются в свои партии.

## Вариант 2. VPS без Docker (Ubuntu/Debian)

```bash
# Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs nginx

# Код и зависимости (только ws, без Capacitor)
sudo useradd --system --create-home games
sudo git clone https://github.com/psiblades77/durak.git /opt/two-player-games
cd /opt/two-player-games && sudo npm ci --omit=dev
sudo chown -R games:games /opt/two-player-games

# Автозапуск
sudo cp deploy/two-player-games.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now two-player-games

# nginx + HTTPS
sudo cp deploy/nginx.conf /etc/nginx/sites-available/games   # поменяйте домен внутри
sudo ln -s /etc/nginx/sites-available/games /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt-get install -y certbot python3-certbot-nginx && sudo certbot --nginx -d games.example.com
```

Обновление: `cd /opt/two-player-games && sudo -u games git pull && sudo -u games npm ci --omit=dev && sudo systemctl restart two-player-games`.

## Вариант 3. Облачная платформа без Docker

Подойдёт любая платформа для Node.js-приложений с WebSocket: например, Timeweb Cloud Apps, Amvera, Render, Railway или Fly.io.

- **Команда сборки:** `npm ci --omit=dev`
- **Команда запуска:** `npm start`
- **Проверка здоровья:** `/healthz`
- **Экземпляров:** 1
- **Диск** для `data/` подключайте, если платформа его даёт. Без диска приложение работает, просто после перезапуска идущие партии не восстановятся.

## После запуска — чек-лист

1. Откройте сайт по HTTPS. В лобби индикатор должен показать «1 в сети», значит WebSocket работает.
2. Откройте сайт во второй вкладке и сыграйте партию по коду комнаты.
3. `https://ваш-домен/ads.txt` должен открываться — это нужно AdSense.
4. **AdSense:** добавьте домен в кабинете, создайте рекламный блок и впишите его ID в `public/js/app.js`, в `ADS.slots.adLobby`. Пока ID пустой, реклама не показывается.
5. **Политика конфиденциальности** (`public/privacy.html`): добавьте контакт для вопросов о данных (место отмечено комментарием).
6. Проверьте превью ссылки: отправьте ссылку на комнату себе в Telegram — должна появиться карточка с картинкой. Если адрес в превью неправильный, задайте `PUBLIC_URL`.
7. Приложение для iOS подключается к серверу, указанному в его настройках: после запуска пропишите туда адрес сайта.

## Что уже сделано в приложении для продакшена

- **Сжатие.** Текстовые файлы сжимаются brotli и gzip один раз при старте, не на каждый запрос.
- **Кэширование.** К скриптам и стилям в HTML дописывается `?v=<хэш>`, браузер кэширует их на год. После обновления хэш меняется, и посетители сразу получают новую версию без очистки кэша.
- **Заголовки безопасности:** `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, а за HTTPS ещё и HSTS.
- **Надёжность.** Защита от флуда сообщениями и ограничение их размера. Ошибка в одной комнате не роняет сервер. Мёртвые соединения закрываются пингом. Keep-alive настроен под балансировщики.
- **Сохранность партий.** Комнаты сохраняются при остановке и раз в 20 секунд, а после перезапуска восстанавливаются.
