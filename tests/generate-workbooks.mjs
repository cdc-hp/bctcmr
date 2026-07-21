import fs from "node:fs";
import path from "node:path";
import * as XLSX from "@e965/xlsx";

export const fixtureDir = path.resolve("tests/tmp");

function baseSheet() {
  const sheet = XLSX.utils.aoa_to_sheet([
    ["1.0", "", ""],
    ["TYT An Trường", 1, ""],
    ["Tháng 5 năm 2026", 2, ""],
    ["Đủ", 3, ""],
  ]);
  sheet.B4 = { t: "n", v: 3, f: "SUM(B2:B3)" };
  sheet["!ref"] = "A1:C4";
  return sheet;
}

function write(name, mutate) {
  const workbook = XLSX.utils.book_new(); const sheet = baseSheet();
  if (mutate) mutate(workbook, sheet);
  if (!workbook.SheetNames.length) XLSX.utils.book_append_sheet(workbook, sheet, "Bao cao");
  fs.writeFileSync(path.join(fixtureDir, name), XLSX.write(workbook, { type: "buffer", bookType: "xlsx" }));
}

export function generateWorkbooks() {
  fs.mkdirSync(fixtureDir, { recursive: true });
  write("valid.xlsx");
  write("wrong-version.xlsx", (_, sheet) => { sheet.A1.v = "0.9"; });
  write("wrong-organization.xlsx", (_, sheet) => { sheet.A2.v = "TYT Khác"; });
  write("wrong-period.xlsx", (_, sheet) => { sheet.A3.v = "Tháng 4 năm 2026"; });
  write("invalid-value.xlsx", (_, sheet) => { sheet.B2 = { t: "n", v: -1 }; });
  write("total-mismatch.xlsx", (_, sheet) => { sheet.B4 = { t: "n", v: 99, f: "SUM(B2:B3)" }; });
  write("formula-error.xlsx", (_, sheet) => { sheet.C1 = { t: "e", v: 0x17, w: "#REF!" }; });
  write("missing-sheet.xlsx", (workbook) => { XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([["khác"]]), "Sai ten"); });
  return fixtureDir;
}

if (import.meta.url === `file://${process.argv[1]}`) generateWorkbooks();
