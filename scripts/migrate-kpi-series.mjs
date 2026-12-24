// One-off migration: add stable cross-set lineage UUIDs (`series_id`) to
// library_kpi, perf_kpi, library_metric, and perf_metric.
//
//   node --env-file=.env.local scripts/migrate-kpi-series.mjs
//
// Idempotent. Safe to re-run:
//   1. Adds nullable `series_id CHAR(36)` columns where missing.
//   2. Backfills library_kpi in parent-first set order (matching unambiguous
//      cloned KPI names to their parent set's series_id).
//   3. Backfills library_metric in parent-first set order (preferring
//      unambiguous catalog_code match, then unambiguous name match).
//   4. Copies series_id onto perf_kpi / perf_metric via source_*_id; assigns
//      fresh UUIDs to any orphaned snapshot rows.
//   5. Enforces NOT NULL and adds unique/secondary indexes if missing.
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";

async function columnInfo(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE AS columnType, IS_NULLABLE AS isNullable
       FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [table, column],
  );
  return rows[0] ?? null;
}

async function indexExists(conn, table, indexName) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.statistics
      WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?
      LIMIT 1`,
    [table, indexName],
  );
  return rows.length > 0;
}

function orderSetsParentFirst(sets) {
  const byId = new Map(sets.map((s) => [Number(s.id), s]));
  const state = new Map(); // 1 = visiting, 2 = done
  const ordered = [];

  const sorted = [...sets].sort((a, b) => Number(a.id) - Number(b.id));
  function visit(s) {
    const id = Number(s.id);
    if (state.get(id) === 2 || state.get(id) === 1) return;
    state.set(id, 1);
    const parentId = s.clonedFromSetId == null ? null : Number(s.clonedFromSetId);
    if (parentId != null && byId.has(parentId)) {
      visit(byId.get(parentId));
    }
    state.set(id, 2);
    ordered.push(s);
  }
  for (const s of sorted) visit(s);
  return ordered;
}

function buildUniqueMap(rows, keyFn) {
  const counts = new Map();
  const valueByKey = new Map();
  for (const row of rows) {
    const key = keyFn(row);
    if (!key || !row.seriesId) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
    valueByKey.set(key, row.seriesId);
  }
  const unique = new Map();
  for (const [key, count] of counts.entries()) {
    if (count === 1) unique.set(key, valueByKey.get(key));
  }
  return unique;
}

const normName = (name) => (typeof name === "string" ? name.trim().toLowerCase() : "");
const normCode = (code) => (typeof code === "string" ? code.trim().toLowerCase() : "");

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT ?? 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  try {
    await conn.query("SET NAMES utf8mb4");

    // 1. Add nullable series_id columns where missing.
    const tableDefs = [
      { table: "library_kpi", after: "set_id" },
      { table: "library_metric", after: "kpi_id" },
      { table: "perf_kpi", after: "source_kpi_id" },
      { table: "perf_metric", after: "source_metric_id" },
    ];
    for (const { table, after } of tableDefs) {
      if ((await columnInfo(conn, table, "series_id")) == null) {
        console.log(`Adding ${table}.series_id…`);
        await conn.query(
          `ALTER TABLE ${table} ADD COLUMN series_id CHAR(36) NULL AFTER ${after}`,
        );
      } else {
        console.log(`${table}.series_id already present.`);
      }
    }

    // 2. Backfill library_kpi in parent-first set order.
    const [rawSets] = await conn.query(
      "SELECT id, cloned_from_set_id AS clonedFromSetId FROM strategic_set ORDER BY id",
    );
    const orderedSets = orderSetsParentFirst(rawSets);
    let kpisUpdated = 0;

    for (const set of orderedSets) {
      const setId = Number(set.id);
      const parentSetId = set.clonedFromSetId == null ? null : Number(set.clonedFromSetId);
      const [rows] = await conn.query(
        `SELECT id, name, series_id AS seriesId
           FROM library_kpi
          WHERE set_id = ?
          ORDER BY sort_order, id`,
        [setId],
      );
      const usedInSet = new Set(rows.filter((r) => r.seriesId).map((r) => r.seriesId));

      let parentByName = new Map();
      if (parentSetId != null) {
        const [parentRows] = await conn.query(
          "SELECT name, series_id AS seriesId FROM library_kpi WHERE set_id = ?",
          [parentSetId],
        );
        parentByName = buildUniqueMap(parentRows, (r) => normName(r.name));
      }

      for (const row of rows) {
        if (row.seriesId) continue;
        const candidate = parentByName.get(normName(row.name));
        const nextSeriesId =
          candidate && !usedInSet.has(candidate) ? candidate : randomUUID();
        usedInSet.add(nextSeriesId);
        await conn.query("UPDATE library_kpi SET series_id = ? WHERE id = ?", [
          nextSeriesId,
          row.id,
        ]);
        kpisUpdated += 1;
      }
    }
    console.log(`Backfilled ${kpisUpdated} library_kpi row(s).`);

    // 3. Backfill library_metric in parent-first set order.
    let metricsUpdated = 0;
    for (const set of orderedSets) {
      const setId = Number(set.id);
      const parentSetId = set.clonedFromSetId == null ? null : Number(set.clonedFromSetId);

      const parentKpiBySeries = new Map();
      if (parentSetId != null) {
        const [parentKpis] = await conn.query(
          "SELECT id, series_id AS seriesId FROM library_kpi WHERE set_id = ?",
          [parentSetId],
        );
        for (const pk of parentKpis) {
          parentKpiBySeries.set(pk.seriesId, Number(pk.id));
        }
      }

      const [kpis] = await conn.query(
        "SELECT id, series_id AS seriesId FROM library_kpi WHERE set_id = ? ORDER BY sort_order, id",
        [setId],
      );

      for (const kpi of kpis) {
        const [metrics] = await conn.query(
          `SELECT id, name, catalog_code AS catalogCode, series_id AS seriesId
             FROM library_metric
            WHERE kpi_id = ?
            ORDER BY sort_order, id`,
          [kpi.id],
        );
        const usedInKpi = new Set(metrics.filter((m) => m.seriesId).map((m) => m.seriesId));

        const parentKpiId = parentKpiBySeries.get(kpi.seriesId);
        let parentByCode = new Map();
        let parentByName = new Map();
        if (parentKpiId != null) {
          const [parentMetrics] = await conn.query(
            `SELECT name, catalog_code AS catalogCode, series_id AS seriesId
               FROM library_metric
              WHERE kpi_id = ?`,
            [parentKpiId],
          );
          parentByCode = buildUniqueMap(parentMetrics, (m) => normCode(m.catalogCode));
          parentByName = buildUniqueMap(parentMetrics, (m) => normName(m.name));
        }

        for (const m of metrics) {
          if (m.seriesId) continue;
          const byCode = parentByCode.get(normCode(m.catalogCode));
          const byName = parentByName.get(normName(m.name));
          const candidate =
            byCode && !usedInKpi.has(byCode)
              ? byCode
              : byName && !usedInKpi.has(byName)
                ? byName
                : null;
          const nextSeriesId = candidate ?? randomUUID();
          usedInKpi.add(nextSeriesId);
          await conn.query("UPDATE library_metric SET series_id = ? WHERE id = ?", [
            nextSeriesId,
            m.id,
          ]);
          metricsUpdated += 1;
        }
      }
    }
    console.log(`Backfilled ${metricsUpdated} library_metric row(s).`);

    // 4. Backfill perf_kpi and perf_metric from library snapshots, then orphans.
    const [pkJoin] = await conn.query(
      `UPDATE perf_kpi pk
         JOIN library_kpi lk ON lk.id = pk.source_kpi_id
          SET pk.series_id = lk.series_id
        WHERE pk.series_id IS NULL`,
    );
    const [orphanPerfKpis] = await conn.query(
      "SELECT id FROM perf_kpi WHERE series_id IS NULL",
    );
    for (const row of orphanPerfKpis) {
      await conn.query("UPDATE perf_kpi SET series_id = ? WHERE id = ?", [
        randomUUID(),
        row.id,
      ]);
    }
    console.log(
      `Backfilled ${pkJoin.affectedRows ?? 0} linked and ${orphanPerfKpis.length} orphan perf_kpi row(s).`,
    );

    const [pmJoin] = await conn.query(
      `UPDATE perf_metric pm
         JOIN library_metric lm ON lm.id = pm.source_metric_id
          SET pm.series_id = lm.series_id
        WHERE pm.series_id IS NULL`,
    );
    const [orphanPerfMetrics] = await conn.query(
      "SELECT id FROM perf_metric WHERE series_id IS NULL",
    );
    for (const row of orphanPerfMetrics) {
      await conn.query("UPDATE perf_metric SET series_id = ? WHERE id = ?", [
        randomUUID(),
        row.id,
      ]);
    }
    console.log(
      `Backfilled ${pmJoin.affectedRows ?? 0} linked and ${orphanPerfMetrics.length} orphan perf_metric row(s).`,
    );

    // 5. Enforce NOT NULL on all four tables.
    for (const { table } of tableDefs) {
      const info = await columnInfo(conn, table, "series_id");
      if (info?.isNullable === "YES") {
        console.log(`Setting ${table}.series_id NOT NULL…`);
        await conn.query(`ALTER TABLE ${table} MODIFY COLUMN series_id CHAR(36) NOT NULL`);
      }
    }

    // 6. Add unique and lookup indexes if missing.
    const indexDefs = [
      {
        table: "library_kpi",
        name: "uq_lkpi_set_series",
        sql: "ALTER TABLE library_kpi ADD UNIQUE KEY uq_lkpi_set_series (set_id, series_id)",
      },
      {
        table: "library_kpi",
        name: "idx_lkpi_series",
        sql: "CREATE INDEX idx_lkpi_series ON library_kpi(series_id)",
      },
      {
        table: "library_metric",
        name: "uq_lmet_kpi_series",
        sql: "ALTER TABLE library_metric ADD UNIQUE KEY uq_lmet_kpi_series (kpi_id, series_id)",
      },
      {
        table: "library_metric",
        name: "idx_lmet_series",
        sql: "CREATE INDEX idx_lmet_series ON library_metric(series_id)",
      },
      {
        table: "perf_kpi",
        name: "idx_pkpi_series",
        sql: "CREATE INDEX idx_pkpi_series ON perf_kpi(series_id)",
      },
      {
        table: "perf_metric",
        name: "idx_pmet_series",
        sql: "CREATE INDEX idx_pmet_series ON perf_metric(series_id)",
      },
    ];
    for (const idx of indexDefs) {
      if (!(await indexExists(conn, idx.table, idx.name))) {
        console.log(`Adding index ${idx.table}.${idx.name}…`);
        await conn.query(idx.sql);
      }
    }

    console.log("Migration complete.");
  } catch (err) {
    console.error("Migration failed:", err);
    process.exitCode = 1;
  } finally {
    await conn.end();
  }
}

main();
