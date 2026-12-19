import tkinter as tk
from tkinter import ttk, messagebox
import subprocess
import os
import sys
import json
import threading
import socket
import time
import webbrowser

# Portable relative paths based on launcher.py directory
TARGET_DIR = os.path.dirname(os.path.abspath(__file__))
PROMPTS_PATH = os.path.join(TARGET_DIR, "system-prompts.json")
CONFIG_APP_PATH = os.path.join(TARGET_DIR, "config_app.py")
SERVER_URL = "http://127.0.0.1:3000"


class SystemPromptsEditor(tk.Toplevel):
    def __init__(self, parent):
        super().__init__(parent)
        self.title("System Prompts Editor")
        self.geometry("820x620")
        self.configure(bg="#0d1117")

        header = tk.Label(
            self,
            text="Symbiont System Prompts Matrix",
            fg="#d2a8ff",
            bg="#0d1117",
            font=("Courier", 14, "bold")
        )
        header.pack(pady=10)

        main_frame = tk.Frame(self, bg="#0d1117")
        main_frame.pack(fill=tk.BOTH, expand=True, padx=10, pady=10)

        self.canvas = tk.Canvas(main_frame, bg="#0d1117", highlightthickness=0)
        self.scrollbar = tk.Scrollbar(main_frame, orient="vertical", command=self.canvas.yview)
        self.scrollable_frame = tk.Frame(self.canvas, bg="#0d1117")

        self.scrollable_frame.bind(
            "<Configure>",
            lambda e: self.canvas.configure(scrollregion=self.canvas.bbox("all"))
        )

        self.canvas_window = self.canvas.create_window((0, 0), window=self.scrollable_frame, anchor="nw")
        self.canvas.bind(
            "<Configure>",
            lambda e: self.canvas.itemconfig(self.canvas_window, width=e.width)
        )
        self.canvas.configure(yscrollcommand=self.scrollbar.set)

        self.canvas.pack(side="left", fill="both", expand=True)
        self.scrollbar.pack(side="right", fill="y")

        self.prompts_data = self.load_json()
        self.text_widgets = {}

        for key, value in self.prompts_data.items():
            self.create_prompt_field(key, value)

        save_btn = tk.Button(
            self,
            text="Save Prompts Matrix",
            bg="#30363d",
            fg="#3fb950",
            font=("Courier", 12, "bold"),
            activebackground="#238636",
            activeforeground="white",
            command=self.save_prompts
        )
        save_btn.pack(pady=10)

    def load_json(self):
        if os.path.exists(PROMPTS_PATH):
            try:
                with open(PROMPTS_PATH, 'r', encoding='utf-8') as f:
                    return json.load(f)
            except Exception as e:
                messagebox.showerror("Error", f"Failed to load prompts: {e}")
        return {}

    def create_prompt_field(self, key, value):
        frame = tk.Frame(self.scrollable_frame, bg="#0d1117")
        frame.pack(fill=tk.X, pady=8, padx=10)

        lbl = tk.Label(frame, text=key, fg="#58a6ff", bg="#0d1117", font=("Courier", 10, "bold"))
        lbl.pack(anchor="w")

        is_list = isinstance(value, list)
        text_widget = tk.Text(
            frame,
            bg="#161b22",
            fg="#c9d1d9",
            font=("Courier", 9),
            height=9 if is_list else 4,
            wrap=tk.WORD,
            insertbackground="#58a6ff"
        )

        if is_list:
            text_widget.insert(tk.END, json.dumps(value, indent=4))
            self.text_widgets[key] = (text_widget, True)
        else:
            text_widget.insert(tk.END, str(value))
            self.text_widgets[key] = (text_widget, False)

        text_widget.pack(fill=tk.X, expand=True, pady=(5, 0))

    def save_prompts(self):
        new_data = {}
        for key, (widget, is_json) in self.text_widgets.items():
            content = widget.get("1.0", tk.END).strip()
            if is_json:
                try:
                    new_data[key] = json.loads(content)
                except json.JSONDecodeError:
                    messagebox.showerror("JSON Error", f"Syntax error in '{key}'. Ensure valid JSON format.")
                    return
            else:
                new_data[key] = content

        try:
            with open(PROMPTS_PATH, 'w', encoding='utf-8') as f:
                json.dump(new_data, f, indent=4)
            messagebox.showinfo("Success", "System Prompts updated and saved.")
            self.destroy()
        except Exception as e:
            messagebox.showerror("Error", f"Failed to save file: {e}")


