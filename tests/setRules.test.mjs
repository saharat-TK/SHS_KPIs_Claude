import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  canDeleteSet,
  canEditStartYear,
  deleteBlockReason,
  deletionConfirmed,
  describeSetDeletion,
  startYearLockReason,
  cloneConfirmed,
  describeClone,
  CLONE_CONFIRM_PHRASE,
} from "../lib/kpi/setRules.ts";

test("a draft set with no performance record can be deleted and re-dated", () => {
  const set = { status: "draft", performanceRecordCount: 0 };
  assert.equal(canDeleteSet(set), true);
  assert.equal(canEditStartYear(set), true);
  assert.equal(deleteBlockReason(set), null);
  assert.equal(startYearLockReason(set), null);
});

test("a missing record count is treated as none", () => {
  assert.equal(canDeleteSet({ status: "draft" }), true);
});

test("active and archived sets cannot be deleted", () => {
  for (const status of ["active", "archived"]) {
    assert.equal(canDeleteSet({ status, performanceRecordCount: 0 }), false);
    assert.equal(
      deleteBlockReason({ status, performanceRecordCount: 0 }),
      "Only draft sets can be deleted",
    );
    assert.equal(canEditStartYear({ status, performanceRecordCount: 0 }), false);
  }
});

test("a draft set that was already activated is locked, whatever its status", () => {
  const set = { status: "draft", performanceRecordCount: 2 };
  assert.equal(canDeleteSet(set), false);
  assert.equal(deleteBlockReason(set), "Already activated in Performance");
  assert.equal(startYearLockReason(set), "Already activated in Performance");
  // The activation reason wins over the status reason.
  assert.equal(
    deleteBlockReason({ status: "active", performanceRecordCount: 1 }),
    "Already activated in Performance",
  );
});

