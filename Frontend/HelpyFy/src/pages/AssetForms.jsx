// pages/AssetForms.jsx
// MD/IT/FM/08 IT Asset Issuance  +  MD/IT/FM/09 IT Asset Handover
// The logo is embedded in ./AssetFormsLogo.jsx (default export = data URI), so no image file is needed.
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import api from "../api/axios";
import { useAuth } from "../auth/AuthContext";
import LOGO_SRC from "./AssetFormsLogo.jsx"; // logo embedded in code: always shows on screen, print and PDF


/* ================= HELPERS ================= */
const pad = (n) => String(n).padStart(2, "0");
const today = (sep) => {
  const d = new Date();
  return [pad(d.getDate()), pad(d.getMonth() + 1), d.getFullYear()].join(sep);
};
const emptyItems = (n) =>
  Array.from({ length: n }, () => ({ particulars: "", assetCode: "", qty: "", remarks: "" }));

const freshIssuance = () => ({
  employeeName: "",
  assetNo: "",
  position: "",
  handoverDate: today("/"), // dd/mm/yyyy like the paper form
  department: "",
  handoverBy: "IT",
  items: emptyItems(6),
});

const freshHandover = () => ({
  refNo: "",
  employeeName: "",
  handoverDate: today("."), // dd.mm.yyyy like the paper form
  designation: "",
  handoverTo: "",
  department: "",
  reason: "", // "On Leave" | "Resignation" | "Others"
  items: emptyItems(7),
});

/* ================= PRINT / LAYOUT CSS ================= */
const CSS = `
.af-sheet{width:794px;max-width:100%;margin:0 auto;background:#fff;color:#000;box-sizing:border-box;
  padding:36px 40px 48px;border:1px solid #DCDFE4;font-family:Calibri,Carlito,"Segoe UI",Arial,sans-serif;
  -webkit-print-color-adjust:exact;print-color-adjust:exact}
.af-sheet.serif{font-family:"Times New Roman",Times,serif}
.af-sheet table{border-collapse:collapse;width:100%;table-layout:fixed}
.af-sheet td,.af-sheet th{border:1px solid #000;vertical-align:middle}

/* header block */
.af-head td{padding:7px 9px;font-family:Arial,Helvetica,sans-serif}
.af-head .l{font-weight:700;font-size:15.5px;line-height:1.25;text-align:justify}
.af-head .r{font-size:12.5px;line-height:1.3;width:22%}
.af-head .logo{width:27%;text-align:center;padding:6px}
.af-head .logo img{width:128px;height:auto;display:inline-block}

/* inputs look like printed text */
.af-in{width:100%;border:0;background:transparent;font:inherit;color:inherit;padding:0;margin:0;outline:none;
  text-overflow:ellipsis}
.af-in:hover{background:#F7F8F9}
.af-in:focus{background:#E9F2FF}
.af-in::placeholder{color:#B3B9C4;font-weight:400}
.af-line{display:flex;gap:6px;align-items:baseline}
.af-line .lbl{white-space:nowrap}

.af-info td{padding:8px 9px;font-size:11.5px}
.af-info.bold td{font-weight:700}

.af-items th{padding:9px 6px;font-weight:400;font-size:12px;text-align:center}
.af-items td{height:27px;padding:2px 6px;font-size:12px;position:relative}
.af-items td.c{text-align:center}
.af-items .in-c{text-align:center}
.af-items.green th{background:#92D050}

.af-rm{position:absolute;left:calc(100% + 6px);top:50%;transform:translateY(-50%);width:20px;height:20px;border-radius:50%;
  border:0;background:#C9372C;color:#fff;font-size:13px;line-height:1;cursor:pointer;display:none}
.af-items tr:hover .af-rm{display:block}

.af-box{display:inline-flex;align-items:center;justify-content:center;width:28px;height:15px;margin:0 6px;
  border:1.5px solid #7AC143;border-radius:4px;background:#fff;font-size:12px;line-height:1;cursor:pointer;padding:0;color:#000}

.af-sig{height:44px;border-bottom:1px solid #000}

@media print{
  @page{size:A4;margin:12mm}
  body *{visibility:hidden}
  .af-sheet,.af-sheet *{visibility:visible}
  .af-sheet{position:absolute;left:0;top:0;width:100%;border:0;padding:0}
  .af-noprint{display:none !important}
  .af-in:hover,.af-in:focus{background:transparent}
  .af-in::placeholder{color:transparent}
}
`;

