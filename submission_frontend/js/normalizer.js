import { getCell, getRangeCells } from "./excel-reader.js";
import { expandRange, numberToColumn } from "./cell-utils.js";

export function isBlank(value) { return value === undefined || value === null || (typeof value === "string" && value.trim() === ""); }

export function normalizeNumber(value) {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value !== "string") return null;
  let text = value.trim().replace(/\s|\u00a0/g, "");
  if (!text) return null;
  const comma = text.lastIndexOf(",");
  const dot = text.lastIndexOf(".");
  if (comma >= 0 && dot >= 0) {
    const decimal = comma > dot ? "," : ".";
    const thousands = decimal === "," ? /\./g : /,/g;
    text = text.replace(thousands, "").replace(decimal, ".");
  } else if (comma >= 0) {
    const pieces = text.split(",");
    text = pieces.length === 2 && pieces[1].length !== 3 ? `${pieces[0]}.${pieces[1]}` : pieces.join("");
  } else if (dot >= 0) {
    const pieces = text.split(".");
    if (pieces.length > 2 || (pieces.length === 2 && pieces[1].length === 3)) text = pieces.join("");
  }
  const number = Number(text);
  return Number.isFinite(number) ? number : null;
}

export function normalizeDate(value) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString().slice(0, 10);
  if (typeof value === "number" && value > 0) {
    const date = new Date(Date.UTC(1899, 11, 30) + Math.round(value * 86400000));
    return date.toISOString().slice(0, 10);
  }
  const match = /^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})$/.exec(String(value || "").trim());
  if (match) return `${match[3]}-${match[2].padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return String(value || "").trim();
}

export function normalizeScalar(value, type = "auto") {
  if (isBlank(value)) return null;
  if (type === "number" || type === "integer") return normalizeNumber(value);
  if (type === "date") return normalizeDate(value);
  if (typeof value === "string") return value.trim();
  return value;
}

export function canonicalOrganizationName(value) {
  return String(value || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/đ/g, "d").replace(/trung tam y te/g, "ttyt").replace(/tram y te/g, "tyt")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

function rowMatchesOrganization(row, mapping, context) {
  if (!mapping.filterByOrganization) return true;
  const selected = canonicalOrganizationName(context?.organization?.name || context?.organization?.code);
  if (!selected) return false;
  return (mapping.organizationColumns || mapping.rowCodeColumns || [0]).some((index) => {
    const candidate = canonicalOrganizationName(row[index]?.raw);
    return candidate && (candidate.includes(selected) || selected.includes(candidate));
  });
}

function rowsFromRange(workbook, mapping) {
  const range = expandRange(mapping.range);
  const cells = getRangeCells(workbook, mapping.sheet, mapping.range);
  const matrix = [];
  for (let row = 0; row < range.rowCount; row += 1) matrix.push(cells.slice(row * range.columnCount, (row + 1) * range.columnCount));
  const headerRows = Number(mapping.headerRows || 0);
  const noteRows = Number(mapping.noteRows || 0);
  const dataRows = matrix.slice(headerRows, noteRows ? -noteRows : undefined);
  return dataRows.flatMap((row, index) => {
    const rawCode = row[mapping.columns.indicatorCode]?.raw;
    const rawValue = row[mapping.columns.value]?.raw;
    if (isBlank(rawCode) && isBlank(rawValue)) return [];
    return [{
      indicatorCode: String(rawCode || "").trim(),
      rowCode: mapping.columns.rowCode == null ? String(index + 1) : String(row[mapping.columns.rowCode]?.raw || "").trim(),
      columnCode: mapping.columns.columnCode == null ? "" : String(row[mapping.columns.columnCode]?.raw || "").trim(),
      value: normalizeScalar(rawValue, mapping.valueType || "number"),
    }];
  });
}

function rowsFromMatrix(workbook, mapping, context) {
  const range = expandRange(mapping.range);
  const cells = getRangeCells(workbook, mapping.sheet, mapping.range);
  const matrix = [];
  for (let row = 0; row < range.rowCount; row += 1) matrix.push(cells.slice(row * range.columnCount, (row + 1) * range.columnCount));
  const headerRows = Number(mapping.headerRows || 0);
  const noteRows = Number(mapping.noteRows || 0);
  return matrix.slice(headerRows, noteRows ? -noteRows : undefined).flatMap((row, rowIndex) => {
    if (!rowMatchesOrganization(row, mapping, context)) return [];
    const rowCode = (mapping.rowCodeColumns || [0]).map((index) => row[index]?.raw).find((value) => !isBlank(value));
    if (isBlank(rowCode)) return [];
    const start = Number(mapping.valueColumnStart ?? 1);
    const end = Number(mapping.valueColumnEnd ?? (range.columnCount - 1));
    const result = [];
    for (let columnIndex = start; columnIndex <= end; columnIndex += 1) {
      const raw = row[columnIndex]?.raw;
      if (isBlank(raw)) continue;
      const actualColumn = numberToColumn(range.start.column + columnIndex);
      result.push({
        indicatorCode: mapping.indicatorCode,
        rowCode: String(rowCode).trim(),
        columnCode: mapping.columnCodes?.[actualColumn] || actualColumn,
        value: normalizeScalar(raw, mapping.valueTypes?.[actualColumn] || mapping.valueType || "auto"),
        sourceRow: range.start.row + headerRows + rowIndex,
      });
    }
    return result;
  });
}

export function normalizeWorkbook(workbook, template, context = {}) {
  const rows = [];
  (template.outputMapping || []).forEach((mapping) => {
    if (mapping.type === "range") rows.push(...rowsFromRange(workbook, mapping));
    if (mapping.type === "matrix") rows.push(...rowsFromMatrix(workbook, mapping, context));
    if (mapping.type === "cell") {
      const cell = getCell(workbook, mapping.sheet, mapping.cell);
      rows.push({ indicatorCode: mapping.indicatorCode, rowCode: mapping.rowCode || "", columnCode: mapping.columnCode || "", value: normalizeScalar(cell.raw, mapping.valueType) });
    }
  });
  return rows.filter((row) => row.indicatorCode && row.value !== null);
}

export function csvSafe(value) {
  const text = String(value ?? "");
  return /^[=+\-@]/.test(text) ? `'${text}` : text;
}

export function rangeCellAddress(rangeAddress, rowOffset, columnOffset) {
  const range = expandRange(rangeAddress);
  return `${numberToColumn(range.start.column + columnOffset)}${range.start.row + rowOffset}`;
}
