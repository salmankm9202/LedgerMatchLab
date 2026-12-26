import unittest
from pathlib import Path
from engine import analyze


class Tests(unittest.TestCase):
    def test_invalid_schema(self):
        with self.assertRaises(ValueError):
            analyze("invalid", 0)

    def test_sample(self):
        sample = Path("sample.csv").read_text()
        self.assertEqual(analyze(sample, 0)["metrics"]["Exceptions"], 16)

    sample = "source,reference,currency,amount\nbank,X,EUR,12.01\nledger,x,EUR,12.00"

    def test_cents(self):
        self.assertEqual(analyze(self.sample, 1)["metrics"]["Matched"], 1)
        self.assertEqual(analyze(self.sample, 0)["metrics"]["Matched"], 0)

    def test_different_currency(self):
        r = analyze(self.sample.replace("EUR,12.00", "USD,12.00"), 0)
        self.assertEqual(r["metrics"]["Exceptions"], 2)

    def test_duplicate_precedence(self):
        r = analyze(self.sample+"\nledger,X,EUR,0.01", 0)
        self.assertEqual(r["rows"][0][-1], "Duplicate")
