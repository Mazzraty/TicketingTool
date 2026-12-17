import "dotenv/config";
import mongoose from "mongoose";
import Asset from "../models/assetSchema.js";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);

  const result = await Asset.collection.updateMany(
    {
      $or: [
        { condition: { $exists: false } },
        { condition: "good", conditionNotes: "" },
      ],
    },
    {
      $set: { condition: "", conditionNotes: "" },
      $unset: { conditionUpdatedAt: "" },
    }
  );

  console.log("Assets reset to empty:", result.modifiedCount);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});