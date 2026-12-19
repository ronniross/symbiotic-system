#!/usr/bin/env python3
# ==============================================================================
# INVISIBLE SCHEDULING COMMENTARY (RUN EVERY TUESDAY)
# ==============================================================================
# Why Tuesday?
#   NOAA updates both the Weekly ENSO SST table and the Mauna Loa Weekly CO2
#   feed on Mondays (US time). Running this on Tuesday ensures fresh data.
#
# Output location:
#   Files are always saved in the same folder as this script, regardless of
#   where the OS scheduler launches it from.
#
# ------------------------------------------------------------------------------
# OPTION A: Linux / macOS (via cron)
# ------------------------------------------------------------------------------
# 1. Find your Python 3 path by running in terminal:  which python3
# 2. Open crontab:                                   crontab -e
# 3. Add this line to run every Tuesday at 09:00 local time:
#
#    0 9 * * 2 /usr/bin/python3 /full/path/to/track_substrate.py
#
#    (Cron field guide: min=0, hour=9, day_of_month=*, month=*, day_of_week=2 [Tue])
#    (macOS note: grant Terminal/cron "Full Disk Access" in System Settings if
#     saving inside ~/Desktop or ~/Documents.)
#
# ------------------------------------------------------------------------------
# OPTION B: Windows (via Task Scheduler / Command Prompt)
# ------------------------------------------------------------------------------
# Run this single command in Command Prompt (replace the paths with yours) to
# register a silent weekly task every Tuesday at 09:00:
#
#   schtasks /create /tn "PhysicalSubstrateTracker" /tr "pythonw.exe \"C:\path\to\track_substrate.py\"" /sc weekly /d TUE /st 09:00
#
#   (Note: Use pythonw.exe instead of python.exe so no console window flashes.)
# ==============================================================================

import os
import re
import urllib.request
from datetime import datetime

# Official NOAA plain-text endpoints (updated weekly)
URL_CO2_WEEKLY = "https://gml.noaa.gov/webdata/ccgg/trends/co2/co2_weekly_mlo.csv"
URL_ENSO_WEEKLY = "https://www.cpc.ncep.noaa.gov/data/indices/wksst9120.for"

USER_AGENT = "Mozilla/5.0 (PhysicalSubstrateTracker/1.0)"


def fetch_text(url: str, timeout: int = 20) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def parse_co2_weekly(raw_csv: str) -> dict:
    """
    Parses NOAA GML co2_weekly_mlo.csv.
    Columns: year, month, day, decimal, average, ndays, 1 year ago, 10 years ago, increase since 1800
    Missing measurements are encoded as -999.99.
    """
    valid_rows = []
    for line in raw_csv.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 5 or not parts[0].isdigit():
            continue
        try:
            avg_ppm = float(parts[4])
        except ValueError:
            continue
        if avg_ppm <= 0:
            continue  # Skip missing (-999.99) weeks

        row = {
            "date": f"{int(parts[0]):04d}-{int(parts[1]):02d}-{int(parts[2]):02d}",
            "ppm": avg_ppm,
            "ndays": parts[5] if len(parts) > 5 else "N/A",
            "yr_ago": float(parts[6]) if len(parts) > 6 and float(parts[6]) > 0 else None,
            "ten_yr_ago": float(parts[7]) if len(parts) > 7 and float(parts[7]) > 0 else None,
            "since_1800": float(parts[8]) if len(parts) > 8 and float(parts[8]) > -900 else None,
        }
        valid_rows.append(row)

    if not valid_rows:
        raise ValueError("No valid CO2 rows found in NOAA CSV.")

    latest = valid_rows[-1]
    prev = valid_rows[-2] if len(valid_rows) >= 2 else None
    latest["wow_delta"] = (latest["ppm"] - prev["ppm"]) if prev else None
    latest["yoy_delta"] = (latest["ppm"] - latest["yr_ago"]) if latest["yr_ago"] else None
    return latest


