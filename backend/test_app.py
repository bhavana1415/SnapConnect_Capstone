import unittest
from unittest.mock import patch

from app import app


class FakeCollection:
    def __init__(self):
        self.documents = []

    def find_one(self, query):
        return next(
            (
                document
                for document in self.documents
                if all(document.get(key) == value for key, value in query.items())
            ),
            None,
        )

    def insert_one(self, document):
        self.documents.append(document)


class FakeDatabase:
    def __init__(self):
        self.users = FakeCollection()
        self.stories = FakeCollection()
        self.messages = FakeCollection()


class AuthApiTests(unittest.TestCase):
    def setUp(self):
        self.database = FakeDatabase()
        self.database_patch = patch("app.get_db", return_value=self.database)
        self.database_patch.start()
        app.config.update(TESTING=True, SECRET_KEY="test-session-secret")
        self.client = app.test_client()

    def tearDown(self):
        self.database_patch.stop()

    def test_registration_hashes_password_and_starts_session(self):
        response = self.client.post(
            "/api/auth/register",
            json={"email": "Student@Example.com", "password": "valid-pass-123"},
        )

        self.assertEqual(response.status_code, 201)
        self.assertNotIn("password_hash", response.get_json()["user"])
        stored_user = self.database.users.documents[0]
        self.assertNotEqual(stored_user["password_hash"], "valid-pass-123")
        self.assertIn("HttpOnly", response.headers["Set-Cookie"])
        self.assertEqual(self.client.get("/api/me").status_code, 200)

    def test_registration_rejects_short_password(self):
        response = self.client.post(
            "/api/auth/register",
            json={"email": "student@example.com", "password": "short"},
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(self.database.users.documents, [])

    def test_login_rejects_invalid_password(self):
        self.client.post(
            "/api/auth/register",
            json={"email": "student@example.com", "password": "valid-pass-123"},
        )
        self.client.post("/api/auth/logout")

        response = self.client.post(
            "/api/auth/login",
            json={"email": "student@example.com", "password": "incorrect"},
        )

        self.assertEqual(response.status_code, 401)

    def test_protected_endpoint_requires_login(self):
        response = self.client.get("/api/me")

        self.assertEqual(response.status_code, 401)


if __name__ == "__main__":
    unittest.main()
