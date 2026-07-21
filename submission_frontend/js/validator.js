import { getCell, getRangeCells, listWorkbookCells } from "./excel-reader.js";
import { expandRange, numberToColumn, parseLocation } from "./cell-utils.js";
import { canonicalOrganizationName, isBlank, normalizeNumber } from "./normalizer.js";

const EXCEL_ERRORS = ["#REF!", "#N/A", "#VALUE!", "#DIV/0!", "#NAME?", "#NUM!", "#NULL!"];

function error(type, location, cell, rule, guidance, currentValue = cell?.display ?? cell?.raw ?? "") {
  const parsed = location || { sheet: cell?.sheet || "", cell: cell?.address || "" };
  const rowMatch = /([0-9]+)$/.exec(parsed.cell || "");
  const columnMatch = /^([A-Z]+)/.exec(parsed.cell || "");
  return {
    type,
    sheet: parsed.sheet || "",
    cell: parsed.cell || "",
    row: rowMatch ? Number(rowMatch[1]) : null,
    column: columnMatch ? columnMatch[1] : null,
    currentValue: currentValue == null ? "" : String(currentValue),
    rule,
    guidance,
  };
}

function valueAt(workbook, spec, defaultSheet = "") {
  const location = parseLocation(spec, defaultSheet);
  return { location, cell: getCell(workbook, location.sheet, location.cell) };
}

function comparable(value) { return String(value ?? "").trim().toLocaleLowerCase("vi"); }

function expectedFromSelection(selection, matchBy) {
  if (!selection) return "";
  return selection[matchBy || "code"] ?? selection.id ?? selection.organizationId ?? selection.reportingPeriodId ?? "";
}

function validateIdentityCell(errors, workbook, spec, selection, type, label) {
  if (!spec) return;
  const { location, cell } = valueAt(workbook, spec);
  const expected = spec.expected ?? expectedFromSelection(selection, spec.matchBy);
  if (comparable(cell.raw) !== comparable(expected)) {
    errors.push(error(type, location, cell, `${label} trong file phải trùng lựa chọn trên màn hình (${expected}).`, `Sửa ${location.sheet}!${location.cell} thành “${expected}” hoặc chọn lại ${label.toLowerCase()}.`));
  }
}

function validateOrganizationMatchers(errors, workbook, matchers, organization) {
  if (!matchers?.length || !organization) return;
  const expected = canonicalOrganizationName(organization.name || organization.code);
  const matched = matchers.some((matcher) => getRangeCells(workbook, matcher.sheet, matcher.range).some((cell) => {
    const candidate = canonicalOrganizationName(cell.raw);
    return candidate && (candidate.includes(expected) || expected.includes(candidate));
  }));
  if (!matched) errors.push(error("WRONG_ORGANIZATION", { sheet: matchers[0].sheet, cell: matchers[0].range }, null, `Không tìm thấy dòng của đơn vị “${organization.name}” trong các bảng dành cho TYT xã/phường.`, "Kiểm tra lại đơn vị đã chọn hoặc sử dụng đúng file có số liệu của trạm.", "Không tìm thấy"));
}

function validateCellRules(errors, workbook, rules, kind) {
  (rules || []).forEach((spec) => {
    const { location, cell } = valueAt(workbook, spec, spec.sheet);
    const value = cell.raw;
    if (kind === "required" && isBlank(value)) errors.push(error("REQUIRED_CELL", location, cell, spec.rule || "Ô bắt buộc không được để trống.", spec.guidance || "Nhập đầy đủ giá trị vào ô này."));
    if (kind === "number" && !isBlank(value) && normalizeNumber(value) === null) errors.push(error("INVALID_NUMBER", location, cell, "Giá trị phải là số.", "Nhập số hợp lệ; không kèm chữ hoặc ký hiệu không cần thiết."));
    if (kind === "nonNegative" && !isBlank(value) && normalizeNumber(value) !== null && normalizeNumber(value) < 0) errors.push(error("NEGATIVE_VALUE", location, cell, "Chỉ tiêu không chấp nhận số âm.", "Nhập 0 hoặc số lớn hơn 0."));
    if (kind === "integer" && !isBlank(value) && normalizeNumber(value) !== null && !Number.isInteger(normalizeNumber(value))) errors.push(error("INVALID_INTEGER", location, cell, "Giá trị phải là số nguyên.", "Loại bỏ phần thập phân hoặc kiểm tra lại số liệu."));
  });
}

function sumSource(workbook, source, defaultSheet) {
  const text = typeof source === "string" ? source : `${source.sheet || defaultSheet}!${source.range || source.cell}`;
  const bang = text.lastIndexOf("!");
  const sheet = bang >= 0 ? text.slice(0, bang).replace(/^'|'$/g, "") : defaultSheet;
  const address = bang >= 0 ? text.slice(bang + 1) : text;
  const cells = address.includes(":") ? getRangeCells(workbook, sheet, address) : [getCell(workbook, sheet, address)];
  return cells.reduce((total, cell) => total + (normalizeNumber(cell.raw) ?? 0), 0);
}

