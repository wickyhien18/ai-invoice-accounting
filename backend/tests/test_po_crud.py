"""Test them/sua/xoa PO va cac loi da sua: trung ma PO tu sinh, PO toan dau cach."""
from datetime import date
from decimal import Decimal

from app.database import SessionLocal
from app.models import Invoice, MatchingResult, PurchaseOrder
from app.routers.approval_po import next_auto_po_number
from tests.conftest import login

KTV, KTT = "ktv@t.local", "ktt@t.local"


def _po(client, h, number="PO-1", vendor="Công ty ABC", amount=1000):
    return client.post("/api/purchase-orders", headers=h,
                       json={"po_number": number, "vendor": vendor, "order_date": "2026-12-01",
                             "expected_amount": amount})


def _invoice(seller="Công ty ABC", total="1000", status="cho_xac_nhan", export_status="chua_xuat"):
    with SessionLocal() as db:
        inv = Invoice(uploaded_by=1, file_path="x.xml", file_type="xml", seller_name=seller,
                      invoice_number="0000001", total_amount=Decimal(total), status=status,
                      export_status=export_status)
        db.add(inv)
        db.commit()
        return inv.invoice_id


def _link(invoice_id, po_id):
    with SessionLocal() as db:
        db.add(MatchingResult(invoice_id=invoice_id, po_id=po_id, amount_difference=0, match_status="khop"))
        db.commit()


def test_create_po_rejects_blank_text(client):
    h = login(client, KTV)
    assert _po(client, h, number="   ", vendor="ABC").status_code == 422
    assert _po(client, h, number="PO-9", vendor="   ").status_code == 422
    r = _po(client, h, number="  PO-9  ", vendor="  ABC  ")
    assert r.status_code == 200
    assert r.json()["data"]["po_number"] == "PO-9" and r.json()["data"]["vendor"] == "ABC"


def test_update_po(client):
    h = login(client, KTV)
    po_id = _po(client, h).json()["data"]["po_id"]
    _po(client, h, number="PO-2")
    body = {"po_number": "PO-1-SUA", "vendor": "Công ty XYZ", "order_date": "2026-11-30",
            "expected_amount": 2500, "status": "da_doi_chieu"}
    r = client.put(f"/api/purchase-orders/{po_id}", json=body, headers=h)
    assert r.status_code == 200
    d = r.json()["data"]
    assert (d["po_number"], d["vendor"], d["status"]) == ("PO-1-SUA", "Công ty XYZ", "da_doi_chieu")
    # trung ma voi PO khac -> 400; PO khong ton tai -> 404; KTT khong duoc sua -> 403
    assert client.put(f"/api/purchase-orders/{po_id}", json={**body, "po_number": "PO-2"}, headers=h).status_code == 400
    assert client.put("/api/purchase-orders/999", json=body, headers=h).status_code == 404
    assert client.put(f"/api/purchase-orders/{po_id}", json=body, headers=login(client, KTT)).status_code == 403


def test_update_po_amount_recomputes_matching(client):
    h = login(client, KTV)
    po_id = _po(client, h, amount=1000).json()["data"]["po_id"]
    iid = _invoice(total="1000")
    _link(iid, po_id)
    body = {"po_number": "PO-1", "vendor": "Công ty ABC", "order_date": "2026-12-01", "expected_amount": 800}
    assert client.put(f"/api/purchase-orders/{po_id}", json=body, headers=h).status_code == 200
    with SessionLocal() as db:
        rec = db.query(MatchingResult).filter_by(invoice_id=iid).one()
        assert rec.match_status == "lech" and rec.amount_difference == Decimal("200.00")


def test_delete_po(client):
    h = login(client, KTV)
    po_id = _po(client, h).json()["data"]["po_id"]
    iid = _invoice()
    _link(iid, po_id)
    assert client.delete(f"/api/purchase-orders/{po_id}", headers=login(client, KTT)).status_code == 403
    r = client.delete(f"/api/purchase-orders/{po_id}", headers=h)
    assert r.status_code == 200 and r.json()["data"]["unlinked_invoices"] == 1
    with SessionLocal() as db:
        assert db.get(PurchaseOrder, po_id) is None
        assert db.query(MatchingResult).filter_by(invoice_id=iid).count() == 0
    assert client.delete(f"/api/purchase-orders/{po_id}", headers=h).status_code == 404


def test_delete_po_blocked_when_invoice_approved_or_exported(client):
    h = login(client, KTV)
    po1 = _po(client, h, number="PO-1").json()["data"]["po_id"]
    po2 = _po(client, h, number="PO-2").json()["data"]["po_id"]
    _link(_invoice(status="da_duyet"), po1)
    _link(_invoice(export_status="da_xuat"), po2)
    assert client.delete(f"/api/purchase-orders/{po1}", headers=h).status_code == 409
    assert client.delete(f"/api/purchase-orders/{po2}", headers=h).status_code == 409


def test_next_auto_po_number_skips_taken():
    assert next_auto_po_number(set(), 1) == ("PO-2026-001", 2)
    assert next_auto_po_number({"PO-2026-002", "PO-2026-003"}, 2) == ("PO-2026-004", 5)
    assert next_auto_po_number(set(), 10)[0] == "PO-2026-010"


def test_match_po_no_crash_when_auto_number_taken(client):
    # Truoc day: da co PO-2026-002 (nguoi dung tu tao) -> he thong tu sinh trung ma -> loi 500
    h = login(client, KTV)
    _po(client, h, number="PO-2026-002", vendor="Nhà cung cấp khác")
    iid = _invoice(seller="Công ty Mới Tinh", total="5000")
    r = client.post(f"/api/invoices/{iid}/match-po", headers=h)
    assert r.status_code == 200 and r.json()["matched"] is True
    with SessionLocal() as db:
        numbers = [p.po_number for p in db.query(PurchaseOrder).all()]
        assert len(numbers) == len(set(numbers))


def test_blank_vendor_po_never_matches(client):
    # PO cu co ten NCC rong (du lieu truoc khi sua) khong duoc "khop" voi moi hoa don
    with SessionLocal() as db:
        db.add(PurchaseOrder(po_number="PO-RONG", vendor="  ", order_date=date(2026, 1, 1),
                             expected_amount=Decimal("5000"), created_by=1))
        db.commit()
    iid = _invoice(seller="Công ty Bất Kỳ", total="5000")
    r = client.post(f"/api/invoices/{iid}/match-po", headers=login(client, KTV))
    assert r.status_code == 200 and r.json()["matched_po"] != "PO-RONG"
