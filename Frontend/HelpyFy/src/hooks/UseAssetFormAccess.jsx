// hooks/useAssetFormsAccess.js
// Frontend-only check: asset forms are shown only for the AQC company.
import { useAuth } from "../auth/AuthContext.jsx";

const AQC_COMPANY_ID = "6a2f9c54bc772214af649221"; // company id of AQC (from AQC-TSK-... tasks)
const AQC_CODE = "AQC";

const idOf = (v) => String(v?._id || v || "");

export const canUseAssetForms = (user) => {
  if (!user) return false;
  if (user.role === "super_admin") return true; // platform level, sees every company
  if (!["it_support", "company_admin"].includes(user.role)) return false;

  // use the company code when the login data carries it, otherwise the company id
  const code = user.companyCode || user.company?.code || user.companyId?.code;
  if (code) return String(code).toUpperCase() === AQC_CODE;
  return idOf(user.companyId) === AQC_COMPANY_ID;
};

export default function useAssetFormsAccess() {
  const { user } = useAuth();
  return canUseAssetForms(user);
}