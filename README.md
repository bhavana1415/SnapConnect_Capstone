# SnapConnect

SnapConnect is a responsive, full-stack social web application for sharing short-lived stories and sending direct messages. It uses Supabase Authentication and PostgreSQL for persistent data, with a Flask API that validates signed-in users.

**Project category:** Full Stack Web-Based Project  
**AI integration:** Not applicable; this project does not use an AI model or AI API.

> SnapConnect is an educational social app. It is not affiliated with or an implementation of Snapchat.

## Problem statement

Students need a simple, accessible way to share moment-based updates and communicate with peers. SnapConnect provides authenticated profiles, expiring stories, and private one-to-one messages in a single responsive application.

## Objectives

- Provide email/password registration, login, session persistence, and logout.
- Store and retrieve profiles, stories, and messages in an online Supabase PostgreSQL database.
- Enforce account ownership and message privacy with PostgreSQL Row Level Security (RLS).
- Provide a Flask API that validates Supabase access tokens.
- Offer a usable interface on desktop and mobile browsers.

## Features

- Register and log in using Supabase Auth.
- Maintain a signed-in browser session and log out.
- Create and edit a display name.
- Copy your account ID and jump between friends, stories, and chat from the signed-in navigation.
- Capture a photo with the device camera or choose an image from the gallery, preview it, add a caption, and share it as a 24-hour Snap.
- Upload photos to a private Supabase Storage bucket; signed URLs are created only for active stories.
- Browse, refresh, and delete your own stories; stories expire after 24 hours.
- React to active stories with emoji; each user can change or remove their own reaction.
- Send friend requests using an account ID, accept incoming requests, and message accepted friends from the friend list.
- Send direct messages to another registered user's account ID, delete your own messages, and receive inbox updates in real time.
- Validate the current session against the Flask API.
- Responsive layout, form validation, and visible success/error messages.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | HTML5, CSS3, JavaScript, Supabase JavaScript client v2 |
| Backend | Python 3.10+, Flask, Flask-CORS, python-dotenv, Supabase Python client |
| Authentication | Supabase Auth (email/password; access-token validation) |
| Database and media | Supabase PostgreSQL, Supabase Storage, and RLS |

## Architecture

### Frontend

`frontend/index.html` contains the accessible login/registration forms and authenticated application view. `frontend/style.css` provides responsive styling, and `frontend/app.js` handles validation, auth sessions, and data operations. The Supabase JavaScript client talks to Supabase Auth and PostgREST using the public anon key and the signed-in user's access token. Database operations are guarded by RLS; no service-role key is used in the browser.

### Backend

`backend/app.py` provides a Flask REST API. The frontend sends the current Supabase access token as a Bearer token to `GET /api/me`. Flask validates the token with Supabase Auth and returns the authenticated user identity. The browser also uses Supabase's authenticated PostgREST API for data operations; RLS is the authorization boundary for those operations.

### Supabase database integration

Supabase PostgreSQL is the online source of truth. Run `supabase/schema.sql` in the Supabase SQL Editor to create the tables, indexes, and RLS policies. The script also creates the private `snap-media` Storage bucket. Photo uploads are restricted to each user's own folder; authenticated users can read an image only while an active story references it. The frontend creates short-lived signed URLs for display. The client must be configured with the project's URL and public anon key.

## Database schema

| Table | Purpose | Access rules |
| --- | --- | --- |
| `profiles` | Display name and update timestamp for each auth user | Authenticated users can read profiles; users can insert/update their own row |
| `stories` | Caption, optional external image URL or private Storage path, creation and expiration timestamps | Signed-in users can read active stories; each user can create/delete only their own |
| `friendships` | Pending or accepted friend requests between profiles | Participants can view/remove; requester creates pending requests; recipient can accept |
| `story_reactions` | One emoji reaction per user per story | Authenticated users can read active-story reactions; users can create/change/delete their own |
| `messages` | Sender, recipient, message text, and timestamp | Only sender/recipient can read; sender can create/delete only their own messages |

Primary/foreign keys bind rows to `auth.users`. RLS is enabled on all application tables and Storage objects. The `no_self_message` constraint rejects messages sent to the same account.

## Authentication and authorization

Supabase Auth handles account registration, password login, persisted sessions, and logout. The frontend sends the signed-in user's access token to Flask. Flask validates it with Supabase before returning identity details. PostgREST requests use the same user session; RLS enforces per-user write ownership and message visibility. No role-based application roles are currently needed.

For a classroom demo, either confirm registration emails or configure Supabase Auth email confirmation according to the instructor's requirements. Do not disable confirmation on a production deployment without an explicit security decision.

## API endpoints

Base URL locally: `http://127.0.0.1:5000`

### `GET /api/health`

Public liveness endpoint.

```json
{"status":"ok","service":"SnapConnect API"}
```

### `GET /api/me`

Requires `Authorization: Bearer <supabase_access_token>`. Returns `200` with the verified user ID and email, or `401` if the token is missing, invalid, or expired.

```json
{"id":"<auth-user-uuid>","email":"student@example.com","message":"Authenticated successfully"}
```

Unknown routes return `404` JSON. The frontend uses this endpoint when opening the authenticated dashboard and reports if the backend cannot be reached.

## Project folder structure

