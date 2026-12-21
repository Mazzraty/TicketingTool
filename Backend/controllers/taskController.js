// controllers/taskController.js
import fs from "fs";
import path from "path";
import mongoose from "mongoose";
import Task from "../models/taskSchema.js";
import TaskCounter from "../models/taskCounterSchema.js";
import Notification from "../models/notifcationSchema.js";
import User from "../models/userShema.js";
import { getCompanyFilter } from "./dashboardController.js";

const SOURCES = ["IT", "Store", "New Purchase"];
const PRIORITIES = ["Low", "Medium", "High", "Critical"];
const RECURRENCES = ["None", "Daily", "Weekly", "Monthly", "Quarterly", "Yearly"];
const MAX_ATTACHMENTS = 20; // total saved files per task

const uid = (user) => String(user.id || user._id);
const isSuper = (user) => user.role === "super_admin";
const canEdit = (task, user) =>
  isSuper(user) || String(task.assignedTo?._id || task.assignedTo) === uid(user);

// "YYYY-MM-DD" -> Date at 00:00 UTC (null when invalid)
const dayStart = (str) => {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) return null;
  const d = new Date(`${str}T00:00:00.000Z`);
  return isNaN(d) ? null : d;
};
const dayKey = (d) => new Date(d).toISOString().split("T")[0];

// Snap a date to the START of its reporting period (UTC), based on the task's repeat type:
// Daily/None -> that day | Weekly -> Monday | Monthly -> 1st | Quarterly -> 1st of quarter | Yearly -> Jan 1
const periodStart = (d, rec) => {
  const x = new Date(d);
  const y = x.getUTCFullYear();
  const m = x.getUTCMonth();
  const day = x.getUTCDate();
  if (rec === "Weekly") {
    const dow = (x.getUTCDay() + 6) % 7; // Monday = 0
    return new Date(Date.UTC(y, m, day - dow));
  }
  if (rec === "Monthly") return new Date(Date.UTC(y, m, 1));
  if (rec === "Quarterly") return new Date(Date.UTC(y, Math.floor(m / 3) * 3, 1));
  if (rec === "Yearly") return new Date(Date.UTC(y, 0, 1));
  return new Date(Date.UTC(y, m, day));
};

// Moment the task's cumulative progress first reached 100% (null if it never did)
const finishedAtOf = (task) => {
  const stamp = (u) => new Date(u.updatedAt || u.createdAt || u.date);
  const ups = [...(task.dailyUpdates || [])]
    .filter((u) => Number.isFinite(stamp(u).getTime()))
    .sort((a, b) => stamp(a) - stamp(b));

  let sum = 0;
  for (const u of ups) {
    sum += u.percentToday || 0;
    if (sum >= 100) return stamp(u);
  }
  return null;
};

const removeFiles = (files = []) =>
  files.forEach((f) => fs.unlink(f.path, () => {}));

// <companyCode>-TSK-<year>-<6 digit sequence>
const TASK_TYPE_CODE = "TSK";
export const generateTaskNumber = async (companyId, companyCode) => {
  const year = new Date().getFullYear();

  const counter = await TaskCounter.findOneAndUpdate(
    { companyId, year },
    { $inc: { sequence: 1 }, $setOnInsert: { companyId, year } },
    { returnDocument: "after", upsert: true }
  );

  const sequence = String(counter.sequence).padStart(6, "0");
  return `${companyCode}-${TASK_TYPE_CODE}-${year}-${sequence}`;
};

// Move a date forward by one repeat interval.
// Month-based intervals are clamped to the last day of the target month
// (Jan 31 + 1 month = Feb 28/29, not Mar 3).
export const nextDeadline = (d, rec) => {
  const n = new Date(d);
  const addMonths = (months) => {
    const day = n.getDate();
    n.setDate(1);
    n.setMonth(n.getMonth() + months);
    const lastDay = new Date(n.getFullYear(), n.getMonth() + 1, 0).getDate();
    n.setDate(Math.min(day, lastDay));
  };

  if (rec === "Daily") n.setDate(n.getDate() + 1);
  else if (rec === "Weekly") n.setDate(n.getDate() + 7);
  else if (rec === "Monthly") addMonths(1);
  else if (rec === "Quarterly") addMonths(3);
  else if (rec === "Yearly") addMonths(12);
  return n;
};

