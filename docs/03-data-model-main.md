# 3. Mô hình dữ liệu PostgreSQL (máy chủ chính)

> Ghi chú phạm vi MVP: đề bài mục 19 liệt kê `users/roles/permissions` như 3 bảng RBAC đầy đủ.
> MVP này **rút gọn** thành `users.role` (enum) để đủ dùng cho "đăng nhập quản trị + phân biệt vai trò xem/duyệt/quản trị" (mục 21 #14). Nếu sau này cần phân quyền chi tiết theo từng hành động, tách `role` thành `roles`+`permissions`+`user_roles` mà không đổi API bên ngoài.

## 3.1. Danh mục

### `organizations`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| code | varchar unique | mã đơn vị, hiển thị cho người nộp chọn |
| name | varchar | |
| is_active | bool | |
| created_at | timestamptz | |

### `report_templates`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| code | varchar unique | mã biểu mẫu |
| name | varchar | |
| is_active | bool | |
| created_at | timestamptz | |

### `report_template_versions`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| template_id | fk → report_templates | |
| version_no | int | tăng dần trong 1 template |
| sample_file_path | varchar nullable | file mẫu để tải về |
| effective_from | date | |
| effective_to | date nullable | |
| required_sheet_names | jsonb (list[str]) | tên sheet bắt buộc, dùng để validate |
| max_file_size_bytes | bigint | |
| filename_pattern | varchar nullable | regex gợi ý đặt tên (không bắt buộc) |
| is_active | bool | |
| created_at | timestamptz | |

Ràng buộc: **không sửa/xoá** một version đã có `submission_versions` tham chiếu — chỉ được tạo version mới và set `is_active=false` cho version cũ.

### `reporting_periods`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| code | varchar unique | vd `2026-Q1`, `2026-01` |
| name | varchar | tên hiển thị |
| period_type | enum(MONTH,QUARTER,YEAR) | |
| year | int | |
| start_date / end_date | date | |
| is_active | bool | |

## 3.2. Người dùng quản trị

### `users`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| username | varchar unique | |
| email | varchar nullable | |
| password_hash | varchar | bcrypt |
| full_name | varchar | |
| role | enum(SYSTEM_ADMIN, REPORT_MANAGER, VIEWER) | |
| is_active | bool | |
| created_at | timestamptz | |

## 3.3. Báo cáo

### `submissions` (nhóm nộp theo business_key, đại diện "phiên bản đang hiệu lực")
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | = `submission_id` nhắc tới trong đề bài |
| organization_id | fk | |
| template_id | fk | |
| reporting_period_id | fk | |
| business_key | varchar | `{organization_id}:{template_id}:{reporting_period_id}`, unique |
| current_version_no | int | version mới nhất |
| effective_version_no | int nullable | version admin chọn là "có hiệu lực" (mặc định = version mới nhất hợp lệ) |
| business_status | enum(RECEIVED, PENDING_REVIEW, VALID, INVALID, RESUBMISSION_REQUIRED, REPLACED, APPROVED, ARCHIVED) | |
| receipt_code | varchar unique | mã đầu tiên cấp cho nhóm này, **bất biến** |
| source | enum(MAIN_SERVER, BACKUP_SERVER) | nguồn tiếp nhận lần đầu |
| submitter_name / submitter_phone / submitter_email / note | varchar | của lần nộp mới nhất (lịch sử đầy đủ nằm ở `submission_versions`) |
| first_submitted_at / last_submitted_at | timestamptz | |

### `submission_versions` (mỗi lần nộp/nộp lại)
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| submission_id | fk → submissions | |
| version_no | int | 1,2,3... trong phạm vi 1 submission |
| template_version_id | fk → report_template_versions | biểu mẫu dùng lúc nộp |
| idempotency_key | varchar unique | chống trùng request |
| file_checksum | varchar(64) | sha256 hex |
| submitted_at | timestamptz | |
| source | enum(MAIN_SERVER, BACKUP_SERVER) | |
| submitter_name/phone/email/note | varchar | snapshot lúc nộp |
| ip_address | inet nullable | |
| user_agent | varchar nullable | |
| is_effective | bool | đúng 1 dòng `true` trong 1 submission tại 1 thời điểm |

### `submission_files`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| version_id | fk → submission_versions | |
| original_filename | varchar | tên gốc (chỉ để hiển thị, đã làm sạch) |
| stored_filename | varchar | `{uuid}.xlsx`, tên thật trên đĩa |
| storage_path | varchar | đường dẫn tương đối trong kho file |
| file_size | bigint | |
| checksum_sha256 | varchar(64) | |
| mime_type | varchar | |
| created_at | timestamptz | |

### `submission_reviews`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| submission_id | fk | |
| version_id | fk nullable | |
| reviewer_user_id | fk → users | |
| result | enum(VALID, INVALID, RESUBMISSION_REQUIRED, APPROVED) | |
| comment | text nullable | |
| reviewed_at | timestamptz | |

### `submission_status_history`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| submission_id | fk | |
| old_status / new_status | varchar | |
| changed_by | varchar | user id hoặc `SYSTEM`/`RELAY_SYNC` |
| changed_at | timestamptz | |
| reason | varchar nullable | |

## 3.4. Đồng bộ & chống trùng

### `relay_import_batches`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| batch_id | varchar | id lô khoá phía relay |
| started_at / finished_at | timestamptz | |
| status | enum(RUNNING, COMPLETED, FAILED) | |
| imported_count / failed_count | int | |
| error_summary | text nullable | |

### `idempotency_records`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| idempotency_key | varchar unique | |
| submission_id | fk → submissions | |
| version_id | fk → submission_versions | |
| response_snapshot | jsonb | `{receipt_code, submission_id, status}` để trả lại y hệt khi replay |
| created_at | timestamptz | |

### `audit_logs`
| cột | kiểu | ghi chú |
|---|---|---|
| id | uuid pk | |
| actor | varchar | user id / `SYSTEM` / `RELAY_SYNC` |
| action | varchar | vd `submission.create`, `relay.import`, `review.set_status` |
| entity_type / entity_id | varchar | |
| detail | jsonb | |
| created_at | timestamptz | |
| ip_address | inet nullable | |

## 3.5. Sơ đồ quan hệ (rút gọn)

```mermaid
erDiagram
    organizations ||--o{ submissions : ""
    report_templates ||--o{ report_template_versions : ""
    report_templates ||--o{ submissions : ""
    reporting_periods ||--o{ submissions : ""
    submissions ||--o{ submission_versions : ""
    submission_versions ||--|| submission_files : ""
    submission_versions ||--o{ submission_reviews : ""
    submissions ||--o{ submission_status_history : ""
    submission_versions ||--o| idempotency_records : ""
```