/* ================= SHARED PIECES ================= */
const FormHeader = ({ issue, revDate, procedure, formName }) => (
  <table className="af-head" style={{ marginBottom: 0 }}>
    <tbody>
      <tr>
        <td className="logo" rowSpan={4}>
          <img src={LOGO_SRC} alt="Mazzraty" className="af-logo" />
        </td>
        <td className="l">Arab Qatari Company for Dairy Production</td>
        <td className="r">Issue Date: Nov. 1, 2024</td>
      </tr>
      <tr>
        <td className="l">Integrated Management System</td>
        <td className="r">Issue: {issue}</td>
      </tr>
      <tr>
        <td className="l">{procedure}</td>
        <td className="r">Rev Date:{revDate}</td>
      </tr>
      <tr>
        <td className="l">{formName}</td>
        <td className="r">Rev: 00</td>
      </tr>
    </tbody>
  </table>
);

const LabelInput = ({ label, value, onChange, placeholder }) => (
  <div className="af-line">
    <span className="lbl">{label}</span>
    <input className="af-in" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
  </div>
);

const ItemsTable = ({ rows, setRows, widths, numbered, green }) => {
  const setCell = (i, k, v) => setRows(rows.map((r, idx) => (idx === i ? { ...r, [k]: v } : r)));
  const addRow = () => setRows([...rows, { particulars: "", assetCode: "", qty: "", remarks: "" }]);
  const removeRow = (i) => setRows(rows.filter((_, idx) => idx !== i));

  return (
    <>
      <table className={`af-items${green ? " green" : ""}`}>
        <colgroup>{widths.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
        <thead>
          <tr>
            <th>{green ? "No." : "No."}</th>
            <th>Particulars</th>
            <th>Asset Code</th>
            <th>{green ? "Qty" : "QTY"}</th>
            <th>Remarks</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td className="c">{numbered ? i + 1 : ""}</td>
              <td><input className="af-in" value={r.particulars} onChange={(e) => setCell(i, "particulars", e.target.value)} /></td>
              <td><input className="af-in" value={r.assetCode} onChange={(e) => setCell(i, "assetCode", e.target.value)} /></td>
              <td><input className="af-in in-c" value={r.qty} onChange={(e) => setCell(i, "qty", e.target.value)} /></td>
              <td>
                <input className="af-in" value={r.remarks} onChange={(e) => setCell(i, "remarks", e.target.value)} />
                {rows.length > 1 && (
                  <button type="button" className="af-rm af-noprint" aria-label="Remove row" onClick={() => removeRow(i)}>×</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <button
        type="button"
        onClick={addRow}
        className="af-noprint mt-2 h-7 px-2.5 rounded-[3px] text-xs font-medium bg-[#091E420F] hover:bg-[#091E4224] text-[#172B4D]"
      >
        + Add row
      </button>
    </>
  );
};

/* ================= FORM 08 - ASSET ISSUANCE ================= */
function IssuanceForm({ data, setData }) {
  const set = (k) => (v) => setData((d) => ({ ...d, [k]: v }));
  return (
    <div className="af-sheet" id="print-area">
      <FormHeader
        issue="01"
        revDate=""
        procedure="Procedure: I.T Asset Issuance"
        formName="Asset Issuance Form: MD/IT/FM/08"
      />

      <div style={{ padding: "26px 30px 0" }}>
        <p style={{ fontWeight: 700, fontSize: 15, margin: "0 0 12px" }}>Dear Sir / Madam,</p>
        <p style={{ fontWeight: 700, fontSize: 15, margin: 0, lineHeight: 1.45 }}>
          Please find below the asset’s handover to you, to support you in carrying out your assignment proficiently.
        </p>
      </div>

      <table className="af-info bold" style={{ marginTop: 22 }}>
        <tbody>
          <tr>
            <td style={{ width: "58%" }}><LabelInput label="Name of Employee:" value={data.employeeName} onChange={set("employeeName")} placeholder="Mr. / Ms." /></td>
            <td><LabelInput label="Asset No:" value={data.assetNo} onChange={set("assetNo")} placeholder="AS 0000" /></td>
          </tr>
          <tr>
            <td><LabelInput label="Position:" value={data.position} onChange={set("position")} /></td>
            <td><LabelInput label="Handover date:" value={data.handoverDate} onChange={set("handoverDate")} placeholder="dd/mm/yyyy" /></td>
          </tr>
          <tr>
            <td><LabelInput label="Department:" value={data.department} onChange={set("department")} /></td>
            <td><LabelInput label="Handover by:" value={data.handoverBy} onChange={set("handoverBy")} /></td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: 34 }}>
        <ItemsTable
          rows={data.items}
          setRows={(items) => setData((d) => ({ ...d, items }))}
          widths={["8%", "30%", "24%", "10%", "28%"]}
          numbered
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 70, padding: "0 30px", fontSize: 12 }}>
        <div style={{ width: 150 }}>
          <div>Accepted By Staff:</div>
          <div className="af-sig" />
        </div>
        <div style={{ width: 150 }}>
          <div>Handover by (IT)</div>
          <div className="af-sig" />
        </div>
      </div>
    </div>
  );
}

