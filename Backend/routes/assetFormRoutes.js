import express from "express";

import {
  createAssetForm,
  updateAssetForm,
  listAssetForms,
  getAssetForm,
  deleteAssetForm,
} from "../controllers/assetFormController.js";

import { protect, companyCheck } from "../middleware/authMiddleware.js";

const router = express.Router();

/* =========================
   ASSET FORMS (COMPANY ISOLATED)
========================= */

router.get("/", protect, companyCheck, listAssetForms);
router.post("/", protect, companyCheck, createAssetForm);
router.get("/:id", protect, companyCheck, getAssetForm);
router.put("/:id", protect, companyCheck, updateAssetForm);
router.delete("/:id", protect, companyCheck, deleteAssetForm); // controller already limits this to Super Admin

export default router;