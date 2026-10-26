#!/usr/bin/env python3
"""Generate M0 traceability artifacts from the immutable source artifacts."""
from __future__ import annotations

import hashlib
import json
import re
import sys
from datetime import date
from pathlib import Path
from docx import Document
from openpyxl import load_workbook

ROOT = Path(__file__).resolve().parents[2]
APP = ROOT / "app"
REQ = ROOT / "output/Health-Leaderboard-App-Feature-Requirements.docx"
BOOK = ROOT / "outputs/health-leaderboard-v1/Health-Leaderboard-Scoring-Prototype-v1.xlsx"
ID = re.compile(r"^[A-Z]{2,4}-\d{2}$")

MILESTONES = {
    "PR": "M0-M6", "ACC": "M3", "PRO": "M3/M6", "UI": "M6", "DAT": "M4/M7",
    "SCR": "M2", "MKR": "M2", "SEA": "M5", "LDR": "M5/M6", "ENG": "M6",
    "ADM": "M4/M5/M7", "INT": "M4 or Phase C", "SEC": "M3-M8", "NFR": "M1-M8",
    "SHT": "M0/M2", "OD": "Owner approval",
}

def digest(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()

def requirements() -> list[tuple[str, str, str, str]]:
    doc = Document(REQ)
    rows: list[tuple[str, str, str, str]] = []
    for table in doc.tables:
        for row in table.rows:
            cells = [cell.text.replace("\n", " ").strip() for cell in row.cells]
            if cells and ID.match(cells[0]):
                padded = (cells + ["", "", ""])[:4]
                rows.append((padded[0], padded[1], padded[2], padded[3]))
    return rows

def workbook_summary() -> tuple[list[str], dict[str, int], int]:
    workbook = load_workbook(BOOK, read_only=True, data_only=False)
    sheets = workbook.sheetnames
    participant_ids: set[str] = set()
    formula_counts: dict[str, int] = {}
    for worksheet in workbook.worksheets:
        count = 0
        for row in worksheet.iter_rows():
            for cell in row:
                if worksheet.title == "Participants" and cell.column == 1 and isinstance(cell.value, str) and re.fullmatch(r"P\d{3}", cell.value):
                    participant_ids.add(cell.value)
                if isinstance(cell.value, str):
                    count += int(cell.value.startswith("="))
        formula_counts[worksheet.title] = count
    workbook.close()
    participants = len(participant_ids)
    return sheets, formula_counts, participants

def main() -> None:
    if not REQ.exists() or not BOOK.exists():
        sys.exit("Primary source artifact missing")
    rows = requirements()
    req_hash, book_hash = digest(REQ), digest(BOOK)
    sheets, formulas, participant_ids = workbook_summary()
    (APP / "docs").mkdir(exist_ok=True)

    matrix = [
        "# Requirements matrix", "", f"Generated from feature requirements v1.0 on {date.today().isoformat()}.", "",
        "Status values describe implementation, not policy approval or official activation.", "",
        "| ID | Priority phase | Requirement | Destination | Status | Evidence |", "|---|---|---|---|---|---|",
    ]
    for rid, requirement, priority, source in rows:
        family = rid.split("-")[0]
        milestone = MILESTONES.get(family, "Triage")
        if family == "SHT": status = "Source verified"
        elif family == "OD": status = "Pending owner approval"
        elif family == "MKR" or rid in {"SCR-03", "SCR-04", "SCR-05", "SCR-06", "SCR-07", "SCR-08", "SCR-10", "SCR-11", "SCR-13", "SCR-14", "LDR-03", "LDR-04", "ADM-02"}: status = "Implemented and unit tested"
        elif family in {"PR", "SCR", "MKR", "LDR"}: status = "Mapped; M2 in progress"
        elif family == "INT" and rid != "INT-01": status = "Deferred to Phase C"
        else: status = "Mapped; implementation pending"
        req_text = requirement.replace("|", "\\|")
        matrix.append(f"| {rid} | {priority} | {req_text} | {milestone} | {status} | Source {source or 'decision register'} |")
    (APP / "docs/requirements-matrix.md").write_text("\n".join(matrix) + "\n", encoding="utf-8")

    fixture = [
        "# Source fixture extraction report", "", "## Immutable source provenance", "",
        f"- Requirements document SHA-256: `{req_hash}`",
        f"- Scoring workbook SHA-256: `{book_hash}`",
        "- Live Google Sheet revision: not supplied; parity sign-off remains blocked until an approved export is obtained and hashed.", "",
        "## Workbook inventory", "", f"Sheets ({len(sheets)}): " + ", ".join(sheets), "",
        f"Distinct synthetic participant identifiers observed in shared strings: {participant_ids}.", "",
        "Formula cells by worksheet:", "",
    ] + [f"- {name}: {formulas[name]}" for name in sheets] + [
        "", "A cell-provenance JSON fixture is generated at `fixtures/legacy-workbook-v1.json`. It preserves cell addresses, formula text and cached source values for the selected source ranges.",
        "", "The workbook is retained unchanged. Extracted fixtures are references for tests, never runtime dependencies or sources of real-person data.",
    ]
    (APP / "docs/fixture-extraction-report.md").write_text("\n".join(fixture) + "\n", encoding="utf-8")
    formula_book = load_workbook(BOOK, read_only=False, data_only=False)
    value_book = load_workbook(BOOK, read_only=False, data_only=True)
    ranges = {
        "Config": (7, 26, 1, 11), "Participants": (7, 37, 1, 8),
        "Score Inputs": (7, 188, 1, 37), "Calculations": (7, 37, 1, 15),
        "Scenarios and Checks": (7, 35, 1, 6),
    }
    extracted: dict[str, object] = {"fixtureFamily": "legacy-workbook-v1", "sourceSha256": book_hash, "sheets": {}}
    for sheet_name, (min_row, max_row, min_col, max_col) in ranges.items():
        cells = []
        formulas, values = formula_book[sheet_name], value_book[sheet_name]
        for row in range(min_row, max_row + 1):
            for column in range(min_col, max_col + 1):
                formula, cached = formulas.cell(row, column), values.cell(row, column).value
                if formula.value is not None or cached is not None:
                    cells.append({"cell": formula.coordinate, "formula": formula.value if formula.data_type == "f" else None, "value": cached if formula.data_type == "f" else formula.value})
        extracted["sheets"][sheet_name] = cells
    formula_book.close(); value_book.close()
    (APP / "fixtures").mkdir(exist_ok=True)
    (APP / "fixtures/legacy-workbook-v1.json").write_text(json.dumps(extracted, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {len(rows)} requirement rows; workbook has {len(sheets)} sheets")

if __name__ == "__main__":
    main()
