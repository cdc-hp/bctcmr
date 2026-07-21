import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import * as XLSX from "@e965/xlsx";
import { readExcelFile } from "../submission_frontend/js/excel-reader.js";
import { validateWorkbook } from "../submission_frontend/js/validator.js";
import { generateWorkbooks, fixtureDir } from "./generate-workbooks.mjs";

globalThis.XLSX = XLSX;
generateWorkbooks();

const template = {
  version: "1.0", requiredSheets: ["Bao cao"],
  versionCell: { sheet: "Bao cao", cell: "A1" },
  organizationCell: { sheet: "Bao cao", cell: "A2", matchBy: "name" },
  reportingPeriodCell: { sheet: "Bao cao", cell: "A3", matchBy: "name" },
  requiredCells: [{ sheet: "Bao cao", cell: "A4" }],
  numericRanges: [{ sheet: "Bao cao", range: "B2:B4", integer: true, nonNegative: true }],
  formulaChecks: [{ sheet: "Bao cao", target: "B4", sources: ["B2:B3"] }],
  dataRanges: [{ sheet: "Bao cao", range: "A1:C4", expectedRows: 4, expectedColumns: 3 }],
};
const context = { organization: { name: "TYT An Trường" }, period: { name: "Tháng 5 năm 2026" } };

async function errorsFor(name) {
  const bytes = fs.readFileSync(path.join(fixtureDir, name));
  return validateWorkbook(await readExcelFile(new File([bytes], name)), template, context);
}

test("file Excel hợp lệ không có lỗi", async () => assert.deepEqual(await errorsFor("valid.xlsx"), []));
for (const [file, type] of [
  ["wrong-version.xlsx", "WRONG_TEMPLATE_VERSION"], ["missing-sheet.xlsx", "MISSING_SHEET"],
  ["wrong-organization.xlsx", "WRONG_ORGANIZATION"], ["wrong-period.xlsx", "WRONG_REPORTING_PERIOD"],
  ["invalid-value.xlsx", "NEGATIVE_VALUE"], ["total-mismatch.xlsx", "TOTAL_MISMATCH"],
  ["formula-error.xlsx", "EXCEL_FORMULA_ERROR"],
]) test(`${file} trả lỗi ${type}`, async () => assert.ok((await errorsFor(file)).some((error) => error.type === type)));
