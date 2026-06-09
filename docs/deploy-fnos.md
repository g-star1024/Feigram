# Feigrame fnOS Deployment

## 1. Prepare files

Put this project anywhere on fnOS, for example:

```bash
/vol2/1000/feigrame-app
```

Telegram runtime data will be stored at:

```bash
/vol2/1000/feigrame
```

## 2. Create `.env`

Copy `.env.example` to `.env`, then fill in:

```bash
TELEGRAM_API_HASH=your_api_hash
APP_PASSWORD=a-long-random-password
PUBLIC_BASE_URL=https://your-domain.example
```

Do not share `TELEGRAM_API_HASH` publicly.

## 3. Start

```bash
docker compose up -d --build
```

Open:

```text
http://fnos-ip:3088
```

## 4. Public access

For public access, use HTTPS through one of these:

- fnOS built-in external access, if it supports reverse proxying this port.
- Cloudflare Tunnel.
- Nginx Proxy Manager with a domain and TLS certificate.

Do not expose this app on plain HTTP to the internet. Telegram sessions are account credentials.

## 5. Current scope

Implemented first:

- Web login flow with phone code and optional two-step password.
- Multiple saved accounts.
- Private chats, groups, and channels.
- Chat list and message history.
- Send text messages.
- Global chat/message search.
- Media metadata, preview/download endpoints.
- Dark mode.
- Browser notification toggle.

This is an MVP client, not a full Telegram Desktop replacement yet.
