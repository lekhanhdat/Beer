import os
import unittest
from contextlib import nullcontext
from unittest.mock import patch

import psycopg

from app import app, init_db


class InventoryAPI(unittest.TestCase):
    def setUp(self):
        self.config = patch.dict(app.config, APP_PASSWORD="", DATABASE_URL=None)
        self.config.start()
        self.addCleanup(self.config.stop)
        self.client = app.test_client()
        self.path = "/api/inventory"
        self.data = {
            "version": 3,
            "products": [{"id": "p", "name": "Bia", "initialStock": 1, "active": True,
                          "initialDate": "2026-01-01", "baseUnit": "bottle", "packSize": 28}],
            "transactions": [{"id": "t", "type": "out", "operator": "An", "note": "",
                              "date": "2026-02-01", "items": [
                                  {"productId": "p", "quantity": 28, "unit": "bottle"}]}],
            "reviews": [],
        }

    def put(self, revision=0):
        return self.client.put(self.path, json={"data": self.data, "revision": revision})

    def test_access(self):
        for path in ("/.env", "/static/../.env", "/app.py", "/schema.sql"):
            self.assertEqual(self.client.get(path).status_code, 404)
        self.assertEqual(self.client.get(self.path, headers={"Host": "external.test"}).status_code, 403)
        self.assertEqual(self.client.get(self.path, environ_base={"REMOTE_ADDR": "192.0.2.1"}).status_code, 403)
        app.config["APP_PASSWORD"] = "test-only"
        self.assertEqual(self.client.get(self.path).status_code, 401)
        self.assertEqual(self.put().status_code, 401)
        with self.client.get("/", auth=("kho", "test-only")) as response:
            self.assertEqual(response.status_code, 200)

    def test_unavailable(self):
        for response in (self.client.get(self.path), self.put()):
            self.assertEqual(response.status_code, 503)
            self.assertIn("cơ sở dữ liệu", response.json["error"])

    def test_invalid(self):
        self.assertEqual(self.client.put(self.path, data="{}").status_code, 415)
        self.assertEqual(self.client.put(self.path, json={}).status_code, 400)
        self.assertEqual(self.put(False).status_code, 400)
        item = self.data["transactions"][0]["items"][0]
        for key, value in (("quantity", 29), ("quantity", True), ("quantity", -1),
                           ("productId", "missing"), ("unit", "can")):
            with patch.dict(item, {key: value}):
                self.assertEqual(self.put().status_code, 400)

    @unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "requires a direct test connection")
    def test_round_trip(self):
        with psycopg.connect(os.environ["TEST_DATABASE_URL"]) as db:
            db.execute("SET LOCAL search_path TO pg_temp")
            with patch("app.connect", lambda: nullcontext(db)):
                init_db()
                self.assertEqual(self.put().json, {"revision": 1})
                init_db()
                self.assertEqual(self.client.get(self.path).json, {"revision": 1, "data": self.data})
                self.data["transactions"].clear()
                self.assertEqual(self.put().status_code, 409)
                self.assertEqual(self.put(1).status_code, 200)
                self.assertEqual(self.client.get(self.path).json["data"], self.data)
            db.rollback()