test("deletion copy pluralises and states it cannot be undone", () => {
  assert.match(describeSetDeletion("Set A", 1, 1), /1 KPI, 1 sub-KPI,/);
  assert.match(describeSetDeletion("Set A", 3, 0), /3 KPIs, 0 sub-KPIs,/);
  assert.match(describeSetDeletion("Set A", 0, 0), /can't be undone/);
});

test("deletion needs the exact set name typed", () => {
  assert.equal(deletionConfirmed("SHS Set", "SHS Set"), true);
  assert.equal(deletionConfirmed("  SHS Set ", "SHS Set"), true);
  assert.equal(deletionConfirmed("shs set", "SHS Set"), false);
  assert.equal(deletionConfirmed("", ""), false);
});

// The route is the real gate — the UI only explains. Source-level checks, since
// the handlers need a database.
const route = readFileSync(
  new URL("../app/api/strategic-sets/[id]/route.ts", import.meta.url),
  "utf8",
);

test("DELETE only removes a draft set with no performance record, atomically", () => {
  const del = route.slice(route.indexOf("export async function DELETE"));
  assert.match(del, /status = 'draft'/);
  assert.match(del, /NOT EXISTS \(SELECT 1 FROM performance_record/);
  assert.match(del, /status: 409/);
});

test("DELETE removes the set's library explicitly, in one transaction", () => {
  const del = route.slice(route.indexOf("export async function DELETE"));
  // A set-level FK cascade only reaches the first KPI's sub-KPIs on MySQL 9.x.
  assert.match(del, /beginTransaction/);
  assert.match(del, /deleteSetLibrary\(conn, setId\)/);
  assert.ok(
    del.indexOf("deleteSetLibrary(conn") < del.indexOf("DELETE FROM strategic_set"),
    "children go before the set row",
  );
  assert.match(del, /rollback/);
});

test("PATCH guards the start year and reports a duplicate year as 409", () => {
  const patch = route.slice(
    route.indexOf("export async function PATCH"),
    route.indexOf("export async function DELETE"),
  );
  assert.match(patch, /startYearLockReason/);
  assert.match(patch, /ER_DUP_ENTRY/);
  assert.match(patch, /NOT EXISTS \(SELECT 1 FROM performance_record/);
});

test("the clone phrase matches case-insensitively and ignores outer spaces", () => {
  assert.equal(CLONE_CONFIRM_PHRASE, "Confirm clone");
  for (const ok of ["Confirm clone", "confirm clone", "CONFIRM CLONE", "  Confirm clone  "]) {
    assert.equal(cloneConfirmed(ok), true, ok);
  }
  for (const bad of ["", "Confirm", "confirmclone", "Confirm  clone", "Confirm clone!"]) {
    assert.equal(cloneConfirmed(bad), false, bad);
  }
});

test("clone copy says what is and is not copied", () => {
  assert.match(describeClone("categories", "Set A"), /categories of "Set A"/);
  assert.match(describeClone("categories", "Set A"), /not copied/);
  assert.match(describeClone("all", "Set A"), /every category, KPI, sub-KPI, annual target and data-source link/);
});

const createRoute = readFileSync(
  new URL("../app/api/strategic-sets/route.ts", import.meta.url),
  "utf8",
);

test("POST validates cloneMode and the source set when cloning", () => {
  const post = createRoute.slice(createRoute.indexOf("export async function POST"));
  assert.match(post, /cloneMode !== "categories" && cloneMode !== "all"/);
  assert.match(post, /Source strategic set not found/);
});

test("a categories-only clone never copies KPIs", () => {
  const post = createRoute.slice(createRoute.indexOf("export async function POST"));
  // cloneKpis runs only under the "all" branch.
  assert.match(post, /if \(cloneMode === "all"\) \{\s*await cloneKpis\(/);
  assert.equal((post.match(/cloneKpis\(/g) ?? []).length, 1);
});

// A cloned set's data-source links must be independent copies: editing (or
// unlinking) the original never touches the copy, and the other way round.
const linkRoute = readFileSync(
  new URL("../app/api/data-source-links/[id]/route.ts", import.meta.url),
  "utf8",
);

test("cloning copies each data-source link into a new row on the new KPI or sub-KPI", () => {
  const clone = createRoute.slice(
    createRoute.indexOf("async function cloneKpis"),
    createRoute.indexOf("export async function POST"),
  );
  // A fresh row per link: values copied, target swapped to the new id.
  assert.match(
    clone,
    /INSERT INTO data_source_link \(data_source_id, library_kpi_id, mappings, note\)\s+SELECT data_source_id, \?, mappings, note FROM data_source_link WHERE library_kpi_id = \?`,\s+\[newKpiId, k\.id\]/,
  );
  assert.match(
    clone,
    /INSERT INTO data_source_link \(data_source_id, library_metric_id, mappings, note\)\s+SELECT data_source_id, \?, mappings, note FROM data_source_link WHERE library_metric_id = \?`,\s+\[minsert\.insertId, m\.id\]/,
  );
  // Nothing records where a copy came from, so nothing can sync it back.
  assert.doesNotMatch(createRoute, /cloned_from_link|source_link_id/);
});

test("editing or unlinking a data-source link touches that one row only", () => {
  const writes = linkRoute.match(/(UPDATE data_source_link SET \$\{[^}]*\}|DELETE FROM data_source_link)[^`"]*/g) ?? [];
  assert.equal(writes.length, 2, "one edit and one unlink statement");
  for (const sql of writes) assert.match(sql, /WHERE id = \?\s*$/, sql);
});

test("no other code edits a data-source link in place", () => {
  const files = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) files.push(p);
    }
  };
  walk(fileURLToPath(new URL("../app", import.meta.url)));
  walk(fileURLToPath(new URL("../lib", import.meta.url)));
  const updaters = files.filter((f) => /UPDATE data_source_link/.test(readFileSync(f, "utf8")));
  assert.deepEqual(
    // Forward slashes first: on Windows the walked paths use backslashes, so
    // "/app/" would never be found and the whole absolute path would compare.
    updaters.map((f) => {
      const posix = f.replaceAll("\\", "/");
      return posix.slice(posix.lastIndexOf("/app/") + 1);
    }),
    ["app/api/data-source-links/[id]/route.ts"],
  );
});
