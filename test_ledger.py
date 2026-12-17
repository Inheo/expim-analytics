import unittest

import ledger


class LedgerTest(unittest.TestCase):
    def setUp(self):
        self.db = ledger.connect(":memory:")
        self.addCleanup(self.db.close)
        ledger.initialize(self.db)

    def test_fifo_crosses_lots_and_keeps_history_outside_filter(self):
        report = ledger.report(self.db)
        self.assertEqual(report["summary"], {
            "qty": 5, "revenue": 690000, "cost": 400000, "fees": 129000,
            "profit": 161000, "commission": 69000, "logistics": 27000,
            "ads": 33000, "stock": 4, "value": 280000,
        })
        self.assertEqual(report["byMarket"]["Ozon"]["profit"], 141000)
        self.assertEqual(report["byProduct"][1]["profit"], 85000)
        day = ledger.report(self.db, "2026-12-05", "2026-12-05")
        self.assertFalse(day["receipts"])
        self.assertEqual([(r["qty"], r["unit_cost"]) for r in day["sales"][0]["lots"]],
                         [(1, 80000), (1, 100000)])
        self.assertEqual(day["summary"]["profit"], 65000)
        self.assertEqual(day["summary"]["value"], 500000)
        # 06.12 учитывает списание 05.12, т.е. на WB идёт вторая партия, а не первая.
        self.assertEqual(ledger.report(self.db, "2026-12-06")["byMarket"]["WB"]["cost"], 100000)

    def test_reject_shortage_and_roll_back_even_if_only_later_sale_fails(self):
        original = ledger.report(self.db)
        for day, qty in (("2026-12-02", 2), ("2026-12-04", 2), ("2026-12-08", 2)):
            with self.subTest(day=day), self.assertRaises(ledger.InputError):
                ledger.add(self.db, dict(kind="sale", sku="A", day=day, qty=qty,
                                         market="WB", price="1500", commission="23.50"))
            self.assertEqual(ledger.report(self.db), original)
            self.assertIsNone(self.db.execute("PRAGMA foreign_key_check").fetchone())

    def test_backdated_receipt_revalues_sales_and_new_sale_uses_remaining_lots(self):
        original = ledger.report(self.db)
        ledger.add(self.db, dict(kind="receipt", day="2026-12-02", sku="A", qty=1, price="500,25"))
        adjusted = ledger.report(self.db)
        self.assertEqual(adjusted["summary"]["profit"], 210975)
        self.assertEqual(adjusted["summary"]["value"], 380000)
        ledger.add(self.db, dict(kind="sale", day="2026-12-08", sku="A", market="Ozon",
                                 qty=2, price="1000.20", ads="0.60"))
        latest = ledger.report(self.db, "2026-12-08")
        self.assertEqual(latest["summary"]["profit"], -20)
        self.assertEqual(latest["summary"]["value"], 180000)
        ledger.reset_demo(self.db)
        self.assertEqual(ledger.report(self.db), original)


if __name__ == "__main__":
    unittest.main()