/* ================= FORM 09 - ASSET HANDOVER ================= */
function HandoverForm({ data, setData }) {
  const set = (k) => (v) => setData((d) => ({ ...d, [k]: v }));
  const Check = ({ label }) => (
    <span style={{ display: "inline-flex", alignItems: "center" }}>
      {label}
      <button
        type="button"
        className="af-box"
        aria-pressed={data.reason === label}
        aria-label={label}
        onClick={() => set("reason")(data.reason === label ? "" : label)}
      >
        {data.reason === label ? "✓" : ""}
      </button>
    </span>
  );

  return (
    <div className="af-sheet serif" id="print-area">
      <FormHeader
        issue="00"
        revDate=" 0"
        procedure="Procedure: IT Asset Handover"
        formName="IT Asset handover Form: MD/IT/FM/09"
      />

      <h2 style={{ textAlign: "center", fontSize: 16, fontWeight: 700, margin: "12px 0 14px" }}>ASSET HANDOVER FORM</h2>

      <p style={{ fontSize: 12, textAlign: "justify", lineHeight: 1.4, margin: "0 12px 14px" }}>
        <b>Purpose:</b> All employees are required to fill out the below form during their <b>long-planned vacation</b> and{" "}
        <b>in case of resignation</b> to ensure the smooth running of operations in their department during their absence.
      </p>

      <table className="af-info">
        <tbody>
          <tr>
            <td colSpan={2}><LabelInput label="ASH Ref No." value={data.refNo} onChange={set("refNo")} placeholder="AS 0000" /></td>
          </tr>
          <tr>
            <td style={{ width: "58%" }}><LabelInput label="Name of Employee." value={data.employeeName} onChange={set("employeeName")} /></td>
            <td><LabelInput label="Handover date:" value={data.handoverDate} onChange={set("handoverDate")} placeholder="dd.mm.yyyy" /></td>
          </tr>
          <tr>
            <td><LabelInput label="Designation:" value={data.designation} onChange={set("designation")} /></td>
            <td><LabelInput label="Handover to:" value={data.handoverTo} onChange={set("handoverTo")} /></td>
          </tr>
          <tr>
            <td><LabelInput label="Department:" value={data.department} onChange={set("department")} /></td>
            <td style={{ whiteSpace: "nowrap" }}>
              <Check label="On Leave" />
              <Check label="Resignation" />
              <Check label="Others" />
            </td>
          </tr>
        </tbody>
      </table>

      <div style={{ marginTop: 26 }}>
        <ItemsTable
          rows={data.items}
          setRows={(items) => setData((d) => ({ ...d, items }))}
          widths={["6%", "32%", "19%", "7%", "36%"]}
          green
        />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 74, padding: "0 28px", fontSize: 12 }}>
        <div style={{ width: 160 }}>
          <div className="af-sig" />
          <b>Employees’ Signature</b>
        </div>
        <div style={{ width: 210 }}>
          <div className="af-sig" />
          <b>Authorized Name and Signatory</b>
          <div style={{ fontStyle: "italic" }}>(Person responsible for handover)</div>
        </div>
      </div>

      <div style={{ marginTop: 40, padding: "0 28px", fontSize: 12 }}>
        <b>Document Received by:</b>
        <div style={{ width: 190, marginTop: 6 }}>
          <div className="af-sig" />
          <b>Human Resources Department</b>
        </div>
      </div>
    </div>
  );
}

