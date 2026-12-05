import Route from "../models/routeSchema.js";
import Asset from "../models/assetSchema.js";
import AssetAssignment from "../models/assignmentSchema.js"; // required by getRoutes
import EmployeeMaster from "../models/employeeMasterSchema.js"; // makes sure populate("employee") is registered

/* =========================
   HELPERS
========================= */
const getCompanyFilter = (user, query = {}) => {
  if (user.role === "super_admin") {
    const id = user.companyId || query.companyId;
    return id ? { companyId: id } : {};
  }
  return { companyId: user.companyId };
};

// "rt 101", "RT-101", "Rt101" -> "RT101"
const normalizeRoute = (v = "") => {
  const m = String(v).match(/(\d+)/);
  return m ? `RT${parseInt(m[1], 10)}` : String(v).trim().toUpperCase();
};

/* =========================
   GET ROUTES (in order) with printer + HHT + assigned employee
========================= */
export const getRoutes = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);

    const routes = await Route.find(filter).sort({ routeNumber: 1 }).lean();

    // 1) Assets that have a route set (the Asset is the source of truth)
    const assets = await Asset.find({
      ...filter,
      type: { $in: ["Printer", "HHT"] },
      route: { $exists: true, $ne: "" },
    }).lean();

    // 2) Active assignments for those assets, with the employee (salesman)
    const assignments = assets.length
      ? await AssetAssignment.find({
          ...filter,
          asset: { $in: assets.map((a) => a._id) },
          status: "active",
        })
          .populate("employee", "name staffCode")
          .lean()
      : [];

    const employeeByAsset = new Map();
    assignments.forEach((a) => {
      employeeByAsset.set(String(a.asset), a.employee || null);
    });

    // 3) Group by company + normalized route (so companies never mix when
    //    a super admin views all companies)
    const byRoute = {};
    assets.forEach((a) => {
      const key = `${a.companyId}|${normalizeRoute(a.route)}`;
      byRoute[key] = byRoute[key] || { printers: [], hhts: [] };

      const item = {
        ...a,
        employee: employeeByAsset.get(String(a._id)) || null,
      };

      (a.type === "Printer" ? byRoute[key].printers : byRoute[key].hhts).push(item);
    });

    const result = routes.map((r) => {
      const group = byRoute[`${r.companyId}|${r.routeCode}`];
      return {
        ...r,
        printers: group?.printers || [],
        hhts: group?.hhts || [],
      };
    });

    res.json(result);
  } catch (err) {
    console.error("getRoutes error:", err); // check your server logs for this line
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   ADD a new route (when a new RT comes)
========================= */
export const createRoute = async (req, res) => {
  try {
    const { routeNumber, companyId } = req.body;
    const num = parseInt(routeNumber, 10);
    if (!num) return res.status(400).json({ msg: "Valid route number required" });

    const selectedCompanyId =
      req.user.role === "super_admin" ? req.user.companyId || companyId : req.user.companyId;
    if (!selectedCompanyId) return res.status(400).json({ msg: "Company is required" });

    const routeCode = `RT${num}`;
    const exists = await Route.findOne({ companyId: selectedCompanyId, routeCode });
    if (exists) return res.status(400).json({ msg: `${routeCode} already exists` });

    const route = await Route.create({
      companyId: selectedCompanyId,
      routeCode,
      routeNumber: num,
    });
    res.status(201).json(route);
  } catch (err) {
    console.error("createRoute error:", err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   ONE-TIME: create RT101 to RT172
========================= */
export const seedRoutes = async (req, res) => {
  try {
    const selectedCompanyId =
      req.user.role === "super_admin"
        ? req.user.companyId || req.body.companyId
        : req.user.companyId;
    if (!selectedCompanyId) return res.status(400).json({ msg: "Company is required" });

    const ops = [];
    for (let n = 101; n <= 172; n++) {
      ops.push({
        updateOne: {
          filter: { companyId: selectedCompanyId, routeCode: `RT${n}` },
          update: { $setOnInsert: { routeNumber: n, active: true } },
          upsert: true,
        },
      });
    }
    await Route.bulkWrite(ops);
    res.json({ msg: "Routes RT101 to RT172 ready" });
  } catch (err) {
    console.error("seedRoutes error:", err);
    res.status(500).json({ msg: err.message });
  }
};

/* =========================
   DELETE route
========================= */
export const deleteRoute = async (req, res) => {
  try {
    const filter = getCompanyFilter(req.user, req.query);
    const route = await Route.findOneAndDelete({ _id: req.params.id, ...filter });
    if (!route) return res.status(404).json({ msg: "Route not found" });
    res.json({ msg: "Route deleted" });
  } catch (err) {
    console.error("deleteRoute error:", err);
    res.status(500).json({ msg: err.message });
  }
};