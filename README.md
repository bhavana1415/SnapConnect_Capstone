# SnapConnect

SnapConnect is a responsive social web application for sharing short-lived stories and sending direct messages. It uses a vanilla JavaScript frontend, a Flask REST API, and MongoDB Atlas for persistent data.

**Project category:** Full Stack Web-Based Project  
**AI integration:** Not applicable; this project does not use an AI model or AI API.

> **Assignment compatibility:** This version uses MongoDB Atlas at the student's request. The assignment instructions supplied for this project explicitly require Supabase PostgreSQL, so this version does **not** satisfy that database requirement.

## Project description

SnapConnect provides authenticated profiles, stories that expire after 24 hours, and private one-to-one messages. Registration and login are handled by the Flask API; the API stores password hashes and maintains an HTTP-only session cookie.

## Problem statement

Students need a simple, accessible way to share moment-based updates and communicate with peers. SnapConnect brings profiles, expiring stories, and direct messaging together in a responsive application.

## Objectives

- Provide email/password registration, login, session persistence, and logout.
- Store and retrieve profiles, stories, and messages using an online database.
- Restrict user actions to the signed-in account and message participants.
- Provide a Flask API for server-side validation and database access.
- Support desktop and mobile browsers.

## Features

- Register and log in with email and password.
- Store only password hashes; the browser never receives password hashes.
- Keep login sessions in an HTTP-only cookie.
- View and update a display name.
- Create, browse, refresh, and delete your own stories; stories expire after 24 hours.
- Send direct messages to another user's account ID and read your inbox.
- Validate inputs and display API/database errors.
- Responsive interface and backend health indicator.

## Technology stack

| Area | Technologies |
| --- | --- |
| Frontend | HTML5, CSS3, JavaScript |
| Backend | Python 3.10+, Flask, Flask-CORS, python-dotenv |
| Authentication | Flask session cookie and Werkzeug password hashing |
| Database | MongoDB Atlas, PyMongo |

## Frontend architecture and technologies

`frontend/index.html` contains the login/registration forms and authenticated application view. `frontend/style.css` provides the responsive design. `frontend/app.js` validates form values and calls the Flask REST API using `fetch` with credentials enabled. No database credentials are embedded in frontend files.

## Backend architecture and technologies

`backend/app.py` implements the API, validates request data, hashes passwords, manages signed HTTP-only sessions, and reads/writes MongoDB documents. MongoDB access is performed only on the server. CORS is restricted to the configured frontend origins.

## Database integration

This version uses **MongoDB Atlas**. The API creates indexes for unique user emails, story expiry/listing, and message participant lookups. Collections:

| Collection | Document purpose |
| --- | --- |
| `users` | Normalized email, password hash, display name, creation time |
| `stories` | Owner, content, optional image URL, creation and expiration times |
| `messages` | Sender, recipient, content, and creation time |

MongoDB Atlas is the online source of truth. This project does not use a local database.

### Supabase requirement notice

Supabase integration is **not applicable in this selected version**. Replacing the assignment-mandated Supabase PostgreSQL with MongoDB Atlas means this repository does not meet the stated database-platform requirement.

## Authentication and authorization

Registration and login are handled by Flask. Passwords are hashed with Werkzeug's password-hashing utilities. The server signs a session cookie using `FLASK_SECRET_KEY`; the cookie is HTTP-only and has a seven-day lifetime. The API checks the signed-in user for profile, story, and messaging operations. Story deletion is restricted to the owner, and message reads are restricted to sender/recipient accounts.

Use HTTPS and set `SESSION_COOKIE_SECURE=true` in production. Set a strong, unique `FLASK_SECRET_KEY`; never commit it.

## API endpoints

Local API base URL: `http://127.0.0.1:5000`

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Check API and MongoDB connectivity |
| `POST` | `/api/auth/register` | Register and start a session |
| `POST` | `/api/auth/login` | Authenticate and start a session |
| `POST` | `/api/auth/logout` | Clear the session |
| `GET` | `/api/me` | Return the current authenticated user |
| `GET` | `/api/profile` | Read the current profile |
| `PATCH` | `/api/profile` | Update the display name |
| `GET` | `/api/stories` | List active stories |
| `POST` | `/api/stories` | Create a story |
| `DELETE` | `/api/stories/{story_id}` | Delete an owned story |
| `GET` | `/api/messages` | Read messages involving the current user |
| `POST` | `/api/messages` | Send a message |

