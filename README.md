JLB — Starter (React + Vite)

This repository contains a minimal scaffold to begin implementing the JLB UI.

Quick start:

1. Install dependencies

```bash
npm install
```

2. Run dev server

```bash
npm run dev
```

Notes:
- The starter includes placeholder components mirroring the wireframes in `wireframes/`.
- Leaflet and react-leaflet are added as dependencies for the map integration.
- Next steps: implement map markers, auto-geocoding, calendar component, auth, and mobile checklist.

Field Mobile Sync (optional backend):
- Set `VITE_FIELD_SYNC_URL` to enable real sync endpoint for field actions.
- Optional auth env vars:
	- `VITE_FIELD_SYNC_TOKEN`
	- `VITE_FIELD_SYNC_API_KEY`
	- `VITE_FIELD_SYNC_AUTH_HEADER` (default: `Authorization`)
	- `VITE_FIELD_SYNC_TENANT` (tenant identifier sent in payload)

Payload sent to backend:
- `integration`, `version`, `tenant`, `sentAt`, `count`, `actions[]`, `meta`
- Each action includes: `eventId`, `eventType`, `occurredAt`, `order`, `worker`, `payload`

If no `VITE_FIELD_SYNC_URL` is configured, app uses mock mode and keeps working locally.

Online Deploy (Vercel):
1. Push project to GitHub.
2. Import repo in Vercel.
3. Build settings:
	- Framework: Vite
	- Build command: npm run build
	- Output directory: dist
4. Add environment variables from `.env.example`.
5. Deploy and open the public URL.

Cloud Backend (Supabase) Setup:
1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. In Vercel (or local `.env`), set:
	- VITE_SUPABASE_URL
	- VITE_SUPABASE_ANON_KEY
4. Optional field sync endpoint config:
	- VITE_FIELD_SYNC_URL
	- VITE_FIELD_SYNC_TOKEN
	- VITE_FIELD_SYNC_API_KEY
	- VITE_FIELD_SYNC_AUTH_HEADER
	- VITE_FIELD_SYNC_TENANT

Production Readiness Checklist (next):
1. Replace localStorage reads/writes with Supabase repositories per module (orders/customers/quotes/field-events).
2. Add authentication mapping between app users and Supabase Auth users.
3. Enable RLS policies by company_id after auth mapping is validated.
4. Add automated backups/export and error monitoring.
5. Add CI checks (build + lint + smoke tests) before deploy.
