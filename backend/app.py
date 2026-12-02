import os
import re
from datetime import datetime, timedelta, timezone
from functools import wraps
from urllib.parse import urlparse

from bson import ObjectId
from dotenv import load_dotenv
from flask import Flask, jsonify, request, session
from flask_cors import CORS
from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.errors import DuplicateKeyError, PyMongoError
from werkzeug.security import check_password_hash, generate_password_hash

load_dotenv()

app = Flask(__name__)
app.config.update(
    SECRET_KEY=os.getenv("FLASK_SECRET_KEY"),
    PERMANENT_SESSION_LIFETIME=timedelta(days=7),
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE="Lax",
    SESSION_COOKIE_SECURE=os.getenv("SESSION_COOKIE_SECURE", "false").lower() == "true",
)

allowed_origins = [
    origin.strip()
    for origin in os.getenv(
        "FRONTEND_ORIGINS",
        "http://127.0.0.1:5500,http://localhost:5500,"
        "http://127.0.0.1:8765,http://localhost:8765,"
        "http://127.0.0.1:8873,http://localhost:8873",
    ).split(",")
    if origin.strip()
]
CORS(app, resources={r"/api/*": {"origins": allowed_origins}}, supports_credentials=True)

mongo_client = None
indexes_ready = False


class RuntimeConfigurationError(Exception):
    pass


def get_db():
    global mongo_client, indexes_ready
    mongo_uri = os.getenv("MONGODB_URI")
    database_name = os.getenv("MONGODB_DATABASE", "snapconnect")
    if not mongo_uri:
        raise RuntimeConfigurationError("Set MONGODB_URI in backend/.env.")
    if mongo_client is None:
        mongo_client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000, tz_aware=True)
    database = mongo_client[database_name]
    if not indexes_ready:
        database.users.create_index("email", unique=True)
        database.stories.create_index([("expires_at", ASCENDING), ("created_at", DESCENDING)])
        database.messages.create_index([("sender_id", ASCENDING), ("created_at", DESCENDING)])
        database.messages.create_index([("receiver_id", ASCENDING), ("created_at", DESCENDING)])
        indexes_ready = True
    return database


def current_user_required(handler):
    @wraps(handler)
    def wrapped(*args, **kwargs):
        user_id = session.get("user_id")
        if not user_id or not ObjectId.is_valid(user_id):
            session.clear()
            return jsonify({"error": "Login required."}), 401
        user = get_db().users.find_one({"_id": ObjectId(user_id)})
        if user is None:
            session.clear()
            return jsonify({"error": "Login required."}), 401
        request.current_user = user
        return handler(*args, **kwargs)

    return wrapped


def json_body():
    value = request.get_json(silent=True)
    return value if isinstance(value, dict) else {}


def public_user(user):
    return {
        "id": str(user["_id"]),
        "email": user["email"],
        "display_name": user.get("display_name", ""),
    }


def isoformat(value):
    return value.astimezone(timezone.utc).isoformat() if value.tzinfo else value.replace(tzinfo=timezone.utc).isoformat()


@app.before_request
def require_session_secret():
    if request.path.startswith("/api/") and not app.secret_key:
        return jsonify({"error": "Set FLASK_SECRET_KEY in backend/.env before using the API."}), 503
    return None


@app.errorhandler(RuntimeConfigurationError)
def handle_configuration_error(error):
    return jsonify({"error": str(error)}), 503


@app.errorhandler(PyMongoError)
def handle_database_error(error):
    app.logger.exception("MongoDB request failed", exc_info=error)
    return jsonify({"error": "Database request failed. Check Atlas connection settings and network access."}), 503


@app.get("/api/health")
def health():
    get_db().command("ping")
    return jsonify({"status": "ok", "service": "SnapConnect API", "database": "connected"})


@app.post("/api/auth/register")
def register():
    data = json_body()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email) or len(email) > 254:
        return jsonify({"error": "Enter a valid email address."}), 400
    if not isinstance(password, str) or len(password) < 8 or len(password) > 128:
        return jsonify({"error": "Password must be between 8 and 128 characters."}), 400

    user = {
        "_id": ObjectId(),
        "email": email,
        "password_hash": generate_password_hash(password),
        "display_name": email.split("@", 1)[0][:40] or "New user",
        "created_at": datetime.now(timezone.utc),
    }
    try:
        get_db().users.insert_one(user)
    except DuplicateKeyError:
        return jsonify({"error": "An account with that email already exists."}), 409

    session.clear()
    session.permanent = True
    session["user_id"] = str(user["_id"])
    return jsonify({"user": public_user(user)}), 201


@app.post("/api/auth/login")
def login():
    data = json_body()
    email = str(data.get("email", "")).strip().lower()
    password = data.get("password", "")
    if not email or not isinstance(password, str):
        return jsonify({"error": "Enter your email and password."}), 400

    user = get_db().users.find_one({"email": email})
    if user is None or not check_password_hash(user["password_hash"], password):
        return jsonify({"error": "Email or password is incorrect."}), 401

    session.clear()
    session.permanent = True
    session["user_id"] = str(user["_id"])
    return jsonify({"user": public_user(user)})


@app.post("/api/auth/logout")
def logout():
    session.clear()
    return jsonify({"message": "Logged out."})