Protected routes require the HTTP-only session cookie. Invalid input returns `400`; unauthenticated access returns `401`; missing MongoDB configuration or an unreachable Atlas database returns `503`.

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
├── .gitignore
└── README.md
```

## Installation and setup (Windows PowerShell)

### 1. Configure MongoDB Atlas

1. Create a MongoDB Atlas cluster.
2. Create a database user with a strong password.
3. Configure **Network Access** to allow your development machine's IP address. Avoid `0.0.0.0/0` except for a temporary classroom test.
4. Choose **Connect → Drivers → Python** and copy the connection URI. URL-encode special characters in the database user's password.

### 2. Configure and run the backend

From the project root:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Edit `backend/.env` and set `MONGODB_URI`, `MONGODB_DATABASE`, and a strong `FLASK_SECRET_KEY`. Generate a random secret with:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

Start Flask:

```powershell
python app.py
```

The backend listens on `http://127.0.0.1:5000`. The first API request creates the required indexes.

### 3. Configure and run the frontend

Set `API_BASE_URL` in `frontend/config.js` to the Flask API origin. Run the frontend from another terminal:

```powershell
cd frontend
python -m http.server 5500
```

Open `http://127.0.0.1:5500`. The frontend origin must be listed in `FRONTEND_ORIGINS` in `backend/.env`. Restart Flask after changing `.env`.

### 4. Verify the app

1. Open `/api/health` and confirm MongoDB reports connected.
2. Register a test account, then log out and log back in.
3. Update the display name and create/delete a story.
4. Register a second test account and send a message to its account ID.
5. Confirm the recipient can read the message and a different user cannot.

## Environment variables

`backend/.env`:

| Variable | Purpose |
| --- | --- |
| `MONGODB_URI` | Atlas connection URI; treat it as a secret |
| `MONGODB_DATABASE` | Database name; defaults to `snapconnect` |
| `FLASK_SECRET_KEY` | Strong random key used to sign sessions |
| `FRONTEND_ORIGINS` | Comma-separated allowed browser origins |
| `SESSION_COOKIE_SECURE` | Set `true` for HTTPS deployments |
| `FLASK_DEBUG` | Enable debug mode only during local development |
| `PORT` | Optional host-provided port; defaults to `5000` |

`frontend/config.js` contains `API_BASE_URL`; it must not contain Atlas credentials.

Never commit `.env`, MongoDB usernames/passwords, session keys, or other credentials. Rotate any credential that is accidentally exposed.

## Application screenshots

Capture genuine screenshots after connecting Atlas and running the app. Suggested files:

- `screenshots/login.png`
- `screenshots/dashboard.png`
- `screenshots/stories-and-messages.png`

Use test accounts and avoid exposing real email addresses or other personal data.

## Deployment

No public application deployment is configured yet. Deploy the Flask API to a Python host and the static frontend to a static host. Configure Atlas network access for the backend host, set environment variables in the hosts' secret managers, set `SESSION_COOKIE_SECURE=true`, and configure the exact frontend origin in `FRONTEND_ORIGINS`. Use HTTPS for both services and test registration, login, and CRUD operations after deployment.

## AI integration

Not applicable. SnapConnect is categorized as a **Full Stack Web-Based Project**, not an AI Integration-Based Project.

## Future enhancements

- Add image uploads through object storage.
- Add friend requests, message conversation views, and real-time updates.
- Add account recovery, rate limiting, moderation, and account deletion.
- Add automated integration tests and deployment pipelines.

## References and documentation

- MongoDB Atlas: https://www.mongodb.com/docs/atlas/
- MongoDB Python Driver: https://www.mongodb.com/docs/languages/python/pymongo-driver/current/
- Flask: https://flask.palletsprojects.com/
- Flask-CORS: https://flask-cors.readthedocs.io/
- Werkzeug password hashing: https://werkzeug.palletsprojects.com/en/stable/utils/#module-werkzeug.security
- Python: https://docs.python.org/3/
