import { useEffect, useMemo, useState } from "react";
import api from "../api/axios";
import toast from "react-hot-toast";
import * as XLSX from "xlsx";
import {
  Search,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Trash2,
  Building2,
  Route as RouteIcon,
  Printer,
  Smartphone,
  CheckCircle2,
  Copy,
} from "lucide-react";

/* ============================================================
   Design tokens (same Atlassian / Jira palette as Employee Master)
   ============================================================ */
const inputCls =
  "h-9 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2.5 text-sm text-[#172B4D] " +
  "placeholder:text-[#7A869A] transition-colors hover:bg-[#EBECF0] " +
  "focus:border-[#4C9AFF] focus:bg-white focus:outline-none";

const btnBase =
  "inline-flex h-8 items-center justify-center gap-1.5 whitespace-nowrap rounded-[3px] px-3 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-[#4C9AFF] disabled:cursor-not-allowed disabled:opacity-50";
const btnPrimary = `${btnBase} bg-[#0052CC] text-white hover:bg-[#0065FF] active:bg-[#0747A6]`;
const btnDefault = `${btnBase} bg-[rgba(9,30,66,0.04)] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)] active:bg-[#DEEBFF] active:text-[#0052CC]`;
const btnDanger = `${btnBase} bg-[#DE350B] text-white hover:bg-[#FF5630] active:bg-[#BF2600]`;
const btnSubtle = `${btnBase} bg-transparent text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]`;

/* ============================================================
   Helpers
   ============================================================ */
const AVATAR_COLORS = [
  "#0052CC", "#00875A", "#5243AA", "#DE350B",
  "#FF8B00", "#00A3BF", "#6554C0", "#36B37E",
];

const initials = (name = "") =>
  name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";

const avatarColor = (name = "") => {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) | 0;
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
};

// "RAO ASAD ALI" -> "Rao Asad Ali" (only when fully upper-case)
const tidy = (v) => {
  if (!v) return "";
  if (v !== v.toUpperCase()) return v;
  return v.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
};

// Salesman = employee on the active assignment (asset's own fields as fallback)
const personOf = (a) => ({
  name: a?.employee?.name || a?.salesmanName || "",
  code: a?.employee?.staffCode || a?.salesmanCode || "",
});

// unique salesmen on a route (printer + HHT are usually the same person)
const routePeople = (r) => {
  const seen = new Map();
  [...(r.printers || []), ...(r.hhts || [])].forEach((a) => {
    const { name, code } = personOf(a);
    if (!name && !code) return;
    const key = code || name;
    if (!seen.has(key)) seen.set(key, { name, code });
  });
  return [...seen.values()];
};

const copyText = (text, label) => {
  navigator.clipboard
    ?.writeText(String(text))
    .then(() => toast.success(`${label} copied`))
    .catch(() => toast.error("Copy failed"));
};

// one source of truth for badge, stat cards, list filter and export
const routeStatus = (r) => {
  const p = r.printers?.length > 0;
  const h = r.hhts?.length > 0;
  if (p && h) return "complete";
  if (!p && !h) return "empty";
  if (!p) return "noPrinter";
  return "noHht";
};

const STATUS_LABEL = {
  complete: "Complete",
  noPrinter: "No printer",
  noHht: "No HHT",
  empty: "Nothing assigned",
};

const FILTER_LABELS = {
  complete: "Routes with printer and HHT",
  noPrinter: "Routes without a printer",
  noHht: "Routes without an HHT",
};

/* ============================================================
   Small presentational components
   ============================================================ */
