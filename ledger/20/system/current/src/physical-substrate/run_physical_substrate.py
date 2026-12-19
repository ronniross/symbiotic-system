import os
import platform
import subprocess
import sys
from datetime import datetime
from pathlib import Path
from typing import List, Tuple, Union

LOG_DIR = Path(r"C:\MLDAW\runs\symbiotic-system\current\src\physical-substrate\logs")

SCRIPT_GROUPS: List[Tuple[str, str, List[Tuple[str, str]]]] = [
    (
        "LOCAL",
        "Local Conditions — Balneário Camboriú, SC",
        [
            ("Weather & Air Quality", "bc_sc_weather-air-quality.py"),
            ("INMET Weather Warnings", "weather-warnings-bc-sc.py"),
        ],
    ),
    (
        "PLANETARY",
        "Planetary Telemetry — Global Macro Substrate",
        [
            ("ENSO & Mauna Loa CO2", "track_macro_substrate.py"),
        ],
    ),
]


def _to_text(value: Union[str, bytes, None]) -> str:
    if value is None:
        return ""
    if isinstance(value, bytes):
        return value.decode("utf-8", errors="replace")
    return value


def run_script(script_path: Path, timeout: int = 60) -> Tuple[int, str, str]:
    if not script_path.is_file():
        return 1, "", f"Script not found: {script_path}"

    # Force UTF-8 in child processes so emojis and accented characters don't fail on Windows
    env = os.environ.copy()
    env["PYTHONIOENCODING"] = "utf-8"
    env["PYTHONUTF8"] = "1"

    try:
        completed = subprocess.run(
            [sys.executable, str(script_path)],
            cwd=str(script_path.parent),
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            env=env,
            timeout=timeout,
        )
        return completed.returncode, completed.stdout, completed.stderr
    except subprocess.TimeoutExpired as exc:
        stdout = _to_text(exc.stdout)
        stderr = _to_text(exc.stderr)
        timeout_msg = f"Script timed out after {timeout} seconds."
        combined_err = f"{stderr}\n{timeout_msg}".strip() if stderr else timeout_msg
        return 124, stdout, combined_err


def main() -> int:
    base_dir = Path(__file__).resolve().parent
    local_now = datetime.now().astimezone()

    filename_timestamp = local_now.strftime("%Y-%m-%d_%H-%M-%S")
    readable_timestamp = local_now.strftime("%Y-%m-%d %H:%M:%S %Z (UTC%z)")
    output_path = LOG_DIR / f"physical-substrate-{filename_timestamp}.txt"

    sections: List[str] = [
        "============================================================",
        "PHYSICAL SUBSTRATE REPORT",
        f"Local Timestamp : {readable_timestamp}",
        f"Local Computer  : {platform.node() or 'Unknown'}",
        "============================================================",
        "",
    ]

    overall_exit_code = 0

    for scope, scope_title, scripts in SCRIPT_GROUPS:
        sections.append("=" * 60)
        sections.append(f"[{scope}] {scope_title}")
        sections.append("=" * 60)
        sections.append("")

        for label, script_name in scripts:
            script_path = base_dir / script_name
            returncode, stdout, stderr = run_script(script_path)

            if returncode != 0:
                overall_exit_code = 1

            sections.append(f"### {label} ({script_name}) ###")
            sections.append(f"Exit Code: {returncode}")
            sections.append("")

            if stdout.strip():
                sections.append(stdout.rstrip())
            else:
                sections.append("(No standard output)")

            if stderr.strip():
                sections.append("")
                sections.append("[stderr]")
                sections.append(stderr.rstrip())

            sections.append("")
            sections.append("-" * 60)
            sections.append("")

    LOG_DIR.mkdir(parents=True, exist_ok=True)
    output_path.write_text("\n".join(sections), encoding="utf-8")
    print(f"Report saved to: {output_path}")
    return overall_exit_code


if __name__ == "__main__":
    raise SystemExit(main())