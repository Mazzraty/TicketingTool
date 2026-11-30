// routes/assetFormRoutes.js
// mount in your server file:  app.use("/api/asset-forms", assetFormRoutes);
import express from "express";
import { protect } from "../middleware/authMiddleware.js";
import {
  getFormsAccess,
  requireFormsCompany,
  createAssetForm,
  updateAssetForm,
  listAssetForms,
  getAssetForm,
  deleteAssetForm,
} from "../controllers/assetFormController.js";

const router = express.Router();

router.use(protect);

router.get("/access", getFormsAccess); // keep above "/:id"

// everything below: Super Admin + AQC (IT support / company admin) only
router.use(requireFormsCompany);

router.get("/", listAssetForms);
router.post("/", createAssetForm);
router.get("/:id", getAssetForm);
router.put("/:id", updateAssetForm);
router.delete("/:id", deleteAssetForm);

export default router;