import base64
import ctypes
import json
import subprocess
import sys
import time
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
LHM_DIR = BASE_DIR / "LibreHardwareMonitor"
LHM_EXE = LHM_DIR / "LibreHardwareMonitor.exe"
LHM_CONFIG = LHM_DIR / "LibreHardwareMonitor.config"
KWH_SCRIPT = BASE_DIR / "kWh-monitor.py"
LHM_URL = "http://localhost:8085/data.json"


def is_lhm_webserver_running() -> bool:
    try:
        with urllib.request.urlopen(LHM_URL, timeout=1.5) as resp:
            if resp.status != 200:
                return False
            data = json.loads(resp.read().decode("utf-8"))
            return isinstance(data, dict) and "Children" in data
    except Exception:
        return False


def is_lhm_process_running() -> bool:
    try:
        creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
        out = subprocess.check_output(
            ["tasklist", "/FI", "IMAGENAME eq LibreHardwareMonitor.exe", "/FO", "CSV", "/NH"],
            encoding="utf-8",
            errors="ignore",
            creationflags=creationflags,
        )
        return "librehardwaremonitor.exe" in out.lower()
    except Exception:
        return False


def ensure_lhm_webserver_config() -> None:
    """Ensure LibreHardwareMonitor.config has the remote web server enabled on port 8085."""
    try:
        if LHM_CONFIG.exists():
            tree = ET.parse(LHM_CONFIG)
            root = tree.getroot()
        else:
            root = ET.Element("configuration")
            tree = ET.ElementTree(root)

        app_settings = root.find("appSettings")
        if app_settings is None:
            app_settings = ET.SubElement(root, "appSettings")

        desired = {
            "runWebServerMenuItem": "true",
            "listenerPort": "8085",
        }

        existing = {
            elem.attrib["key"]: elem
            for elem in app_settings.findall("add")
            if "key" in elem.attrib
        }

        for key, value in desired.items():
            if key in existing:
                existing[key].set("value", value)
            else:
                ET.SubElement(app_settings, "add", key=key, value=value)

        if hasattr(ET, "indent"):
            ET.indent(tree, space="  ")

        tree.write(LHM_CONFIG, encoding="utf-8", xml_declaration=True)
    except Exception as exc:
        print(f"[!] Could not update {LHM_CONFIG.name}: {exc}")


def run_as_admin(file_path: str, params: str = None, working_dir: str = None, show: int = 1) -> bool:
    ret = ctypes.windll.shell32.ShellExecuteW(
        None,
        "runas",
        file_path,
        params,
        working_dir,
        show,
    )
    return ret > 32


def launch_lhm_as_admin() -> bool:
    return run_as_admin(str(LHM_EXE), None, str(LHM_DIR), show=1)


def restart_lhm_as_admin() -> bool:
    ps_script = (
        "Stop-Process -Name 'LibreHardwareMonitor' -Force -ErrorAction SilentlyContinue; "
        "Start-Sleep -Milliseconds 700; "
        f"Start-Process -FilePath '{LHM_EXE}' -WorkingDirectory '{LHM_DIR}'"
    )
    encoded = base64.b64encode(ps_script.encode("utf-16-le")).decode("ascii")
    return run_as_admin(
        "powershell.exe",
        f"-NoProfile -ExecutionPolicy Bypass -EncodedCommand {encoded}",
        None,
        show=0,
    )


def wait_for_webserver(initial_timeout: float = 10.0) -> None:
    print("[*] Waiting for LibreHardwareMonitor web server (http://localhost:8085/data.json)...")
    deadline = time.time() + initial_timeout
    warned = False

    while not is_lhm_webserver_running():
        if not warned and time.time() > deadline:
            warned = True
            print(
                "\n[!] Web server is not responding yet.\n"
                "    If it didn't auto-start, open LibreHardwareMonitor -> Options -> Remote Web Server -> Run.\n"
                "    Still waiting (press Ctrl+C to cancel)..."
            )
        time.sleep(0.5 if not warned else 1.0)


def main() -> int:
    if not KWH_SCRIPT.exists():
        print(f"[ERROR] Monitor script not found: {KWH_SCRIPT}")
        return 1

    if is_lhm_webserver_running():
        print("[OK] LibreHardwareMonitor web server is already running.")
    else:
        if not LHM_EXE.exists():
            print(f"[ERROR] LibreHardwareMonitor.exe not found: {LHM_EXE}")
            return 1

        if is_lhm_process_running():
            print("[!] LibreHardwareMonitor is running, but the Remote Web Server (port 8085) is OFF.")
            choice = input("    [R] Restart as Admin with web server enabled, or [W] Wait for manual toggle? [R/w]: ").strip().lower()
            if choice in ("", "r"):
                ensure_lhm_webserver_config()
                print("[*] Restarting LibreHardwareMonitor as Administrator...")
                if not restart_lhm_as_admin():
                    print("[ERROR] Elevation was cancelled or failed.")
                    return 1
            else:
                print("[*] Please enable Options -> Remote Web Server -> Run in LibreHardwareMonitor.")
        else:
            ensure_lhm_webserver_config()
            print("[*] Starting LibreHardwareMonitor as Administrator...")
            if not launch_lhm_as_admin():
                print("[ERROR] Elevation was cancelled or failed.")
                return 1

        wait_for_webserver()
        print("[OK] LibreHardwareMonitor web server is online.")

    print(f"[*] Launching {KWH_SCRIPT.name}...\n")
    result = subprocess.run([sys.executable, str(KWH_SCRIPT)], cwd=str(BASE_DIR))
    return result.returncode


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nStopped.")
        sys.exit(0)