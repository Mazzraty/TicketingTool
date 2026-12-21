// scripts/fixLateTasks.js
// Fixes closed tasks that show "Completed Late" only because someone clicked
// "Close task" after the deadline, although the work itself (100%) was finished in time.
//
//   Preview only:                      node scripts/fixLateTasks.js
//   Apply the fix:                     node scripts/fixLateTasks.js --apply
//   Force EVERY late task to on time:  node scripts/fixLateTasks.js --apply --force
//
// For each closed task with completedOnTime = false:
//   finishedAt = the moment the cumulative progress first reached 100%
//   finishedAt <= deadline  -> set completedOnTime = true, completedAt = finishedAt,
//                              clear the delay justification
//   finishedAt >  deadline  -> really late, left unchanged (unless --force)

import "dotenv/config";
import mongoose from "mongoose";
import Task from "../models/taskSchema.js";

const APPLY = process.argv.includes("--apply");
const FORCE = process.argv.includes("--force");

const stamp = (u) => new Date(u.updatedAt || u.createdAt || u.date);

// time at which the running total of updates first reached 100%
const finishedAtOf = (task) => {
  const ups = (task.dailyUpdates || [])
    .filter((u) => Number.isFinite(stamp(u).getTime()))
    .sort((a, b) => stamp(a) - stamp(b));
  if (!ups.length) return null;

  let sum = 0;
  for (const u of ups) {
    sum += u.percentToday || 0;
    if (sum >= 100) return stamp(u);
  }
  return stamp(ups[ups.length - 1]); // never summed to 100 -> use the last update
};

const run = async () => {
  // change MONGO_URI if your .env uses a different variable name
  await mongoose.connect(process.env.MONGO_URI);

  const tasks = await Task.find({
    status: "Completed",
    "closing.completedOnTime": false,
  }).lean();

  console.log(`Found ${tasks.length} task(s) closed as late\n`);

  const ops = [];
  let fixed = 0;
  let reallyLate = 0;

  for (const t of tasks) {
    const finishedAt = finishedAtOf(t);
    const deadline = new Date(t.deadline);
    const wasOnTime = FORCE || (finishedAt && finishedAt <= deadline);
    const label = t.taskNumber || t._id;

    if (!wasOnTime) {
      reallyLate++;
      console.log(
        `${label}  really late (finished ${finishedAt ? finishedAt.toISOString() : "n/a"}, deadline ${deadline.toISOString()})  -> unchanged`
      );
      continue;
    }

    fixed++;
    const completedAt = finishedAt && finishedAt <= deadline ? finishedAt : t.closing?.completedAt;
    console.log(`${label}  finished in time  -> Completed on time`);

    ops.push({
      updateOne: {
        filter: { _id: t._id },
        update: {
          $set: {
            "closing.completedOnTime": true,
            "closing.completedAt": completedAt,
            "closing.delayJustification": "",
          },
        },
      },
    });
  }

  console.log(`\nWill fix: ${fixed} | Really late (kept): ${reallyLate}`);

  if (!APPLY) {
    console.log("\nPREVIEW ONLY - nothing was changed. Run again with --apply to save.");
  } else if (ops.length) {
    const result = await Task.bulkWrite(ops);
    console.log(`\nDone. Updated ${result.modifiedCount} task(s).`);
  }

  await mongoose.disconnect();
};

run().catch(async (e) => {
  console.error("FIX ERROR:", e);
  await mongoose.disconnect();
  process.exit(1);
});