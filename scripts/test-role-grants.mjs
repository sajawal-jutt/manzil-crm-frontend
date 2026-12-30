import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const { outputText } = ts.transpileModule(readFileSync("lib/role-grants.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const sandbox = { exports: {} };
vm.runInNewContext(outputText, sandbox);
const { grant, revoke } = sandbox.exports;

const permission = (key, scoped = false) => ({ key, scoped, module: "", label: key });
const leads = {
  module: "Leads",
  permissions: [permission("leads.view", true), permission("leads.edit", true), permission("leads.create"), permission("tasks.manage")],
};
const reports = { module: "Reports", permissions: [permission("reports.view"), permission("targets.manage")] };
const staff = { module: "Staff", permissions: [permission("staff.manage"), permission("teams.manage")] };
const from = (grants) => new Map(Object.entries(grants));
const is = (grants, expected) => assert.deepEqual(Object.fromEntries(grants), expected);

test("any permission brings its module's View along", () => {
  is(grant(from({}), leads, "leads.edit", "own"), { "leads.edit": "own", "leads.view": "own" });
  is(grant(from({}), leads, "tasks.manage", null), { "tasks.manage": null, "leads.view": "own" });
  is(grant(from({}), reports, "targets.manage", null), { "targets.manage": null, "reports.view": null });
  is(grant(from({}), staff, "teams.manage", null), { "teams.manage": null });
});

test("View reaches at least as far as the rest, and is never narrowed by them", () => {
  is(grant(from({ "leads.view": "own", "leads.edit": "own" }), leads, "leads.edit", "all"), { "leads.view": "all", "leads.edit": "all" });
  is(grant(from({ "leads.view": "all" }), leads, "leads.edit", "own"), { "leads.view": "all", "leads.edit": "own" });
  is(grant(from({ "leads.view": "all" }), leads, "leads.create", null), { "leads.view": "all", "leads.create": null });
});

test("narrowing View narrows the rest", () => {
  is(grant(from({ "leads.view": "all", "leads.edit": "all", "leads.create": null }), leads, "leads.view", "team"), {
    "leads.view": "team",
    "leads.edit": "team",
    "leads.create": null,
  });
});

test("taking View away clears its module only", () => {
  const grants = from({ "leads.view": "own", "leads.edit": "own", "tasks.manage": null, "reports.view": null });
  is(revoke(grants, leads, "leads.view"), { "reports.view": null });
  is(revoke(grants, leads, "leads.edit"), { "leads.view": "own", "tasks.manage": null, "reports.view": null });
});