function Lozenge({ tone, children }) {
  const tones = {
    success: "bg-[#E3FCEF] text-[#006644]",
    warning: "bg-[#FFF0B3] text-[#172B4D]",
    danger: "bg-[#FFEBE6] text-[#BF2600]",
    neutral: "bg-[#DFE1E6] text-[#42526E]",
  };
  return (
    <span
      className={`inline-block rounded-[3px] px-1.5 py-0.5 text-[11px] font-bold uppercase leading-4 tracking-wide ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

function StatusBadge({ route }) {
  const s = routeStatus(route);
  if (s === "complete") return <Lozenge tone="success">Complete</Lozenge>;
  if (s === "empty") return <Lozenge tone="danger">Nothing assigned</Lozenge>;
  return <Lozenge tone="warning">{STATUS_LABEL[s]}</Lozenge>;
}

function Avatar({ name }) {
  return (
    <span
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-white"
      style={{ backgroundColor: avatarColor(name) }}
    >
      {initials(name)}
    </span>
  );
}

function Field({ label, required, hint, className = "", children }) {
  return (
    <div className={className}>
      <label className="mb-1 block text-xs font-semibold text-[#5E6C84]">
        {label}
        {required && <span className="ml-0.5 text-[#DE350B]">*</span>}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-[#6B778C]">{hint}</p>}
    </div>
  );
}

function Modal({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(9,30,66,0.54)] p-4 sm:pt-[8vh]"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="w-full max-w-md rounded-[3px] bg-white shadow-[0_8px_16px_-4px_rgba(9,30,66,0.25),0_0_1px_rgba(9,30,66,0.31)]">
        <div className="flex items-center justify-between px-6 pb-2 pt-5">
          <h2 className="text-xl font-medium text-[#172B4D]">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-[3px] p-1 text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-6 py-3">{children}</div>
        <div className="flex justify-end gap-2 px-6 pb-5 pt-3">{footer}</div>
      </div>
    </div>
  );
}

// Static stat card, or a clickable filter card when onClick is passed
function StatCard({ label, value, icon: Icon, accent, onClick, active, hint }) {
  const content = (
    <>
      <div
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[3px]"
        style={{ backgroundColor: `${accent}1A`, color: accent }}
      >
        <Icon size={20} />
      </div>
      <div className="text-left">
        <p className="text-xs font-semibold text-[#5E6C84]">{label}</p>
        <p className="text-2xl font-medium leading-7 text-[#172B4D]">{value}</p>
        {hint && <p className="mt-0.5 text-[11px] text-[#6B778C]">{hint}</p>}
      </div>
    </>
  );

  const base = "flex w-full items-center gap-4 rounded-[3px] border bg-white px-4 py-3";

  if (!onClick) return <div className={`${base} border-[#DFE1E6]`}>{content}</div>;

  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={`${base} cursor-pointer transition-colors focus:outline-none focus:ring-2 focus:ring-[#4C9AFF] ${
        active ? "border-[#4C9AFF] bg-[#DEEBFF]" : "border-[#DFE1E6] hover:bg-[#F4F5F7]"
      }`}
      style={active ? { boxShadow: `inset 3px 0 0 ${accent}` } : undefined}
    >
      {content}
    </button>
  );
}

function RouteChip({ code }) {
  return (
    <span className="inline-flex h-6 items-center rounded-[3px] bg-[#DEEBFF] px-2 font-mono text-[13px] font-bold text-[#0747A6]">
      {code}
    </span>
  );
}

// Salesman column: one person for the whole route
function PeopleCell({ people }) {
  if (people.length === 0) {
    return <span className="text-xs text-[#97A0AF]">Unassigned</span>;
  }
  return (
    <div className="flex flex-col gap-2">
      {people.map((p) => (
        <div key={p.code || p.name} className="flex items-center gap-2.5">
          <Avatar name={p.name || p.code} />
          <div className="min-w-0 leading-4">
            <p className="truncate text-[13px] font-medium text-[#172B4D]">
              {tidy(p.name) || "—"}
            </p>
            {p.code && <p className="text-xs text-[#6B778C]">Staff {p.code}</p>}
          </div>
        </div>
      ))}
    </div>
  );
}

// One printer / HHT entry. Route comes from the Asset;
// the person is the employee on the active assignment.
function AssetCell({ items, icon: Icon, showPerson }) {
  if (!items || items.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#BF2600]">
        <span className="h-1.5 w-1.5 rounded-full bg-[#DE350B]" />
        Not assigned
      </span>
    );
  }
  return (
    <div className="flex flex-col gap-3">
      {items.map((a) => {
        const { name } = personOf(a);
        return (
          <div key={a._id} className="flex items-start gap-2.5">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] bg-[#F4F5F7] text-[#6B778C]">
              <Icon size={14} />
            </span>
            <div className="min-w-0 leading-5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="font-mono text-[13px] font-semibold text-[#172B4D]">
                  {a.assetCode}
                </span>
                {a.model && (
                  <span className="rounded-[3px] bg-[#F4F5F7] px-1.5 text-[11px] font-medium leading-4 text-[#5E6C84]">
                    {a.model}
                  </span>
                )}
              </div>

              {a.serialNumber ? (
                <button
                  type="button"
                  onClick={() => copyText(a.serialNumber, "Serial number")}
                  title="Copy serial number"
                  className="group/sn inline-flex items-center gap-1 rounded-[3px] text-xs text-[#6B778C] hover:text-[#0052CC] focus:outline-none focus:ring-2 focus:ring-[#4C9AFF]"
                >
                  <span>S/N</span>
                  <span className="font-mono text-[#42526E] group-hover/sn:text-[#0052CC]">
                    {a.serialNumber}
                  </span>
                  <Copy size={11} className="opacity-0 transition-opacity group-hover/sn:opacity-100" />
                </button>
              ) : (
                <p className="text-xs text-[#97A0AF]">No serial number</p>
              )}

              {showPerson && name && (
                <p className="text-xs text-[#6B778C]">{tidy(name)}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ============================================================
   Page
   ============================================================ */
export default function AdminRouteBoard() {
  const [routes, setRoutes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [companyFilter, setCompanyFilter] = useState("All"); // super_admin scoping
  const [statusFilter, setStatusFilter] = useState("all"); // all | complete | noPrinter | noHht
  const [companies, setCompanies] = useState([]);

  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [showAdd, setShowAdd] = useState(false);
  const [newNo, setNewNo] = useState("");
  const [newCompanyId, setNewCompanyId] = useState("");
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [seeding, setSeeding] = useState(false);

  // ================= USER INFO =================
  const user = JSON.parse(localStorage.getItem("user"));
  const isSuperAdmin = user?.role === "super_admin";

  // super admin must pick one company before creating / seeding routes
  const activeCompanyId = isSuperAdmin
    ? companyFilter !== "All"
      ? companyFilter
      : ""
    : user?.companyId;

  // ================= LOAD =================
  const loadRoutes = async (companyId = companyFilter) => {
    try {
      setLoading(true);
      const res = await api.get("/routes", {
        params: isSuperAdmin && companyId && companyId !== "All" ? { companyId } : {},
      });
      setRoutes(res.data);
    } catch (err) {
      console.error(err.response?.data || err);
      toast.error(err.response?.data?.msg || "Failed to load routes");
    } finally {
      setLoading(false);
    }
  };

  const loadCompanies = async () => {
    try {
      const res = await api.get("/companies");
      setCompanies(res.data.companies || []);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    if (isSuperAdmin) loadCompanies();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    loadRoutes(companyFilter);
    setPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companyFilter]);

  // ================= ADD ROUTE =================
  const nextNumber = useMemo(
    () => (routes.length ? Math.max(...routes.map((r) => r.routeNumber)) + 1 : 101),
    [routes]
  );

  const openAdd = () => {
    setNewNo(String(nextNumber));
    setNewCompanyId(activeCompanyId || "");
    setShowAdd(true);
  };

  const addRoute = async () => {
    const num = parseInt(newNo, 10);
    if (!num) return toast.error("Enter a valid route number");
    if (isSuperAdmin && !newCompanyId) return toast.error("Please select a company");

    try {
      setSaving(true);
      await api.post("/routes", {
        routeNumber: num,
        ...(isSuperAdmin ? { companyId: newCompanyId } : {}),
      });
      toast.success(`RT${num} added`);
      setShowAdd(false);
      setNewNo("");
      loadRoutes();
    } catch (err) {
      toast.error(err.response?.data?.msg || "Failed to add route");
    } finally {
      setSaving(false);
    }
  };

  // ================= SEED RT101 - RT172 =================
  const seedRoutes = async () => {
    if (isSuperAdmin && !activeCompanyId) {
      return toast.error("Select a company first");
    }
    try {
      setSeeding(true);
      await api.post("/routes/seed", isSuperAdmin ? { companyId: activeCompanyId } : {});
      toast.success("Routes RT101 to RT172 created");
      loadRoutes();
    } catch (err) {
      toast.error(err.response?.data?.msg || "Failed to create routes");
    } finally {
      setSeeding(false);
    }
  };

  // ================= DELETE ROUTE =================
  const confirmDelete = async () => {
    if (!deleteTarget) return;
    try {
      setDeleting(true);
      await api.delete(`/routes/${deleteTarget._id}`);
      toast.success(`${deleteTarget.routeCode} deleted`);
      setDeleteTarget(null);
      if (paginated.length === 1 && page > 1) setPage(page - 1);
      loadRoutes();
    } catch (err) {
      toast.error(err.response?.data?.msg || "Failed to delete route");
      setDeleteTarget(null);
    } finally {
      setDeleting(false);
    }
  };

  // ================= COUNTS =================
  const completeCount = useMemo(
    () => routes.filter((r) => routeStatus(r) === "complete").length,
    [routes]
  );
  const noPrinterCount = useMemo(
    () => routes.filter((r) => !r.printers?.length).length,
    [routes]
  );
  const noHhtCount = useMemo(
    () => routes.filter((r) => !r.hhts?.length).length,
    [routes]
  );

  const toggleStatusFilter = (value) => {
    setStatusFilter((cur) => (cur === value ? "all" : value));
    setPage(1);
  };

  // ================= SEARCH + STATUS FILTER (already sorted by route number) =================
  const filteredRoutes = useMemo(() => {
    const q = search.trim().toLowerCase();

    return routes.filter((r) => {
      if (statusFilter === "complete" && routeStatus(r) !== "complete") return false;
      if (statusFilter === "noPrinter" && r.printers?.length) return false;
      if (statusFilter === "noHht" && r.hhts?.length) return false;

      if (!q) return true;
      const assets = [...(r.printers || []), ...(r.hhts || [])];
      return (
        r.routeCode.toLowerCase().includes(q) ||
        assets.some((a) => {
          const { name, code } = personOf(a);
          return (
            a.assetCode?.toLowerCase().includes(q) ||
            a.serialNumber?.toLowerCase().includes(q) ||
            a.model?.toLowerCase().includes(q) ||
            name.toLowerCase().includes(q) ||
            code.toLowerCase().includes(q)
          );
        })
      );
    });
  }, [routes, search, statusFilter]);

  // ================= EXCEL EXPORT =================
  const exportToExcel = () => {
    if (filteredRoutes.length === 0) return toast.error("No routes to export");

    const names = (items, key) => (items || []).map((a) => a[key] || "").join(", ");
    const salesmen = (items) =>
      (items || [])
        .map((a) => {
          const { name, code } = personOf(a);
          return `${tidy(name)} ${code ? `(${code})` : ""}`.trim();
        })
        .filter(Boolean)
        .join(", ");

    const rows = filteredRoutes.map((r) => ({
      Route: r.routeCode,
      "Printer Code": names(r.printers, "assetCode"),
      "Printer Serial No": names(r.printers, "serialNumber"),
      "Printer Model": names(r.printers, "model"),
      "Printer Salesman": salesmen(r.printers),
      "HHT Code": names(r.hhts, "assetCode"),
      "HHT Serial No": names(r.hhts, "serialNumber"),
      "HHT Model": names(r.hhts, "model"),
      "HHT IMEI": names(r.hhts, "imei"),
      "HHT Salesman": salesmen(r.hhts),
      Status: STATUS_LABEL[routeStatus(r)],
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    ws["!cols"] = [
      { wch: 10 }, { wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 28 },
      { wch: 16 }, { wch: 20 }, { wch: 18 }, { wch: 18 }, { wch: 28 }, { wch: 18 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Routes");

    const suffix = statusFilter !== "all" ? `_${statusFilter}` : "";
    const date = new Date().toISOString().slice(0, 10);
    XLSX.writeFile(wb, `routes${suffix}_${date}.xlsx`);

    toast.success(`Exported ${rows.length} route${rows.length === 1 ? "" : "s"}`);
  };

  // ================= PAGINATION =================
  const totalPages = Math.max(1, Math.ceil(filteredRoutes.length / pageSize));
  const paginated = filteredRoutes.slice((page - 1) * pageSize, page * pageSize);
  const from = filteredRoutes.length === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, filteredRoutes.length);

  const pageNumbers = Array.from({ length: totalPages }, (_, i) => i + 1).filter(
    (p) => p === 1 || p === totalPages || (p >= page - 1 && p <= page + 1)
  );

  const hasFilters = search || companyFilter !== "All" || statusFilter !== "all";

  const pageBtn = (active) =>
    `flex h-8 min-w-[32px] items-center justify-center rounded-[3px] px-2 text-sm font-medium transition-colors ${
      active ? "bg-[#DEEBFF] text-[#0052CC]" : "text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
    }`;

  const COLS = 6;
  const lastNo = routes.length ? routes[routes.length - 1].routeNumber : null;

  return (
    <div className="min-h-screen bg-[#F4F5F7] font-sans text-[#172B4D]">
      <div className="mx-auto max-w-[1400px] px-6 py-6 lg:px-10">
        {/* BREADCRUMB + TITLE */}
        <nav className="mb-2 flex items-center gap-1.5 text-sm text-[#5E6C84]">
          <button
            onClick={() => window.history.back()}
            className="hover:text-[#0052CC] hover:underline"
          >
            Admin
          </button>
          <span>/</span>
          <span>Routes</span>
        </nav>

        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-medium text-[#172B4D]">Routes</h1>
            <p className="mt-1 text-sm text-[#5E6C84]">
              {lastNo
                ? `Printer and HHT for each route, RT${routes[0].routeNumber} to RT${lastNo}`
                : "Printer and HHT for each route"}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={exportToExcel}
              disabled={loading || filteredRoutes.length === 0}
              className={btnDefault}
            >
              <Download size={14} />
              Export Excel
            </button>
            <button onClick={openAdd} className={btnPrimary}>
              <Plus size={14} />
              Add route
            </button>
          </div>
        </div>

        {/* STATS (Complete / No printer / No HHT cards are clickable filters) */}
        <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total routes" value={routes.length} icon={RouteIcon} accent="#0052CC" />
          <StatCard
            label="Complete"
            value={completeCount}
            icon={CheckCircle2}
            accent="#00875A"
            hint={statusFilter === "complete" ? "Click to clear filter" : "Click to view list"}
            active={statusFilter === "complete"}
            onClick={() => toggleStatusFilter("complete")}
          />
          <StatCard
            label="No printer"
            value={noPrinterCount}
            icon={Printer}
            accent="#DE350B"
            hint={statusFilter === "noPrinter" ? "Click to clear filter" : "Click to view list"}
            active={statusFilter === "noPrinter"}
            onClick={() => toggleStatusFilter("noPrinter")}
          />
          <StatCard
            label="No HHT"
            value={noHhtCount}
            icon={Smartphone}
            accent="#FF8B00"
            hint={statusFilter === "noHht" ? "Click to clear filter" : "Click to view list"}
            active={statusFilter === "noHht"}
            onClick={() => toggleStatusFilter("noHht")}
          />
        </div>

        {/* TABLE CARD */}
        <div className="rounded-[3px] border border-[#DFE1E6] bg-white">
          {/* TOOLBAR */}
          <div className="flex flex-wrap items-center gap-2 border-b border-[#DFE1E6] p-3">
            <div className="relative w-full sm:w-80">
              <Search
                size={16}
                className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B778C]"
              />
              <input
                placeholder="Search route, salesman, asset code or serial no"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                className={`${inputCls} pl-8`}
              />
            </div>

            {isSuperAdmin && (
              <div className="relative w-full sm:w-60">
                <Building2
                  size={15}
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-[#6B778C]"
                />
                <select
                  value={companyFilter}
                  onChange={(e) => setCompanyFilter(e.target.value)}
                  className={`${inputCls} cursor-pointer appearance-none truncate pl-8 pr-8`}
                >
                  <option value="All">All companies</option>
                  {companies.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  size={16}
                  className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B778C]"
                />
              </div>
            )}

            {/* Quick filter buttons (same filter as the stat cards) */}
            <div className="flex items-center gap-1">
              {[
                { key: "all", label: "All" },
                { key: "noPrinter", label: `No printer (${noPrinterCount})` },
                { key: "noHht", label: `No HHT (${noHhtCount})` },
              ].map((f) => (
                <button
                  key={f.key}
                  onClick={() => {
                    setStatusFilter(f.key);
                    setPage(1);
                  }}
                  className={`${btnBase} ${
                    statusFilter === f.key
                      ? "bg-[#344563] text-white hover:bg-[#344563]"
                      : "bg-[rgba(9,30,66,0.04)] text-[#42526E] hover:bg-[rgba(9,30,66,0.08)]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {hasFilters && (
              <button
                onClick={() => {
                  setSearch("");
                  setCompanyFilter("All");
                  setStatusFilter("all");
                  setPage(1);
                }}
                className={btnSubtle}
              >
                Clear filters
              </button>
            )}
          </div>

          {/* ACTIVE FILTER BANNER */}
          {statusFilter !== "all" && (
            <div
              className={`flex items-center justify-between gap-3 border-b px-4 py-2 text-sm ${
                statusFilter === "complete"
                  ? "border-[#ABF5D1] bg-[#E3FCEF] text-[#006644]"
                  : statusFilter === "noPrinter"
                  ? "border-[#FFBDAD] bg-[#FFEBE6] text-[#BF2600]"
                  : "border-[#FFE380] bg-[#FFFAE6] text-[#172B4D]"
              }`}
            >
              <span className="font-medium">
                {FILTER_LABELS[statusFilter]} — {filteredRoutes.length} route
                {filteredRoutes.length === 1 ? "" : "s"}
              </span>
              <button
                onClick={() => {
                  setStatusFilter("all");
                  setPage(1);
                }}
                className="inline-flex items-center gap-1 rounded-[3px] px-1.5 py-0.5 text-xs font-medium hover:bg-[rgba(9,30,66,0.08)]"
              >
                <X size={12} />
                Show all
              </button>
            </div>
          )}

          {/* TABLE */}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] border-collapse text-sm">
              <thead>
                <tr className="border-b-2 border-[#DFE1E6] bg-[#FAFBFC] text-left">
                  {["Route", "Salesman", "Printer", "HHT", "Status", ""].map((h, i) => (
                    <th key={i} className="px-4 py-2.5 text-xs font-semibold text-[#5E6C84]">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="border-b border-[#DFE1E6]">
                      <td colSpan={COLS} className="px-4 py-3">
                        <div className="h-6 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
                      </td>
                    </tr>
                  ))
                ) : paginated.length === 0 ? (
                  <tr>
                    <td colSpan={COLS} className="px-4 py-16 text-center">
                      {routes.length === 0 ? (
                        <>
                          <p className="text-base font-medium text-[#172B4D]">No routes yet</p>
                          <p className="mt-1 text-sm text-[#5E6C84]">
                            {isSuperAdmin && !activeCompanyId
                              ? "Select a company to create its routes."
                              : "Create RT101 to RT172 in one click, then add new routes any time."}
                          </p>
                          <button
                            onClick={seedRoutes}
                            disabled={seeding || (isSuperAdmin && !activeCompanyId)}
                            className={`${btnPrimary} mt-4`}
                          >
                            {seeding ? "Creating…" : "Create RT101 to RT172"}
                          </button>
                        </>
                      ) : (
                        <>
                          <p className="text-base font-medium text-[#172B4D]">No routes found</p>
                          <p className="mt-1 text-sm text-[#5E6C84]">
                            Try adjusting your search or filters.
                          </p>
                        </>
                      )}
                    </td>
                  </tr>
                ) : (
                  paginated.map((r) => {
                    const people = routePeople(r);
                    const multi = people.length > 1;
                    return (
                      <tr
                        key={r._id}
                        className="group border-b border-[#DFE1E6] align-top transition-colors hover:bg-[#F7F8F9]"
                      >
                        <td className="px-4 py-3.5">
                          <RouteChip code={r.routeCode} />
                        </td>
                        <td className="px-4 py-3.5">
                          <PeopleCell people={people} />
                        </td>
                        <td className="px-4 py-3.5">
                          <AssetCell items={r.printers} icon={Printer} showPerson={multi} />
                        </td>
                        <td className="px-4 py-3.5">
                          <AssetCell items={r.hhts} icon={Smartphone} showPerson={multi} />
                        </td>
                        <td className="px-4 py-3.5">
                          <StatusBadge route={r} />
                        </td>
                        <td className="px-4 py-3 text-right">
                          <button
                            onClick={() => setDeleteTarget(r)}
                            title={`Delete ${r.routeCode}`}
                            aria-label={`Delete ${r.routeCode}`}
                            className={`${btnSubtle} !w-8 !px-0 opacity-50 hover:!bg-[#FFEBE6] hover:!text-[#BF2600] hover:opacity-100 focus:opacity-100 group-hover:opacity-100`}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* PAGINATION */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#DFE1E6] px-4 py-3">
            <p className="text-sm text-[#5E6C84]">
              Showing{" "}
              <span className="font-medium text-[#172B4D]">
                {from}–{to}
              </span>{" "}
              of <span className="font-medium text-[#172B4D]">{filteredRoutes.length}</span>
            </p>

            <div className="flex items-center gap-1">
              <button
                onClick={() => setPage(page - 1)}
                disabled={page === 1}
                className={`${pageBtn(false)} disabled:cursor-not-allowed disabled:opacity-40`}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} />
              </button>

              {pageNumbers.map((p, i) => (
                <div key={p} className="flex items-center gap-1">
                  {i > 0 && pageNumbers[i - 1] !== p - 1 && (
                    <span className="px-1 text-[#6B778C]">…</span>
                  )}
                  <button onClick={() => setPage(p)} className={pageBtn(page === p)}>
                    {p}
                  </button>
                </div>
              ))}

              <button
                onClick={() => setPage(page + 1)}
                disabled={page === totalPages}
                className={`${pageBtn(false)} disabled:cursor-not-allowed disabled:opacity-40`}
                aria-label="Next page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* ADD ROUTE MODAL */}
      {showAdd && (
        <Modal
          title="Add route"
          onClose={() => !saving && setShowAdd(false)}
          footer={
            <>
              <button onClick={() => setShowAdd(false)} disabled={saving} className={btnSubtle}>
                Cancel
              </button>
              <button onClick={addRoute} disabled={saving || !newNo} className={btnPrimary}>
                {saving ? "Adding…" : "Add route"}
              </button>
            </>
          }
        >
          <p className="mb-4 text-xs text-[#5E6C84]">
            Required fields are marked with an asterisk <span className="text-[#DE350B]">*</span>
          </p>
          <div className="grid gap-4">
            {isSuperAdmin && (
              <Field label="Company" required>
                <div className="relative">
                  <select
                    value={newCompanyId}
                    onChange={(e) => setNewCompanyId(e.target.value)}
                    className={`${inputCls} cursor-pointer appearance-none pr-8`}
                  >
                    <option value="">Select a company</option>
                    {companies.map((c) => (
                      <option key={c._id} value={c._id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    size={16}
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[#6B778C]"
                  />
                </div>
              </Field>
            )}

            <Field
              label="Route number"
              required
              hint={newNo ? `This creates RT${parseInt(newNo, 10) || ""}` : "Numbers only, for example 173"}
            >
              <input
                type="number"
                min="1"
                className={inputCls}
                placeholder="Enter route number"
                value={newNo}
                onChange={(e) => setNewNo(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && addRoute()}
                autoFocus
              />
            </Field>
          </div>
        </Modal>
      )}

      {/* DELETE CONFIRM MODAL */}
      {deleteTarget && (
        <Modal
          title="Delete route?"
          onClose={() => !deleting && setDeleteTarget(null)}
          footer={
            <>
              <button onClick={() => setDeleteTarget(null)} disabled={deleting} className={btnSubtle}>
                Cancel
              </button>
              <button onClick={confirmDelete} disabled={deleting} className={btnDanger}>
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </>
          }
        >
          <p className="text-sm text-[#42526E]">
            You are about to delete{" "}
            <span className="font-semibold text-[#172B4D]">{deleteTarget.routeCode}</span>. This
            can't be undone.
          </p>
          <p className="mt-2 text-xs text-[#6B778C]">
            Printers and HHTs keep their route value. Only the route entry in this list is removed.
          </p>
        </Modal>
      )}
    </div>
  );
}