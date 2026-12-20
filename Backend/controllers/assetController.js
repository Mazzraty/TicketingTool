import Asset from "../models/assetSchema.js";
import EmployeeMaster from "../models/employeeMasterSchema.js";
import AssetAssignment from "../models/assignmentSchema.js";
import Ticket from "../models/ticketSchema.js";

/* =========================
   CONSTANTS
========================= */
const CONDITIONS = ["new", "good", "fair", "poor", "damaged"];

// every asset type the system accepts (keep in sync with assetSchema + frontend)
const TYPES = ["Laptop", "Desktop", "Mobile", "Printer", "HHT"];

// conditions that should send the asset to service on return
const NEEDS_SERVICE_CONDITIONS = ["poor", "damaged"];

/* =========================
   HELPER: COMPANY FILTER
   - super_admin: sees all companies by default,
     or a single company when ?companyId= is passed
   - other roles: always locked to their own companyId
========================= */
const getCompanyFilter = (user, query = {}) => {
  if (user.role === "super_admin") {
    const selectedCompanyId = user.companyId || query.companyId;
    return selectedCompanyId ? { companyId: selectedCompanyId } : {};
  }
  return { companyId: user.companyId };
};

/* =========================
   HELPERS: SERVICE / VENDOR
   - current vendor = latest repairHistory entry
     that has not been returned yet
========================= */
const SERVICE_STATUSES = ["under_service", "printer_for_service"];

const getOpenRepair = (asset) =>
  [...(asset.repairHistory || [])].reverse().find((r) => !r.returnedDate);

/* =========================
   ➕ CREATE ASSET
========================= */
export const createAsset = async (req, res) => {
  try {
    const {
      assetCode,
      type,
      model,
      serialNumber,
      purchaseDate,
      route,
      salesmanCode,
      salesmanName,
      supervisor,
      soti,
      imei,
      simNumber,
      notes,
      companyId,
      condition,
      conditionNotes,
    } = req.body;

    if (!assetCode) {
      return res.status(400).json({
        msg: "Asset Code required",
      });
    }

    if (type && !TYPES.includes(type)) {
      return res.status(400).json({
        msg: `Type must be one of: ${TYPES.join(", ")}`,
      });
    }

    // empty condition is allowed (not set yet)
    if (condition && !CONDITIONS.includes(condition)) {
      return res.status(400).json({
        msg: `Condition must be one of: ${CONDITIONS.join(", ")}`,
      });
    }

    // SUPER ADMIN MUST SELECT COMPANY
    const selectedCompanyId =
      req.user.role === "super_admin"
        ? req.user.companyId || companyId
        : req.user.companyId;

    if (!selectedCompanyId) {
      return res.status(400).json({
        msg: "Company is required",
      });
    }

    const exists = await Asset.findOne({
      assetCode,
      companyId: selectedCompanyId,
    });

    if (exists) {
      return res.status(400).json({
        msg: "Asset already exists",
      });
    }

    if (type === "Printer" && !route) {
      return res.status(400).json({
        msg: "Printer requires route",
      });
    }

    if (type === "HHT") {
      if (!imei) {
        return res.status(400).json({
          msg: "HHT requires IMEI",
        });
      }
      if (!model || !serialNumber) {
        return res.status(400).json({
          msg: "HHT requires model and serial number",
        });
      }
    }

    const asset = await Asset.create({
      assetCode,
      type: type || "Laptop",
      model,
      serialNumber,
      purchaseDate: purchaseDate || null,
      status: "available",

      condition: condition || "",
      conditionNotes: conditionNotes || "",
      conditionUpdatedAt: condition ? new Date() : undefined,

      route,
      salesmanCode,
      salesmanName,
      supervisor,
      soti,

      imei,
      simNumber,
      notes,

      companyId: selectedCompanyId,
    });

    res.status(201).json(asset);
  } catch (err) {
    console.error(err);

    res.status(500).json({
      msg: err.message,
    });
  }
};

