import mongoose from "mongoose";

export const ASSET_CONDITIONS = ["new", "good", "fair", "poor", "damaged"];

const assetSchema = new mongoose.Schema(
  {
    // 🏢 MULTI-TENANT ISOLATION
    companyId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Company",
      required: true,
    },

    // unique per company (see index at the bottom), not globally
    assetCode: {
      type: String,
      required: true,
    },

    type: {
      type: String,
      enum: ["Laptop", "Desktop", "Mobile", "Printer", "HHT"],
      default: "Laptop",
    },

    model: String,
    serialNumber: String,
    purchaseDate: { type: Date, default: null },

    // LIFECYCLE: where the asset is
    status: {
      type: String,
      enum: [
        "available",
        "assigned",
        "damaged", // legacy: prefer condition: "damaged"
        "for_service",
        "printer_for_service",
        "under_service",
      ],
      default: "available",
    },

    // PHYSICAL STATE: how the asset is (empty until set manually)
    condition: {
      type: String,
      enum: ["", ...ASSET_CONDITIONS],
      default: "",
    },
    conditionNotes: { type: String, default: "" },
    conditionUpdatedAt: Date,

    accessories: {
      charger: { type: Boolean, default: true },
      mouse: { type: Boolean, default: true },
      laptopBag: { type: Boolean, default: true },
      keyboard: { type: Boolean, default: false },
      headset: { type: Boolean, default: false },
    },

    /* =========================
       PRINTER & HHT DETAILS
    ========================= */
    route: String,
    salesmanCode: String,
    salesmanName: String,
    supervisor: String,

    soti: String,
    imei: String,
    simNumber: String,

    notes: String,

    repairHistory: [
      {
        ticketId: { type: mongoose.Schema.Types.ObjectId, ref: "Ticket" },
        vendorName: String,
        vendorContact: String,
        issueDescription: String,
        cost: Number,
        sentDate: Date,
        returnedDate: Date,
        notes: String,
        createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        createdAt: { type: Date, default: Date.now },
      },
    ],

    /* =========================
       OTHER FIELDS
    ========================= */
    replacementFor: {
      type: String,
      default: "",
    },

    assignedDate: Date,
    repairDate: Date,
    retiredDate: Date,

    active: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

// asset code unique within a company
// NOTE: if the old global index exists, drop it first:
//   db.assets.dropIndex("assetCode_1")
assetSchema.index({ companyId: 1, assetCode: 1 }, { unique: true });

export default mongoose.model("Asset", assetSchema);