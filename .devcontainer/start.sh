#!/usr/bin/env bash
# Chạy app trong Codespaces. Có RELAY_URL/RELAY_TOKEN thì dữ liệu lưu trên Google Drive,
# không có thì chỉ lưu tạm trong Codespace (mất khi xoá Codespace).
cd "$(dirname "$0")/../backend"
[ -d ../frontend/dist ] || (cd ../frontend && npm ci && npm run build)
exec python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
