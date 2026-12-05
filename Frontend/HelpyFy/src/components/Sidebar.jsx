import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useAuth } from "../auth/AuthContext.jsx";
import useAssetFormsAccess from "../hooks/UseAssetFormAccess.jsx";
import {
  LayoutDashboard,
  Plus,
  Ticket,
  Package,
  User,
  Users,
  LifeBuoy,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  BarChart3,
  List,
  UserCog,
  History,
  Printer,
  Laptop,
  Tablet,
  Upload,
  FileText,
  Route as RouteIcon, // NEW: Routes page icon
} from "lucide-react";

/* tokens
   brand:   #43A047
   dark:    #2E7D32  (active text, icons on tint)
   tint:    #E8F5E9  (active background)
*/

export default function Sidebar({ collapsed, setCollapsed }) {
  const location = useLocation();
  const { user } = useAuth();
  const role = (user?.role || "guest").toLowerCase();
  const formsAllowed = useAssetFormsAccess() === true; // Asset Forms is AQC only

  // ================= GROUPS =================
  const employeeChildren = [
    { to: "/admin/employees", icon: Users, label: "Employees" },
    { to: "/admin/company-access", icon: UserCog, label: "Users" },
    { to: "/admin/assets/upload-excel", icon: Upload, label: "Employee Upload" },
  ];

  const itSupportEmployeeChildren = [
    { to: "/admin/it-support-users", icon: Users, label: "Company Users" },
    { to: "/admin/assets/upload-excel", icon: Upload, label: "Employee Upload" },
  ];

  // assetChildren is only rendered for super_admin and it_support,
  // so the Routes link is visible to those two roles only
  const assetChildren = [
    { to: "/admin/assets/fiori", icon: LayoutDashboard, label: "Asset Dashboard" },
    { to: "/admin/assets", icon: Package, label: "Asset Management" },
    { to: "/admin/routes", icon: RouteIcon, label: "Routes" }, // NEW
    { to: "/admin/assets/history", icon: History, label: "Asset History" },
    ...(formsAllowed ? [{ to: "/admin/assets/forms", icon: FileText, label: "Asset Forms" }] : []),
    { to: "/admin/assets/upload-printer", icon: Printer, label: "Upload Printer" },
    { to: "/admin/assets/upload-laptop", icon: Laptop, label: "Upload System" },
    { to: "/admin/assets/upload-hht", icon: Tablet, label: "Upload HHT" },
  ];

  const ticketChildren = [
    { to: "/admin/tickets", icon: List, label: "All Tickets" },
    { to: "/admin/ticket-dashboard", icon: BarChart3, label: "Ticket Dashboard" },
    { to: "/admin/it-support/create-ticket", icon: Plus, label: "Create Ticket" },
  ];

  const itSupportTicketChildren = [
    { to: "/admin/tickets", icon: List, label: "Company Tickets" },
    { to: "/admin/it-support/create-ticket", icon: Plus, label: "Create Ticket" },
  ];

  const ticketItems = role === "it_support" ? itSupportTicketChildren : ticketChildren;
  const employeeItems = role === "it_support" ? itSupportEmployeeChildren : employeeChildren;

  const groupHasActive = (children) => children.some((c) => location.pathname === c.to);

  const [openGroups, setOpenGroups] = useState({
    employees: groupHasActive(employeeItems),
    assets: groupHasActive(assetChildren),
    tickets: groupHasActive(ticketItems),
  });

  useEffect(() => {
    setOpenGroups((prev) => ({
      employees: prev.employees || groupHasActive(employeeItems),
      assets: prev.assets || groupHasActive(assetChildren),
      tickets: prev.tickets || groupHasActive(ticketItems),
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  const toggleGroup = (key) => {
    if (collapsed) {
      setCollapsed(false);
      setOpenGroups((prev) => ({ ...prev, [key]: true }));
      return;
    }
    setOpenGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // ================= STYLES =================
  const activeBar =
    "relative before:content-[''] before:absolute before:left-0 before:top-1.5 before:bottom-1.5 before:w-[3px] before:rounded-r before:bg-[#43A047]";

  const activeCls = `${activeBar} bg-[#E8F5E9] text-[#2E7D32] font-semibold`;
  const idleCls = "text-gray-700 hover:bg-gray-100 hover:text-gray-900";

  const isActive = (path) => (location.pathname === path ? activeCls : idleCls);

  const focusRing =
    "focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#43A047]";

  const NavItem = ({ to, icon: Icon, label }) => {
    const active = location.pathname === to;
    return (
      <Link
        to={to}
        title={collapsed ? label : undefined}
        aria-current={active ? "page" : undefined}
        className={`flex items-center ${
          collapsed ? "justify-center" : "gap-3"
        } px-3 h-10 rounded-md text-[15px] transition-colors ${focusRing} ${isActive(to)}`}
      >
        <Icon size={20} className={`shrink-0 ${active ? "text-[#2E7D32]" : "text-gray-500"}`} />
        {!collapsed && <span className="whitespace-nowrap">{label}</span>}
      </Link>
    );
  };

  const NavGroup = ({ id, icon: Icon, label, children }) => {
    const open = openGroups[id];
    const hasActive = groupHasActive(children);

    return (
      <div>
        <button
          type="button"
          onClick={() => toggleGroup(id)}
          title={collapsed ? label : undefined}
          aria-expanded={open}
          className={`w-full flex items-center ${
            collapsed ? "justify-center" : "gap-3"
          } px-3 h-10 rounded-md text-[15px] transition-colors ${focusRing} ${
            hasActive && (!open || collapsed)
              ? activeCls
              : hasActive
              ? "text-[#2E7D32] font-semibold hover:bg-gray-100"
              : idleCls
          }`}
        >
          <Icon
            size={20}
            className={`shrink-0 ${hasActive ? "text-[#2E7D32]" : "text-gray-500"}`}
          />
          {!collapsed && (
            <>
              <span className="whitespace-nowrap flex-1 text-left">{label}</span>
              <ChevronDown
                size={16}
                className={`shrink-0 text-gray-400 transition-transform duration-200 ${
                  open ? "rotate-180" : ""
                }`}
              />
            </>
          )}
        </button>

        {!collapsed && open && (
          <div className="mt-0.5 mb-1 ml-[23px] pl-2.5 border-l border-gray-200 space-y-0.5">
            {children.map(({ to, icon: ChildIcon, label: childLabel }) => {
              const active = location.pathname === to;
              return (
                <Link
                  key={to}
                  to={to}
                  aria-current={active ? "page" : undefined}
                  className={`flex items-center gap-2.5 px-3 h-9 rounded-md text-sm transition-colors ${focusRing} ${isActive(
                    to
                  )}`}
                >
                  <ChildIcon
                    size={17}
                    className={`shrink-0 ${active ? "text-[#2E7D32]" : "text-gray-400"}`}
                  />
                  <span className="whitespace-nowrap">{childLabel}</span>
                </Link>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  const SectionLabel = ({ children }) =>
    !collapsed ? (
      <p className="text-[13px] font-semibold text-gray-500 px-3 mb-2">{children}</p>
    ) : (
      <div className="h-px bg-gray-200 mx-3 mb-2" />
    );

  return (
    <aside
      className={`h-[calc(100vh-65px)] bg-white border-r border-gray-200 flex flex-col transition-all duration-300 ${
        collapsed ? "w-[72px]" : "w-[260px]"
      }`}
    >
      {/* HEADER: project-style, like Jira Service Management */}
      <div
        className={`h-14 border-b border-gray-200 flex items-center ${
          collapsed ? "justify-center" : "justify-between pl-4 pr-2"
        }`}
      >
        {!collapsed && (
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-md bg-[#43A047] text-white flex items-center justify-center shrink-0">
              <LifeBuoy size={18} />
            </div>
            <div className="min-w-0 leading-tight">
              <p className="text-base font-semibold text-gray-900 truncate">Service desk</p>
              <p className="text-[13px] text-gray-500 truncate">IT support project</p>
            </div>
          </div>
        )}

        <button
          onClick={() => setCollapsed(!collapsed)}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className={`w-8 h-8 rounded-md text-gray-500 hover:bg-gray-100 hover:text-[#2E7D32] flex items-center justify-center transition-colors ${focusRing}`}
        >
          {collapsed ? <ChevronRight size={18} /> : <ChevronLeft size={18} />}
        </button>
      </div>

      {/* MENU */}
      <div className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5 [scrollbar-width:thin]">
        {(role === "user" || role === "hr") && (
          <div>
            <SectionLabel>User menu</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/" icon={LayoutDashboard} label="Dashboard" />
              <NavItem to="/create" icon={Plus} label="Create Ticket" />
              <NavItem to="/tickets" icon={Ticket} label="My Tickets" />
              <NavItem to="/my-assets" icon={Package} label="My Assets" />
              <NavItem to="/profile" icon={User} label="Profile" />
            </div>
          </div>
        )}

        {role === "hr" && (
          <div>
            <SectionLabel>HR</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/admin/employees" icon={Users} label="Employee Master" />
              <NavItem to="/admin/assets/upload-excel" icon={Upload} label="Employee Upload" />
            </div>
          </div>
        )}

        {role === "super_admin" && (
          <div>
            <SectionLabel>Super admin</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/admin/dashboard" icon={LayoutDashboard} label="Dashboard" />
              <NavGroup id="tickets" icon={Ticket} label="Tickets">
                {ticketItems}
              </NavGroup>
              <NavGroup id="assets" icon={Package} label="Asset Management">
                {assetChildren}
              </NavGroup>
              <NavGroup id="employees" icon={Users} label="Employees">
                {employeeItems}
              </NavGroup>
            </div>
          </div>
        )}

        {role === "it_support" && (
          <div>
            <SectionLabel>IT support</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/admin/dashboard" icon={LayoutDashboard} label="Dashboard" />
              <NavGroup id="tickets" icon={Ticket} label="Tickets">
                {itSupportTicketChildren}
              </NavGroup>
              <NavGroup id="assets" icon={Package} label="Asset Management">
                {assetChildren}
              </NavGroup>
              <NavGroup id="employees" icon={Users} label="Employees">
                {employeeItems}
              </NavGroup>
            </div>
          </div>
        )}

        {role === "company_admin" && (
          <div>
            <SectionLabel>Company admin</SectionLabel>
            <div className="space-y-0.5">
              <NavItem to="/admin/dashboard" icon={LayoutDashboard} label="Dashboard" />
              <NavItem to="/admin/assets" icon={Package} label="Assets" />
              {formsAllowed && <NavItem to="/admin/assets/forms" icon={FileText} label="Asset Forms" />}
              <NavItem to="/admin/tickets" icon={Ticket} label="Tickets" />
            </div>
          </div>
        )}
      </div>

      {/* USER INFO */}
      <div className="border-t border-gray-200 px-3 py-3">
        <div className={`flex items-center ${collapsed ? "justify-center" : "gap-3"}`}>
          <div
            className="relative w-9 h-9 rounded-full bg-[#43A047] text-white flex items-center justify-center font-bold text-sm shrink-0"
            title={collapsed ? user?.name || "Guest" : undefined}
          >
            {user?.name?.charAt(0).toUpperCase() || "U"}
            <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-400 ring-2 ring-white" />
          </div>

          {!collapsed && (
            <div className="flex-1 min-w-0 leading-tight">
              <p className="text-[15px] font-semibold text-gray-900 truncate">{user?.name || "Guest"}</p>
              <p className="text-[13px] text-gray-500 capitalize mt-0.5">{role.replace("_", " ")}</p>
            </div>
          )}
        </div>
      </div>
    </aside>
  );
}