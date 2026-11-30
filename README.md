# SHREYCRAFT Portfolio Backend

Standalone Node.js + Express REST API for the **SHREYCRAFT** portfolio website (`https://shreycraft.online`).

## Features

- **Dual database engine**: Built-in SQLite (`node:sqlite` with WAL mode, zero native compilation) by default, or MongoDB when `MONGODB_URI` is configured.
- **Protected Admin Authentication**: Salted `scrypt` password hashing, HMAC-SHA256 signed JWT tokens stored in `HttpOnly` cookies (with automatic `SameSite=None; Secure` for cross-origin HTTPS and `Bearer` header support), token revocation on password change, and brute-force rate limiting.
- **Database Seeder**: Boot-time automatic seeding for the initial admin account and showcase projects, plus CLI seeder (`npm run seed` / `npm run seed:all`).
- **Contact & Inquiry Pipeline**: Public `POST /api/inquiries` with validation, sanitization, spam honeypot trap, rate limiting, and optional SMTP email notifications via `nodemailer`, paired with protected admin endpoints for filtering, status workflow (`New`, `Reviewed`, `Replied`), notes, KPI stats, CSV export (with formula-injection protection), and deletion.
- **Portfolio CMS Endpoints**: `GET /api/portfolio` and `GET/POST/PATCH/DELETE /api/projects` serving SHREYCRAFT projects, engagement packages, and FAQs.

## Quick Start

```bash
npm install
cp .env.example .env   # On Windows PowerShell: Copy-Item .env.example .env
npm run seed           # Seeds admin user and portfolio projects
npm run dev            # Starts API server with file watching on http://localhost:3001
```

Production start:

```bash
npm start
```

Run the automated test suite:

```bash
npm test
```

## Scripts

| Command | Description |
| --- | --- |
| `npm start` | Start the backend server (`src/server.js`) |
| `npm run dev` | Start in watch mode (`node --watch`) |
| `npm run seed` | Upsert admin credentials from `.env` and seed default projects |
| `npm run seed:all` | Same as `seed`, plus sample inquiries if `inquiries` is empty |
| `npm test` | Run `node --test` unit and integration suite |

## API Endpoints

### Public
- `GET /` — API service discovery metadata
- `GET /api/health` — Database health check (`{ ok, status, database, uptimeSeconds, timestamp }`)
- `GET /api/portfolio` — Site metadata, project types, statuses, published projects, packages, and FAQs
- `GET /api/projects` — Published showcase projects
- `POST /api/inquiries` — Submit a new project inquiry (`{ name, email, phone?, projectType?, message }`)
- `GET /api/auth/me` — Check current admin session (`{ authenticated, admin }`)
- `POST /api/auth/login` — Sign in with `{ email, password }`
- `POST /api/auth/logout` — Clear session cookie

### Protected (Admin Cookie or `Authorization: Bearer <token>`)
- `POST /api/auth/change-password` — Rotate admin password (`{ currentPassword, newPassword }`)
- `GET /api/inquiries` — List inquiries (supports `?status=`, `?q=`, `?limit=`, `?offset=`)
- `GET /api/inquiries/stats` — Summary counts by status and project type
- `GET /api/inquiries/export` — Download inquiries as CSV
- `GET /api/inquiries/:id` — Fetch a single inquiry
- `PATCH /api/inquiries/:id` — Update `status` (`New` | `Reviewed` | `Replied`) and/or `adminNotes`
- `DELETE /api/inquiries/:id` — Delete an inquiry
- `POST /api/projects`, `PATCH /api/projects/:id`, `DELETE /api/projects/:id` — Manage showcase projects

## Connecting the Frontend (`shreycraft.online`)

1. **Local Development**: Point Vite's `/api` proxy in the frontend's `vite.config.js` to `http://127.0.0.1:3001` and ensure `CORS_ORIGIN` includes `http://localhost:5173`.
2. **Production (`https://shreycraft.online`)**: Deploy this backend (Node 22.5+ or Docker) behind HTTPS, set a strong 64-char `AUTH_SECRET`, set `NODE_ENV=production`, and include `https://shreycraft.online,https://www.shreycraft.online` in `CORS_ORIGIN`. Route `/api/*` from Vercel rewrites or set the frontend API base URL to your deployed backend origin.
