# Smart Attendance Management System

Multi-tenant Smart Attendance Management System built as a React + TypeScript SPA frontend (`src/`) and a Node.js + Express + MongoDB/Mongoose TypeScript modular monolith backend (`backend/`), covering all four functional modules:

1. **Module 1**: Authentication, `HttpOnly` Sessions + CSRF, Tenant Configuration, Role-Based Access Control (`admin`, `faculty`), Security Audit Trail
2. **Module 2**: Academic Setup (Academic Periods, Classes & Divisions, Subjects)
3. **Module 3**: Faculty Management, CSV Import, and Active Teaching Assignments
4. **Module 4**: Student Roster Management, Lecture Attendance Recording/Corrections, Reporting/Oversight, Backup Export, and Support Tickets

## Local Development

### 1. Backend (`backend/`)

```bash
cd backend
npm install
cp .env.example .env
npm run dev
```

When `MONGODB_URI` points to `127.0.0.1` / `localhost` and no global `mongod` service is running, `npm run dev` automatically starts a persistent local MongoDB instance (`backend/.data/mongo`), runs index migrations (`001`–`004`), seeds baseline data if empty, and starts the API on `http://localhost:4000` (`/api/v1/*`, `/health`, `/health/ready`).

If using an external MongoDB / Atlas URI in `backend/.env`, run:

```bash
npm run db:migrate
npm run db:seed
npm run dev:raw
```

### 2. Frontend (repository root)

```bash
npm install
npm run dev
```

The Vite dev server runs on `http://localhost:5173` and proxies `/api/*` requests to `http://localhost:4000` (`vite.config.ts`).

### Baseline Seed Credentials (Development / Demo)

Running `npm run db:seed` inside `backend/` creates tenant `INST-UNIV-01` with:

- **Admin**: `admin.james.thornton@college.edu` / `admin2026`
- **Faculty (Active)**: `prof.elena.vance@college.edu` (`FAC-101`), `prof.marcus.chen@college.edu` (`FAC-102`), `prof.priya.nair@college.edu` (`FAC-103`) — password `campus2026`
- **Faculty (Deactivated)**: `prof.arjun.mehta@college.edu` (`FAC-104`)

## Verification Commands

### Frontend

```bash
npm run typecheck
npm run build
```

### Backend

```bash
cd backend
npm run format:check
npm run typecheck
npm run lint
npm run build
npm test
```

## Production Build & Deployment

1. **Database**: Provision a MongoDB replica set (recommended for native multi-document atomic session transactions; standalone fallback is included). Run `cd backend && npm run db:migrate`.
2. **Backend**:
   - Set environment variables (`NODE_ENV=production`, `MONGODB_URI`, `CORS_ORIGIN`, `AUTH_COOKIE_SECURE=true` over HTTPS, `PORT=4000`).
   - Build & start: `npm ci && npm run build && npm start`.
   - Configure reverse proxy / load balancer readiness probes to `GET /health/ready`.
3. **Frontend**:
   - If served on the same domain via reverse proxy routing `/api` to the backend, run `npm ci && npm run build` and serve `dist/` with SPA fallback (`index.html`).
   - If served from a separate origin, build with `VITE_API_BASE_URL=https://api.yourdomain.com/api/v1` and set `CORS_ORIGIN` accordingly (note cookie `SameSite=Lax` works best on same-site subdomains or same-origin `/api` proxy).

See [`backend/README.md`](./backend/README.md) and [`docs/`](./docs/) for full architecture and endpoint documentation.
