// One-off migration: KPI ranking code and ranking number on KPIs.
//
//   node --env-file=.env.local scripts/migrate-kpi-ranking.mjs
//
// Idempotent. Adds `ranking_code` and `ranking_number` to library_kpi and
// perf_kpi, after kpi_type. Existing KPIs stay blank until assigned.
import mysql from "mysql2/promise";

async function columnType(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT COLUMN_TYPE AS t FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [table, column],
  );
  return rows[0]?.t ?? null;
}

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

    for (const table of ["library_kpi", "perf_kpi"]) {
      if ((await columnType(conn, table, "kpi_type")) == null) {
        throw new Error(`${table}.kpi_type is missing`);
      }
      if ((await columnType(conn, table, "ranking_code")) == null) {
        console.log(`Adding ${table}.ranking_code…`);
        await conn.query(
          `ALTER TABLE ${table} ADD COLUMN ranking_code VARCHAR(30) NULL AFTER kpi_type`,
        );
      } else {
        console.log(`${table}.ranking_code already present.`);
      }
      if ((await columnType(conn, table, "ranking_number")) == null) {
        console.log(`Adding ${table}.ranking_number…`);
        await conn.query(
          `ALTER TABLE ${table} ADD COLUMN ranking_number INT UNSIGNED NULL AFTER ranking_code`,
        );
      } else {
        console.log(`${table}.ranking_number already present.`);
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
