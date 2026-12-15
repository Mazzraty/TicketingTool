import "dotenv/config";
import mongoose from "mongoose";
import Asset from "../models/assetSchema.js";

const run = async () => {
  await mongoose.connect(process.env.MONGO_URI || process.env.MONGODB_URI);

  const result = await Asset.collection.updateMany(
    { condition: { $exists: false } },
    { $set: { condition: "good", conditionNotes: "", conditionUpdatedAt: new Date() } }
  );

  console.log("Assets updated:", result.modifiedCount);
  await mongoose.disconnect();
};

run().catch((err) => {
  console.error(err);
  process.exit(1);
});