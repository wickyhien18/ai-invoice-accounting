import React, { useState, useEffect } from "react";
import { api } from "../../api/client.js";
import Pagination from "../../components/Pagination.jsx";

const today = () => new Date().toISOString().split("T")[0];
const EMPTY_FORM = { poNumber: "", vendor: "", amount: "", orderDate: today(), status: "dang_mo" };

const STATUS_LABEL = { dang_mo: "Đang mở", da_doi_chieu: "Đã đối chiếu" };
const STATUS_CLASS = { dang_mo: "bg-yellow-100 text-yellow-800", da_doi_chieu: "bg-green-100 text-green-800" };

export default function PurchaseOrders() {
  const [pos, setPos] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState(null);   // null = dang them moi, co id = dang sua PO do
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const fetchPOs = (keepPage = false) => {
    setLoading(true);
    api("/api/purchase-orders")
      .then((res) => {
        setPos(res?.data || res || []);
        if (!keepPage) setCurrentPage(1);
      })
      .catch((err) => console.error("Lỗi tải data PO:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => { fetchPOs(); }, []);
  useEffect(() => { setCurrentPage(1); }, [searchQuery]);

  const removeAccents = (str) => {
    return str ? str.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() : "";
  };

  const filteredPOs = pos.filter(po => {
    if (!searchQuery.trim()) return true;
    const query = removeAccents(searchQuery);
    const v = removeAccents(po.vendor);
    const num = po.po_number ? String(po.po_number).toLowerCase() : "";
    return v.includes(query) || num.includes(query);
  });

  const setField = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  const closeForm = () => { setShowForm(false); setEditingId(null); setForm({ ...EMPTY_FORM, orderDate: today() }); };

  const openCreate = () => {
    if (showForm && !editingId) { closeForm(); return; }
    setEditingId(null);
    setForm({ ...EMPTY_FORM, orderDate: today() });
    setShowForm(true);
  };

  const openEdit = (po) => {
    setEditingId(po.po_id);
    setForm({
      poNumber: po.po_number || "",
      vendor: po.vendor || "",
      amount: String(po.expected_amount ?? ""),
      orderDate: po.order_date || today(),
      status: po.status || "dang_mo",
    });
    setShowForm(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const poNumber = form.poNumber.trim();
    const vendor = form.vendor.trim();
    const amount = parseFloat(form.amount);
    if (!poNumber || !vendor || !form.amount || !form.orderDate) { alert("Vui lòng điền đầy đủ thông tin PO!"); return; }
    if (!(amount > 0)) { alert("Tổng tiền dự kiến phải lớn hơn 0!"); return; }

    const payload = { po_number: poNumber, vendor, order_date: form.orderDate, expected_amount: amount };
    const req = editingId
      ? api(`/api/purchase-orders/${editingId}`, { method: "PUT", body: { ...payload, status: form.status } })
      : api("/api/purchase-orders", { method: "POST", body: payload });

    setSaving(true);
    req
      .then(() => {
        alert(editingId ? "Đã cập nhật PO thành công!" : "Đã tạo PO mới thành công!");
        const wasEditing = !!editingId;
        closeForm();
        fetchPOs(wasEditing);   // sua thi giu nguyen trang dang xem
      })
      .catch((err) => alert("Lỗi: " + (err.message || "Không thể lưu PO")))
      .finally(() => setSaving(false));
  };

  const handleDelete = (po) => {
    if (!window.confirm(`Xóa PO ${po.po_number} (${po.vendor})?\nKết quả đối chiếu của các hóa đơn chưa duyệt với PO này cũng sẽ bị gỡ.`)) return;
    api(`/api/purchase-orders/${po.po_id}`, { method: "DELETE" })
      .then(() => {
        if (editingId === po.po_id) closeForm();
        if (currentPOs.length === 1 && currentPage > 1) setCurrentPage((p) => p - 1);   // xoa dong cuoi cua trang thi lui 1 trang
        fetchPOs(true);
      })
      .catch((err) => alert("Lỗi: " + (err.message || "Không thể xóa PO")));
  };

  const currentPOs = filteredPOs.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  if (loading && pos.length === 0) return <div className="p-8 text-center text-slate-500">Đang tải dữ liệu Đơn mua hàng...</div>;

  const inputClass = "w-full border border-slate-300 rounded px-3 py-2 text-sm focus:outline-none focus:border-blue-500";
  const labelClass = "block text-xs font-semibold text-slate-600 uppercase mb-1";

  return (
    <div className="bg-white rounded-lg shadow overflow-hidden border border-slate-200">
      <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <h2 className="text-lg font-bold text-slate-800">Danh sách Đơn mua hàng (PO)</h2>

        <div className="flex items-center gap-3 w-full md:w-auto">
          <div className="relative w-full md:w-64">
            <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none"><span className="text-slate-400">🔍</span></div>
            <input type="text" placeholder="Tìm Mã PO, Nhà cung cấp..." value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} className="w-full pl-10 pr-8 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:border-blue-500" />
            {searchQuery && <button onClick={() => setSearchQuery("")} className="absolute inset-y-0 right-0 pr-2 flex items-center text-slate-400 hover:text-slate-600 font-bold">✕</button>}
          </div>

          <button onClick={openCreate} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 rounded text-sm font-medium transition-colors whitespace-nowrap">
            {showForm && !editingId ? "Đóng form" : "+ Thêm PO"}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className={`p-6 border-b border-slate-200 ${editingId ? "bg-amber-50" : "bg-slate-50"}`}>
          <div className="mb-3 text-sm font-semibold text-slate-700">
            {editingId ? `Sửa PO ${pos.find((p) => p.po_id === editingId)?.po_number || ""}` : "Thêm PO mới"}
          </div>
          <div className={`grid grid-cols-1 gap-4 items-end ${editingId ? "md:grid-cols-6" : "md:grid-cols-5"}`}>
            <div><label className={labelClass}>Mã PO</label><input type="text" maxLength={30} placeholder="VD: PO-2026-067" value={form.poNumber} onChange={setField("poNumber")} className={inputClass} /></div>
            <div className="md:col-span-2"><label className={labelClass}>Nhà cung cấp</label><input type="text" maxLength={200} placeholder="VD: Công ty TNHH Bờ Đen" value={form.vendor} onChange={setField("vendor")} className={inputClass} /></div>
            <div><label className={labelClass}>Ngày đặt</label><input type="date" value={form.orderDate} onChange={setField("orderDate")} className={inputClass} /></div>
            <div><label className={labelClass}>Tổng tiền dự kiến (VNĐ)</label><input type="number" min="0.01" step="0.01" placeholder="VD: 15000000" value={form.amount} onChange={setField("amount")} className={inputClass} /></div>
            {editingId && (
              <div><label className={labelClass}>Trạng thái</label>
                <select value={form.status} onChange={setField("status")} className={inputClass}>
                  <option value="dang_mo">Đang mở</option>
                  <option value="da_doi_chieu">Đã đối chiếu</option>
                </select>
              </div>
            )}
          </div>
          <div className="mt-4 flex gap-2 justify-end">
            <button type="button" onClick={closeForm} className="px-4 py-2 rounded text-sm font-medium border border-slate-300 text-slate-700 hover:bg-white">Hủy</button>
            <button type="submit" disabled={saving} className="bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white px-4 py-2 rounded text-sm font-medium transition-colors shadow-sm">
              {saving ? "Đang lưu..." : editingId ? "Lưu thay đổi" : "Lưu PO"}
            </button>
          </div>
        </form>
      )}

      {filteredPOs.length === 0 ? (
        <div className="p-12 text-center text-slate-500">{searchQuery ? `Không tìm thấy PO nào chứa "${searchQuery}".` : "Chưa có Đơn mua hàng nào trong hệ thống."}</div>
      ) : (
        <div className="flex flex-col">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200">
              <thead className="bg-slate-100">
                <tr>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase">ID</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase">Mã PO</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase">Nhà cung cấp</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase">Ngày đặt</th>
                  <th className="px-6 py-3 text-left text-xs font-semibold text-slate-600 uppercase">Tổng tiền dự kiến</th>
                  <th className="px-6 py-3 text-center text-xs font-semibold text-slate-600 uppercase">Trạng thái</th>
                  <th className="px-6 py-3 text-center text-xs font-semibold text-slate-600 uppercase">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 bg-white">
                {currentPOs.map((po) => (
                  <tr key={po.po_id || po.id} className={`transition-colors ${editingId === po.po_id ? "bg-amber-50" : "hover:bg-slate-50"}`}>
                    <td className="px-6 py-4 text-sm text-slate-900">{po.po_id || po.id}</td>
                    <td className="px-6 py-4 text-sm font-medium text-blue-600">{po.po_number}</td>
                    <td className="px-6 py-4 text-sm text-slate-500 uppercase tracking-wide font-medium">{po.vendor}</td>
                    <td className="px-6 py-4 text-sm text-slate-500">{po.order_date}</td>
                    <td className="px-6 py-4 text-sm font-semibold text-slate-900">{new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(po.expected_amount || 0)}</td>
                    <td className="px-6 py-4 text-center text-sm"><span className={`px-2 py-1 rounded-full text-xs font-medium ${STATUS_CLASS[po.status] || "bg-slate-100 text-slate-700"}`}>{STATUS_LABEL[po.status] || po.status}</span></td>
                    <td className="px-6 py-4 text-center text-sm whitespace-nowrap">
                      <button onClick={() => openEdit(po)} className="text-blue-600 hover:text-blue-800 font-medium mr-3">Sửa</button>
                      <button onClick={() => handleDelete(po)} className="text-red-600 hover:text-red-800 font-medium">Xóa</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination totalItems={filteredPOs.length} pageSize={pageSize} currentPage={currentPage} setPageSize={setPageSize} setCurrentPage={setCurrentPage} />
        </div>
      )}
    </div>
  );
}