/* ================= AUTO-FILL FROM EMPLOYEE =================
   Uses the same endpoints as the Asset History page:
     GET /employees                -> employee list (searched here in the browser)
     GET /assets/employee/:id      -> that employee's assignments (active ones are used)
*/
const textOf = (v) => (v && typeof v === "object" ? v.name || "" : v || "");

function EmployeeAutofill({ onLoaded }) {
  const [employees, setEmployees] = useState([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api
      .get("/employees")
      .then((res) => setEmployees(Array.isArray(res.data) ? res.data : res.data?.employees || []))
      .catch(() => toast.error("Could not load the employee list"));
  }, []);

  const labelOf = (e) => `${e.name} (${e.staffCode})`;

  // suggestions: filtered in the browser, first 20 matches
  const text = q.trim().toLowerCase();
  const options = text
    ? employees.filter((e) => `${e.staffCode} ${e.name}`.toLowerCase().includes(text)).slice(0, 20)
    : [];

  const load = async (emp) => {
    setLoading(true);
    try {
      const { data } = await api.get(`/assets/employee/${emp._id}`);
      const history = Array.isArray(data) ? data : [];

      // only what the employee holds right now
      const active = history.filter((h) => !h.returnedDate && h.status !== "closed");

      const items = active.map((h) => {
        const type = h.assetType || h.asset?.type || "";
        const model = h.model || h.asset?.model || "";
        // "Lenovo E14 Gen 7" + "Laptop" -> "Lenovo E14 Gen 7 Laptop" (no doubling)
        const particulars =
          model && type && !model.toLowerCase().includes(type.toLowerCase()) ? `${model} ${type}` : model || type;
        return {
          particulars,
          // the form's "Asset Code" column holds the serial number (falls back to the asset code if there is none)
          assetCode: h.asset?.serialNumber || h.assetCode || h.asset?.assetCode || "",
          qty: 1,
          remarks: "",
        };
      });

      // "Asset No" on the form = asset code of the main asset (laptop / desktop first, otherwise the first one)
      const main =
        active.find((h) => ["laptop", "desktop"].includes(String(h.assetType || h.asset?.type || "").toLowerCase())) ||
        active[0];
      const assetNo = main?.asset?.assetCode || main?.assetCode || "";

      onLoaded({
        assetNo,
        employee: {
          _id: emp._id,
          name: emp.name,
          designation: textOf(emp.designation),
          department: textOf(emp.department),
        },
        items,
      });
    } catch (err) {
      toast.error(err?.response?.data?.msg || "Could not load the employee's assets");
    } finally {
      setLoading(false);
    }
  };

  const onChange = (e) => {
    const v = e.target.value;
    setQ(v);
    const hit = employees.find((o) => labelOf(o) === v);
    if (hit) load(hit); // picked from the list -> fill automatically
  };

  const onLoadClick = () => {
    const emp = employees.find((o) => labelOf(o) === q) || (options.length === 1 ? options[0] : null);
    if (!emp) return toast.error("Type a name or staff code and pick an employee from the list");
    load(emp);
  };

  return (
    <div className="flex flex-wrap items-center gap-2 mb-5 p-3 bg-white border border-[#DCDFE4] rounded-[3px]">
      <span className="text-xs font-semibold text-[#44546F]">Auto-fill from employee</span>
      <input
        list="af-employees"
        value={q}
        onChange={onChange}
        placeholder="Type name or staff code…"
        className="h-8 w-full sm:w-80 border border-[#8590A2] rounded-[3px] px-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4C9AFF]"
      />
      <datalist id="af-employees">
        {options.map((o) => <option key={o._id} value={labelOf(o)} />)}
      </datalist>
      <button
        type="button"
        onClick={onLoadClick}
        disabled={loading}
        className="h-8 px-3 rounded-[3px] text-sm font-medium bg-[#091E420F] hover:bg-[#091E4224] disabled:opacity-60"
      >
        {loading ? "Loading…" : "Load assets"}
      </button>
      <span className="text-xs text-[#626F86]">Fills name, position, department and the assets they currently hold in both the Issuance and Handover forms.</span>
    </div>
  );
}