/* =========================
   📦 GET ALL ASSETS
========================= */
export const getAssets = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    if (req.query.type) filter.type = req.query.type;
    if (req.query.status) filter.status = req.query.status;

    // ?condition=none returns assets with no condition set yet
    if (req.query.condition === "none") {
      filter.condition = { $in: ["", null] };
    } else if (req.query.condition) {
      filter.condition = req.query.condition;
    }

    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const total = await Asset.countDocuments(filter);

    const assets = await Asset.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const assetIds = assets.map((a) => a._id);

    // Note: use the same base company scoping for assignments, not the
    // asset/status/type filter (assignments don't have those fields)
    const assignmentFilter = getCompanyFilter(req.user, req.query);

    const assignments = await AssetAssignment.find({
      asset: { $in: assetIds },
      status: "active",
      ...assignmentFilter,
    }).populate("employee", "name staffCode");

    const map = new Map();

    assignments.forEach((a) => {
      map.set(a.asset.toString(), a.employee);
    });

    const enriched = assets.map((asset) => ({
      ...asset.toObject(),
      employee: map.get(asset._id.toString()) || null,
      // current vendor, only while the asset is in a service status
      vendorName: SERVICE_STATUSES.includes(asset.status)
        ? getOpenRepair(asset)?.vendorName || ""
        : "",
    }));

    res.json({
      assets: enriched,
      total,
      page,
      totalPages: Math.ceil(total / limit),
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   📊 ASSET STATS (counts by type)
   - always counts the full company dataset,
     independent of pagination
   - route: GET /assets/stats  (register BEFORE /assets/:id)
========================= */
export const getAssetStats = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    // companyId may be a string; aggregate needs a real ObjectId
    const mongoose = (await import("mongoose")).default;
    const match = { ...filter };
    if (match.companyId) {
      match.companyId = new mongoose.Types.ObjectId(match.companyId);
    }

    const rows = await Asset.aggregate([
      { $match: match },
      { $group: { _id: "$type", count: { $sum: 1 } } },
    ]);

    const byType = {};
    let total = 0;

    rows.forEach((r) => {
      byType[r._id || "Unknown"] = r.count;
      total += r.count;
    });

    res.json({ total, byType });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   🔥 ASSIGN ASSET
========================= */
export const assignAsset = async (req, res) => {
  try {
    const { employeeId, assetCode, remarks } = req.body;

    const filter = getCompanyFilter(req.user, req.query);

    const employee = await EmployeeMaster.findOne({
      staffCode: employeeId,
      ...filter,
    });

    const asset = await Asset.findOne({
      assetCode,
      ...filter,
    });

    if (!employee) {
      return res.status(404).json({ msg: "Employee not found" });
    }

    if (!asset) {
      return res.status(404).json({ msg: "Asset not found" });
    }

    if (asset.status !== "available") {
      return res.status(400).json({ msg: "Asset already assigned" });
    }

    const assignment = await AssetAssignment.create({
      employee: employee._id,
      asset: asset._id,
      assignedDate: new Date(),
      status: "active",

      assetType: asset.type,
      assetCode: asset.assetCode,
      model: asset.model,

      route: asset.route,
      salesmanCode: asset.salesmanCode,
      salesmanName: asset.salesmanName,
      supervisor: asset.supervisor,

      imei: asset.imei,
      simNumber: asset.simNumber,

      // condition snapshot at the moment of handover (may be empty)
      assignedCondition: asset.condition || "",

      assignedBy: req.user?.name || "Admin",
      remarks,

      companyId: asset.companyId || employee.companyId || req.user.companyId,
    });

    asset.status = "assigned";
    await asset.save();

    res.status(201).json({
      msg: "Asset assigned successfully",
      assignment,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   🔄 RETURN ASSET
   - body: { assetCode, remarks, condition?, conditionNotes? }
   - poor/damaged returns go to "for_service"
     instead of back into the available pool
========================= */
export const returnAsset = async (req, res) => {
  try {
    const { assetCode, remarks, condition, conditionNotes } = req.body;

    if (condition && !CONDITIONS.includes(condition)) {
      return res.status(400).json({
        msg: `Condition must be one of: ${CONDITIONS.join(", ")}`,
      });
    }

    const filter = getCompanyFilter(req.user, req.query);

    const asset = await Asset.findOne({
      assetCode,
      ...filter,
    });

    if (!asset) {
      return res.status(404).json({ msg: "Asset not found" });
    }

    const assignment = await AssetAssignment.findOne({
      asset: asset._id,
      status: "active",
      ...filter,
    });

    if (!assignment) {
      return res.status(404).json({ msg: "No active assignment" });
    }

    assignment.status = "closed";
    assignment.returnedDate = new Date();
    assignment.returnedBy = req.user?.name || "Admin";
    assignment.remarks = remarks;

    if (condition) {
      assignment.returnCondition = condition;

      asset.condition = condition;
      asset.conditionNotes = conditionNotes || "";
      asset.conditionUpdatedAt = new Date();
    }

    await assignment.save();

    asset.status = NEEDS_SERVICE_CONDITIONS.includes(asset.condition)
      ? "for_service"
      : "available";
    await asset.save();

    res.json({
      msg:
        asset.status === "for_service"
          ? "Asset returned and marked for service"
          : "Asset returned successfully",
      status: asset.status,
      condition: asset.condition,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   ✏️ UPDATE ASSET
========================= */
export const updateAsset = async (req, res) => {
  try {
    if (req.body.type && !TYPES.includes(req.body.type)) {
      return res.status(400).json({
        msg: `Type must be one of: ${TYPES.join(", ")}`,
      });
    }

    if (req.body.condition && !CONDITIONS.includes(req.body.condition)) {
      return res.status(400).json({
        msg: `Condition must be one of: ${CONDITIONS.join(", ")}`,
      });
    }

    const filter = getCompanyFilter(req.user, req.query);

    const asset = await Asset.findOne({
      _id: req.params.id,
      ...filter,
    });

    if (!asset) {
      return res.status(404).json({ msg: "Asset not found" });
    }

    // vendorName / repairHistory are intentionally NOT here:
    // vendor is written into repairHistory below
    const allowedFields = [
      "assetCode",
      "type",
      "model",
      "serialNumber",
      "purchaseDate",
      "route",
      "salesmanCode",
      "salesmanName",
      "supervisor",
      "soti",
      "imei",
      "simNumber",
      "notes",
      "status",
      "condition",
      "conditionNotes",
    ];

    const prevStatus = asset.status;
    const prevCondition = asset.condition || "";

    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        asset[field] = req.body[field];
      }
    });

    // a cleared date input sends "": store it as null
    if (req.body.purchaseDate === "") {
      asset.purchaseDate = null;
    }

    if (
      req.body.condition !== undefined &&
      req.body.condition !== prevCondition
    ) {
      asset.conditionUpdatedAt = req.body.condition ? new Date() : undefined;
    }

    if (SERVICE_STATUSES.includes(asset.status)) {
      const vendorName = (req.body.vendorName || "").trim();

      if (vendorName) {
        const open = getOpenRepair(asset);
        if (open) {
          open.vendorName = vendorName;
        } else {
          asset.repairHistory.push({
            vendorName,
            sentDate: new Date(),
            createdBy: req.user?._id,
          });
        }
      }
    } else if (SERVICE_STATUSES.includes(prevStatus)) {
      // asset came back from service: close the open repair entry
      const open = getOpenRepair(asset);
      if (open) open.returnedDate = new Date();
    }

    await asset.save();

    res.json({
      msg: "Asset updated successfully",
      asset,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   🗑 DELETE ASSET
========================= */
export const deleteAsset = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    const asset = await Asset.findOneAndDelete({
      _id: req.params.id,
      ...filter,
    });

    if (!asset) {
      return res.status(404).json({ msg: "Asset not found" });
    }

    res.json({ msg: "Asset deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   👨 EMPLOYEE HISTORY
========================= */
export const getEmployeeHistory = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    const employee = await EmployeeMaster.findOne({
      _id: req.params.id,
      ...filter,
    });

    if (!employee) {
      return res.status(404).json({ msg: "Employee not found" });
    }

    const history = await AssetAssignment.find({
      employee: employee._id,
      ...filter,
    })
      .populate("asset")
      .sort({ createdAt: -1 });

    res.json(history);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   💻 ASSET HISTORY
========================= */
export const getAssetHistory = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    let asset = await Asset.findOne({
      assetCode: req.params.code,
      ...filter,
    });

    if (!asset) {
      asset = await Asset.findById(req.params.code);
    }

    if (!asset) {
      return res.status(404).json({ msg: "Asset not found" });
    }

    const assignments = await AssetAssignment.find({
      asset: asset._id,
      ...filter,
    })
      .populate("employee")
      .sort({ createdAt: -1 });

    // vendor/repair records for this asset, pulled from
    // resolved tickets rather than duplicated onto the Asset itself
    const repairTickets = await Ticket.find({
      assetId: asset._id,
      resolutionType: "External Vendor",
      ...filter,
    })
      .populate("employeeId", "name staffCode")
      .sort({ "vendorDetails.repairDate": -1 });

    const repairRecords = repairTickets.map((t) => ({
      _id: t._id,
      recordType: "repair",
      assetType: asset.type,
      asset: { assetCode: asset.assetCode, type: asset.type },
      employee: t.employeeId
        ? { name: t.employeeId.name, staffCode: t.employeeId.staffCode }
        : null,
      ticketNumber: t.ticketNumber,
      vendorDetails: t.vendorDetails,
      assignedDate: null,
      returnedDate: t.vendorDetails?.repairDate || null,
      createdAt: t.vendorDetails?.repairDate || t.updatedAt,
    }));

    const assignmentRecords = assignments.map((a) => ({
      ...a.toObject(),
      recordType: "assignment",
    }));

    const combined = [...assignmentRecords, ...repairRecords].sort(
      (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
    );

    res.json(combined);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   👤 MY ASSETS
========================= */
export const getMyAssets = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    const employee = await EmployeeMaster.findOne({
      staffCode: req.user.staffCode,
      ...filter,
    });

    if (!employee) {
      return res.status(404).json({
        msg: "Employee record not found",
      });
    }

    const assets = await AssetAssignment.find({
      employee: employee._id,
      status: "active",
      ...filter,
    })
      .populate("asset")
      .sort({ assignedDate: -1 });

    res.json(assets);
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   📅 UPDATE ASSIGNMENT DATE
========================= */
export const updateAssignmentDate = async (req, res) => {
  try {
    const { assignedDate } = req.body;

    if (!assignedDate) {
      return res.status(400).json({ msg: "assignedDate is required" });
    }

    const filter = getCompanyFilter(req.user, req.query);

    const assignment = await AssetAssignment.findOne({
      _id: req.params.id,
      ...filter,
    });

    if (!assignment) {
      return res.status(404).json({ msg: "Assignment not found" });
    }

    assignment.assignedDate = new Date(assignedDate);
    await assignment.save();

    res.json({
      msg: "Assigned date updated successfully",
      assignment,
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ msg: err.message });
  }
};