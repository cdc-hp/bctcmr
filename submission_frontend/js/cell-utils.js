export function columnToNumber(column) {
  return String(column).toUpperCase().split("").reduce((total, char) => total * 26 + char.charCodeAt(0) - 64, 0);
}

export function numberToColumn(number) {
  let result = "";
  let value = Number(number);
  while (value > 0) {
    value -= 1;
    result = String.fromCharCode(65 + (value % 26)) + result;
    value = Math.floor(value / 26);
  }
  return result;
}

export function parseAddress(address) {
  const match = /^([A-Z]+)([1-9][0-9]*)$/i.exec(String(address || "").trim());
  if (!match) throw new Error(`Địa chỉ ô không hợp lệ: ${address}`);
  return { column: columnToNumber(match[1]), row: Number(match[2]), address: match[1].toUpperCase() + match[2] };
}

export function parseLocation(spec, defaultSheet = "") {
  if (typeof spec === "object" && spec) {
    return { sheet: spec.sheet || defaultSheet, cell: String(spec.cell || spec.address || "").toUpperCase() };
  }
  const text = String(spec || "");
  const bang = text.lastIndexOf("!");
  return bang >= 0
    ? { sheet: text.slice(0, bang).replace(/^'|'$/g, ""), cell: text.slice(bang + 1).toUpperCase() }
    : { sheet: defaultSheet, cell: text.toUpperCase() };
}

export function expandRange(rangeAddress) {
  const parts = String(rangeAddress).toUpperCase().split(":");
  const start = parseAddress(parts[0]);
  const end = parseAddress(parts[1] || parts[0]);
  const addresses = [];
  for (let row = start.row; row <= end.row; row += 1) {
    for (let column = start.column; column <= end.column; column += 1) addresses.push(`${numberToColumn(column)}${row}`);
  }
  return { addresses, start, end, rowCount: end.row - start.row + 1, columnCount: end.column - start.column + 1 };
}

export function locationLabel(location) {
  return `${location.sheet || "(không rõ sheet)"}!${location.cell || "?"}`;
}
