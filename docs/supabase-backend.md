# Backend on Supabase Edge Functions

The API (`backend/app.js`) runs in two places from the same code:
`backend/server.js` (Render, local PC) and `backend/edge.js` (Supabase).

Live address: `https://uozlwalrvfjczotvgvqo.supabase.co/functions/v1/backend`

## Deploy

Pushing to `main` does NOT deploy the Supabase copy. From the project folder:

    cd backend
    npm ci
    npm test
    npm run build:edge
    cd ..
    npx supabase functions deploy backend --project-ref uozlwalrvfjczotvgvqo --use-api

## First time only

1. Run `backend/migrations/2026-12-25_server_state.sql` in the SQL editor.
2. Set the secrets from `backend/.env`: YOUTUBE_API_KEY, WHATSAPP_*,
   CLOUDINARY_* and any WEBAUTHN_* / CLOUDINARY_GALLERY_FOLDER set on Render.
   SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.

## Switching the website over (and back)

Change `VITE_API_BASE_URL` in `frontend/.env.production` and push:

- Supabase: the live address above
- Render: `https://beats-infinity-backend.onrender.com`

Then point the keep-alive pings (`.github/workflows/keep-alive.yml` and
cron-job.org) at the new address + `/health`. They still matter: a free
Supabase project pauses after a period without use.
