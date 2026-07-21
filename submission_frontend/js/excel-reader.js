import { expandRange } from "./cell-utils.js";

function requireSheetJs() {
  const library = globalThis.XLSX;
  if (!library) throw new Error("Không tải được thư viện SheetJS. Hãy tải lại trang và thử lại.");
  return library;
}

function normalizeCell(sheetName, address, rawCell) {
  if (!rawCell) return { sheet: sheetName, address, raw: undefined, display: "", formula: "", type: "z", exists: false };
  return {
    sheet: sheetName,
    address,
    raw: rawCell.v,
    display: rawCell.w == null ? (rawCell.v == null ? "" : String(rawCell.v)) : String(rawCell.w),
    formula: rawCell.f || "",
    type: rawCell.t || typeof rawCell.v,
    numberFormat: rawCell.z || "",
    exists: true,
  };
}

export async function readExcelFile(file) {
  const XLSX = requireSheetJs();
  const bytes = await file.arrayBuffer();
  const source = XLSX.read(bytes, {
    type: "array",
    cellDates: true,
    cellFormula: true,
    cellNF: true,
    cellText: true,
    dense: false,
  });
  const workbook = { sheetNames: [], sheets: {}, source };
  source.SheetNames.forEach((sourceSheetName) => {
    const sheetName = String(sourceSheetName).trim();
    if (workbook.sheets[sheetName]) throw new Error(`Tên sheet bị trùng sau khi loại bỏ khoảng trắng: ${sheetName}`);
    workbook.sheetNames.push(sheetName);
    const rawSheet = source.Sheets[sourceSheetName];
    const cells = {};
    Object.keys(rawSheet).filter((key) => !key.startsWith("!")).forEach((address) => {
      cells[address.toUpperCase()] = normalizeCell(sheetName, address.toUpperCase(), rawSheet[address]);
    });
    workbook.sheets[sheetName] = { name: sheetName, ref: rawSheet["!ref"] || "", cells };
  });
  return workbook;
}

export function getCell(workbook, sheetName, address) {
  const sheet = workbook?.sheets?.[sheetName];
  return sheet?.cells?.[String(address).toUpperCase()] || normalizeCell(sheetName, String(address).toUpperCase(), null);
}

export function getRangeCells(workbook, sheetName, rangeAddress) {
  return expandRange(rangeAddress).addresses.map((address) => getCell(workbook, sheetName, address));
}

export function listWorkbookCells(workbook) {
  return Object.values(workbook?.sheets || {}).flatMap((sheet) => Object.values(sheet.cells || {}));
}
