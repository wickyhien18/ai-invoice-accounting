from tests.conftest import login


def test_health(client):
    assert client.get("/api/health").json()["status"] == "ok"


def test_login_ok_and_bad(client):
    assert client.post("/api/auth/login", json={"email": "ktv@t.local", "password": "pw123456"}).status_code == 200
    assert client.post("/api/auth/login", json={"email": "ktv@t.local", "password": "sai"}).status_code == 401


def test_me_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401
    me = client.get("/api/auth/me", headers=login(client, "ktv@t.local")).json()
    assert me["role_name"] == "KTV"


def _invoice(status):
    from app.database import SessionLocal
    from app.models import Invoice
    with SessionLocal() as db:
        inv = Invoice(uploaded_by=1, file_path="x.xml", file_type="xml", status=status)
        db.add(inv)
        db.commit()
        return inv.invoice_id


def test_only_ktt_can_approve(client):
    iid = _invoice("cho_duyet")
    assert client.post(f"/api/invoices/{iid}/approve", headers=login(client, "ktv@t.local")).status_code == 403
    assert client.post("/api/invoices/999/approve", headers=login(client, "ktt@t.local")).status_code == 404
    assert client.post(f"/api/invoices/{iid}/approve", headers=login(client, "ktt@t.local")).status_code == 200


def test_approve_reject_only_pending_invoices(client):
    h = login(client, "ktt@t.local")
    for st in ("dang_xu_ly", "cho_xac_nhan", "da_duyet", "tu_choi"):
        iid = _invoice(st)
        r = client.post(f"/api/invoices/{iid}/approve", headers=h)
        assert r.status_code == 409 and "dang_xu_ly" not in r.json()["detail"], st
        assert client.post(f"/api/invoices/{iid}/reject?reason=x", headers=h).status_code == 409, st
    iid = _invoice("cho_duyet")
    assert client.post(f"/api/invoices/{iid}/reject?reason=%20%20", headers=h).status_code == 400
    assert client.post(f"/api/invoices/{iid}/reject?reason=Sai%20MST", headers=h).status_code == 200


def test_purchase_orders_need_login(client):
    assert client.get("/api/purchase-orders").status_code == 401


def test_reject_reason_max_length(client):
    iid = _invoice("cho_duyet")
    assert client.post(f"/api/invoices/{iid}/reject?reason={'x' * 300}",
                       headers=login(client, "ktt@t.local")).status_code == 422


def test_purchase_order_validates_input(client):
    h = login(client, "ktv@t.local")
    bad = {"order_date": "2026-01-01", "expected_amount": "1000"}
    assert client.post("/api/purchase-orders", json={**bad, "po_number": "P" * 50,
                                                     "vendor": "V"}, headers=h).status_code == 422
    assert client.post("/api/purchase-orders", json={**bad, "po_number": "P1",
                                                     "vendor": "V" * 300}, headers=h).status_code == 422
    assert client.post("/api/purchase-orders", json={"po_number": "P1", "vendor": "V",
                                                     "order_date": "2026-01-01",
                                                     "expected_amount": "-5"}, headers=h).status_code == 422


def test_export_sheet_hours_validated(client):
    h = login(client, "ktv@t.local")
    assert client.post("/api/exports/sheet?hours=0", headers=h).status_code == 422
    assert client.post("/api/exports/sheet?hours=999999999999999999999", headers=h).status_code == 422


def test_approvals_handles_missing_total(client):
    from app.database import SessionLocal
    from app.models import Invoice
    with SessionLocal() as db:
        db.add_all([Invoice(uploaded_by=1, file_path=f"tmp{i}.xml", file_type="xml", status="cho_duyet",
                            total_amount=None if i == 0 else 1000, seller_name="TMP") for i in range(3)])
        db.commit()
    assert client.get("/api/approvals", headers=login(client, "ktt@t.local")).status_code == 200


def test_submit_requires_journal_entries(client):
    from app.database import SessionLocal
    from app.models import JournalEntry
    iid = _invoice("cho_xac_nhan")
    h = login(client, "ktv@t.local")
    assert client.post(f"/api/invoices/{iid}/submit", headers=h).status_code == 409
    with SessionLocal() as db:
        db.add(JournalEntry(invoice_id=iid, debit_account="6422", credit_account="331", amount=1))
        db.commit()
    assert client.post(f"/api/invoices/{iid}/submit", headers=h).status_code == 200


def test_export_download_requires_login(client):
    assert client.get("/api/exports/download/x.xlsx").status_code == 401
    assert client.get("/api/exports/download/x.xlsx", headers=login(client, "ktv@t.local")).status_code == 404
