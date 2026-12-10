import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import {
  DATA_SOURCE_DELETE_MODES,
  DATA_SOURCE_DELETE_PHRASES,
  canDeleteDataSource,
  isDataSourceDeleteMode,
} from "../lib/kpi/dataSources.ts";

// Deleting from a data source: who may, which modes exist, and the order the
// route works in (entries → feed clean-up → links/columns → source).

const source = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), "utf8");

test("an admin may delete any data source, with or without a recorded creator", () => {
  assert.equal(canDeleteDataSource("admin", "fac-001", "fac-099"), true);
  assert.equal(canDeleteDataSource("admin", "fac-001", null), true);
});

test("the creator may delete their own data source, whatever their role", () => {
  for (const role of ["committee", "reviewer", "viewer"]) {
    assert.equal(canDeleteDataSource(role, "fac-022", "fac-022"), true, role);
  }
});

test("nobody else may delete, and a source with no creator is admin-only", () => {
  assert.equal(canDeleteDataSource("committee", "fac-022", "fac-045"), false);
  assert.equal(canDeleteDataSource("committee", "fac-022", null), false);
  assert.equal(canDeleteDataSource("committee", null, null), false);
  assert.equal(canDeleteDataSource("committee", "", ""), false);
  assert.equal(canDeleteDataSource(null, "fac-022", "fac-045"), false);
});

test("three delete modes, each with its own phrase", () => {
  assert.deepEqual(DATA_SOURCE_DELETE_MODES, ["data", "structure", "all"]);
  assert.deepEqual(DATA_SOURCE_DELETE_PHRASES, {
    data: "DELETE DATA",
    structure: "DELETE DATA AND COLUMNS",
    all: "DELETE THIS DS",
  });
  const phrases = Object.values(DATA_SOURCE_DELETE_PHRASES);
  assert.equal(new Set(phrases).size, phrases.length, "phrases are distinct");
  for (const m of DATA_SOURCE_DELETE_MODES) assert.ok(isDataSourceDeleteMode(m));
  for (const bad of ["", "ALL", "columns", null, undefined, 1]) {
    assert.equal(isDataSourceDeleteMode(bad), false, String(bad));
  }
});

test("the DELETE route checks the creator rule and clears fed values before removing links", () => {
  const src = source("../app/api/data-sources/[id]/route.ts");
  const del = src.slice(src.indexOf("export async function DELETE"));
  assert.match(del, /canDeleteDataSource\(actor\.role, actor\.facultyId, src\[0\]\.createdBy\)/);
  assert.doesNotMatch(del, /requirePermission\("configure_kpis"\)/);

  const at = (re) => {
    const i = del.search(re);
    assert.ok(i >= 0, `missing ${re}`);
    return i;
  };
  const entries = at(/DELETE FROM data_source_entry/);
  const feed = at(/feedFromDataSource\(conn, id\)/);
  const links = at(/DELETE FROM data_source_link/);
  const columns = at(/DELETE FROM data_source_column/);
  const whole = at(/DELETE FROM data_source WHERE id/);
  assert.ok(entries < feed, "entries are removed before the feed runs");
  assert.ok(feed < links, "the feed runs while the links still exist");
  assert.ok(links < whole && columns < whole, "the source goes last");
});
