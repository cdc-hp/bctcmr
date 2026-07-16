# 12. Cấu trúc thư mục dự án

```
BCTCMR-CDCHP/
├── docs/                            # tài liệu thiết kế (đọc trước khi đọc code)
│   ├── 01-architecture.md
│   ├── 02-flows.md
│   ├── 03-data-model-main.md
│   ├── 04-data-model-relay.md
│   ├── 05-api-contract.md
│   ├── 06-dedup-idempotency.md
│   ├── 07-receipt-code.md
│   ├── 08-versioning.md
│   ├── 09-security-public-upload.md
│   ├── 10-test-plan.md
│   ├── 11-mvp-plan.md
│   └── 12-project-structure.md
│
├── main_server/                     # FastAPI + PostgreSQL — máy chủ chính
│   ├── app/
│   │   ├── main.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   └── security.py
│   │   ├── db/
│   │   │   ├── base.py
│   │   │   └── session.py
│   │   ├── models/
│   │   ├── schemas/
│   │   ├── api/v1/
│   │   │   ├── health.py
│   │   │   ├── submission.py
│   │   │   ├── auth.py
│   │   │   ├── admin_submissions.py
│   │   │   ├── admin_catalog.py
│   │   │   ├── admin_progress.py
│   │   │   └── internal_relay.py
│   │   ├── services/
│   │   │   ├── file_validation.py
│   │   │   ├── receipt_code.py
│   │   │   ├── security_stubs.py
│   │   │   ├── submission_service.py
│   │   │   ├── relay_client.py
│   │   │   └── relay_sync.py
│   │   ├── templates/               # Jinja2 admin UI
│   │   └── static/admin/            # css/js admin
│   ├── alembic/
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── relay_double/app.py      # test double API GAS — chỉ dùng cho pytest
│   │   ├── test_submission_direct.py
│   │   ├── test_public_security.py
│   │   ├── test_idempotency_versioning.py
│   │   ├── test_relay_sync.py
│   │   └── test_admin_auth_and_listing.py
│   ├── requirements.txt
│   ├── alembic.ini
│   └── Dockerfile
│
├── submission_frontend/             # trang nộp công khai (host tĩnh bất kỳ)
│   ├── index.html
│   ├── app.js
│   ├── styles.css
│   └── README.md
│
├── backup_server_gas/               # máy chủ phụ — Google Apps Script
│   ├── Code.gs
│   ├── Router.gs
│   ├── Storage.gs
│   ├── Config.gs
│   ├── appsscript.json
│   └── README.md
│
├── docker-compose.yml                # postgres + main_server
└── README.md                         # tổng quan, cách chạy toàn bộ hệ thống
```