class SymbioticLauncher:
    def __init__(self, root):
        self.root = root
        self.root.title("Symbiont System: Nexus Launcher")
        self.root.geometry("500x480")
        self.root.configure(bg="#0d1117")
        self.root.resizable(False, False)

        self.is_on = False

        style = ttk.Style()
        style.theme_use('default')
        style.configure("TProgressbar", thickness=15, background='#8957e5', troughcolor='#161b22', bordercolor='#30363d')

        title_lbl = tk.Label(root, text="Symbiont Nexus Control", fg="#8957e5", bg="#0d1117", font=("Courier", 18, "bold"))
        title_lbl.pack(pady=(20, 4))

        node_lbl = tk.Label(root, text="Single Node: LFM2.5-1.2B-Instruct-F16", fg="#58a6ff", bg="#0d1117", font=("Courier", 9))
        node_lbl.pack(pady=(0, 10))

        self.status_lbl = tk.Label(root, text="Server Status: OFFLINE", fg="#f85149", bg="#0d1117", font=("Courier", 10, "bold"))
        self.status_lbl.pack(pady=(0, 10))

        self.install_var = tk.BooleanVar()
        self.install_chk = tk.Checkbutton(
            root,
            text="First Run / Update Packages (npm install)",
            variable=self.install_var,
            bg="#0d1117",
            fg="#c9d1d9",
            selectcolor="#161b22",
            activebackground="#0d1117",
            activeforeground="#58a6ff"
        )
        self.install_chk.pack(pady=5)

        self.launch_btn = tk.Button(
            root,
            text="Launch Symbiont Server",
            bg="#238636",
            fg="white",
            font=("Courier", 12, "bold"),
            activebackground="#2ea043",
            activeforeground="white",
            command=self.initiate_launch
        )
        self.launch_btn.pack(fill=tk.X, padx=50, pady=10)

        self.open_ui_btn = tk.Button(
            root,
            text="Open Web Interface (localhost:3000)",
            bg="#1f6feb",
            fg="white",
            font=("Courier", 10, "bold"),
            state=tk.DISABLED,
            command=lambda: webbrowser.open(SERVER_URL)
        )
        self.open_ui_btn.pack(fill=tk.X, padx=50, pady=(0, 10))

        self.progress = ttk.Progressbar(root, orient="horizontal", length=300, mode="determinate", style="TProgressbar")
        self.progress.pack(pady=6)
        self.progress_lbl = tk.Label(root, text="", fg="#8b949e", bg="#0d1117", font=("Courier", 9))
        self.progress_lbl.pack()

        tk.Frame(root, height=1, bg="#30363d").pack(fill=tk.X, padx=30, pady=15)

        self.create_btn("System Prompts Editor", "#58a6ff", self.open_prompts)
        self.create_btn("Configuration Matrix", "#e3b341", self.open_config)

        threading.Thread(target=self.check_server_bg, daemon=True).start()

    def create_btn(self, text, color, command):
        btn = tk.Button(
            self.root,
            text=text,
            bg="#21262d",
            fg=color,
            font=("Courier", 11, "bold"),
            activebackground="#30363d",
            activeforeground=color,
            borderwidth=1,
            command=command
        )
        btn.pack(fill=tk.X, padx=50, pady=6)

    def check_server_bg(self):
        while True:
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                    s.settimeout(0.15)
                    is_on = (s.connect_ex(('127.0.0.1', 3000)) == 0)
                self.root.after(0, self.update_ui_state, is_on)
            except Exception:
                pass
            time.sleep(2)

    def update_ui_state(self, is_on):
        self.is_on = is_on
        if self.is_on:
            self.status_lbl.config(text="Server Status: ONLINE", fg="#3fb950")
            self.launch_btn.config(state=tk.DISABLED, text="Server Running", bg="#30363d")
            self.open_ui_btn.config(state=tk.NORMAL)
        else:
            self.status_lbl.config(text="Server Status: OFFLINE", fg="#f85149")
            self.open_ui_btn.config(state=tk.DISABLED)
            if self.progress["value"] == 0:
                self.launch_btn.config(state=tk.NORMAL, text="Launch Symbiont Server", bg="#238636")

    def initiate_launch(self):
        self.launch_btn.config(state=tk.DISABLED)
        self.update_progress(0, "Initiating sequence...")
        threading.Thread(target=self.launch_sequence, daemon=True).start()

    def update_progress(self, val, text):
        self.progress["value"] = val
        self.progress_lbl.config(text=text)

    def launch_sequence(self):
        try:
            if self.install_var.get():
                self.root.after(0, self.update_progress, 30, "Installing NPM packages...")
                subprocess.run("npm install", cwd=TARGET_DIR, shell=True, check=True)
                self.root.after(0, self.update_progress, 65, "NPM install complete.")

            self.root.after(0, self.update_progress, 85, "Booting Node.js Server Environment...")
            time.sleep(0.6)

            if os.name == 'nt':
                cmd_command = f'cd /d "{TARGET_DIR}" && npm start'
                subprocess.Popen(f'start cmd /k "{cmd_command}"', shell=True)
            else:
                subprocess.Popen(["npm", "start"], cwd=TARGET_DIR)

            self.root.after(0, self.update_progress, 100, "Server Boot Request Sent!")
            time.sleep(2)
            self.root.after(0, self.update_progress, 0, "")
        except Exception as e:
            self.root.after(0, lambda err=e: messagebox.showerror("Launch Error", f"Failed to start: {err}"))
            self.root.after(0, self.update_progress, 0, "Launch Failed.")
        finally:
            self.root.after(0, lambda: self.install_var.set(False))

    def open_prompts(self):
        SystemPromptsEditor(self.root)

    def open_config(self):
        if os.path.exists(CONFIG_APP_PATH):
            subprocess.Popen([sys.executable, CONFIG_APP_PATH])
        else:
            messagebox.showerror("Error", f"Configuration app not found at:\n{CONFIG_APP_PATH}")


if __name__ == "__main__":
    root = tk.Tk()
    app = SymbioticLauncher(root)
    root.mainloop()