const TASK_TITLES = {
  task_assigned: "New task assigned",
  task_accepted: "Task accepted",
  task_rejected: "Task rejected",
  materials_saved: "Materials updated",
  attachment_added: "File uploaded",
  task_closed: "Task closed",
  task_repeated: "Repeat task created",
};

// Saves a notification in the shared notification collection.
// companyId is taken from the RECIPIENT so it matches buildNotificationFilter
// (which filters by the logged-in user's companyId). A failure here never breaks the request.
export const notify = async (userId, task, type, message) => {
  try {
    const recipient = await User.findById(userId).select("companyId").lean();
    await Notification.create({
      userId,
      companyId: recipient?.companyId || null,
      taskId: task._id,
      type,
      title: TASK_TITLES[type],
      message,
    });
  } catch (e) {
    console.error("NOTIFY ERROR:", e);
  }
};

// Work (materials, daily updates, files, closing) is blocked until the task is accepted
const requireAccepted = (task) =>
  task.acceptance?.status === "Accepted" ? null : "Accept the task first";

const loadTask = async (id, user) => {
  if (!mongoose.Types.ObjectId.isValid(id)) return { error: [400, "Invalid task id"] };
  const task = await Task.findById(id);
  if (!task) return { error: [404, "Task not found"] };
  if (!canEdit(task, user)) return { error: [403, "Not allowed"] };
  return { task };
};