@app.get("/api/me")
@current_user_required
def me():
    return jsonify({"user": public_user(request.current_user)})


@app.get("/api/profile")
@current_user_required
def get_profile():
    return jsonify({"profile": public_user(request.current_user)})


@app.patch("/api/profile")
@current_user_required
def update_profile():
    display_name = str(json_body().get("display_name", "")).strip()
    if not display_name or len(display_name) > 40:
        return jsonify({"error": "Display name must be between 1 and 40 characters."}), 400
    get_db().users.update_one(
        {"_id": request.current_user["_id"]},
        {"$set": {"display_name": display_name}},
    )
    return jsonify({"profile": {**public_user(request.current_user), "display_name": display_name}})


def serialize_story(story, display_name):
    return {
        "id": str(story["_id"]),
        "user_id": str(story["user_id"]),
        "display_name": display_name,
        "content": story["content"],
        "image_url": story.get("image_url"),
        "created_at": isoformat(story["created_at"]),
        "expires_at": isoformat(story["expires_at"]),
    }


@app.get("/api/stories")
@current_user_required
def list_stories():
    database = get_db()
    stories = list(
        database.stories.find({"expires_at": {"$gt": datetime.now(timezone.utc)}})
        .sort("created_at", DESCENDING)
        .limit(30)
    )
    user_ids = list({story["user_id"] for story in stories})
    users = database.users.find({"_id": {"$in": user_ids}}, {"display_name": 1})
    names = {user["_id"]: user.get("display_name", "User") for user in users}
    return jsonify({"stories": [serialize_story(story, names.get(story["user_id"], "User")) for story in stories]})


@app.post("/api/stories")
@current_user_required
def create_story():
    data = json_body()
    content = str(data.get("content", "")).strip()
    image_url = str(data.get("image_url", "")).strip() or None
    if not content or len(content) > 240:
        return jsonify({"error": "Story text must be between 1 and 240 characters."}), 400
    if image_url:
        parsed_url = urlparse(image_url)
        if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc or len(image_url) > 2048:
            return jsonify({"error": "Image URL must be a valid HTTP or HTTPS URL."}), 400

    now = datetime.now(timezone.utc)
    story = {
        "_id": ObjectId(),
        "user_id": request.current_user["_id"],
        "content": content,
        "image_url": image_url,
        "created_at": now,
        "expires_at": now + timedelta(hours=24),
    }
    get_db().stories.insert_one(story)
    return jsonify({"story": serialize_story(story, request.current_user.get("display_name", "User"))}), 201


@app.delete("/api/stories/<story_id>")
@current_user_required
def delete_story(story_id):
    if not ObjectId.is_valid(story_id):
        return jsonify({"error": "Invalid story ID."}), 400
    result = get_db().stories.delete_one(
        {"_id": ObjectId(story_id), "user_id": request.current_user["_id"]}
    )
    if result.deleted_count == 0:
        return jsonify({"error": "Story not found or you do not own it."}), 404
    return jsonify({"message": "Story deleted."})


def serialize_message(message, user_id):
    other_user_id = message["receiver_id"] if message["sender_id"] == user_id else message["sender_id"]
    return {
        "id": str(message["_id"]),
        "sender_id": str(message["sender_id"]),
        "receiver_id": str(message["receiver_id"]),
        "other_user_id": str(other_user_id),
        "content": message["content"],
        "created_at": isoformat(message["created_at"]),
    }


@app.get("/api/messages")
@current_user_required
def list_messages():
    user_id = request.current_user["_id"]
    messages = list(
        get_db().messages.find({"$or": [{"sender_id": user_id}, {"receiver_id": user_id}]})
        .sort("created_at", DESCENDING)
        .limit(50)
    )
    return jsonify({"messages": [serialize_message(message, user_id) for message in messages]})


@app.post("/api/messages")
@current_user_required
def create_message():
    data = json_body()
    receiver_id = str(data.get("receiver_id", "")).strip()
    content = str(data.get("content", "")).strip()
    if not ObjectId.is_valid(receiver_id):
        return jsonify({"error": "Enter a valid recipient account ID."}), 400
    receiver_object_id = ObjectId(receiver_id)
    sender_id = request.current_user["_id"]
    if receiver_object_id == sender_id:
        return jsonify({"error": "You cannot message yourself."}), 400
    if not content or len(content) > 1000:
        return jsonify({"error": "Message must be between 1 and 1000 characters."}), 400

    database = get_db()
    if database.users.find_one({"_id": receiver_object_id}, {"_id": 1}) is None:
        return jsonify({"error": "Recipient account was not found."}), 404
    message = {
        "_id": ObjectId(),
        "sender_id": sender_id,
        "receiver_id": receiver_object_id,
        "content": content,
        "created_at": datetime.now(timezone.utc),
    }
    database.messages.insert_one(message)
    return jsonify({"message": serialize_message(message, sender_id)}), 201


@app.errorhandler(404)
def not_found(_error):
    return jsonify({"error": "Endpoint not found."}), 404


if __name__ == "__main__":
    app.run(
        host="0.0.0.0",
        port=int(os.getenv("PORT", "5000")),
        debug=os.getenv("FLASK_DEBUG", "false").lower() == "true",
    )