/* ================= SAVED FORMS (stored in the database) ================= */
const FORMS_API = "/asset-forms"; // base path of assetFormRoutes (change if yours differs)
const TYPE_LABEL = { issuance: "Asset Issuance", handover: "Asset Handover" };
const fmtDT = (d) => (d ? new Date(d).toLocaleString() : "—");

function SavedForms({ isSuper, onOpen }) {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [type, setType] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);

  const fetchRows = async () => {
    setLoading(true);
    try {
      const { data } = await api.get(FORMS_API, {
        params: { page, limit: 10, ...(q.trim() ? { q: q.trim() } : {}), ...(type ? { formType: type } : {}) },
      });
      setRows(data.forms || []);
      setPages(data.totalPages || 1);
      setTotal(data.total || 0);
    } catch (e) {
      toast.error(e?.response?.data?.msg || "Failed to load saved forms");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(fetchRows, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, type, page]);

  const remove = async (f) => {
    if (!window.confirm(`Delete the ${TYPE_LABEL[f.formType]} for ${f.employeeName}? This cannot be undone.`)) return;
    try {
      await api.delete(`${FORMS_API}/${f._id}`);
      toast.success("Form deleted");
      fetchRows();
    } catch (e) {
      toast.error(e?.response?.data?.msg || "Failed to delete");
    }
  };

  const th = "py-2.5 px-3 text-left text-xs font-semibold text-[#626F86] whitespace-nowrap";
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <input
          value={q}
          onChange={(e) => { setQ(e.target.value); setPage(1); }}
          placeholder="Search employee, reference no, asset code…"
          className="h-8 w-full sm:w-80 border border-[#8590A2] bg-white rounded-[3px] px-2.5 text-sm outline-none focus:ring-2 focus:ring-[#4C9AFF]"
        />
        <select
          value={type}
          onChange={(e) => { setType(e.target.value); setPage(1); }}
          aria-label="Form type"
          className="h-8 border border-[#8590A2] bg-white rounded-[3px] px-2 text-sm outline-none focus:ring-2 focus:ring-[#4C9AFF]"
        >
          <option value="">All forms</option>
          <option value="issuance">Asset Issuance</option>
          <option value="handover">Asset Handover</option>
        </select>
      </div>

      <div className="bg-white border border-[#DCDFE4] rounded-[3px] overflow-x-auto">
        <table className="w-full text-sm min-w-[900px]">
          <thead>
            <tr className="border-b-2 border-[#DCDFE4]">
              {["Form", "Ref no", "Employee", "Department", "Handover date", "Assets", "Saved by", "Saved on", ""].map((h) => (
                <th key={h} className={th}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-[#EBECF0]">
            {loading ? (
              <tr><td colSpan={9} className="py-10 text-center text-[#626F86]">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={9} className="py-10 text-center text-[#626F86]">No saved forms yet</td></tr>
            ) : rows.map((f) => (
              <tr key={f._id} className="hover:bg-[#F7F8F9]">
                <td className="py-2.5 px-3 whitespace-nowrap font-medium">{TYPE_LABEL[f.formType]}</td>
                <td className="py-2.5 px-3 whitespace-nowrap">{f.refNo || "—"}</td>
                <td className="py-2.5 px-3">{f.employeeName}</td>
                <td className="py-2.5 px-3">{f.department || "—"}</td>
                <td className="py-2.5 px-3 whitespace-nowrap">{f.handoverDate || "—"}</td>
                <td className="py-2.5 px-3">{f.itemCount}</td>
                <td className="py-2.5 px-3 text-[#626F86]">{f.createdByName || "—"}</td>
                <td className="py-2.5 px-3 whitespace-nowrap text-[#626F86]">{fmtDT(f.updatedAt || f.createdAt)}</td>
                <td className="py-2.5 px-3 whitespace-nowrap text-right">
                  <button onClick={() => onOpen(f._id)} className="h-7 px-2.5 rounded-[3px] text-xs font-medium bg-[#091E420F] hover:bg-[#091E4224]">
                    Open
                  </button>
                  {isSuper && (
                    <button onClick={() => remove(f)} className="ml-1 h-7 px-2.5 rounded-[3px] text-xs font-medium text-[#C9372C] hover:bg-[#FFEDEB]">
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!loading && rows.length > 0 && (
        <div className="flex items-center justify-between mt-3 text-xs text-[#626F86]">
          <span>{total} saved form{total === 1 ? "" : "s"}</span>
          <div className="flex items-center gap-2">
            <button disabled={page === 1} onClick={() => setPage(page - 1)} className="h-7 px-2.5 rounded-[3px] bg-[#091E420F] hover:bg-[#091E4224] disabled:opacity-50">Previous</button>
            <span>Page {page} of {pages}</span>
            <button disabled={page >= pages} onClick={() => setPage(page + 1)} className="h-7 px-2.5 rounded-[3px] bg-[#091E420F] hover:bg-[#091E4224] disabled:opacity-50">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ================= PAGE ================= */
const TABS = [
  { key: "issuance", label: "Asset Issuance", code: "MD/IT/FM/08" },
  { key: "handover", label: "Asset Handover", code: "MD/IT/FM/09" },
];

export default function AssetForms() {
  const { user } = useAuth();
  const isSuper = user?.role === "super_admin";

  const [tab, setTab] = useState("issuance"); // "issuance" | "handover" | "saved"
  const [issuance, setIssuance] = useState(freshIssuance);
  const [handover, setHandover] = useState(freshHandover);
  const [employeeId, setEmployeeId] = useState(null);                 // employee picked in the auto-fill bar
  const [savedIds, setSavedIds] = useState({ issuance: null, handover: null }); // set once a form is stored
  const [saving, setSaving] = useState(false);
  const isForm = tab !== "saved";

  const reset = () => {
    if (!window.confirm("Clear this form?")) return;
    if (tab === "issuance") setIssuance(freshIssuance());
    else setHandover(freshHandover());
    setSavedIds((s) => ({ ...s, [tab]: null })); // a cleared form is a new record
  };

  // Fill the open form from the employee's record + the assets they currently hold
  const applyEmployee = ({ employee, items, assetNo }) => {
    const rows = (items || []).map((i) => ({ ...i, qty: String(i.qty ?? 1) }));
    if (String(employee._id) !== String(employeeId)) setSavedIds({ issuance: null, handover: null });
    setEmployeeId(employee._id || null);
    const fill = (min) => [...rows, ...emptyItems(Math.max(0, min - rows.length))];

    // One lookup fills BOTH forms, so switching tabs shows the same employee and assets
    setIssuance((d) => ({
      ...d,
      assetNo: assetNo || "",
      employeeName: employee.name || "",
      position: employee.designation || "",
      department: employee.department || "",
      items: fill(6),
    }));
    setHandover((d) => ({
      ...d,
      refNo: assetNo || "",
      employeeName: employee.name || "",
      designation: employee.designation || "",
      department: employee.department || "",
      items: fill(7),
    }));

    if (rows.length) toast.success(`Loaded ${rows.length} asset${rows.length > 1 ? "s" : ""} for ${employee.name} into both forms`);
    else toast(`${employee.name} has no assets assigned right now`);
  };

  /* ----- store in the database ----- */
  const save = async () => {
    const d = tab === "issuance" ? issuance : handover;
    if (!d.employeeName.trim()) return toast.error("Enter the employee name before saving");

    const payload =
      tab === "issuance"
        ? {
            formType: "issuance", employeeId,
            refNo: d.assetNo, employeeName: d.employeeName, position: d.position, department: d.department,
            handoverDate: d.handoverDate, handoverBy: d.handoverBy, items: d.items,
          }
        : {
            formType: "handover", employeeId,
            refNo: d.refNo, employeeName: d.employeeName, position: d.designation, department: d.department,
            handoverDate: d.handoverDate, handoverTo: d.handoverTo, reason: d.reason, items: d.items,
          };

    setSaving(true);
    try {
      const id = savedIds[tab];
      const { data } = id ? await api.put(`${FORMS_API}/${id}`, payload) : await api.post(FORMS_API, payload);
      setSavedIds((s) => ({ ...s, [tab]: data.form._id }));
      toast.success(id ? "Form updated" : "Form saved");
    } catch (err) {
      toast.error(err?.response?.data?.msg || "Failed to save the form");
    } finally {
      setSaving(false);
    }
  };

  // Open a stored form back into the editor (print / download / edit / update)
  const openSaved = async (id) => {
    try {
      const { data } = await api.get(`${FORMS_API}/${id}`);
      const f = data.form;
      const rows = (f.items || []).map((i) => ({
        particulars: i.particulars || "", assetCode: i.assetCode || "", qty: i.qty || "", remarks: i.remarks || "",
      }));
      const fill = (min) => [...rows, ...emptyItems(Math.max(0, min - rows.length))];

      if (f.formType === "issuance") {
        setIssuance({
          employeeName: f.employeeName || "", assetNo: f.refNo || "", position: f.position || "",
          handoverDate: f.handoverDate || "", department: f.department || "", handoverBy: f.handoverBy || "IT",
          items: fill(6),
        });
        setHandover(freshHandover());
      } else {
        setHandover({
          refNo: f.refNo || "", employeeName: f.employeeName || "", handoverDate: f.handoverDate || "",
          designation: f.position || "", handoverTo: f.handoverTo || "", department: f.department || "",
          reason: f.reason || "", items: fill(7),
        });
        setIssuance(freshIssuance());
      }
      setEmployeeId(f.employee || null);
      setSavedIds({ issuance: null, handover: null, [f.formType]: f._id });
      setTab(f.formType);
    } catch (err) {
      toast.error(err?.response?.data?.msg || "Could not open the form");
    }
  };

  const [downloading, setDownloading] = useState(false);

  const fileTitle = () => {
    const ref = tab === "issuance" ? issuance.assetNo : handover.refNo;
    return `${tab === "issuance" ? "MD-IT-FM-08 Asset Issuance" : "MD-IT-FM-09 Asset Handover"}${ref ? ` - ${ref}` : ""}`;
  };

  // Print: opens the browser print dialog (title is used as the file name if "Save as PDF" is chosen)
  const print = () => {
    const prev = document.title;
    document.title = fileTitle();
    window.print();
    setTimeout(() => { document.title = prev; }, 500);
  };

  // Download: builds an A4 PDF file directly (needs: npm i html2canvas jspdf)
  const download = async () => {
    const el = document.getElementById("print-area");
    if (!el) return;
    setDownloading(true);
    try {
      const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas"), import("jspdf")]);

      const canvas = await html2canvas(el, {
        scale: 3, // sharper, since the form is now drawn larger
        backgroundColor: "#ffffff",
        useCORS: true,
        onclone: (doc) => {
          // hide screen-only bits, like @media print does
          const s = doc.createElement("style");
          s.textContent =
            ".af-noprint{display:none!important}.af-sheet{border:0!important;padding:8px 0 0!important;margin:0!important}" +
            ".af-in::placeholder{color:transparent!important}.af-in:hover,.af-in:focus{background:transparent!important}" +
            "span.af-in{display:block;flex:1;white-space:pre-wrap;word-break:break-word;min-height:1.25em;line-height:1.25}";
          doc.head.appendChild(s);

          // html2canvas does not draw text typed into <input> boxes properly (blank / cut-off),
          // so swap every input for plain text with the same value before the capture
          doc.querySelectorAll("input.af-in").forEach((input) => {
            const span = doc.createElement("span");
            span.className = input.className;
            span.textContent = input.value;
            input.parentNode.replaceChild(span, input);
          });
        },
      });

      const pdf = new jsPDF({ unit: "mm", format: "a4", orientation: "portrait" });
      const pageW = 210, pageH = 297;
      const marginX = 6, marginTop = 8, marginBottom = 6; // small margins = the form fills more of the page
      let w = pageW - marginX * 2;
      let h = (canvas.height * w) / canvas.width;
      const maxH = pageH - marginTop - marginBottom;
      if (h > maxH) { // still keep it on one page
        h = maxH;
        w = (canvas.width * h) / canvas.height;
      }
      pdf.addImage(canvas.toDataURL("image/jpeg", 0.95), "JPEG", (pageW - w) / 2, marginTop, w, h);
      pdf.save(`${fileTitle()}.pdf`);
    } catch (err) {
      console.error("PDF ERROR:", err);
      toast.error("Could not create the PDF. Use Print and choose Save as PDF instead.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F8F9] px-4 sm:px-6 lg:px-10 py-6" style={{ color: "#172B4D" }}>
      <style>{CSS}</style>

      <div className="af-noprint">
        <nav className="text-xs text-[#626F86] mb-2">Service desk <span className="mx-1">/</span> IT forms</nav>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-4">
          <div>
            <h1 className="text-2xl font-medium">IT asset forms</h1>
            <p className="text-sm text-[#626F86] mt-1">Fill in a form, save it to the database, then print it or download it as PDF.</p>
          </div>
          {isForm && (
          <div className="flex items-center gap-2">
            {savedIds[tab] && (
              <span className="text-xs font-semibold px-2 h-6 inline-flex items-center rounded-[3px] bg-[#DCFFF1] text-[#216E4E]">
                Saved
              </span>
            )}
            <button onClick={reset} className="h-8 px-3 rounded-[3px] text-sm font-medium bg-[#091E420F] hover:bg-[#091E4224]">
              Clear
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="h-8 px-3 rounded-[3px] text-sm font-medium bg-[#091E420F] hover:bg-[#091E4224] disabled:opacity-60"
            >
              {saving ? "Saving…" : savedIds[tab] ? "Update" : "Save"}
            </button>
            <button
              onClick={print}
              className="h-8 px-3 rounded-[3px] text-sm font-medium bg-[#091E420F] hover:bg-[#091E4224]"
            >
              Print
            </button>
            <button
              onClick={download}
              disabled={downloading}
              className="h-8 px-3 rounded-[3px] text-sm font-medium text-white bg-[#0C66E4] hover:bg-[#0055CC] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {downloading ? "Preparing…" : "Download PDF"}
            </button>
          </div>
          )}
        </div>

        <div className="flex gap-1 border-b border-[#DCDFE4] mb-5" role="tablist">
          {TABS.map((t) => (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => setTab(t.key)}
              className={`px-4 h-9 text-sm font-medium border-b-2 -mb-px ${
                tab === t.key ? "border-[#0C66E4] text-[#0C66E4]" : "border-transparent text-[#44546F] hover:text-[#172B4D]"
              }`}
            >
              {t.label} <span className="text-xs font-normal text-[#626F86]">({t.code})</span>
            </button>
          ))}
          <button
            role="tab"
            aria-selected={tab === "saved"}
            onClick={() => setTab("saved")}
            className={`px-4 h-9 text-sm font-medium border-b-2 -mb-px ${
              tab === "saved" ? "border-[#0C66E4] text-[#0C66E4]" : "border-transparent text-[#44546F] hover:text-[#172B4D]"
            }`}
          >
            Saved forms
          </button>
        </div>
      </div>

      {tab === "saved" ? (
        <div className="af-noprint">
          <SavedForms isSuper={isSuper} onOpen={openSaved} />
        </div>
      ) : (
        <>
          <div className="af-noprint">
            <EmployeeAutofill onLoaded={applyEmployee} />
          </div>

          {tab === "issuance"
            ? <IssuanceForm data={issuance} setData={setIssuance} />
            : <HandoverForm data={handover} setData={setHandover} />}
        </>
      )}
    </div>
  );
}