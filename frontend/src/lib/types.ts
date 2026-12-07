export type Role = "admin" | "cdc" | "tram";
export interface Unit { id: number; code: string; name: string; level: "CDC" | "TRAM"; parent_id: number | null; address: string | null; active: boolean }
export interface User { id: number; username: string; full_name: string; role: Role; unit_id: number | null; active: boolean; unit?: Unit | null }
export type DataType = "int" | "number" | "text" | "formula";
export type Aggregate = "sum" | "avg" | "max" | "min" | "none";
export interface Field { id?: number; code: string; label: string; group: string | null; unit_label: string | null; data_type: DataType; aggregate: Aggregate; required: boolean; formula: string | null; order?: number }
export type Frequency = "month" | "quarter" | "year";
export interface Template { id: number; code: string; name: string; description: string | null; frequency: Frequency; source_filename: string | null; active: boolean; created_at: string; fields: Field[] }
export interface TemplatePreview { code: string; name: string; description: string | null; frequency: Frequency; source_filename: string | null; fields: Field[]; warnings: string[] }
export type ReportStatus = "draft" | "submitted" | "approved" | "returned";
export interface Report { id: number; template_id: number; unit_id: number; period: string; status: ReportStatus; values: Record<string, any>; note: string | null; review_note: string | null; submitted_at: string | null; reviewed_at: string | null; updated_at: string; unit: Unit }
export interface AggUnit { unit: { id: number; code: string; name: string }; report_id: number | null; status: ReportStatus | "missing"; included: boolean; submitted_at: string | null; values: Record<string, any> }
export interface Aggregate_ { template_id: number; period: string; period_label: string; include: string; totals: Record<string, any>; units: AggUnit[]; counts: Record<string, number>; total_units: number; included_units: number; completion: number }
export type RecStatus = "khop" | "lech" | "khong_tim_thay" | "khong_co_du_lieu";
export interface RecItem { code: string; label: string; group: string | null; unit_label: string | null; expected: number | null; found: number | null; diff: number | null; status: RecStatus; pdf_label: string | null; pdf_raw: string | null; page: number | null; confidence: number | null }
export interface Reconciliation { id: number; template_id: number; period: string; unit_id: number | null; filename: string; summary: { khop: number; lech: number; khong_tim_thay: number; khong_co_du_lieu: number; total: number; match_rate: number; rows_extracted: number }; results: RecItem[]; created_at: string; unit: Unit | null }