/* =========================
   IT SUPPORT USERS (for the "Assigned to" dropdown) - super_admin only
========================= */
export const getAssignees = async (req, res) => {
  try {
    if (!isSuper(req.user)) return res.status(403).json({ message: "Not allowed" });
    const users = await User.find({ role: "it_support", isActive: { $ne: false } })
      .select("name email")
      .sort("name")
      .lean();
    res.json(users);
  } catch (err) {
    console.error("GET ASSIGNEES ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   CREATE TASK - super_admin only
   Recurring tasks get a nextRunAt; the scheduler (services/recurringTasks.js)
   creates the next occurrence automatically when that time arrives.
========================= */
export const createTask = async (req, res) => {
  try {
    if (!isSuper(req.user)) return res.status(403).json({ message: "Only super admin can assign tasks" });

    const { title, description, priority, assignedTo, deadline, companyId, ticketId, recurrence } = req.body;

    if (typeof title !== "string" || !title.trim())
      return res.status(400).json({ message: "Title is required" });
    if (!mongoose.Types.ObjectId.isValid(assignedTo))
      return res.status(400).json({ message: "Select who the task is assigned to" });

    const due = new Date(deadline);
    if (!deadline || isNaN(due))
      return res.status(400).json({ message: "A valid deadline is required" });
    if (due <= new Date())
      return res.status(400).json({ message: "Deadline must be in the future" });

    const assignee = await User.findById(assignedTo).select("role companyId");
    if (!assignee || assignee.role !== "it_support")
      return res.status(400).json({ message: "Assignee must be an IT support user" });

    const cid = companyId || assignee.companyId || req.user.companyId;
    if (!mongoose.Types.ObjectId.isValid(cid))
      return res.status(400).json({ message: "Company is required" });

    const company = await mongoose.model("Company").findById(cid).select("code").lean();
    if (!company) return res.status(400).json({ message: "Company not found" });
    if (!company.code) return res.status(400).json({ message: "Company code is missing" });

    const taskNumber = await generateTaskNumber(cid, company.code);

    const rec = RECURRENCES.includes(recurrence) ? recurrence : "None";
    const now = new Date();

    const task = await Task.create({
      companyId: cid,
      taskNumber,
      title: title.trim().slice(0, 200),
      description: typeof description === "string" ? description.trim().slice(0, 2000) : "",
      priority: PRIORITIES.includes(priority) ? priority : "Medium",
      ticketId: mongoose.Types.ObjectId.isValid(ticketId) ? ticketId : undefined,
      assignedTo,
      assignedBy: uid(req.user),
      assignedAt: now,
      deadline: due,
      recurrence: rec,
      nextRunAt: rec === "None" ? null : nextDeadline(now, rec),
      acceptance: { status: "Pending" },
    });

    notify(assignedTo, task, "task_assigned", `New task ${taskNumber} assigned: ${task.title}`);

    res.status(201).json({ success: true, task });
  } catch (err) {
    console.error("CREATE TASK ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   LIST TASKS
   super_admin: all (optionally one company) | it_support: only own tasks
   (attachments are returned so the list can show a file count)
========================= */
export const getTasks = async (req, res) => {
  try {
    const filter = isSuper(req.user)
      ? getCompanyFilter(req.user, req.query)
      : { assignedTo: uid(req.user) };

    if (["Assigned", "In Progress", "Completed"].includes(req.query.status)) {
      filter.status = req.query.status;
    }

    const tasks = await Task.find(filter)
      .select("-dailyUpdates -materials")
      .populate("assignedTo", "name email")
      .populate("assignedBy", "name")
      .sort({ createdAt: -1 })
      .lean();

    res.json(tasks);
  } catch (err) {
    console.error("GET TASKS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   GET ONE TASK
========================= */
export const getTask = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id))
      return res.status(400).json({ message: "Invalid task id" });

    const task = await Task.findById(req.params.id)
      .populate("assignedTo", "name email")
      .populate("assignedBy", "name")
      .populate("dailyUpdates.updatedBy", "name")
      .populate("attachments.uploadedBy", "name")
      .lean();

    if (!task) return res.status(404).json({ message: "Task not found" });
    if (!canEdit(task, req.user)) return res.status(403).json({ message: "Not allowed" });

    res.json(task);
  } catch (err) {
    console.error("GET TASK ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   ACCEPT / REJECT - only the assigned IT support user
========================= */
export const respondTask = async (req, res) => {
  try {
    if (!mongoose.Types.ObjectId.isValid(req.params.id))
      return res.status(400).json({ message: "Invalid task id" });

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });
    if (String(task.assignedTo) !== uid(req.user))
      return res.status(403).json({ message: "Only the assigned user can accept or reject" });
    if (task.status === "Completed")
      return res.status(400).json({ message: "Task is already closed" });
    if (task.acceptance?.status !== "Pending")
      return res.status(400).json({ message: "You have already responded to this task" });

    const { decision } = req.body;
    if (!["Accepted", "Rejected"].includes(decision))
      return res.status(400).json({ message: "Invalid decision" });

    const reason = typeof req.body.reason === "string" ? req.body.reason.trim().slice(0, 1000) : "";
    if (decision === "Rejected" && !reason)
      return res.status(400).json({ message: "A reason is required to reject a task" });

    task.acceptance = {
      status: decision,
      respondedAt: new Date(),
      reason: decision === "Rejected" ? reason : "",
    };
    await task.save();

    notify(
      task.assignedBy,
      task,
      decision === "Accepted" ? "task_accepted" : "task_rejected",
      `${task.taskNumber || task.title} was ${decision.toLowerCase()}${
        decision === "Rejected" ? `: ${reason}` : ""
      }`
    );

    res.json({ success: true, acceptance: task.acceptance });
  } catch (err) {
    console.error("RESPOND TASK ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   MATERIAL CONSUMED (replaces the whole table)
   Each row: serial number + consumed date & time
========================= */
export const saveMaterials = async (req, res) => {
  try {
    const { task, error } = await loadTask(req.params.id, req.user);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (task.status === "Completed")
      return res.status(400).json({ message: "Task is already closed" });

    const notAccepted = requireAccepted(task);
    if (notAccepted) return res.status(400).json({ message: notAccepted });

    const rows = Array.isArray(req.body.materials) ? req.body.materials : [];
    const clean = [];

    for (const [i, r] of rows.entries()) {
      const item = typeof r.item === "string" ? r.item.trim() : "";
      if (!item) continue; // skip empty rows

      // Remove this check if serial numbers should be optional
      const serialNo = typeof r.serialNo === "string" ? r.serialNo.trim() : "";
      if (!serialNo)
        return res.status(400).json({ message: `Row ${i + 1}: serial number is required` });

      const qty = Number(r.qty);
      if (!Number.isFinite(qty) || qty < 1)
        return res.status(400).json({ message: `Row ${i + 1}: quantity must be at least 1` });

      const uom = typeof r.uom === "string" ? r.uom.trim() : "";
      if (!uom)
        return res.status(400).json({ message: `Row ${i + 1}: select a unit of measure` });

      if (!SOURCES.includes(r.collectedFrom))
        return res.status(400).json({ message: `Row ${i + 1}: select where it was collected from` });

      const consumedAt = new Date(r.consumedAt);
      if (!r.consumedAt || isNaN(consumedAt))
        return res.status(400).json({ message: `Row ${i + 1}: consumed date & time is required` });

      clean.push({
        serialNo: serialNo.slice(0, 100),
        item: item.slice(0, 200),
        qty,
        uom: uom.slice(0, 50),
        collectedFrom: r.collectedFrom,
        consumedAt,
      });
    }

    task.materials = clean;
    await task.save();

    notify(
      task.assignedBy,
      task,
      "materials_saved",
      `Materials updated on ${task.taskNumber || task.title} (${clean.length} item${clean.length === 1 ? "" : "s"})`
    );

    res.json({ success: true, materials: task.materials });
  } catch (err) {
    console.error("SAVE MATERIALS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   DAILY UPDATION (one entry per date - re-submitting a date overwrites it)
========================= */
export const addDailyUpdate = async (req, res) => {
  try {
    const { task, error } = await loadTask(req.params.id, req.user);
    if (error) return res.status(error[0]).json({ message: error[1] });
    if (task.status === "Completed")
      return res.status(400).json({ message: "Task is already closed" });

    const notAccepted = requireAccepted(task);
    if (notAccepted) return res.status(400).json({ message: notAccepted });

    // The update period follows the task's repeat type (day / week / month / quarter / year)
    const rec = task.recurrence || "None";
    const picked = dayStart(req.body.date);
    if (!picked) return res.status(400).json({ message: "Select a valid period" });
    const date = periodStart(picked, rec);
    if (date > new Date()) return res.status(400).json({ message: "Period cannot be in the future" });

    const percent = Number(req.body.percentToday);
    if (!Number.isFinite(percent) || percent < 0 || percent > 100)
      return res.status(400).json({ message: "Percentage must be between 0 and 100" });

    const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 1000) : "";

    // one entry per period - re-submitting the same period overwrites it
    const existing = task.dailyUpdates.find((u) => dayKey(periodStart(u.date, rec)) === dayKey(date));
    if (existing) {
      existing.percentToday = percent;
      existing.note = note;
      existing.updatedBy = uid(req.user);
    } else {
      task.dailyUpdates.push({ date, percentToday: percent, note, updatedBy: uid(req.user) });
    }

    task.progress = Math.min(
      100,
      task.dailyUpdates.reduce((sum, u) => sum + u.percentToday, 0)
    );
    if (task.status === "Assigned") task.status = "In Progress";

    await task.save();
    res.json({ success: true, progress: task.progress });
  } catch (err) {
    console.error("DAILY UPDATE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   SAVE FILES (any time before the task is closed)
   IT support (assignee) or super admin. Multer field name: "files"
========================= */
export const uploadTaskFiles = async (req, res) => {
  try {
    const { task, error } = await loadTask(req.params.id, req.user);
    if (error) {
      removeFiles(req.files);
      return res.status(error[0]).json({ message: error[1] });
    }
    if (task.status === "Completed") {
      removeFiles(req.files);
      return res.status(400).json({ message: "Task is already closed" });
    }

    const notAccepted = requireAccepted(task);
    if (notAccepted) {
      removeFiles(req.files);
      return res.status(400).json({ message: notAccepted });
    }

    const files = req.files || [];
    if (!files.length) return res.status(400).json({ message: "Select at least one file" });

    if (task.attachments.length + files.length > MAX_ATTACHMENTS) {
      removeFiles(files);
      return res.status(400).json({ message: `Maximum ${MAX_ATTACHMENTS} files per task` });
    }

    files.forEach((f) =>
      task.attachments.push({
        path: `/uploads/tasks/${path.basename(f.path)}`,
        originalName: f.originalname,
        uploadedBy: uid(req.user),
      })
    );
    await task.save();

    // tell the super admin when IT support uploads
    if (!isSuper(req.user)) {
      notify(
        task.assignedBy,
        task,
        "attachment_added",
        `${files.length} file${files.length === 1 ? "" : "s"} uploaded on ${task.taskNumber || task.title}`
      );
    }

    res.json({ success: true, attachments: task.attachments });
  } catch (err) {
    removeFiles(req.files);
    console.error("UPLOAD TASK FILES ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   DELETE A SAVED FILE
   super admin: any file | assignee: only own files, and only while the task is open
========================= */
export const deleteTaskAttachment = async (req, res) => {
  try {
    const { task, error } = await loadTask(req.params.id, req.user);
    if (error) return res.status(error[0]).json({ message: error[1] });

    const filePath = req.body?.path;
    if (typeof filePath !== "string" || !filePath.startsWith("/uploads/tasks/"))
      return res.status(400).json({ message: "Invalid file path" });

    const att = task.attachments.find((a) => a.path === filePath);
    if (!att) return res.status(404).json({ message: "File not found on this task" });

    if (!isSuper(req.user)) {
      if (task.status === "Completed")
        return res.status(400).json({ message: "Task is already closed" });
      if (String(att.uploadedBy) !== uid(req.user))
        return res.status(403).json({ message: "You can only delete your own files" });
    }

    task.attachments = task.attachments.filter((a) => a.path !== filePath);
    await task.save();

    // path.basename blocks directory traversal
    fs.unlink(path.join(process.cwd(), "uploads", "tasks", path.basename(filePath)), () => {});

    res.json({ success: true, attachments: task.attachments });
  } catch (err) {
    console.error("DELETE ATTACHMENT ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   CLOSE TASK
   completedOnTime is computed on the server (now <= deadline).
   If it is late, a justification is mandatory.
   Repeating tasks are NOT created here any more - the scheduler does that
   automatically (see services/recurringTasks.js).
========================= */
export const closeTask = async (req, res) => {
  try {
    const { task, error } = await loadTask(req.params.id, req.user);
    if (error) {
      removeFiles(req.files);
      return res.status(error[0]).json({ message: error[1] });
    }
    if (task.status === "Completed") {
      removeFiles(req.files);
      return res.status(400).json({ message: "Task is already closed" });
    }

    const notAccepted = requireAccepted(task);
    if (notAccepted) {
      removeFiles(req.files);
      return res.status(400).json({ message: notAccepted });
    }

    const now = new Date();
    // On time = the work reached 100% before the deadline. If it is not at 100%
    // yet, the moment of closing counts. Closing later does not make it late.
    const finishedAt = finishedAtOf(task) || now;
    const onTime = finishedAt <= task.deadline;
    const justification =
      typeof req.body.delayJustification === "string" ? req.body.delayJustification.trim().slice(0, 2000) : "";
    const note = typeof req.body.note === "string" ? req.body.note.trim().slice(0, 2000) : "";

    if (!onTime && !justification) {
      removeFiles(req.files);
      return res.status(400).json({ message: "The deadline has passed - please add a delay justification" });
    }

    task.closing = {
      completedAt: now,
      completedOnTime: onTime,
      delayJustification: onTime ? "" : justification,
      note,
      photos: (req.files || []).map((f) => `/uploads/tasks/${path.basename(f.path)}`),
      closedBy: uid(req.user),
    };
    task.status = "Completed";
    task.progress = 100;

    await task.save();

    notify(task.assignedBy, task, "task_closed", `${task.taskNumber || task.title} was closed`);

    res.json({ success: true, task });
  } catch (err) {
    removeFiles(req.files);
    console.error("CLOSE TASK ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   STOP REPEATING (super admin) - ends a recurring series
   Clears nextRunAt on the task that is still waiting to spawn the next one.
========================= */
export const stopRecurrence = async (req, res) => {
  try {
    if (!isSuper(req.user)) return res.status(403).json({ message: "Only super admin can stop repeating" });
    if (!mongoose.Types.ObjectId.isValid(req.params.id))
      return res.status(400).json({ message: "Invalid task id" });

    const task = await Task.findById(req.params.id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    task.nextRunAt = null;
    task.recurrence = "None";
    await task.save();

    res.json({ success: true });
  } catch (err) {
    console.error("STOP RECURRENCE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   DELETE A CLOSING FILE (super admin only)
========================= */
export const deleteTaskPhoto = async (req, res) => {
  try {
    if (!isSuper(req.user))
      return res.status(403).json({ message: "Only super admin can delete files" });

    const { id } = req.params;
    const filePath = req.body?.path;

    if (!mongoose.Types.ObjectId.isValid(id))
      return res.status(400).json({ message: "Invalid task id" });
    if (typeof filePath !== "string" || !filePath.startsWith("/uploads/tasks/"))
      return res.status(400).json({ message: "Invalid file path" });

    const task = await Task.findById(id);
    if (!task) return res.status(404).json({ message: "Task not found" });

    if (!task.closing?.photos?.includes(filePath))
      return res.status(404).json({ message: "File not found on this task" });

    task.closing.photos = task.closing.photos.filter((p) => p !== filePath);
    await task.save();

    // path.basename blocks directory traversal
    const abs = path.join(process.cwd(), "uploads", "tasks", path.basename(filePath));
    fs.unlink(abs, () => {});

    res.json({ success: true, photos: task.closing.photos });
  } catch (err) {
    console.error("DELETE TASK PHOTO ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

/* =========================
   UPDATE STATUS (super admin dashboard)
   For every open, accepted task that is NOT yet at 100%: has the update for
   the CURRENT period (today / this week / this month / quarter / year)
   been submitted yet?
   Tasks at 100% are "Ready to Close" - they only need closing, not updating.
========================= */
export const getUpdateStatus = async (req, res) => {
  try {
    if (!isSuper(req.user)) return res.status(403).json({ message: "Not allowed" });

    const filter = {
      ...getCompanyFilter(req.user, req.query),
      status: { $ne: "Completed" },
      progress: { $lt: 100 }, // finished tasks don't need a period update
      // waiting-for-accept tasks can't be updated yet; older tasks have no acceptance field
      "acceptance.status": { $in: ["Accepted", null] },
    };

    const tasks = await Task.find(filter)
      .select("taskNumber title assignedTo recurrence deadline progress dailyUpdates.date dailyUpdates.percentToday")
      .populate("assignedTo", "name")
      .sort({ deadline: 1 })
      .lean();

    const now = new Date();
    const items = tasks.map((t) => {
      const rec = t.recurrence || "None";
      const current = dayKey(periodStart(now, rec));
      const updates = t.dailyUpdates || [];
      const doneUpdate = updates.find((u) => dayKey(periodStart(u.date, rec)) === current);
      const last = updates.reduce((a, u) => (!a || new Date(u.date) > new Date(a) ? u.date : a), null);

      return {
        _id: t._id,
        taskNumber: t.taskNumber || "",
        title: t.title,
        assignedTo: t.assignedTo?.name || "—",
        recurrence: rec,
        deadline: t.deadline,
        progress: t.progress,
        updatedThisPeriod: !!doneUpdate,
        percentThisPeriod: doneUpdate ? doneUpdate.percentToday : null,
        lastUpdateDate: last,
      };
    });

    res.json({
      total: items.length,
      updated: items.filter((i) => i.updatedThisPeriod).length,
      pending: items.filter((i) => !i.updatedThisPeriod).length,
      items,
    });
  } catch (err) {
    console.error("UPDATE STATUS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};