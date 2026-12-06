"""C8: Bao cao chi tieu theo thang va theo nha cung cap (thay cho ban mock trong mock_contract.py).

Tinh bang Python thay vi GROUP BY theo thang trong SQL, vi ham lay thang cua MySQL va SQLite (dung cho test)
khac nhau; so hoa don cua do an nho nen khong anh huong toc do.
"""
from collections import defaultdict
from datetime import date
from decimal import Decimal
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import Invoice
from app.security import get_current_user

router = APIRouter(prefix="/api/reports", tags=["C"])

# approved: chi hoa don da duyet (so lieu da chot). all: moi hoa don da doc xong, tru loi xu ly va bi tu choi
SCOPES = {
    "approved": ("da_duyet",),
    "all": ("cho_xac_nhan", "da_luu", "cho_duyet", "da_duyet"),
}
TOP_VENDORS = 8
ZERO = Decimal("0")


def _money(v) -> str:
    return str(Decimal(v or 0).quantize(Decimal("0.01")))


def _month_range(first: str, last: str) -> list[str]:
    """Moi thang tu first den last (dang YYYY-MM), ke ca thang khong co hoa don, de bieu do khong bi nhay coc."""
    y, m = map(int, first.split("-"))
    out = []
    while f"{y:04d}-{m:02d}" <= last:
        out.append(f"{y:04d}-{m:02d}")
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)
    return out


def _filtered(db: Session, scope: str, from_date: date | None, to_date: date | None):
    """Hoa don thuoc pham vi bao cao, kem ngay dung de tinh (ngay tren hoa don, khong co thi lay ngay tai len).
    Dung chung cho bieu do va danh sach chi tiet de tong cua cot luon khop voi danh sach."""
    if from_date and to_date and from_date > to_date:
        raise HTTPException(422, "'Từ ngày' phải trước hoặc bằng 'Đến ngày'")
    out = []
    for inv in db.scalars(select(Invoice).where(Invoice.status.in_(SCOPES[scope]))).all():
        d = inv.invoice_date or (inv.created_at.date() if inv.created_at else None)
        if d is None or (from_date and d < from_date) or (to_date and d > to_date):
            continue
        out.append((inv, d))
    return out


@router.get("/spending")
def spending(
    scope: Literal["approved", "all"] = "approved",
    from_date: date | None = Query(None, description="Tu ngay hoa don (YYYY-MM-DD)"),
    to_date: date | None = Query(None, description="Den ngay hoa don (YYYY-MM-DD)"),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    rows = _filtered(db, scope, from_date, to_date)

    by_month = defaultdict(lambda: {"total": ZERO, "count": 0})
    by_vendor = defaultdict(lambda: {"total": ZERO, "count": 0, "mst": None})
    total_before = vat = total = ZERO
    count = 0
    for inv, d in rows:
        amount = inv.total_amount or ZERO
        count += 1
        total += amount
        total_before += inv.total_before_tax or ZERO
        vat += inv.vat_amount or ZERO

        m = by_month[d.strftime("%Y-%m")]
        m["total"] += amount
        m["count"] += 1

        name = (inv.seller_name or "").strip() or "(Chưa rõ nhà cung cấp)"
        v = by_vendor[name]
        v["total"] += amount
        v["count"] += 1
        v["mst"] = v["mst"] or inv.mst_seller

    months = _month_range(min(by_month), max(by_month)) if by_month else []
    month_list = [{"month": k, "total": _money(by_month[k]["total"]) if k in by_month else _money(0),
                   "count": by_month[k]["count"] if k in by_month else 0} for k in months]

    vendors = sorted(by_vendor.items(), key=lambda kv: kv[1]["total"], reverse=True)
    vendor_list = [{"vendor": name, "mst": v["mst"], "total": _money(v["total"]), "count": v["count"],
                    "share": round(float(v["total"] / total * 100), 1) if total else 0.0}
                   for name, v in vendors[:TOP_VENDORS]]
    rest = vendors[TOP_VENDORS:]
    if rest:   # gop cac NCC con lai thanh 1 dong de bieu do khong qua dai
        rest_total = sum((v["total"] for _, v in rest), ZERO)
        vendor_list.append({"vendor": f"Khác ({len(rest)} NCC)", "mst": None, "total": _money(rest_total),
                            "count": sum(v["count"] for _, v in rest),
                            "share": round(float(rest_total / total * 100), 1) if total else 0.0,
                            "is_other": True})

    # so sanh thang co hoa don gan nhat voi thang lien truoc no
    change = None
    if len(month_list) >= 2:
        last, prev = Decimal(month_list[-1]["total"]), Decimal(month_list[-2]["total"])
        change = {"month": month_list[-1]["month"], "previous_month": month_list[-2]["month"],
                  "percent": round(float((last - prev) / prev * 100), 1) if prev else None}

    return {
        "mock": False,
        "data": {
            "scope": scope,
            "summary": {"invoice_count": count, "vendor_count": len(by_vendor),
                        "total_before_tax": _money(total_before), "vat_amount": _money(vat),
                        "total_amount": _money(total),
                        "average_per_invoice": _money(total / count) if count else _money(0)},
            "by_month": month_list,
            "by_vendor": vendor_list,
            "last_month_change": change,
        },
    }


@router.get("/spending/invoices")
def spending_invoices(
    month: str = Query(..., pattern=r"^\d{4}-(0[1-9]|1[0-2])$", description="Thang can xem (YYYY-MM)"),
    scope: Literal["approved", "all"] = "approved",
    from_date: date | None = Query(None),
    to_date: date | None = Query(None),
    db: Session = Depends(get_db),
    _=Depends(get_current_user),
):
    """Cac hoa don tao nen mot cot cua bieu do 'Chi tieu theo thang' (cung bo loc voi /spending)."""
    rows = sorted((r for r in _filtered(db, scope, from_date, to_date) if r[1].strftime("%Y-%m") == month),
                  key=lambda r: (r[1], r[0].invoice_id))
    total = sum((inv.total_amount or ZERO for inv, _d in rows), ZERO)
    return {
        "data": {
            "month": month,
            "count": len(rows),
            "total": _money(total),
            "invoices": [{
                "invoice_id": inv.invoice_id,
                "invoice_series": inv.invoice_series,
                "invoice_number": inv.invoice_number,
                "date": d.isoformat(),
                "date_is_upload": inv.invoice_date is None,
                "seller_name": inv.seller_name,
                "mst_seller": inv.mst_seller,
                "total_before_tax": _money(inv.total_before_tax),
                "vat_amount": _money(inv.vat_amount),
                "total_amount": _money(inv.total_amount),
                "status": inv.status,
            } for inv, d in rows],
        },
    }
