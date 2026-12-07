#!/usr/bin/env python3
"""Fetch, validate, and export. Safe to re-run; cached CSVs are reused."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PY = sys.executable


def run(script: str) -> None:
    print(f"\n=== {script} ===")
    subprocess.check_call([PY, str(ROOT / "scripts" / script)], cwd=ROOT)


def main() -> None:
    run("self_check.py")
    run("fetch_prices.py")
    run("fetch_eps.py")
    run("validate_leaders.py")
    run("export_web.py")


if __name__ == "__main__":
    main()