```text
SnapConnect_Capstone/
├── backend/
│   ├── .env.example
│   ├── app.py
│   ├── requirements.txt
│   └── test_app.py
├── frontend/
│   ├── app.js
│   ├── config.js
│   ├── index.html
│   └── style.css
├── supabase/
│   └── schema.sql
├── render.yaml
├── screenshots/
│   └── login.png
├── .gitignore
└── README.md
```

## Installation and setup

### 1. Configure Supabase

1. Create a Supabase project.
2. In **SQL Editor**, run the full `supabase/schema.sql`.
3. In **Project Settings → API**, copy the project URL and public anon key.
4. Configure Auth email confirmation and allowed redirect URLs for your local/deployed frontend as appropriate.

### 2. Configure and run the Flask API (Windows PowerShell)

From the repository root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Keep `.env` private; never commit credentials. Start the API:

```powershell
python app.py
```

The API listens on `http://127.0.0.1:5000`. `FRONTEND_ORIGINS` is a comma-separated CORS allowlist; add the exact origin/port used by your frontend server if it differs from the defaults.

### 3. Configure and run the frontend

Set the project URL and public anon/publishable key in `frontend/config.js` if they differ from the configured project. The app selects the local Flask API on port 5000 while served from port 5500, and otherwise uses its current origin. The anon key is designed for browser use; RLS must remain enabled. Never place a service-role key in this file.

In another terminal, from the repository root:

```powershell
python -m http.server 5500
```

Open `http://127.0.0.1:5500/frontend/`. The Supabase JS client is loaded from jsDelivr, so the browser needs internet access.

### 4. Verify the app

Run the backend route smoke tests from the repository root:

```powershell
python -m unittest discover -s backend -p "test_*.py"
```

1. Register a test account and complete email confirmation if enabled.
2. Log in and confirm the dashboard reports **Backend connected**.
3. Save a profile name, capture a photo or select one from the gallery, share it as a story, and delete your own story.
4. Register a second test account; copy its account ID and send a message to it.
5. Log into the second account and verify the inbox shows the message.
6. Confirm a user cannot delete another user's story and cannot read messages that do not involve them.

Camera capture requires browser permission and a secure context (HTTPS or localhost). Gallery selection works through the device file picker. Photo uploads accept JPG, PNG, or WebP up to 10 MB.

## Environment variables

`backend/.env`:

| Variable | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Public anon/publishable key used by the backend to validate sessions |
| `FRONTEND_ORIGINS` | Comma-separated browser origins allowed by Flask CORS |
| `FLASK_DEBUG` | Enable Flask debug mode only for local development |
| `PORT` | Optional host-provided port; defaults to `5000` |

`frontend/config.js`:

| Setting | Purpose |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL |
| `SUPABASE_ANON_KEY` | Public anon/publishable key; database access remains protected by RLS |
| `API_BASE_URL` | Automatically resolves to the local Flask API or the current origin; may be overridden with `window.SNAPCONNECT_API_BASE_URL` |

Never commit `.env`, passwords, or a Supabase service-role/secret key. Rotate any credential that is accidentally exposed.

## Application screenshots

![SnapConnect login and registration screen](screenshots/login.png)

This screenshot shows the application's login/registration page. Add authenticated feature screenshots after testing with demo accounts; do not include personal data, email addresses, access tokens, or secrets.

## Deployment

`render.yaml` defines a single Render web service that serves the frontend and Flask API from the same HTTPS origin. To deploy:

1. Push this repository to GitHub and create a Render Blueprint from it.
2. Provide `SUPABASE_URL` and `SUPABASE_ANON_KEY` when Render requests the unsynchronized environment variables. Use the public anon/publishable key, never a service-role key.
3. Add the deployed origin to the Supabase Auth **Site URL** and allowed redirect URLs. This project's current production origin is already configured.
4. Verify the deployed root page, `/api/health`, registration, login, camera/gallery upload, and RLS-protected operations.

The app uses its deployed origin for the Flask API automatically. For a separate frontend/API deployment, set `window.SNAPCONNECT_API_BASE_URL` before loading `config.js` and add the frontend origin to `FRONTEND_ORIGINS`.

- **Live app:** https://snapconnect-capstone.onrender.com
- **Health check:** https://snapconnect-capstone.onrender.com/api/health
The current Render service is on the Free plan and may take 50 seconds or more to respond after inactivity. The health check and public login page have been verified; authenticated signup, camera uploads, and social workflows still need a signed-in test account.

## AI integration

Not applicable. SnapConnect is categorized as a **Full Stack Web-Based Project**, not an AI Integration-Based Project.

## Future enhancements

- Automatically remove expired story images from Supabase Storage.
- Add video capture and story playback.
- Add dedicated conversation views and message search.
- Add reporting, moderation, and account deletion workflows.
- Add automated integration tests and deployment pipelines.

## References and documentation

- Supabase documentation: https://supabase.com/docs
- Supabase JavaScript client: https://supabase.com/docs/reference/javascript
- Supabase Auth: https://supabase.com/docs/guides/auth
- Supabase Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security
- Flask documentation: https://flask.palletsprojects.com/
- Flask-CORS documentation: https://flask-cors.readthedocs.io/
- Python documentation: https://docs.python.org/3/
