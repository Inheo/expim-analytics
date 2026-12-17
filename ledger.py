"""Журнал первичных операций и его производная: списания FIFO."""
from collections import defaultdict, deque
from datetime import date
from pathlib import Path
import re
import sqlite3

SQL = Path(__file__).parent / "sql"
SALES = (SQL / "report.sql").read_text(encoding="utf-8")
INVENTORY = (SQL / "inventory.sql").read_text(encoding="utf-8")
FEES = ("commission", "logistics", "ads")
METRICS = ("qty", "revenue", "cost", "fees", "profit", *FEES)


class InputError(ValueError):
    """Ошибка заполнения или нарушение правил учёта."""


def connect(path):
    db = sqlite3.connect(path)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    return db


def initialize(db):
    version = db.execute("PRAGMA user_version").fetchone()[0]
    if version == 1:
        return
    if version != 0:
        raise RuntimeError(f"Несовместимая версия базы: {version}")
    scripts = [(SQL / name).read_text(encoding="utf-8") for name in ("schema.sql", "seed.sql")]
    with db:
        db.executescript("BEGIN IMMEDIATE;\n" + "\n".join(scripts))
        for product in db.execute("SELECT id FROM product"):
            rebuild(db, product["id"])


def rebuild(db, product_id):
    """Провести товар с начала истории в текущей транзакции. Внутри дня приход раньше расхода."""
    db.execute("""DELETE FROM allocation WHERE receipt_id IN
                  (SELECT id FROM receipt WHERE product_id=?)""", (product_id,))
    lots = deque([r["day"], r["id"], r["qty"]] for r in db.execute(
        "SELECT * FROM receipt WHERE product_id=? ORDER BY day,id", (product_id,)))
    sales = db.execute("""SELECT s.*,p.name FROM sale s
                          JOIN listing l ON s.listing_id=l.id JOIN product p ON p.id=l.product_id
                          WHERE p.id=? ORDER BY s.day,s.id""", (product_id,))
    for sale in sales:
        need = sale["qty"]
        while need:
            if not lots or lots[0][0] > sale["day"]:
                day = date.fromisoformat(sale["day"]).strftime("%d.%m.%Y")
                raise InputError(f"{sale['name']}: для продажи от {day} не хватает {need} шт. "
                                 "Проверьте поступления и последующие продажи.")
            lot = lots[0]
            count = min(need, lot[2])
            db.execute("INSERT INTO allocation VALUES (?,?,?)", (sale["id"], lot[1], count))
            lot[2] -= count
            need -= count
            if not lot[2]:
                lots.popleft()


def valid_day(value):
    try:
        if not isinstance(value, str) or date.fromisoformat(value).isoformat() != value:
            raise ValueError
        return value
    except ValueError:
        raise InputError("Укажите дату в формате ГГГГ-ММ-ДД.") from None


def money(value):
    # Из десятичной строки в целое без промежуточного float.
    raw = str(value).strip().replace(",", ".")
    if not re.fullmatch(r"[0-9]{1,7}(\.[0-9]{1,2})?", raw):
        raise InputError("Сумма должна быть неотрицательной, с точностью до копейки.")
    whole, _, fraction = raw.partition(".")
    amount = int(whole)*100 + int(fraction.ljust(2, "0"))
    if amount > 100_000_000:
        raise InputError("Максимум 1 000 000 ₽ в одном денежном поле.")
    return amount


