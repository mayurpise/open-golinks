# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Open GoLinks is an internal URL shortener service that lets teams create memorable shortlinks (e.g., `go/meet`, `go/jira`). It's a full-stack TypeScript monorepo with a React frontend and Express backend, using MySQL for persistence.

## Development Commands

### Docker (Recommended)
```bash
docker-compose up --build       # Start all services (client, server, db)
docker-compose down             # Stop all services
```

Services available at:
- Dashboard: http://localhost:3000
- API: http://localhost:8080

### Client (in `client/` directory)
```bash
npm run dev       # Start Vite dev server with HMR
npm run build     # TypeScript check + Vite production build
npm run lint      # ESLint
npm run preview   # Preview production build
```

### Server (in `server/` directory)
```bash
npm run dev       # Start with ts-node-dev (hot reload)
npm run build     # Compile TypeScript
npm run start     # Run compiled JS from dist/
```

## Architecture

```
client/                    # React SPA (Vite + TailwindCSS + Framer Motion)
├── src/
│   ├── main.tsx          # Entry point, React Query setup
│   └── App.tsx           # All UI components (Spotlight, LinkCard, CreateModal)

server/                    # Express REST API
├── src/
│   ├── index.ts          # Express setup, redirect handler (GET /:keyword)
│   ├── routes.ts         # API routes (GET/POST/DELETE /api/links)
│   ├── db.ts             # TypeORM DataSource configuration
│   └── entities/
│       └── Link.ts       # Link entity (id, keyword, url, hits, timestamps)
```

## API Endpoints

- `GET /api/links?search={query}` - List/search links (ordered by hits DESC)
- `POST /api/links` - Create link (requires `keyword` and `url`)
- `DELETE /api/links/:id` - Delete link by ID
- `GET /:keyword` - Redirect to URL (core functionality, increments hit counter)

## Data Flow

1. User visits `go/standup`
2. Server queries MySQL for keyword
3. If found: increment hits async + 302 redirect to URL
4. If not found: redirect to dashboard with search query

## Environment Variables

Required for Docker Compose (create `.env` file from `.env.sample`):
```
MYSQL_USER=golinksuser          # default: golinksuser
MYSQL_PASSWORD=golinkpassword   # default: golinkpassword
MYSQL_DATABASE=golinks         # default: golinks
MYSQL_ROOT_PASSWORD=golinkpassword  # default: golinkpassword
SERVER_PORT=8080               # optional, default 8080
CLIENT_PORT=3000               # optional, default 3000
PUBLIC_URL=http://go.eng.cohesity.com  # optional, for production
CLIENT_URL=http://go.eng.cohesity.com  # optional, for production
```

The client uses `VITE_API_URL` which is set automatically in docker-compose.

## Tech Stack

- **Frontend**: React 19, Vite, TypeScript, TailwindCSS v4, Framer Motion, TanStack React Query
- **Backend**: Node.js 18, Express, TypeScript, TypeORM
- **Database**: MySQL 8.0
- **Infrastructure**: Docker Compose

## Key Patterns

- TypeORM with synchronize mode (auto-creates tables in dev)
- React Query for data fetching and caching
- Keyboard shortcuts: Cmd+K / Ctrl+K for Spotlight search
- Glassmorphism UI with backdrop-blur effects
