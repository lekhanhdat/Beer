"""Kho Bia – one private ledger served from the same origin as its UI."""

import os
from hmac import compare_digest
from pathlib import Path

import psycopg
from dotenv import load_dotenv
from flask import Flask, request, send_file
from psycopg.types.json import Jsonb
from waitress import serve

from inventory import validate

ROOT = Path(__file__).resolve().parent
load_dotenv(ROOT / ".env", interpolate=False)
app = Flask(__name__)
app.config.update(
    DATABASE_URL=os.getenv("DATABASE_URL"),
    APP_PASSWORD=os.getenv("APP_PASSWORD", ""),
    MAX_CONTENT_LENGTH=24 * 1024 * 1024,
)
app.json.ensure_ascii = False
app.json.sort_keys = False


def connect():
    url = app.config["DATABASE_URL"]
    if not url:
        raise psycopg.OperationalError()
    return psycopg.connect(url, connect_timeout=10, prepare_threshold=None)


def init_db():
    with connect() as db:
        db.execute((ROOT / "schema.sql").read_text(encoding="utf-8"))


@app.before_request
def private_access():
    password = app.config["APP_PASSWORD"]
    if password:
        auth = request.authorization
        if not (auth and auth.type == "basic" and auth.username == "kho"
                and compare_digest((auth.password or "").encode(), password.encode())):
            return "", 401, {"WWW-Authenticate": 'Basic realm="Kho Bia", charset="UTF-8"'}
    elif (request.remote_addr not in ("127.0.0.1", "::1")
          or request.host.split(":")[0] not in ("localhost", "127.0.0.1")
          or request.headers.get("Forwarded") or request.headers.get("X-Forwarded-For")):
        return "", 403
    if request.headers.get("Sec-Fetch-Site") == "cross-site" and request.path.startswith("/api/"):
        return "", 403


@app.after_request
def protect(response):
    response.headers["Cache-Control"] = "no-store"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/")
@app.get("/index.html")
def index():
    return send_file(ROOT / "index.html")


@app.errorhandler(psycopg.Error)
def database_error(_error):
    return {"error": "Không kết nối hoặc lưu được vào cơ sở dữ liệu. Kiểm tra kết nối và thử lại."}, 503


@app.errorhandler(413)
def too_large(_error):
    return {"error": "Dữ liệu vượt giới hạn lưu trữ của ứng dụng."}, 413


@app.get("/api/inventory")
def read_inventory():
    with connect() as db:
        row = db.execute("SELECT revision, data FROM kho_bia WHERE id = 1").fetchone()
        if row is None:
            return {"error": "Chưa khởi tạo sổ kho."}, 503
        return {"revision": row[0], "data": row[1]}


@app.put("/api/inventory")
def save_inventory():
    if not request.is_json:
        return {"error": "Cần gửi dữ liệu JSON."}, 415
    try:
        payload = request.get_json(silent=True)
        revision, data = payload["revision"], payload["data"]
        if type(revision) is not int or not 0 <= revision < 2**53:
            raise ValueError()
        validate(data)
    except (KeyError, TypeError, ValueError, RecursionError):
        return {"error": "Sổ kho không hợp lệ. Kiểm tra danh mục, phiếu, số tồn và mốc xác nhận."}, 400

    with connect() as db:
        row = db.execute(
            """UPDATE kho_bia SET data = %s, revision = revision + 1
               WHERE id = 1 AND revision = %s RETURNING revision""",
            (Jsonb(data), revision),
        ).fetchone()
        if not row:
            return {"error": "Sổ kho đã thay đổi ở tab hoặc thiết bị khác."}, 409
        return {"revision": row[0]}


if __name__ == "__main__":
    host = os.getenv("HOST", "127.0.0.1")
    port = int(os.getenv("PORT", "8765"))
    if host != "127.0.0.1" and not app.config["APP_PASSWORD"]:
        raise SystemExit("Cần đặt APP_PASSWORD trước khi mở truy cập từ mạng.")
    if not app.config["DATABASE_URL"]:
        raise SystemExit("Thiếu DATABASE_URL trong .env.")
    try:
        init_db()
    except psycopg.Error:
        raise SystemExit("Không khởi tạo được sổ kho. Kiểm tra DATABASE_URL, mạng và quyền tạo bảng.") from None
    print(f"Kho Bia - http://{host}:{port}", flush=True)
    serve(app, host=host, port=port)
