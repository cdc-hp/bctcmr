import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import test from "node:test";

const context = vm.createContext({});
vm.runInContext(fs.readFileSync("gas_backend/Domain.gs", "utf8"), context);
const base = {
  action: "submit-report", idempotencyKey: "12345678-1234-1234-1234-123456789012",
  report: { organizationId: "ORG1", templateId: "TPL1", templateVersion: "1", reportingPeriodId: "P1" },
  fileMetadata: { sha256: "a".repeat(64) }, submitter: { name: "A", phone: "1" }, rows: [{ indicatorCode: "CHI_TIEU", value: 1 }],
};

test("validate request chấp nhận envelope hợp lệ", () => assert.equal(context.domainValidateRequest(base, "submit-report", { maxRows: 10 }).length, 0));
test("validate request chặn action, idempotency và rows sai", () => {
  const invalid = { ...base, action: "x", idempotencyKey: "bad", rows: [] };
  const codes = context.domainValidateRequest(invalid, "submit-report", { maxRows: 10 }).map((item) => item.code);
  assert.ok(codes.includes("INVALID_ACTION")); assert.ok(codes.includes("INVALID_IDEMPOTENCY_KEY")); assert.ok(codes.includes("EMPTY_ROWS"));
});
test("validate request chặn payload quá lớn", () => {
  const oversized = { ...base, extra: "x".repeat(100) };
  assert.ok(context.domainValidateRequest(oversized, "submit-report", { maxRows: 10, maxJsonChars: 50 }).some((item) => item.code === "PAYLOAD_TOO_LARGE"));
});
test("phân loại replay idempotency", () => {
  const item = { IDEMPOTENCY_KEY: base.idempotencyKey, ORGANIZATION_ID: "ORG1", TEMPLATE_ID: "TPL1", REPORTING_PERIOD_ID: "P1", FILE_SHA256: "b".repeat(64), VERSION: 1 };
  assert.equal(context.domainDuplicateDecision([item], base.report, base.idempotencyKey, "a".repeat(64)).kind, "IDEMPOTENT_REPLAY");
});
test("phân loại duplicate SHA và phiên bản mới", () => {
  const item = { IDEMPOTENCY_KEY: "other", ORGANIZATION_ID: "ORG1", TEMPLATE_ID: "TPL1", REPORTING_PERIOD_ID: "P1", FILE_SHA256: "a".repeat(64), VERSION: 2 };
  assert.equal(context.domainDuplicateDecision([item], base.report, "new-key-1234567890", "a".repeat(64)).kind, "DUPLICATE_SHA");
  const decision = context.domainDuplicateDecision([item], base.report, "new-key-1234567890", "b".repeat(64));
  assert.equal(decision.kind, "NEW_VERSION"); assert.equal(decision.nextVersion, 3);
});