def parse_enso_weekly(raw_for: str) -> dict:
    """
    Parses NOAA CPC fixed-width wksst9120.for.
    Regions ordered left-to-right: Nino1+2, Nino3, Nino3.4, Nino4 (each has SST and SSTA).
    Regex safely splits attached Fortran values like '26.6-0.4' -> ['26.6', '-0.4'].
    """
    date_pattern = re.compile(r"^\s*(\d{2}[A-Z]{3}\d{4})\s+(.*)$")
    float_pattern = re.compile(r"-?\d+\.\d+")

    rows = []
    for line in raw_for.splitlines():
        match = date_pattern.match(line)
        if not match:
            continue
        week_label, rest = match.groups()
        nums = [float(n) for n in float_pattern.findall(rest)]
        if len(nums) >= 8:
            rows.append({
                "week": week_label,
                "nino12_sst": nums[0], "nino12_ssta": nums[1],
                "nino3_sst":  nums[2], "nino3_ssta":  nums[3],
                "nino34_sst": nums[4], "nino34_ssta": nums[5],
                "nino4_sst":  nums[6], "nino4_ssta":  nums[7],
            })

    if not rows:
        raise ValueError("No valid ENSO SST rows found in NOAA file.")

    latest = rows[-1]
    prev = rows[-2] if len(rows) >= 2 else None
    latest["nino34_wow_delta"] = (
        latest["nino34_ssta"] - prev["nino34_ssta"] if prev else None
    )

    ssta = latest["nino34_ssta"]
    if ssta >= 0.5:
        latest["phase"] = "El Nino threshold (>= +0.5 C)"
    elif ssta <= -0.5:
        latest["phase"] = "La Nina threshold (<= -0.5 C)"
    else:
        latest["phase"] = "ENSO-Neutral (-0.5 to +0.5 C)"

    return latest


def build_report(local_now: datetime) -> str:
    lines = [
        "======================================================================",
        "PHYSICAL SUBSTRATE — WEEKLY PLANETARY TELEMETRY",
        f"Local Computer Timestamp : {local_now.strftime('%Y-%m-%d %H:%M:%S %Z').strip()}",
        "======================================================================",
        "",
    ]

    # 1. Weekly Signal: ENSO / Sea Surface Temperature
    lines.append("[1] OCEANIC THERMAL ENGINE — ENSO / PACIFIC SST (NOAA CPC)")
    try:
        enso = parse_enso_weekly(fetch_text(URL_ENSO_WEEKLY))
        wow = (
            f"{enso['nino34_wow_delta']:+.2f} C vs prior week"
            if enso["nino34_wow_delta"] is not None
            else "N/A"
        )
        lines.extend([
            f"    NOAA Reporting Week  : {enso['week']}",
            f"    Nino 3.4 SST         : {enso['nino34_sst']:.1f} C",
            f"    Nino 3.4 Anomaly     : {enso['nino34_ssta']:+.1f} C ({wow})",
            f"    Weekly Signal        : {enso['phase']}",
            "    Regional Anomalies   : "
            f"Nino1+2 {enso['nino12_ssta']:+.1f} C | "
            f"Nino3 {enso['nino3_ssta']:+.1f} C | "
            f"Nino4 {enso['nino4_ssta']:+.1f} C",
        ])
    except Exception as exc:
        lines.append(f"    ERROR fetching/parsing ENSO data: {exc}")

    lines.append("")

    # 2. Trivial Ambient Signal: Mauna Loa Weekly CO2
    lines.append("[2] ATMOSPHERIC BASELINE — MAUNA LOA CO2 (NOAA GML)")
    try:
        co2 = parse_co2_weekly(fetch_text(URL_CO2_WEEKLY))
        wow = f"{co2['wow_delta']:+.2f} ppm" if co2["wow_delta"] is not None else "N/A"
        yoy = f"{co2['yoy_delta']:+.2f} ppm" if co2["yoy_delta"] is not None else "N/A"
        lines.extend([
            f"    Week Beginning       : {co2['date']} ({co2['ndays']} valid days)",
            f"    Weekly Average CO2   : {co2['ppm']:.2f} ppm",
            f"    Week-over-Week       : {wow}",
            f"    Year-over-Year       : {yoy} (1 yr ago: {co2['yr_ago']:.2f} ppm)"
            if co2["yr_ago"] else f"    Year-over-Year       : {yoy}",
            f"    Increase Since 1800  : +{co2['since_1800']:.2f} ppm"
            if co2["since_1800"] is not None else "    Increase Since 1800  : N/A",
        ])
    except Exception as exc:
        lines.append(f"    ERROR fetching/parsing CO2 data: {exc}")

    lines.extend([
        "",
        "======================================================================",
    ])
    return "\n".join(lines) + "\n"


def main() -> None:
    local_now = datetime.now().astimezone()
    timestamp_str = local_now.strftime("%Y-%m-%d_%H-%M-%S")
    script_dir = os.path.dirname(os.path.abspath(__file__))

    filename = f"physical-substrate_{timestamp_str}.txt"
    filepath = os.path.join(script_dir, filename)

    report = build_report(local_now)
    with open(filepath, "w", encoding="utf-8") as f:
        f.write(report)


if __name__ == "__main__":
    main()