import os
from functools import wraps
from flask import Flask, jsonify, request, send_from_directory
from flask_cors import CORS
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()
FRONTEND_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "frontend"))
app = Flask(__name__, static_folder=FRONTEND_DIR, static_url_path="")

SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_ANON_KEY = os.getenv("SUPABASE_ANON_KEY")
allowed_origins = os.getenv(
    "FRONTEND_ORIGINS",
    "http://127.0.0.1:5500,http://localhost:5500,"
    "http://127.0.0.1:8873,http://localhost:8873"
).split(",")
CORS(app, resources={r"/api/*": {"origins": [origin.strip() for origin in allowed_origins if origin.strip()]}})

@app.get("/")
def frontend():
    return send_from_directory(FRONTEND_DIR, "index.html")

def get_supabase():
    if not SUPABASE_URL or not SUPABASE_ANON_KEY:
        raise RuntimeError("Set SUPABASE_URL and SUPABASE_ANON_KEY in backend/.env")
    return create_client(SUPABASE_URL, SUPABASE_ANON_KEY)

def require_user(fn):
    @wraps(fn)
    def wrapper(*args, **kwargs):
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return jsonify({"error": "Missing Bearer access token"}), 401
        token = auth.split(" ", 1)[1].strip()
        try:
            user_response = get_supabase().auth.get_user(token)
            user = user_response.user
            if not user:
                return jsonify({"error": "Invalid session"}), 401
            request.current_user = user
        except Exception as error:
            error_message = str(getattr(error, "message", "") or error).casefold()
            if "api key" in error_message or "apikey" in error_message:
                failure_category = "api_key"
            elif "jwt" in error_message or "token" in error_message:
                failure_category = "jwt_or_token"
            else:
                failure_category = "other"
            app.logger.warning(
                "Supabase access-token verification failed "
                "(%s; status=%s; code=%s; category=%s)",
                type(error).__name__,
                getattr(error, "status", None),
                getattr(error, "code", None),
                failure_category
            )
            return jsonify({"error": "Invalid or expired access token"}), 401
        return fn(*args, **kwargs)
    return wrapper

@app.get("/api/health")
def health():
    return jsonify({"status": "ok", "service": "SnapConnect API"})

@app.get("/api/me")
@require_user
def me():
    user = request.current_user
    return jsonify({
        "id": user.id,
        "email": user.email,
        "message": "Authenticated successfully"
    })

@app.errorhandler(404)
def not_found(_):
    return jsonify({"error": "Endpoint not found"}), 404

if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        debug=os.getenv("FLASK_DEBUG", "false").lower() == "true"
    )
