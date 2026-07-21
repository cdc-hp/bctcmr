import fs from "node:fs";
import * as XLSX from "@e965/xlsx";
import { readExcelFile } from "../submission_frontend/js/excel-reader.js";
import { normalizeWorkbook } from "../submission_frontend/js/normalizer.js";
import { validateWorkbook } from "../submission_frontend/js/validator.js";

const filePath = process.argv[2];
if (!filePath) throw new Error("Cách dùng: npm run test:sample -- /duong-dan/file.xlsx [ten-don-vi] [ten-ky]");
globalThis.XLSX = XLSX;
const template = JSON.parse(fs.readFileSync("submission_frontend/config/templates/BCTCMR-TYT-2026.json", "utf8"));
const organizationName = process.argv[3] || "Trạm Y tế xã An Trường";
const periodName = process.argv[4] || "Tháng 5 năm 2026";
const workbook = await readExcelFile(new File([fs.readFileSync(filePath)], filePath));
const context = { organization: { name: organizationName }, period: { name: periodName } };
const errors = validateWorkbook(workbook, template, context); const rows = normalizeWorkbook(workbook, template, context);
console.log(JSON.stringify({ filePath, organizationName, periodName, errorCount: errors.length, normalizedRows: rows.length, errors }, null, 2));
if (errors.length) process.exitCode = 1;
