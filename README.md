# SquadPlay — ALLin1Games

Real-time multiplayer party games platform featuring **Ludo**, **Scribbl**, **UNO**, and **Bingo** with server-authoritative fairness, friend lists, team codes, invites, squad chat with emojis, personal direct messages, WebRTC voice chat, AI bots, turn clocks, and leaderboards.

## Tech Stack
- **Backend:** Node.js (`>= 22.5`, built-in `node:sqlite` + `node:crypto`), Express 5, Socket.IO
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, WebRTC, Web Audio API

## Quick Start

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3001` in your browser.

For development with hot reload:
```bash
# Terminal 1
npm run server

# Terminal 2
npm run dev:client
```

## Verification Tests
```bash
node tests/verify.js
```

## Environment Variables
- `PORT` (default `3001`)
- `SQUADPLAY_SECRET` (recommended in production for auth token signing)
- `SQUADPLAY_DB_PATH` (optional custom path for SQLite database, e.g. `/data/squadplay.db`)
