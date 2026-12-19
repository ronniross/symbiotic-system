import subprocess
import urllib.request
import json
import time
from datetime import datetime

# --- CONFIGURATION ---
PRICE_PER_KWH = 0.90          # Set your local tariff (e.g., R$ 0.90 per kWh)
CURRENCY = "R$"               # Currency symbol
UPDATE_INTERVAL = 30          # Seconds between updates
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

# --- MAIN LOOP ---
start_time = time.time()
last_check = start_time
total_kwh = 0.0

print(f"Monitoring started at {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} | Rate: {CURRENCY} {PRICE_PER_KWH:.2f}/kWh")
print("-" * 75)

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
    
    timestamp = datetime.now().strftime("%H:%M:%S")
    
    print(
        f"[{timestamp}] Running: {elapsed_seconds:.0f}s | "
        f"Wall Draw: {wall_w:.1f}W (CPU: {cpu_w:.1f}W, GPU: {gpu_w:.1f}W)\n"
        f"   Cost so far: {CURRENCY} {total_cost:.6f} | "
        f"Avg Rate -> {CURRENCY} {cost_per_sec:.6f}/s | "
        f"{CURRENCY} {cost_per_min:.4f}/min | "
        f"{CURRENCY} {cost_per_hour:.2f}/hr\n"
    )
