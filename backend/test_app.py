import unittest
from unittest.mock import patch

from backend.app import app


class SnapConnectRouteTests(unittest.TestCase):
    def setUp(self):
        self.client = app.test_client()

    def test_root_serves_frontend(self):
        response = self.client.get("/")

        try:
            self.assertEqual(response.status_code, 200)
            self.assertIn(b"SnapConnect", response.data)
        finally:
            response.close()

    def test_frontend_assets_are_served(self):
        for path in ("/app.js", "/config.js", "/style.css"):
            with self.subTest(path=path):
                response = self.client.get(path)
                try:
                    self.assertEqual(response.status_code, 200)
                finally:
                    response.close()

    def test_health_endpoint(self):
        response = self.client.get("/api/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json()["status"], "ok")

    def test_me_requires_a_bearer_token(self):
        response = self.client.get("/api/me")

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json()["error"], "Missing Bearer access token")

    @patch("backend.app.get_supabase")
    def test_me_rejects_unverifiable_bearer_token(self, get_supabase):
        get_supabase.return_value.auth.get_user.side_effect = RuntimeError("private validation detail")

        response = self.client.get(
            "/api/me",
            headers={"Authorization": "Bearer invalid-token"}
        )

        self.assertEqual(response.status_code, 401)
        self.assertEqual(response.get_json()["error"], "Invalid or expired access token")
        self.assertNotIn(b"private validation detail", response.data)

    @patch("backend.app.get_supabase")
    def test_me_logs_only_sanitized_auth_failure_category(self, get_supabase):
        get_supabase.return_value.auth.get_user.side_effect = RuntimeError(
            "Invalid API key: private validation detail"
        )

        with self.assertLogs("backend.app", level="WARNING") as captured:
            self.client.get(
                "/api/me",
                headers={"Authorization": "Bearer invalid-token"}
            )

        self.assertIn("category=api_key", captured.output[0])
        self.assertNotIn("private validation detail", captured.output[0])


if __name__ == "__main__":
    unittest.main()
