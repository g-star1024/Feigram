# Feigrame

Feigrame is a Docker-friendly Telegram web client for fnOS.

Target device from your fnOS box:

- fnOS: 1.1.3106
- CPU: Intel i3-9100T
- Arch: x86_64
- Runtime data: `/vol2/1000/feigrame`
- Default port: `3088`

## Quick Start

```bash
cp .env.example .env
```

Edit `.env`:

```bash
APP_PASSWORD=use-a-long-random-password
TELEGRAM_API_ID=340389518
TELEGRAM_API_HASH=your-api-hash
PUBLIC_BASE_URL=https://your-domain.example
```

Start on fnOS:

```bash
docker compose up -d --build
```

Open:

```text
http://fnos-ip:3088
```

## Public Access

Public access should be HTTPS-only. Recommended options:

- Cloudflare Tunnel
- Nginx Proxy Manager
- fnOS external access or reverse proxy, if available

Keep `APP_PASSWORD` strong. The app stores Telegram sessions under `/vol2/1000/feigrame`.

## Features

- App password gate
- Telegram phone-code login
- Optional two-step password login
- Multiple accounts
- Private chats, groups, and channels
- Chat list
- Message history
- Send text messages
- Search chats and recent messages
- Media download links
- Dark and light modes
- Browser notification permission toggle

## Development

```bash
npm run install:all
npm run dev
```

Frontend dev server:

```text
http://127.0.0.1:5173
```

Backend:

```text
http://127.0.0.1:3088
```
