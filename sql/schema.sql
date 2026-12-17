-- Все цены и суммы в копейках. Одна строка sale = одна позиция.
CREATE TABLE product (
    id INTEGER PRIMARY KEY,
    sku TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL
);
CREATE TABLE listing (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES product(id),
    market TEXT NOT NULL CHECK (market IN ('Ozon', 'WB')),
    external_id TEXT NOT NULL,
    UNIQUE (market, external_id),
    UNIQUE (product_id, market)
);
CREATE TABLE receipt (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES product(id),
    day TEXT NOT NULL,
    qty INTEGER NOT NULL CHECK (qty > 0),
    unit_cost INTEGER NOT NULL CHECK (unit_cost >= 0),
    demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0,1))
);
CREATE TABLE sale (
    id INTEGER PRIMARY KEY,
    listing_id INTEGER NOT NULL REFERENCES listing(id),
    day TEXT NOT NULL,
    qty INTEGER NOT NULL CHECK (qty > 0),
    unit_price INTEGER NOT NULL CHECK (unit_price >= 0),
    demo INTEGER NOT NULL DEFAULT 0 CHECK (demo IN (0,1))
);
CREATE TABLE expense (
    sale_id INTEGER NOT NULL REFERENCES sale(id) ON DELETE CASCADE,
    kind TEXT NOT NULL CHECK (kind IN ('commission','logistics','ads')),
    amount INTEGER NOT NULL CHECK (amount >= 0),
    PRIMARY KEY (sale_id, kind)
);
-- Результат проведения. Одна продажа может затронуть несколько партий.
CREATE TABLE allocation (
    sale_id INTEGER NOT NULL REFERENCES sale(id) ON DELETE CASCADE,
    receipt_id INTEGER NOT NULL REFERENCES receipt(id) ON DELETE CASCADE,
    qty INTEGER NOT NULL CHECK (qty > 0),
    PRIMARY KEY (sale_id, receipt_id)
);
CREATE INDEX receipt_timeline ON receipt(product_id, day, id);
CREATE INDEX sale_timeline ON sale(listing_id, day, id);
CREATE INDEX sale_by_date ON sale(day, id);
CREATE INDEX lot_usage ON allocation(receipt_id, sale_id);
PRAGMA user_version = 1;
