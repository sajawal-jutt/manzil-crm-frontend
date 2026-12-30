import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import ts from "typescript";

const { outputText } = ts.transpileModule(readFileSync("lib/navigation.ts", "utf8"), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const sandbox = { exports: {}, process: { env: { NODE_ENV: "development" } } };
vm.runInNewContext(outputText, sandbox);
const { pageRule } = sandbox.exports;

// A new screen fails here until it is in the menu or in OTHER_PAGES with its permission decided.
test("every dashboard screen has an access rule", () => {
  const screens = readdirSync("app/(dashboard)", { recursive: true, encoding: "utf8" })
    .map((file) => file.replaceAll("\\", "/"))
    .filter((file) => file.endsWith("page.tsx"))
    .map((file) => `/${file.replace("/page.tsx", "").replace(/\[\w+\]/g, "some-id")}`);
  assert.ok(screens.length > 20);
  for (const screen of screens) assert.ok(pageRule(screen), `${screen} has no access rule`);
});

test("the most specific rule decides", () => {
  assert.equal(pageRule("/customers").permission, "customers.view");
  assert.equal(pageRule("/customers/some-id").permission, "customers.view");
  assert.equal(pageRule("/customers/new").permission, "customers.create");
  assert.equal(pageRule("/customers/some-id/edit").permission, "customers.edit");
  assert.equal(pageRule("/roles").permission, "roles.manage");
  assert.equal(pageRule("/team").permission, undefined);
  assert.equal(pageRule("/somewhere-new"), null);
});
