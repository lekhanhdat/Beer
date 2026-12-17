"""Serve the app against a temporary table on a dedicated test connection."""

import os
from contextlib import nullcontext
from unittest.mock import patch

import psycopg
from waitress import serve

from app import app, init_db


@app.get("/qa-only")
def marker():
    return "temporary-ledger"


if __name__ == "__main__":
    app.config["APP_PASSWORD"] = ""
    with psycopg.connect(os.environ["TEST_DATABASE_URL"], autocommit=True) as db:
        db.execute("SET search_path TO pg_temp")
        with patch("app.connect", lambda: nullcontext(db)):
            init_db()
            assert db.execute(
                "SELECT relnamespace = pg_my_temp_schema() FROM pg_class WHERE oid = 'kho_bia'::regclass"
            ).fetchone() == (True,)
            serve(app, host="127.0.0.1", port=18766, threads=1)