function operandValue(workbook, operand, defaultSheet) {
  if (typeof operand === "number") return operand;
  if (operand?.type === "constant") return Number(operand.value);
  const spec = typeof operand === "string" ? operand : { sheet: operand.sheet || defaultSheet, cell: operand.cell };
  const { cell } = valueAt(workbook, spec, defaultSheet);
  return normalizeNumber(cell.raw);
}

function compare(left, operator, right, tolerance = 0) {
  if (left === null || right === null) return false;
  if (operator === "=") return Math.abs(left - right) <= tolerance;
  if (operator === "!=") return Math.abs(left - right) > tolerance;
  if (operator === "<=") return left <= right + tolerance;
  if (operator === ">=") return left + tolerance >= right;
  if (operator === "<") return left < right;
  if (operator === ">") return left > right;
  return false;
}

function validateFormulaChecks(errors, workbook, checks) {
  (checks || []).forEach((check) => {
    if (check.operation === "SUM_COLUMNS") {
      const targets = getRangeCells(workbook, check.sheet, check.targetRange);
      const targetRange = expandRange(check.targetRange);
      const sourceRange = expandRange(check.sourceRange);
      targets.forEach((targetCell, index) => {
        if (check.skipBlankTarget && isBlank(targetCell.raw)) return;
        const sourceColumn = sourceRange.start.column + index;
        let calculated = 0;
        for (let row = sourceRange.start.row; row <= sourceRange.end.row; row += 1) {
          const columnLetters = numberToColumn(sourceColumn);
          calculated += normalizeNumber(getCell(workbook, check.sheet, `${columnLetters}${row}`).raw) ?? 0;
        }
        const actual = normalizeNumber(targetCell.raw);
        if (actual === null || Math.abs(actual - calculated) > Number(check.tolerance || 0)) {
          errors.push(error("TOTAL_MISMATCH", { sheet: check.sheet, cell: targetCell.address }, targetCell, check.rule || `Tổng cột phải bằng ${calculated}.`, check.guidance || "Kiểm tra lại các dòng chi tiết trong cùng cột.", `${targetCell.display || targetCell.raw} (tính lại: ${calculated})`));
        }
      });
      return;
    }
    const target = valueAt(workbook, { sheet: check.sheet, cell: check.target });
    const actual = normalizeNumber(target.cell.raw);
    const calculated = (check.sources || []).reduce((sum, source) => sum + sumSource(workbook, source, check.sheet), 0);
    if (actual === null || Math.abs(actual - calculated) > Number(check.tolerance || 0)) {
      errors.push(error("TOTAL_MISMATCH", target.location, target.cell, check.rule || `Tổng phải bằng ${calculated}.`, check.guidance || "Kiểm tra lại các dòng chi tiết và công thức tổng.", `${target.cell.display || target.cell.raw} (tính lại: ${calculated})`));
    }
  });
}

function validateNumericRanges(errors, workbook, ranges) {
  (ranges || []).forEach((rule) => {
    getRangeCells(workbook, rule.sheet, rule.range).forEach((cell) => {
      if (isBlank(cell.raw)) return;
      const number = normalizeNumber(cell.raw);
      if (number === null) errors.push(error("INVALID_NUMBER", { sheet: rule.sheet, cell: cell.address }, cell, "Giá trị trong vùng này phải là số.", "Xóa chữ hoặc ký hiệu, chỉ nhập số hợp lệ."));
      else if (rule.integer && !Number.isInteger(number)) errors.push(error("INVALID_INTEGER", { sheet: rule.sheet, cell: cell.address }, cell, "Giá trị trong vùng này phải là số nguyên.", "Loại bỏ phần thập phân."));
      else if (rule.nonNegative && number < 0) errors.push(error("NEGATIVE_VALUE", { sheet: rule.sheet, cell: cell.address }, cell, "Giá trị trong vùng này không được âm.", "Nhập 0 hoặc số lớn hơn 0."));
    });
  });
}

function validateRowRelations(errors, workbook, checks) {
  (checks || []).forEach((check) => {
    for (let row = Number(check.startRow); row <= Number(check.endRow); row += 1) {
      const targetCell = getCell(workbook, check.sheet, `${check.targetColumn}${row}`);
      if (check.skipBlankTarget && isBlank(targetCell.raw)) continue;
      const target = normalizeNumber(targetCell.raw);
      const expected = (check.addColumns || []).reduce((sum, column) => sum + (normalizeNumber(getCell(workbook, check.sheet, `${column}${row}`).raw) ?? 0), 0)
        - (check.subtractColumns || []).reduce((sum, column) => sum + (normalizeNumber(getCell(workbook, check.sheet, `${column}${row}`).raw) ?? 0), 0);
      if (target === null || Math.abs(target - expected) > Number(check.tolerance || 0)) errors.push(error("ROW_RELATION_MISMATCH", { sheet: check.sheet, cell: targetCell.address }, targetCell, check.rule || `Giá trị phải bằng ${expected}.`, check.guidance || "Kiểm tra lại số đầu kỳ, nhập, xuất/sử dụng và số hiện còn.", `${targetCell.display || targetCell.raw} (tính lại: ${expected})`));
    }
  });
}

