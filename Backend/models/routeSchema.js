import mongoose from "mongoose";

const routeSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true },
    routeCode: { type: String, required: true },   // "RT101"
    routeNumber: { type: Number, required: true }, // 101 (used for sorting)
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);

routeSchema.index({ companyId: 1, routeCode: 1 }, { unique: true });

export default mongoose.model("Route", routeSchema);