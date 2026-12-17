INSERT INTO product (id, sku, name) VALUES (1,'A','Товар А'), (2,'B','Товар Б');
INSERT INTO listing (id, product_id, market, external_id) VALUES
    (1,1,'Ozon','OZ-A'), (2,1,'WB','WB-A'), (3,2,'Ozon','OZ-B'), (4,2,'WB','WB-B');
INSERT INTO receipt (product_id, day, qty, unit_cost, demo) VALUES
    (1,'2026-12-01',1,80000,1), (1,'2026-12-03',3,100000,1), (2,'2026-12-04',5,60000,1);
INSERT INTO sale (id, listing_id, day, qty, unit_price, demo) VALUES
    (1,1,'2026-12-05',2,150000,1), (2,2,'2026-12-06',1,150000,1), (3,3,'2026-12-07',2,120000,1);
INSERT INTO expense (sale_id, kind, amount) VALUES
    (1,'commission',30000),(1,'logistics',10000),(1,'ads',15000),
    (2,'commission',15000),(2,'logistics',5000),(2,'ads',10000),
    (3,'commission',24000),(3,'logistics',12000),(3,'ads',8000);
