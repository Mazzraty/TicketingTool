// controllers/assetFormController.js
import mongoose from "mongoose";
import AssetForm from "../models/assetFormShema.js";
import EmployeeMaster from "../models/employeeMasterSchema.js";
import AssetAssignment from "../models/assignmentSchema.js";

const uid = (user) => String(user.id || user._id);
const isSuper = (user) => user.role === "super_admin";

/* =========================
   Asset forms: Super Admin + the AQC company (IT support / company admin) only
   (the company is identified by its "code" field; change it with ASSET_FORMS_COMPANY_CODE in .env)
========================= */
const FORMS_COMPANY_CODE = (process.env.ASSET_FORMS_COMPANY_CODE || "AQC").toUpperCase();
const FORMS_ROLES = ["it_support", "company_admin"];

const isFormsCompany = async (companyId) => {
  if (!mongoose.isValidObjectId(companyId)) return false;
  const company = await mongoose.model("Company").findById(companyId).select("code").lean();
  return String(company?.code || "").toUpperCase() === FORMS_COMPANY_CODE;
};

const canUseForms = async (user) => {
  if (isSuper(user)) return true;
  if (!FORMS_ROLES.includes(user.role)) return false;
  return isFormsCompany(user.companyId);
};

// Tells the frontend whether to show the page
export const getFormsAccess = async (req, res) => {
  try {
    res.json({ allowed: await canUseForms(req.user) });
  } catch (err) {
    console.error("FORMS ACCESS ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};

// Blocks every asset-form route for anyone else
export const requireFormsCompany = async (req, res, next) => {
  try {
    if (await canUseForms(req.user)) return next();
    res.status(403).json({ msg: "Asset forms are only available for AQC and Super Admin" });
  } catch (err) {
    console.error("FORMS GUARD ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};

// same company rules as the asset controller
const getCompanyFilter = (user, query = {}) => {
  if (isSuper(user)) {
    const selected = user.companyId || query.companyId;
    return selected ? { companyId: selected } : {};
  }
  return { companyId: user.companyId };
};

const str = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const REASONS = ["", "On Leave", "Resignation", "Others"];

// Whitelists and trims everything coming from the form
const cleanBody = (b) => ({
  formType: b.formType,
  refNo: str(b.refNo, 50),
  employeeName: str(b.employeeName, 150),
  position: str(b.position, 150),
  department: str(b.department, 150),
  handoverDate: str(b.handoverDate, 30),
  handoverBy: str(b.handoverBy, 100),
  handoverTo: str(b.handoverTo, 150),
  reason: REASONS.includes(b.reason) ? b.reason : "",
  items: (Array.isArray(b.items) ? b.items : [])
    .map((i) => ({
      particulars: str(i?.particulars, 200),
      assetCode: str(i?.assetCode, 100),
      qty: str(String(i?.qty ?? ""), 20),
      remarks: str(i?.remarks, 200),
    }))
    .filter((i) => i.particulars || i.assetCode || i.qty || i.remarks) // drop blank rows
    .slice(0, 30),
});

/* ========================= CREATE ========================= */
export const createAssetForm = async (req, res) => {
  try {
    const data = cleanBody(req.body);

    if (!["issuance", "handover"].includes(data.formType))
      return res.status(400).json({ msg: "Invalid form type" });
    if (!data.employeeName)
      return res.status(400).json({ msg: "Employee name is required" });

    // optional link to the employee record (also gives super admin a company)
    let employee = null;
    if (mongoose.isValidObjectId(req.body.employeeId)) {
      employee = await EmployeeMaster.findById(req.body.employeeId).select("companyId").lean();
    }

    const companyId = isSuper(req.user)
      ? req.user.companyId || req.body.companyId || employee?.companyId
      : req.user.companyId;

    if (!mongoose.isValidObjectId(companyId))
      return res.status(400).json({ msg: "Company is required" });

    const form = await AssetForm.create({
      ...data,
      companyId,
      employee: employee ? req.body.employeeId : undefined,
      createdBy: uid(req.user),
      createdByName: req.user?.name || "",
    });

    res.status(201).json({ success: true, form });
  } catch (err) {
    console.error("CREATE ASSET FORM ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};

/* ========================= UPDATE ========================= */
export const updateAssetForm = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ msg: "Invalid id" });

    const data = cleanBody(req.body);
    if (!data.employeeName)
      return res.status(400).json({ msg: "Employee name is required" });

    const form = await AssetForm.findOne({ _id: req.params.id, ...getCompanyFilter(req.user, req.query) });
    if (!form) return res.status(404).json({ msg: "Form not found" });

    const { formType, ...fields } = data; // the type of a saved form never changes
    Object.assign(form, fields);
    form.updatedByName = req.user?.name || "";

    await form.save();
    res.json({ success: true, form });
  } catch (err) {
    console.error("UPDATE ASSET FORM ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};

/* ========================= LIST ========================= */
export const listAssetForms = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    if (["issuance", "handover"].includes(req.query.formType)) filter.formType = req.query.formType;

    const q = String(req.query.q || "").trim();
    if (q) {
      const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ employeeName: rx }, { refNo: rx }, { department: rx }, { "items.assetCode": rx }];
    }

    const page = Math.max(parseInt(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(parseInt(req.query.limit) || 10, 1), 100);

    const [total, forms] = await Promise.all([
      AssetForm.countDocuments(filter),
      AssetForm.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ]);

    res.json({
      forms: forms.map((f) => ({ ...f, itemCount: f.items?.length || 0, items: undefined })),
      total,
      page,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (err) {
    console.error("LIST ASSET FORMS ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};

/* ========================= GET ONE ========================= */
export const getAssetForm = async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ msg: "Invalid id" });

    const form = await AssetForm.findOne({ _id: req.params.id, ...getCompanyFilter(req.user, req.query) }).lean();
    if (!form) return res.status(404).json({ msg: "Form not found" });

    res.json({ form });
  } catch (err) {
    console.error("GET ASSET FORM ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};

/* ========================= DELETE (super admin) ========================= */
export const deleteAssetForm = async (req, res) => {
  try {
    if (!isSuper(req.user)) return res.status(403).json({ msg: "Only Super Admin can delete saved forms" });
    if (!mongoose.isValidObjectId(req.params.id))
      return res.status(400).json({ msg: "Invalid id" });

    const form = await AssetForm.findOneAndDelete({ _id: req.params.id, ...getCompanyFilter(req.user, req.query) });
    if (!form) return res.status(404).json({ msg: "Form not found" });

    res.json({ success: true });
  } catch (err) {
    console.error("DELETE ASSET FORM ERROR:", err);
    res.status(500).json({ msg: err.message });
  }
};