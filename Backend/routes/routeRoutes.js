import express from "express";
import { getRoutes, createRoute, seedRoutes, deleteRoute } from "../controllers/routeController.js";
import { protect, adminOnly, companyCheck } from "../middleware/authMiddleware.js";

const router = express.Router();

router.get("/", protect, adminOnly, companyCheck, getRoutes);
router.post("/", protect, adminOnly, companyCheck, createRoute);
router.post("/seed", protect, adminOnly, companyCheck, seedRoutes);
router.delete("/:id", protect, adminOnly, companyCheck, deleteRoute);

export default router;