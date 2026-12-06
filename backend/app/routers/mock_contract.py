"""HOP DONG API (mock-first). Endpoint nao chua lam that thi tra du lieu mau + "mock": true.

Quy tac nhom: khi lam xong that mot endpoint thi XOA no khoi file nay (router that nam o file rieng).
Mock dang ky SAU cac router that nen khong de len duoc, nhung de lai thi test va tai lieu bi sai.
Da lam that het cac goi A, B, C. /reports/spending (C8) da chuyen sang routers/reports.py,
nen hien khong con endpoint mock nao. Giu file nay lam cho de them mock cho tinh nang moi.
"""
from fastapi import APIRouter, Depends

from app.security import get_current_user

router = APIRouter(prefix="/api", tags=["mock-contract"], dependencies=[Depends(get_current_user)])
