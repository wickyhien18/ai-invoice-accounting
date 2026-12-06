import React, { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../../api/client.js";
import InvoiceDetail from "../invoices/InvoiceDetail.jsx";
import StatusBadge from "../invoices/StatusBadge.jsx";
import { dateVN } from "../invoices/format.js";

// C8: Bao cao chi tieu theo thang va theo nha cung cap. Bieu do ve bang div + Tailwind (khong them thu vien),
// mau lay tu bang mau cua app nen tu doi theo che do sang/toi (xem tailwind.config.js).

const vnd = (n) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND", maximumFractionDigits: 0 }).format(n || 0);

// So gon cho truc va nhan: 1,2 tỷ / 350 tr / 12 nghìn
function compact(n) {
  const a = Math.abs(n);
  const f = (v, unit) => `${new Intl.NumberFormat("vi-VN", { maximumFractionDigits: v >= 100 ? 0 : 1 }).format(v)} ${unit}`;
  if (a >= 1e9) return f(n / 1e9, "tỷ");
  if (a >= 1e6) return f(n / 1e6, "tr");
  if (a >= 1e3) return f(n / 1e3, "nghìn");
  return String(Math.round(n));
}

const monthLabel = (ym) => { const [y, m] = ym.split("-"); return `T${Number(m)}/${y.slice(2)}`; };
const monthLong = (ym) => { const [y, m] = ym.split("-"); return `Tháng ${Number(m)}/${y}`; };

// Gia tri tron cho truc doc: 0, buoc, 2*buoc... >= max
function niceTicks(max, count = 4) {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((s) => s >= raw);
  const ticks = [];
  for (let v = 0; v < max + step * 0.999; v += step) ticks.push(v);
  return ticks;
}

const iso = (d) => d.toISOString().slice(0, 10);
const PRESETS = [
  ["Tất cả", () => ["", ""]],
  ["Tháng này", () => { const n = new Date(); return [iso(new Date(Date.UTC(n.getFullYear(), n.getMonth(), 1))), ""]; }],
  ["3 tháng", () => { const n = new Date(); return [iso(new Date(Date.UTC(n.getFullYear(), n.getMonth() - 2, 1))), ""]; }],
  ["Năm nay", () => [`${new Date().getFullYear()}-01-01`, ""]],
];

function StatTile({ label, value, sub }) {
  return (
    <div className="rounded-lg border border-slate-200 bg-white p-4">
      <div className="text-xs font-semibold uppercase text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold text-slate-900 tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

function MonthlyChart({ data, selected, onSelect }) {
  const [hover, setHover] = useState(null);
  const values = data.map((m) => Number(m.total));
  const ticks = niceTicks(Math.max(...values, 0));
  const top = ticks[ticks.length - 1] || 1;
  const maxIdx = values.indexOf(Math.max(...values));
  const H = 280;

  return (
    <div className="flex gap-2">
      {/* truc doc */}
      <div className="relative mt-6 w-14 shrink-0 text-right text-xs text-slate-500 tabular-nums" style={{ height: H }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-1" style={{ bottom: `${(t / top) * 100}%`, transform: "translateY(50%)" }}>{compact(t)}</span>
        ))}
      </div>
      <div className="min-w-0 flex-1 overflow-x-auto pt-6">
        <div className="relative" style={{ height: H, minWidth: data.length * 36 }}>
          {/* luoi ngang mo */}
          {ticks.map((t) => (
            <div key={t} className={`absolute inset-x-0 border-t ${t === 0 ? "border-slate-400" : "border-dashed border-slate-200"}`} style={{ bottom: `${(t / top) * 100}%` }} />
          ))}
          <div className="absolute inset-0 flex items-end">
            {data.map((m, i) => {
              const v = values[i];
              const h = (v / top) * 100;
              return (
                // ca cot cao la vung re chuot (lon hon cot) de de tro vao thang co so nho
                // bam vao cot (hoac Enter khi dang chon bang ban phim) de xem cac hoa don tao nen cot do
                <div key={m.month} className={`relative flex h-full flex-1 items-end justify-center px-[3px] ${m.count ? "cursor-pointer" : ""}`}
                     onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}
                     onClick={() => m.count && onSelect(m.month)}
                     onKeyDown={(e) => { if (m.count && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onSelect(m.month); } }}
                     role="button" aria-pressed={selected === m.month}
                     tabIndex={0} onFocus={() => setHover(i)} onBlur={() => setHover(null)}
                     aria-label={`${monthLong(m.month)}: ${vnd(v)}, ${m.count} hóa đơn. Bấm để xem danh sách`}>
                  {(i === maxIdx && v > 0) && hover === null && (
                    <span className="absolute text-[11px] font-semibold text-slate-700 tabular-nums" style={{ bottom: `calc(${h}% + 4px)` }}>{compact(v)}</span>
                  )}
                  <div className={`w-full max-w-[44px] rounded-t transition-opacity ${(hover !== null ? hover !== i : selected && selected !== m.month) ? "opacity-50" : ""} ${selected === m.month ? "ring-2 ring-blue-300 ring-offset-1" : ""} ${v > 0 ? "bg-blue-600" : ""}`}
                       style={{ height: v > 0 ? `max(${h}%, 2px)` : 0 }} />
                  {hover === i && (
                    <div className="pointer-events-none absolute z-10 w-max rounded-md border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg"
                         style={{ bottom: `calc(${Math.min(h, 75)}% + 10px)` }}>
                      <div className="font-semibold text-slate-800">{monthLong(m.month)}</div>
                      <div className="mt-0.5 tabular-nums text-slate-900">{vnd(v)}</div>
                      <div className="text-slate-500">{m.count} hóa đơn</div>
                      {m.count > 0 && <div className="mt-1 text-blue-700">{selected === m.month ? "Bấm để đóng danh sách" : "Bấm để xem hóa đơn"}</div>}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        {/* nhan thang */}
        <div className="flex" style={{ minWidth: data.length * 36 }}>
          {data.map((m) => <div key={m.month} className={`flex-1 pt-1.5 text-center text-xs ${selected === m.month ? "font-semibold text-blue-700" : "text-slate-500"}`}>{monthLabel(m.month)}</div>)}
        </div>
      </div>
    </div>
  );
}

function VendorBars({ data }) {
  const max = Math.max(...data.map((v) => Number(v.total)), 1);
  return (
    <ul className="space-y-3">
      {data.map((v) => (
        <li key={v.vendor} className="text-sm">
          <div className="mb-1 flex items-baseline justify-between gap-3">
            <span className="min-w-0 truncate font-medium text-slate-700" title={v.mst ? `${v.vendor} · MST ${v.mst}` : v.vendor}>{v.vendor}</span>
            <span className="shrink-0 tabular-nums text-slate-900">{vnd(v.total)} <span className="text-slate-500">· {v.share}%</span></span>
          </div>
          <div className="h-2.5 w-full rounded bg-slate-100" title={`${v.count} hóa đơn`}>
            <div className={`h-full rounded ${v.is_other ? "bg-slate-400" : "bg-blue-600"}`} style={{ width: `max(${(Number(v.total) / max) * 100}%, 2px)` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

// Danh sach hoa don cua 1 thang (1 cot bieu do). Tong o cuoi bang = chieu cao cot.
function MonthInvoices({ month, data, loading, error, onClose, onOpen }) {
  return (
    <section className="rounded-lg border border-blue-200 bg-white p-5">
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold text-slate-800">Hóa đơn {monthLong(month).toLowerCase()}</h2>
          {data && <p className="mt-0.5 text-sm text-slate-600">{data.count} hóa đơn · tổng {vnd(data.total)} · bấm vào một dòng để xem chi tiết</p>}
        </div>
        <button onClick={onClose} className="rounded px-2 py-1 text-sm text-slate-500 hover:bg-slate-100" aria-label="Đóng danh sách">✕ Đóng</button>
      </div>
      {error ? <div className="text-sm text-red-700">{error}</div>
        : !data ? <div className="py-6 text-center text-sm text-slate-500">Đang tải...</div>
        : (
        <div className={`overflow-x-auto transition-opacity ${loading ? "opacity-60" : ""}`}>
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Ngày</th><th className="py-2 pr-3">Số hóa đơn</th><th className="py-2 pr-3">Người bán</th>
                <th className="py-2 pr-3">Trạng thái</th><th className="py-2 text-right">Tổng thanh toán</th>
              </tr>
            </thead>
            <tbody>
              {data.invoices.map((inv) => (
                <tr key={inv.invoice_id} onClick={() => onOpen(inv.invoice_id)} className="cursor-pointer border-b border-slate-100 hover:bg-blue-50">
                  <td className="py-2 pr-3 whitespace-nowrap text-slate-700" title={inv.date_is_upload ? "Hóa đơn chưa có ngày lập, đang tính theo ngày tải lên" : undefined}>
                    {dateVN(inv.date)}{inv.date_is_upload && <span className="text-amber-600"> *</span>}
                  </td>
                  <td className="py-2 pr-3 whitespace-nowrap font-medium text-blue-700">{[inv.invoice_series, inv.invoice_number].filter(Boolean).join(" · ") || `#${inv.invoice_id}`}</td>
                  <td className="py-2 pr-3 text-slate-700">{inv.seller_name || "—"}</td>
                  <td className="py-2 pr-3"><StatusBadge status={inv.status} /></td>
                  <td className="py-2 text-right tabular-nums text-slate-900">{vnd(inv.total_amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-semibold">
                <td className="pt-3 text-slate-700" colSpan={4}>Tổng cộng ({data.count} hóa đơn)</td>
                <td className="pt-3 text-right tabular-nums text-slate-900">{vnd(data.total)}</td>
              </tr>
            </tfoot>
          </table>
          {data.invoices.some((i) => i.date_is_upload) && <p className="mt-2 text-xs text-slate-500"><span className="text-amber-600">*</span> Hóa đơn chưa đọc được ngày lập, đang tính theo ngày tải lên.</p>}
        </div>
      )}
    </section>
  );
}

export default function Reports() {
  const [scope, setScope] = useState("approved");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showTable, setShowTable] = useState(false);
  const [month, setMonth] = useState(null);          // thang dang xem danh sach hoa don
  const [monthData, setMonthData] = useState(null);
  const [monthLoading, setMonthLoading] = useState(false);
  const [monthError, setMonthError] = useState("");
  const [detailId, setDetailId] = useState(null);    // hoa don dang mo chi tiet
  const [reloadKey, setReloadKey] = useState(0);     // tang len khi sua hoa don trong hop chi tiet -> tai lai so lieu
  const panelRef = useRef(null);

  const filterParams = () => {
    const p = new URLSearchParams({ scope });
    if (fromDate) p.set("from_date", fromDate);
    if (toDate) p.set("to_date", toDate);
    return p;
  };

  const selectMonth = (m) => setMonth((cur) => (cur === m ? null : m));   // bam lai cot dang chon thi dong

  useEffect(() => {
    if (fromDate && toDate && fromDate > toDate) { setError("'Từ ngày' phải trước hoặc bằng 'Đến ngày'."); return; }
    setLoading(true);
    setError("");
    api(`/api/reports/spending?${filterParams()}`)
      .then((r) => {
        setData(r.data);
        // doi bo loc ma thang dang xem khong con hoa don nao thi dong danh sach
        setMonth((cur) => (cur && r.data.by_month.some((m) => m.month === cur && m.count > 0) ? cur : null));
      })
      .catch((e) => setError(e.message || "Không tải được báo cáo"))
      .finally(() => setLoading(false));
  }, [scope, fromDate, toDate, reloadKey]);

  useEffect(() => {
    if (!month) { setMonthData(null); return; }
    if (fromDate && toDate && fromDate > toDate) return;
    const p = filterParams();
    p.set("month", month);
    let stop = false;
    setMonthLoading(true);
    setMonthError("");
    api(`/api/reports/spending/invoices?${p}`)
      .then((r) => { if (!stop) setMonthData(r.data); })
      .catch((e) => { if (!stop) setMonthError(e.message || "Không tải được danh sách hóa đơn"); })
      .finally(() => { if (!stop) setMonthLoading(false); });
    return () => { stop = true; };
  }, [month, scope, fromDate, toDate, reloadKey]);

  // mo danh sach thi cuon xuong cho de thay
  useEffect(() => {
    if (month) panelRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [month]);

  const s = data?.summary;
  const change = data?.last_month_change;
  const changeText = useMemo(() => {
    if (!change) return null;
    if (change.percent === null) return `${monthLong(change.month)}: tháng trước không có chi tiêu`;
    const up = change.percent > 0;
    return `${monthLabel(change.month)}: ${up ? "▲" : change.percent < 0 ? "▼" : "■"} ${Math.abs(change.percent)}% so với ${monthLabel(change.previous_month)}`;
  }, [change]);

  const btn = (active) => `px-3 py-1.5 text-sm font-medium ${active ? "bg-blue-600 text-white" : "bg-white text-slate-700 hover:bg-slate-100"}`;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <div>
        <h1 className="text-xl font-semibold text-slate-900">Báo cáo chi tiêu</h1>
        <p className="mt-1 text-sm text-slate-600">Tổng tiền thanh toán (gồm thuế GTGT) theo ngày trên hóa đơn.</p>
      </div>

      {/* bo loc: 1 hang phia tren bieu do */}
      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Hóa đơn</div>
          <div className="inline-flex overflow-hidden rounded border border-slate-300">
            <button className={btn(scope === "approved")} onClick={() => setScope("approved")}>Đã duyệt</button>
            <button className={`${btn(scope === "all")} border-l border-slate-300`} onClick={() => setScope("all")}>Tất cả đã đọc xong</button>
          </div>
        </div>
        <label className="text-sm">
          <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Từ ngày</div>
          <input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="rounded border border-slate-300 px-2 py-1.5" />
        </label>
        <label className="text-sm">
          <div className="mb-1 text-xs font-semibold uppercase text-slate-500">Đến ngày</div>
          <input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="rounded border border-slate-300 px-2 py-1.5" />
        </label>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map(([label, range]) => {
            const [f, t] = range();
            const active = f === fromDate && t === toDate;
            return <button key={label} onClick={() => { setFromDate(f); setToDate(t); }}
                           className={`rounded-full border px-3 py-1 text-xs font-medium ${active ? "border-blue-300 bg-blue-100 text-blue-800" : "border-slate-300 text-slate-600 hover:bg-slate-100"}`}>{label}</button>;
          })}
        </div>
      </div>

      {error && <div className="rounded border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">{error}</div>}

      {loading && !data ? (
        <div className="p-8 text-center text-slate-500">Đang tải báo cáo...</div>
      ) : data && s.invoice_count === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-12 text-center text-slate-500">
          Chưa có hóa đơn {scope === "approved" ? "đã duyệt " : ""}nào trong khoảng thời gian này.
          {scope === "approved" && <> Thử chọn <button className="text-blue-700 underline" onClick={() => setScope("all")}>Tất cả đã đọc xong</button>.</>}
        </div>
      ) : data && (
        <div className={`space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatTile label="Tổng chi tiêu" value={vnd(s.total_amount)} sub={changeText} />
            <StatTile label="Thuế GTGT" value={vnd(s.vat_amount)} sub={`Trước thuế: ${vnd(s.total_before_tax)}`} />
            <StatTile label="Số hóa đơn" value={s.invoice_count} sub={`Trung bình ${vnd(s.average_per_invoice)}/hóa đơn`} />
            <StatTile label="Nhà cung cấp" value={s.vendor_count} />
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-3">
              <div className="mb-4 flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-slate-800">Chi tiêu theo tháng</h2>
                  <p className="text-xs text-slate-500">Bấm vào một cột để xem các hóa đơn của tháng đó</p>
                </div>
                <button className="text-sm text-blue-700 hover:underline" onClick={() => setShowTable((v) => !v)}>
                  {showTable ? "Xem biểu đồ" : "Xem dạng bảng"}
                </button>
              </div>
              {showTable ? (
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-slate-200 text-left text-xs uppercase text-slate-500">
                    <th className="py-2">Tháng</th><th className="py-2 text-right">Số hóa đơn</th><th className="py-2 text-right">Tổng chi</th>
                  </tr></thead>
                  <tbody>
                    {data.by_month.map((m) => (
                      <tr key={m.month} onClick={() => m.count && selectMonth(m.month)}
                          className={`border-b border-slate-100 ${m.count ? "cursor-pointer hover:bg-blue-50" : ""} ${month === m.month ? "bg-blue-50 font-semibold" : ""}`}>
                        <td className="py-1.5 text-slate-700">{monthLong(m.month)}</td>
                        <td className="py-1.5 text-right tabular-nums text-slate-700">{m.count}</td>
                        <td className="py-1.5 text-right tabular-nums text-slate-900">{vnd(m.total)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <MonthlyChart data={data.by_month} selected={month} onSelect={selectMonth} />}
            </section>

            <section className="rounded-lg border border-slate-200 bg-white p-5 lg:col-span-2">
              <h2 className="mb-4 font-semibold text-slate-800">Nhà cung cấp chi nhiều nhất</h2>
              <VendorBars data={data.by_vendor} />
            </section>
          </div>

          {month && (
            <div ref={panelRef}>
              <MonthInvoices month={month} data={monthData} loading={monthLoading} error={monthError}
                             onClose={() => setMonth(null)} onOpen={setDetailId} />
            </div>
          )}
        </div>
      )}

      {detailId && <InvoiceDetail invoiceId={detailId} onClose={() => setDetailId(null)} onChanged={() => setReloadKey((k) => k + 1)} />}
    </div>
  );
}
