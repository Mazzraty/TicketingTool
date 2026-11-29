// models/assetFormSchema.js
import mongoose from "mongoose";

const itemSchema = new mongoose.Schema(
  {
    particulars: { type: String, default: "" },
    assetCode: { type: String, default: "" },
    qty: { type: String, default: "" },
    remarks: { type: String, default: "" },
  },
  { _id: false }
);

const assetFormSchema = new mongoose.Schema(
  {
    companyId: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },

    // MD/IT/FM/08 = issuance, MD/IT/FM/09 = handover
    formType: { type: String, enum: ["issuance", "handover"], required: true, index: true },

    employee: { type: mongoose.Schema.Types.ObjectId, ref: "EmployeeMaster" }, // optional link
    refNo: { type: String, default: "" },        // "Asset No" (08) / "ASH Ref No" (09)
    employeeName: { type: String, required: true, trim: true },
    position: { type: String, default: "" },     // Position (08) / Designation (09)
    department: { type: String, default: "" },
    handoverDate: { type: String, default: "" }, // kept exactly as printed on the form
    handoverBy: { type: String, default: "" },   // 08 only
    handoverTo: { type: String, default: "" },   // 09 only
    reason: { type: String, enum: ["", "On Leave", "Resignation", "Others"], default: "" }, // 09 only

    items: { type: [itemSchema], default: [] },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    createdByName: { type: String, default: "" },
    updatedByName: { type: String, default: "" },
  },
  { timestamps: true }
);

assetFormSchema.index({ companyId: 1, createdAt: -1 });

export default mongoose.model("AssetForm", assetFormSchema);