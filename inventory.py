"""Validate the canonical v3 ledger before writing it to PostgreSQL."""

import re
import unicodedata
from datetime import date, datetime

MAX_INTEGER = 2**53 - 1


def require(condition):
    if not condition:
        raise ValueError("Invalid ledger")


def quantity(value, minimum=1):
    require(type(value) is int and minimum <= value <= MAX_INTEGER)
    return value


def text(value, limit):
    require(isinstance(value, str) and "\x00" not in value)
    require(len(value.encode("utf-16-le")) <= 2 * limit)
    return value.strip()


def day(value):
    require(isinstance(value, str) and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", value))
    require(date.fromisoformat(value).year >= 1900)
    return value


def timestamp(value):
    require(isinstance(value, str) and re.fullmatch(
        r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z", value
    ))
    datetime.fromisoformat(value)


def records(rows, limit):
    require(isinstance(rows, list) and len(rows) <= limit)
    seen = set()
    for row in rows:
        require(isinstance(row, dict))
        key = row["id"]
        require(isinstance(key, str) and re.fullmatch(r"[a-zA-Z0-9_-]{1,100}", key))
        require(key not in seen)
        seen.add(key)
        yield row


def validate(data):
    require(isinstance(data, dict) and data["version"] == 3)
    products, names, events = {}, set(), []
    for product in records(data["products"], 500):
        name = unicodedata.normalize("NFC", text(product["name"], 80)).lower()
        require(name and name not in names)
        names.add(name)
        require(type(product["active"]) is bool and product["baseUnit"] in ("can", "bottle"))
        initial = quantity(product["initialStock"], 0) * quantity(product["packSize"])
        events.append((day(product["initialDate"]), 0, product["id"], initial))
        products[product["id"]] = product

    totals = {"in": 0, "out": 0}
    for tx in records(data["transactions"], 100_000):
        when = day(tx["date"])
        kind = tx["type"]
        require(kind in totals)
        text(tx["operator"], 80)
        text(tx["note"], 1000)
        if "createdAt" in tx:
            timestamp(tx["createdAt"])
        items = tx["items"]
        require(isinstance(items, list) and 1 <= len(items) <= 500)
        seen = set()
        for item in items:
            key = item["productId"]
            product = products[key]
            require(key not in seen and when >= product["initialDate"])
            seen.add(key)
            require(item["unit"] in ("case", product["baseUnit"]))
            units = quantity(item["quantity"]) * (product["packSize"] if item["unit"] == "case" else 1)
            totals[kind] = quantity(totals[kind] + units)
            events.append((when, 1 if kind == "in" else 2, key, units if kind == "in" else -units))

    # Cùng ngày tính tồn đầu kỳ, rồi nhập, cuối cùng mới trừ xuất.
    balances, total = {}, 0
    for _, _, key, delta in sorted(events):
        balances[key] = quantity(balances.get(key, 0) + delta, 0)
        total = quantity(total + delta, 0)

    for review in records(data["reviews"], 5000):
        require(day(review["from"]) <= day(review["to"]))
        require(text(review["reviewer"], 80))
        timestamp(review["confirmedAt"])
        text(review["snapshot"], 2_000_000)
