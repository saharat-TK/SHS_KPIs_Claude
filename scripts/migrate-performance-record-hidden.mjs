// One-off migration: add performance_record.is_hidden.
//
//   node --env-file=.env.local scripts/migrate-performance-record-hidden.mjs
//
// Background. An admin can hide a performance record from everyone else: it
// drops out of every list and picker, and record-scoped API calls return 404
// for non-admins (lib/kpi/performanceRecordSql.ts). Admins still see it, with
// a "Hidden" capsule beside its status. Hiding is independent of status, and
// internal jobs (sync, data-source feed, roll-ups) still process the record.
//
// Every existing record stays visible, so the column defaults to 0 and
// nothing is backfilled.
//
// Idempotent: guarded on information_schema, safe to re-run.
import mysql from "mysql2/promise";

const TABLE = "performance_record";
const COLUMN = "is_hidden";

async function columnExists(conn, table, column) {
  const [rows] = await conn.query(
    `SELECT 1 FROM information_schema.columns
      WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [table, column],
  );
  return rows.length > 0;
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
    if (await columnExists(conn, TABLE, COLUMN)) {
      console.log(`${TABLE}.${COLUMN} already exists — nothing to do.`);
      return;
    }

    // DDL auto-commits in MySQL, so there is no transaction to wrap this in.
    console.log(`Adding ${TABLE}.${COLUMN}…`);
    await conn.query(
      `ALTER TABLE \`${TABLE}\`
         ADD COLUMN \`${COLUMN}\` TINYINT(1) NOT NULL DEFAULT 0 AFTER \`status\``,
    );
    console.log("Migration complete. Existing records keep is_hidden = 0 (visible).");
  } catch (err) {
    console.error("Migration failed:", err);
    process.exitCode = 1;
  } finally {
    await conn.end();
  }
}

main();
