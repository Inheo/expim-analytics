-- Две связи 1:N нужно свернуть по отдельности, иначе умножатся расходы и себестоимость.
WITH selected AS (
    SELECT s.id, s.day, l.product_id, l.market, l.external_id,
           s.qty, s.unit_price, s.qty*s.unit_price AS revenue
    FROM sale s JOIN listing l ON l.id=s.listing_id
    WHERE s.day BETWEEN :start AND :end
), fifo AS (
    SELECT a.sale_id, SUM(a.qty*r.unit_cost) AS cost
    FROM selected s JOIN allocation a ON a.sale_id=s.id
    JOIN receipt r ON r.id=a.receipt_id
    GROUP BY a.sale_id
), fees AS (
    SELECT e.sale_id, SUM(e.amount) AS fees,
           SUM(CASE WHEN e.kind='commission' THEN e.amount ELSE 0 END) AS commission,
           SUM(CASE WHEN e.kind='logistics' THEN e.amount ELSE 0 END) AS logistics,
           SUM(CASE WHEN e.kind='ads' THEN e.amount ELSE 0 END) AS ads
    FROM selected s JOIN expense e ON e.sale_id=s.id
    GROUP BY e.sale_id
)
SELECT s.*, f.cost, COALESCE(e.fees,0) AS fees,
       COALESCE(e.commission,0) AS commission, COALESCE(e.logistics,0) AS logistics,
       COALESCE(e.ads,0) AS ads, s.revenue-f.cost-COALESCE(e.fees,0) AS profit
FROM selected s JOIN fifo f ON f.sale_id=s.id LEFT JOIN fees e ON e.sale_id=s.id
ORDER BY s.day DESC, s.id DESC;