function validateRelations(errors, workbook, checks) {
  (checks || []).forEach((check) => {
    const left = operandValue(workbook, check.left, check.sheet);
    const right = operandValue(workbook, check.right, check.sheet);
    if (!compare(left, check.operator, right, Number(check.tolerance || 0))) {
      const location = parseLocation(check.location || check.left, check.sheet);
      const cell = getCell(workbook, location.sheet, location.cell);
      errors.push(error("RELATION_VIOLATION", location, cell, check.rule || `Quan hệ ${check.operator} không được thỏa mãn.`, check.guidance || "Kiểm tra lại các chỉ tiêu có liên quan.", `${left} ${check.operator} ${right}`));
    }
  });
}

function validateRanges(errors, workbook, ranges) {
  (ranges || []).forEach((rule) => {
    if (!workbook.sheets[rule.sheet]) return;
    const range = expandRange(rule.range);
    const usedRef = workbook.sheets[rule.sheet].ref;
    if (usedRef) {
      const used = expandRange(usedRef);
      if (used.end.row < range.end.row || used.end.column < range.end.column) errors.push(error("INCOMPLETE_DATA_RANGE", { sheet: rule.sheet, cell: rule.range }, null, `Sheet phải có tối thiểu vùng ${rule.range}.`, "Dùng đúng file mẫu, không xóa dòng hoặc cột của biểu mẫu.", usedRef));
    }
    if (rule.expectedRows != null && range.rowCount !== Number(rule.expectedRows)) errors.push(error("INVALID_ROW_COUNT", { sheet: rule.sheet, cell: rule.range }, null, `Vùng dữ liệu phải có ${rule.expectedRows} dòng.`, "Sử dụng đúng phiên bản biểu mẫu, không tự thêm hoặc xóa dòng.", range.rowCount));
    if (rule.expectedColumns != null && range.columnCount !== Number(rule.expectedColumns)) errors.push(error("INVALID_COLUMN_COUNT", { sheet: rule.sheet, cell: rule.range }, null, `Vùng dữ liệu phải có ${rule.expectedColumns} cột.`, "Sử dụng đúng phiên bản biểu mẫu, không tự thêm hoặc xóa cột.", range.columnCount));
  });
}

export function validateWorkbook(workbook, template, context = {}) {
  const errors = [];
  (template.requiredSheets || []).forEach((sheetName) => {
    if (!workbook.sheetNames.includes(sheetName)) errors.push(error("MISSING_SHEET", { sheet: sheetName, cell: "" }, null, `Workbook phải có sheet “${sheetName}”.`, "Tải lại đúng file mẫu và không đổi tên hoặc xóa sheet.", "Không có"));
  });
  if (template.versionCell) validateIdentityCell(errors, workbook, { ...template.versionCell, expected: template.version }, null, "WRONG_TEMPLATE_VERSION", "Phiên bản biểu mẫu");
  validateIdentityCell(errors, workbook, template.organizationCell, context.organization, "WRONG_ORGANIZATION", "Đơn vị");
  validateOrganizationMatchers(errors, workbook, template.organizationMatchers, context.organization);
  validateIdentityCell(errors, workbook, template.reportingPeriodCell, context.period, "WRONG_REPORTING_PERIOD", "Kỳ báo cáo");
  validateCellRules(errors, workbook, template.requiredCells, "required");
  validateCellRules(errors, workbook, template.numericCells, "number");
  validateCellRules(errors, workbook, template.nonNegativeCells, "nonNegative");
  validateCellRules(errors, workbook, template.integerCells, "integer");
  validateNumericRanges(errors, workbook, template.numericRanges);
  (template.allowedValues || []).forEach((spec) => {
    const { location, cell } = valueAt(workbook, spec, spec.sheet);
    if (!isBlank(cell.raw) && !(spec.values || []).some((value) => comparable(value) === comparable(cell.raw))) errors.push(error("VALUE_NOT_ALLOWED", location, cell, `Giá trị chỉ được thuộc danh sách: ${(spec.values || []).join(", ")}.`, spec.guidance || "Chọn hoặc nhập một giá trị hợp lệ."));
  });
  listWorkbookCells(workbook).forEach((cell) => {
    const text = `${cell.raw ?? ""} ${cell.display || ""}`.toUpperCase();
    const excelError = cell.type === "e" || EXCEL_ERRORS.find((item) => text.includes(item));
    if (excelError) errors.push(error("EXCEL_FORMULA_ERROR", { sheet: cell.sheet, cell: cell.address }, cell, "Không được có lỗi công thức Excel.", "Mở file bằng Excel, sửa công thức hoặc ô nguồn gây lỗi."));
  });
  validateRanges(errors, workbook, template.dataRanges);
  validateFormulaChecks(errors, workbook, template.formulaChecks);
  validateRowRelations(errors, workbook, template.rowRelationChecks);
  validateRelations(errors, workbook, template.relationChecks);
  return errors;
}

export { EXCEL_ERRORS };
