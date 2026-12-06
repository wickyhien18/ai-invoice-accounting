"""Test bao cao chi tieu that (C8): GET /api/reports/spending."""
from datetime import date
from decimal import Decimal

from app.database import SessionLocal
from app.models import Invoice
from tests.conftest import login


def _inv(seller, d, total, status="da_duyet", mst="0101010101"):
    return Invoice(uploaded_by=1, file_path="x.xml", file_type="xml", seller_name=seller, mst_seller=mst,
                   invoice_date=d, total_before_tax=Decimal(total) / Decimal("1.1"),
                   vat_amount=Decimal(total) - Decimal(total) / Decimal("1.1"),
                   total_amount=Decimal(total), status=status)


def _seed():
    with SessionLocal() as db:
        db.add_all([
            _inv("Công ty A", date(2026, 1, 5), "1100000"),
            _inv("Công ty A", date(2026, 1, 20), "2200000"),
            _inv("Công ty B", date(2026, 3, 2), "550000"),
            _inv("Công ty C", date(2026, 3, 9), "999999", status="cho_duyet"),   # chua duyet
            _inv("Công ty D", date(2026, 3, 9), "777777", status="tu_choi"),     # bi tu choi: khong bao gio tinh
        ])
        db.commit()


def test_spending_requires_login(client):
    assert client.get("/api/reports/spending").status_code == 401


def test_spending_approved_by_month_and_vendor(client):
    _seed()
    r = client.get("/api/reports/spending", headers=login(client, "ktt@t.local"))
    assert r.status_code == 200
    body = r.json()
    assert body["mock"] is False
    d = body["data"]
    assert d["summary"]["invoice_count"] == 3 and d["summary"]["total_amount"] == "3850000.00"
    # thang 2 khong co hoa don van co cot 0 de bieu do lien mach
    assert [(m["month"], m["total"], m["count"]) for m in d["by_month"]] == [
        ("2026-01", "3300000.00", 2), ("2026-02", "0.00", 0), ("2026-03", "550000.00", 1)]
    assert [v["vendor"] for v in d["by_vendor"]] == ["Công ty A", "Công ty B"]
    assert d["by_vendor"][0]["share"] == 85.7
    assert d["last_month_change"] == {"month": "2026-03", "previous_month": "2026-02", "percent": None}


def test_spending_scope_all_and_date_filter(client):
    _seed()
    h = login(client, "ktv@t.local")
    d = client.get("/api/reports/spending?scope=all", headers=h).json()["data"]
    assert d["summary"]["invoice_count"] == 4   # them hoa don cho duyet, van bo hoa don bi tu choi
    d = client.get("/api/reports/spending?from_date=2026-03-01&to_date=2026-03-31", headers=h).json()["data"]
    assert d["summary"]["invoice_count"] == 1 and d["by_month"][0]["month"] == "2026-03"
    assert client.get("/api/reports/spending?from_date=2026-04-01&to_date=2026-03-01", headers=h).status_code == 422
    assert client.get("/api/reports/spending?scope=xyz", headers=h).status_code == 422


def test_spending_empty(client):
    d = client.get("/api/reports/spending", headers=login(client, "ktt@t.local")).json()["data"]
    assert d["summary"]["invoice_count"] == 0 and d["by_month"] == [] and d["by_vendor"] == []


def test_spending_groups_small_vendors_into_other(client):
    with SessionLocal() as db:
        db.add_all([_inv(f"NCC {i}", date(2026, 5, 1), str(1000 * (i + 1))) for i in range(11)])
        db.commit()
    d = client.get("/api/reports/spending", headers=login(client, "ktt@t.local")).json()["data"]
    assert len(d["by_vendor"]) == 9 and d["by_vendor"][-1]["is_other"] is True
    assert d["by_vendor"][-1]["count"] == 3


def test_month_invoices_match_bar_total(client):
    _seed()
    h = login(client, "ktt@t.local")
    bars = client.get("/api/reports/spending", headers=h).json()["data"]["by_month"]
    for bar in bars:
        d = client.get(f"/api/reports/spending/invoices?month={bar['month']}", headers=h).json()["data"]
        assert d["total"] == bar["total"] and d["count"] == bar["count"] == len(d["invoices"])
    d = client.get("/api/reports/spending/invoices?month=2026-01", headers=h).json()["data"]
    assert [i["date"] for i in d["invoices"]] == ["2026-01-05", "2026-01-20"]
    assert d["invoices"][0]["seller_name"] == "Công ty A" and d["invoices"][0]["status"] == "da_duyet"
    # pham vi "all" them hoa don cho duyet thang 3; hoa don bi tu choi khong bao gio xuat hien
    d = client.get("/api/reports/spending/invoices?month=2026-03&scope=all", headers=h).json()["data"]
    assert d["count"] == 2 and "tu_choi" not in {i["status"] for i in d["invoices"]}
    assert client.get("/api/reports/spending/invoices?month=2026-13", headers=h).status_code == 422
    assert client.get("/api/reports/spending/invoices", headers=h).status_code == 422