def add(db, data):
    if not isinstance(data, dict) or data.get("kind") not in ("receipt", "sale"):
        raise InputError("Выберите вид операции.")
    day = valid_day(data.get("day"))
    qty = str(data.get("qty", ""))
    if not re.fullmatch(r"[1-9][0-9]{0,4}", qty) or int(qty) > 10_000:
        raise InputError("Укажите целое количество от 1 до 10 000.")
    qty = int(qty)
    price = money(data.get("price"))
    with db:
        db.execute("BEGIN IMMEDIATE")
        count = db.execute("SELECT (SELECT COUNT(*) FROM sale)+(SELECT COUNT(*) FROM receipt)").fetchone()[0]
        if count >= 2000:
            raise InputError("Достигнут лимит прототипа: 2 000 операций.")
        item = db.execute("SELECT id FROM product WHERE sku=?", (str(data.get("sku")),)).fetchone()
        if not item:
            raise InputError("Выберите товар из справочника.")
        product_id = item["id"]
        if data["kind"] == "receipt":
            cursor = db.execute("INSERT INTO receipt(product_id,day,qty,unit_cost) VALUES (?,?,?,?)",
                                (product_id, day, qty, price))
        else:
            listing = db.execute("SELECT id FROM listing WHERE product_id=? AND market=?",
                                 (product_id, str(data.get("market")))).fetchone()
            if not listing:
                raise InputError("Укажите площадку Ozon или WB.")
            cursor = db.execute("INSERT INTO sale(listing_id,day,qty,unit_price) VALUES (?,?,?,?)",
                                (listing["id"], day, qty, price))
            db.executemany("INSERT INTO expense(sale_id,kind,amount) VALUES (?,?,?)",
                           [(cursor.lastrowid, key, money(data.get(key, "0"))) for key in FEES])
        rebuild(db, product_id)
        return cursor.lastrowid


def reset_demo(db):
    """Удалить только введённые пользователем операции, заново распределить исходные продажи."""
    with db:
        db.execute("BEGIN IMMEDIATE")
        db.execute("DELETE FROM sale WHERE demo=0")
        db.execute("DELETE FROM receipt WHERE demo=0")
        for product in db.execute("SELECT id FROM product"):
            rebuild(db, product["id"])


def summarize(rows):
    return {key: sum(row[key] for row in rows) for key in METRICS}


def report(db, start=None, end=None):
    if start is not None:
        valid_day(start)
    if end is not None:
        valid_day(end)
    if start and end and start > end:
        raise InputError("Начало периода не может быть позже его окончания.")
    with db:
        # Все SELECT в отчёте должны видеть одну и ту же версию журнала.
        db.execute("BEGIN")
        bounds = db.execute("""SELECT min(day),max(day),sum(1-demo) FROM (
                             SELECT day,demo FROM receipt UNION ALL SELECT day,demo FROM sale)""").fetchone()
        period = {"start": start or "0001-01-01", "end": end or "9999-12-31"}
        products = [dict(p) for p in db.execute("SELECT * FROM product ORDER BY id")]
        markets = [row[0] for row in db.execute("SELECT DISTINCT market FROM listing ORDER BY market")]
        lots = [dict(r) for r in db.execute(INVENTORY, period)]
        breakdown = defaultdict(list)
        for row in db.execute("""SELECT a.sale_id,r.id,r.day,a.qty,r.unit_cost
                                 FROM allocation a JOIN sale s ON s.id=a.sale_id
                                 JOIN receipt r ON r.id=a.receipt_id
                                 WHERE s.day BETWEEN :start AND :end ORDER BY r.day,r.id""", period):
            breakdown[row["sale_id"]].append(dict(row))
        sales = [dict(s, lots=breakdown[s["id"]]) for s in db.execute(SALES, period)]
        total = summarize(sales)
        total.update(stock=sum(l["remaining"] for l in lots), value=sum(l["value"] for l in lots))
        return {
            "first": bounds[0], "last": bounds[1], "added": bounds[2],
            "start": start or bounds[0], "end": end or bounds[1],
            "products": products, "markets": markets, "summary": total,
            "byProduct": {p["id"]: summarize([s for s in sales if s["product_id"] == p["id"]]) for p in products},
            "byMarket": {m: summarize([s for s in sales if s["market"] == m]) for m in markets},
            "sales": sales, "lots": lots,
            "receipts": [r for r in lots if r["day"] >= period["start"]],
        }
