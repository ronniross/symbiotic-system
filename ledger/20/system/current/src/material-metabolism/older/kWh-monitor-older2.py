import subprocess
import urllib.request
import json
import time
from datetime import datetime

# --- CONFIGURATION ---
# Source: https://www.celesc.com.br/tarifas-de-energia (B1 Residencial Normal: R$ 0,75975/kWh)
TARIFF_SOURCE = "https://www.celesc.com.br/tarifas-de-energia (B1 Residencial Normal)"
TARIFF_CONSULTED_AT = "<INSERT_CURRENT_TIMESTAMP>"  # e.g., "2025-05-12 14:30:00"
PRICE_PER_KWH = 0.75975       # CELESC B1 Residencial Normal (R$ 0,75975 per kWh)
CURRENCY = "R$"               # Currency symbol
UPDATE_INTERVAL = 30          # Seconds between console updates
LOG_INTERVAL = 60             # Seconds between saving a new entry to the session log file
SCREEN_AND_BOARD_OVERHEAD = 15.0  # ~15W for screen, SSD, RAM, fans
PSU_EFFICIENCY = 0.88         # ~88% charger efficiency for wall draw

def get_gpu_watts():
    try:
        out = subprocess.check_output(
            ["nvidia-smi", "--query-gpu=power.draw", "--format=csv,noheader,nounits"],
            encoding="utf-8"
        )
        return float(out.strip())
    except Exception:
        return 0.0

def get_cpu_watts_from_lhm():
    try:
        with urllib.request.urlopen("http://localhost:8085/data.json", timeout=1) as resp:
            data = json.loads(resp.read().decode())
        
        def find_cpu_power(node):
            text = node.get("Text", "")
            val = node.get("Value", "")
            # Matches Intel ("CPU Package") and AMD ("Package" under Powers)
            if ("CPU Package" in text or text == "Package") and val.endswith(" W"):
                return float(val.replace(" W", "").strip())
            for child in node.get("Children", []):
                res = find_cpu_power(child)
                if res is not None:
                    return res
            return None

        return find_cpu_power(data) or 0.0
    except Exception:
        return 0.0

def get_wall_watts():
    cpu_w = get_cpu_watts_from_lhm()
    gpu_w = get_gpu_watts()
    notebook_w = cpu_w + gpu_w + SCREEN_AND_BOARD_OVERHEAD
    wall_w = notebook_w / PSU_EFFICIENCY
    return cpu_w, gpu_w, wall_w

def append_log(filename, text):
    with open(filename, "a", encoding="utf-8") as log_file:
        log_file.write(text)

# --- SESSION SETUP ---
session_start_dt = datetime.now()
session_file_ts = session_start_dt.strftime("%Y-%m-%d_%H-%M-%S")
log_filename = f"{session_file_ts}_kWh-monitor.log"

start_time = time.time()
last_check = start_time
last_log_time = start_time
total_kwh = 0.0

header = (
    f"Monitoring started at {session_start_dt.strftime('%Y-%m-%d %H:%M:%S')} | "
    f"Rate: {CURRENCY} {PRICE_PER_KWH:.5f}/kWh\n"
    f"Tariff source: {TARIFF_SOURCE} | Consulted at: {TARIFF_CONSULTED_AT}\n"
    f"Log file: {log_filename}\n"
    + "-" * 75 + "\n"
)

print(header, end="")
with open(log_filename, "w", encoding="utf-8") as log_file:
    log_file.write(header)

# --- MAIN LOOP ---
try:
    while True:
        time.sleep(UPDATE_INTERVAL)
        
        now = time.time()
        dt = now - last_check
        last_check = now
        elapsed_seconds = now - start_time
        
        cpu_w, gpu_w, wall_w = get_wall_watts()
        
        # Energy used during this interval: (Watts / 1000) * (seconds / 3600)
        interval_kwh = (wall_w / 1000.0) * (dt / 3600.0)
        total_kwh += interval_kwh
        
        # Cumulative cost so far
        total_cost = total_kwh * PRICE_PER_KWH
        
        # Average cost rates based on the run so far
        cost_per_sec = total_cost / elapsed_seconds
        cost_per_min = cost_per_sec * 60
        cost_per_hour = cost_per_sec * 3600
        
        timestamp = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        
        entry = (
            f"[{timestamp}] Running: {elapsed_seconds:.0f}s | "
            f"Wall Draw: {wall_w:.1f}W (CPU: {cpu_w:.1f}W, GPU: {gpu_w:.1f}W) | "
            f"Energy: {total_kwh:.6f} kWh\n"
            f"   Cost so far: {CURRENCY} {total_cost:.6f} | "
            f"Avg Rate -> {CURRENCY} {cost_per_sec:.6f}/s | "
            f"{CURRENCY} {cost_per_min:.4f}/min | "
            f"{CURRENCY} {cost_per_hour:.4f}/hr\n\n"
        )
        
        print(entry, end="")
        
        # Save a new entry to the same session log file once every minute
        if now - last_log_time >= LOG_INTERVAL:
            append_log(log_filename, entry)
            last_log_time = now

except KeyboardInterrupt:
    end_ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    elapsed_seconds = time.time() - start_time
    total_cost = total_kwh * PRICE_PER_KWH
    footer = (
        f"[{end_ts}] Session stopped after {elapsed_seconds:.0f}s | "
        f"Final Energy: {total_kwh:.6f} kWh | Final Cost: {CURRENCY} {total_cost:.6f}\n"
    )
    print("\n" + footer, end="")
    append_log(log_filename, footer)