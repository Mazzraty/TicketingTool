// Usage: node add-rejected-filter.js <path/to/ticketController.js> <path/to/AdminTickets.jsx>
const fs = require("fs");

function patch(file, edits) {
  let code = fs.readFileSync(file, "utf8");
  const eol = code.includes("\r\n") ? "\r\n" : "\n";
  code = code.replace(/\r\n/g, "\n");

  if (/rejected: (data|0)|const rejected = /.test(code)) {
    console.log(`${file}: already updated, skipped`);
    return;
  }
  for (const [find, replace] of edits) {
    if (!find.test(code)) throw new Error(`${file}: could not find ${find}`);
    code = code.replace(find, replace);
  }
  fs.writeFileSync(`${file}.bak`, fs.readFileSync(file));
  fs.writeFileSync(file, code.replace(/\n/g, eol));
  console.log(`${file}: updated (backup: ${file}.bak)`);
}

const [controller, page] = process.argv.slice(2);
if (!controller || !page) {
  console.log("Usage: node add-rejected-filter.js <controller.js> <AdminTickets.jsx>");
  process.exit(1);
}

// Backend: count rejected tickets in getTicketStats
patch(controller, [
  [
    /^[ \t]*const closed = await Ticket\.countDocuments\(\{/m,
    `    const rejected = await Ticket.countDocuments({
      ...filter,
      status: "Rejected",
    });

$&`,
  ],
  [/^([ \t]*)closed,$/m, "$1closed,\n$1rejected,"],
]);

// Frontend: add the Rejected tile
patch(page, [
  [/resolved: 0, closed: 0 \}/, "resolved: 0, closed: 0, rejected: 0 }"],
  [/^([ \t]*)closed: data\?\.closed \?\? 0,/m, "$&\n$1rejected: data?.rejected ?? 0,"],
  [
    /^([ \t]*)\{ key: "closed",.*$/m,
    '$&\n$1{ key: "rejected", label: "Rejected", value: stats.rejected, dot: "#8F7EE7", filterKey: "Rejected" },',
  ],
  [/lg:grid-cols-7/, "lg:grid-cols-8"],
  // Rejected tickets should not count as SLA breached
  [
    /const getOverallSlaState = \(ticket, now\) => \{/,
    '$&\n  if (ticket.status === "Rejected") return { level: "done", label: "No SLA" };',
  ],
]);