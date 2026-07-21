import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import test from "node:test";

for (const file of fs.readdirSync("gas_backend").filter((name) => name.endsWith(".gs"))) {
  test(`GAS syntax: ${file}`, () => assert.doesNotThrow(() => new vm.Script(fs.readFileSync(path.join("gas_backend", file), "utf8"), { filename: file })));
}
