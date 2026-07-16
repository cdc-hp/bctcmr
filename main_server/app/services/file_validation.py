"""Kiểm tra và lưu file Excel tải lên — mục 5 và 9 của đề bài.

Không tin đuôi file hay Content-Type do client gửi: kiểm tra magic bytes (ZIP
signature, vì .xlsx/.xlsm bản chất là file ZIP) và mở thử bằng openpyxl.
"""

from __future__ import annotations

import hashlib
import re
import unicodedata
import uuid
from dataclasses import dataclass
from datetime import date
from pathlib import Path

import openpyxl
from fastapi import UploadFile

ZIP_MAGIC_BYTES = b"PK\x03\x04"
CHUNK_SIZE = 1024 * 1024


class FileValidationError(Exception):
    """Lỗi kiểm tra file — message an toàn để hiển thị trực tiếp cho người nộp."""


@dataclass
class ValidatedFile:
    original_filename: str
    stored_filename: str
    storage_path: str  # đường dẫn tương đối, dùng để lưu DB
    absolute_path: Path
    file_size: int
    checksum_sha256: str
    mime_type: str


def sanitize_display_filename(filename: str) -> str:
    name = unicodedata.normalize("NFKC", filename or "upload.xlsx")
    name = Path(name).name  # bỏ mọi phần thư mục client có thể gửi kèm
    name = re.sub(r"[^\w.\-\sÀ-ỹ]", "_", name, flags=re.UNICODE)
    return name[:255] or "upload.xlsx"


def validate_extension(filename: str, allowed_extensions: tuple[str, ...]) -> str:
    ext = Path(filename or "").suffix.lower()
    if ext not in allowed_extensions:
        raise FileValidationError(
            f"Chỉ chấp nhận file có đuôi {', '.join(allowed_extensions)}"
        )
    return ext


def save_and_validate_upload(
    upload: UploadFile,
    *,
    max_file_size_bytes: int,
    allowed_extensions: tuple[str, ...],
    required_sheet_names: list[str],
    storage_root: Path,
) -> ValidatedFile:
    ext = validate_extension(upload.filename or "", allowed_extensions)

    today = date.today()
    relative_dir = Path(f"{today.year:04d}") / f"{today.month:02d}"
    absolute_dir = storage_root / relative_dir
    absolute_dir.mkdir(parents=True, exist_ok=True)

    stored_filename = f"{uuid.uuid4().hex}{ext}"
    absolute_path = absolute_dir / stored_filename

    sha256 = hashlib.sha256()
    total_size = 0
    first_chunk = True
    try:
        with absolute_path.open("wb") as out_file:
            while chunk := upload.file.read(CHUNK_SIZE):
                total_size += len(chunk)
                if total_size > max_file_size_bytes:
                    raise FileValidationError(
                        f"File vượt quá dung lượng cho phép ({max_file_size_bytes // (1024 * 1024)}MB)"
                    )
                if first_chunk:
                    if not chunk.startswith(ZIP_MAGIC_BYTES):
                        raise FileValidationError(
                            "File không đúng định dạng Excel (.xlsx/.xlsm) hợp lệ"
                        )
                    first_chunk = False
                sha256.update(chunk)
                out_file.write(chunk)

        if total_size == 0:
            raise FileValidationError("File rỗng, vui lòng chọn lại file")

        _validate_workbook_openable(absolute_path, required_sheet_names)
    except FileValidationError:
        absolute_path.unlink(missing_ok=True)
        raise
    except Exception as exc:  # noqa: BLE001 - biến mọi lỗi đọc file thành lỗi validate rõ ràng
        absolute_path.unlink(missing_ok=True)
        raise FileValidationError("File bị hỏng hoặc không mở được") from exc

    return ValidatedFile(
        original_filename=sanitize_display_filename(upload.filename or "upload.xlsx"),
        stored_filename=stored_filename,
        storage_path=str(relative_dir / stored_filename),
        absolute_path=absolute_path,
        file_size=total_size,
        checksum_sha256=sha256.hexdigest(),
        mime_type=(
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        ),
    )


def _validate_workbook_openable(path: Path, required_sheet_names: list[str]) -> None:
    workbook = openpyxl.load_workbook(path, read_only=True, data_only=True)
    try:
        if required_sheet_names:
            missing = set(required_sheet_names) - set(workbook.sheetnames)
            if missing:
                raise FileValidationError(
                    f"File thiếu sheet bắt buộc: {', '.join(sorted(missing))}"
                )
    finally:
        workbook.close()


def compute_checksum_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()
