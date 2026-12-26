import csv
import io
import json
import math
import sys
from collections import defaultdict


def read(text, header):
    rows = csv.reader(io.StringIO(text.strip().lstrip("\ufeff")), strict=True)
    if next(rows, []) != header.split(","):
        raise ValueError("Expected " + header)
    data = list(rows)
    if not 1 <= len(data) <= 10000 or any(len(r) != len(header.split(",")) for r in data):
        raise ValueError("Expected 1–10,000 complete rows.")
    return data


from decimal import Decimal


def analyze(text, cents):
    if not float(cents).is_integer():
        raise ValueError("Tolerance must use whole cents.")
    groups = defaultdict(lambda: {"bank": [], "ledger": []})
    for source, ref, currency, amount in read(text, "source,reference,currency,amount"):
        ref = ref.strip().upper()
        if source not in ("bank", "ledger") or not 0 < len(ref) <= 64:
            raise ValueError("Use bank or ledger and a nonempty reference.")
        if len(currency) != 3 or not currency.isascii() or not currency.isalpha():
            raise ValueError("Use a three-letter currency.")
        value = Decimal(amount)
        if not value.is_finite() or abs(value) > 10**10 or value.as_tuple().exponent < -2:
            raise ValueError("Amounts require at most two decimal places.")
        groups[ref, currency.upper()][source].append(int(value*100))
    counts = dict.fromkeys(["Matched", "Difference", "Bank only", "Ledger only", "Duplicate"], 0)
    rows = []
    for (ref, currency), pair in sorted(groups.items()):
        bank, ledger = pair["bank"], pair["ledger"]
        delta = sum(bank)-sum(ledger)
        if max(len(bank), len(ledger)) > 1:
            status = "Duplicate"
        elif not bank or not ledger:
            status = "Bank only" if bank else "Ledger only"
        else:
            status = "Matched" if abs(delta) <= cents else "Difference"
        counts[status] += 1
        rows.append([ref, currency, len(bank), len(ledger), f"{Decimal(delta)/100:.2f}", status])
    return dict(metrics={"Keys": len(rows), "Matched": counts["Matched"],
                         "Exceptions": len(rows)-counts["Matched"], "Duplicates": counts["Duplicate"]},
                chart=list(counts.items()), columns=["Reference", "Unit", "Bank #", "Book #", "Net", "Status"],
                rows=sorted(rows, key=lambda r: r[-1] == "Matched"))


if __name__ == "__main__":
    try:
        request = json.load(sys.stdin)
        report = analyze(request["csv"], request["setting"])
        print(json.dumps(dict(report, setting=request["setting"]), allow_nan=False))
    except (ValueError, csv.Error, ArithmeticError) as error:
        print(json.dumps({"error": str(error)[:150]}))
