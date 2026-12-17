-- Остатки на конец дня учитывают историю до левой границы отчёта.
WITH used AS (
    SELECT a.receipt_id, SUM(a.qty) AS qty
    FROM allocation a JOIN sale s ON a.sale_id=s.id
    WHERE s.day <= :end GROUP BY a.receipt_id
)
SELECT r.id, r.day, r.product_id, r.qty, r.unit_cost,
       r.qty-COALESCE(u.qty,0) AS remaining,
       (r.qty-COALESCE(u.qty,0))*r.unit_cost AS value
FROM receipt r LEFT JOIN used u ON u.receipt_id=r.id
WHERE r.day <= :end ORDER BY r.day, r.id;
