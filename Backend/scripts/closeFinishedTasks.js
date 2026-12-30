// scripts/closeFinishedTasks.js
// One-off cleanup: closes every open task that is already at 100% progress.
//
//   Preview only (changes nothing):  node scripts/closeFinishedTasks.js
//   Really apply the changes:        node scripts/closeFinishedTasks.js --apply
//
// completedAt     = time of the last update (falls back to the task's updatedAt)
// completedOnTime = completedAt <= deadline
// Late tasks get an automatic justification so the record is never empty.

import "dotenv/config";
import mongoose from "mongoose";
import Task from "../models/taskSchema.js";

const APPLY = process.argv.includes("--apply");

const lastUpdateTime = (task) => {
  const times = (task.dailyUpdates || [])
    .map((u) => new Date(u.updatedAt || u.createdAt || u.date).getTime())
    .filter((n) => Number.isFinite(n));
  if (times.length) return new Date(Math.max(...times));
  return new Date(task.updatedAt || Date.now());
};

const run = async () => {
  // change MONGO_URI if your .env uses a different variable name
  await mongoose.connect(process.env.MONGO_URI);

  const tasks = await Task.find({
    status: { $ne: "Completed" },
    progress: { $gte: 100 },
    "acceptance.status": { $in: ["Accepted", null] },
  }).lean();

  console.log(`Found ${tasks.length} open task(s) at 100%`);

  let onTimeCount = 0;
  let lateCount = 0;
  const ops = [];

  for (const t of tasks) {
    const completedAt = lastUpdateTime(t);
    const onTime = completedAt <= new Date(t.deadline);
    onTime ? onTimeCount++ : lateCount++;

    console.log(
      `${t.taskNumber || t._id}  closed at ${completedAt.toISOString()}  ->  ${onTime ? "on time" : "LATE"}`
    );

    ops.push({
      updateOne: {
        filter: { _id: t._id, status: { $ne: "Completed" } },
        update: {
          $set: {
            status: "Completed",
            progress: 100,
            "closing.completedAt": completedAt,
            "closing.completedOnTime": onTime,
            "closing.delayJustification": onTime
              ? ""
              : "Closed automatically during data cleanup (work was finished after the deadline).",
            "closing.note": "Closed automatically during data cleanup (task was already at 100%).",
            "closing.closedBy": t.assignedTo,
          },
        },
      },
    });
  }

  console.log(`\nOn time: ${onTimeCount} | Late: ${lateCount}`);

  if (!APPLY) {
    console.log("\nPREVIEW ONLY - nothing was changed. Run again with --apply to save.");
  } else if (ops.length) {
    const result = await Task.bulkWrite(ops);
    console.log(`\nDone. Closed ${result.modifiedCount} task(s).`);
  }

  await mongoose.disconnect();
};

run().catch(async (e) => {
  console.error("CLEANUP ERROR:", e);
  await mongoose.disconnect();
  process.exit(1);
});