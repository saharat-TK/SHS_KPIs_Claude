// One-off cleanup: remove rows whose parent no longer exists.
//
//   node --env-file=.env.local scripts/clean-orphan-library-rows.mjs          # dry run
//   node --env-file=.env.local scripts/clean-orphan-library-rows.mjs --apply  # delete
//
// Why they exist: on MySQL 9.x with SQL-layer foreign keys, a cascade two
// levels deep only reaches the children of the first parent row, so deleting a
// strategic set left most of its sub-KPIs (and their targets) behind. And
// data_source_link may have no foreign keys at all, so its rows outlived their
// KPI, sub-KPI or data source. The delete routes now remove these explicitly
// (lib/kpi/cascadeDelete.ts); this script clears what was left before that.
//
// Everything runs in one transaction. A dry run performs the same deletes and
// rolls back, so the counts it prints are exactly what --apply would remove.
// A library sub-KPI that a performance record still points at
// (perf_metric.source_metric_id) is never deleted; it is reported instead.

import mysql from "mysql2/promise";

const apply = process.argv.includes("--apply");

// Leaf sweeps, run after the orphan sub-KPIs are gone (so their targets and
// links are orphans by then too). Order matters: children before parents.
const SWEEPS = [
  ["library sub-KPI targets", "library_metric_annual_target t",
    "NOT EXISTS (SELECT 1 FROM library_metric m WHERE m.id = t.metric_id)"],
  ["library KPI targets", "library_kpi_annual_target t",
    "NOT EXISTS (SELECT 1 FROM library_kpi k WHERE k.id = t.kpi_id)"],
  ["data-source links", "data_source_link l",
    `NOT EXISTS (SELECT 1 FROM data_source d WHERE d.id = l.data_source_id)
     OR (l.library_kpi_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM library_kpi k WHERE k.id = l.library_kpi_id))
     OR (l.library_metric_id IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM library_metric m WHERE m.id = l.library_metric_id))`],
  ["perf sub-KPIs", "perf_metric p",
    "NOT EXISTS (SELECT 1 FROM perf_kpi k WHERE k.id = p.perf_kpi_id)"],
  ["perf sub-KPI progress", "perf_metric_quarter_progress x",
    "NOT EXISTS (SELECT 1 FROM perf_metric p WHERE p.id = x.perf_metric_id)"],
  ["perf sub-KPI targets", "perf_metric_annual_target x",
    "NOT EXISTS (SELECT 1 FROM perf_metric p WHERE p.id = x.perf_metric_id)"],
  ["perf KPI progress", "perf_kpi_quarter_progress x",
    "NOT EXISTS (SELECT 1 FROM perf_kpi k WHERE k.id = x.perf_kpi_id)"],
  ["perf KPI targets", "perf_kpi_annual_target x",
    "NOT EXISTS (SELECT 1 FROM perf_kpi k WHERE k.id = x.perf_kpi_id)"],
  ["approval events", "perf_kpi_approval_event e",
    `NOT EXISTS (SELECT 1 FROM perf_kpi_approval a WHERE a.id = e.approval_id)
     OR EXISTS (SELECT 1 FROM perf_kpi_approval a WHERE a.id = e.approval_id
                AND NOT EXISTS (SELECT 1 FROM perf_kpi k WHERE k.id = a.perf_kpi_id))`],
  ["approvals", "perf_kpi_approval a",
    "NOT EXISTS (SELECT 1 FROM perf_kpi k WHERE k.id = a.perf_kpi_id)"],
];

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });
  try {
    await conn.beginTransaction();

    const [kept] = await conn.query(
      `SELECT m.id FROM library_metric m
        WHERE NOT EXISTS (SELECT 1 FROM library_kpi k WHERE k.id = m.kpi_id)
          AND EXISTS (SELECT 1 FROM perf_metric p WHERE p.source_metric_id = m.id)`,
    );
    if (kept.length > 0) {
      console.log(
        `Keeping ${kept.length} orphan library sub-KPI(s) still used by a performance record:`,
        kept.map((r) => r.id).join(", "),
      );
    }

    const results = [];
    // Delete the orphan sub-KPIs through a derived table: MySQL refuses a
    // DELETE whose subquery reads the table being deleted from directly.
    const [orphanMetrics] = await conn.query(
      `DELETE FROM library_metric WHERE id IN (
         SELECT id FROM (
           SELECT m.id FROM library_metric m
            WHERE NOT EXISTS (SELECT 1 FROM library_kpi k WHERE k.id = m.kpi_id)
              AND NOT EXISTS (SELECT 1 FROM perf_metric p WHERE p.source_metric_id = m.id)
         ) AS doomed)`,
    );
    results.push(["library sub-KPIs (KPI gone)", orphanMetrics.affectedRows]);

    for (const [label, table, where] of SWEEPS) {
      const alias = table.split(" ")[1];
      const [res] = await conn.query(`DELETE ${alias} FROM ${table} WHERE ${where}`);
      results.push([label, res.affectedRows]);
    }

    for (const [label, n] of results) console.log(`${String(n).padStart(6)}  ${label}`);

    if (apply) {
      await conn.commit();
      console.log("Applied.");
    } else {
      await conn.rollback();
      console.log("Dry run: nothing was changed. Re-run with --apply to delete.");
    }
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
