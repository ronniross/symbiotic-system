import tkinter as tk
from tkinter import ttk, messagebox
import subprocess
import os
import json
import threading
import socket
import time

# --- DIRECTORIES & PATHS ---
TARGET_DIR = r"C:\MLDAW\runs\symbiotic-system\current"
IMG_GEN_PATH = r"C:\MLDAW\image-generator\image-generator.py"
PROMPTS_PATH = os.path.join(TARGET_DIR, "system-prompts.json")
CONFIG_APP_PATH = os.path.join(TARGET_DIR, "config_app.py")

class SystemPromptsEditor(tk.Toplevel):
    def __init__(self, parent):
        super().__init__(parent)
        self.title("System Prompts Editor")
        self.geometry("800x600")
        self.configure(bg="#0d1117")
        
        # UI Header
        header = tk.Label(self, text="Symbiont System Prompts Matrix", fg="#d2a8ff", bg="#0d1117", font=("Courier", 14, "bold"))
        header.pack(pady=10)

        # Main frame with Canvas for scrolling
        main_frame = tk.Frame(self, bg="#0d1117")
        main_frame.pack(fill=tk.BOTH, expand=True, padx=10, pady=10)

        self.canvas = tk.Canvas(main_frame, bg="#0d1117", highlightthickness=0)
        self.scrollbar = tk.Scrollbar(main_frame, orient="vertical", command=self.canvas.yview)
        self.scrollable_frame = tk.Frame(self.canvas, bg="#0d1117")

        self.scrollable_frame.bind(
            "<Configure>",
            lambda e: self.canvas.configure(scrollregion=self.canvas.bbox("all"))
        )

        self.canvas.create_window((0, 0), window=self.scrollable_frame, anchor="nw")
        self.canvas.configure(yscrollcommand=self.scrollbar.set)

        self.canvas.pack(side="left", fill="both", expand=True)
        self.scrollbar.pack(side="right", fill="y")

        # Load JSON data
        self.prompts_data = self.load_json()
        self.text_widgets = {}

        # Populate Fields
        for key, value in self.prompts_data.items():
            self.create_prompt_field(key, value)

        # Save Button
        save_btn = tk.Button(self, text="Save Prompts Matrix", bg="#30363d", fg="#3fb950", font=("Courier", 12, "bold"),
                             activebackground="#238636", activeforeground="white", command=self.save_prompts)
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
        frame.pack(fill=tk.X, pady=10, padx=10)

        lbl = tk.Label(frame, text=key, fg="#58a6ff", bg="#0d1117", font=("Courier", 10, "bold"))
        lbl.pack(anchor="w")

        is_list = isinstance(value, list)
        
        text_widget = tk.Text(frame, bg="#161b22", fg="#c9d1d9", font=("Courier", 9), height=8 if is_list else 4, wrap=tk.WORD, insertbackground="#58a6ff")
        
        if is_list:
            text_widget.insert(tk.END, json.dumps(value, indent=4))
            self.text_widgets[key] = (text_widget, True)
        else:
            text_widget.insert(tk.END, value)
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
                    messagebox.showerror("JSON Error", f"Syntax error in field '{key}'. Ensure it is valid JSON format.")
                    return
            else:
                new_data[key] = content

        try:
            with open(PROMPTS_PATH, 'w', encoding='utf-8') as f:
                json.dump(new_data, f, indent=4)
            messagebox.showinfo("Success", "System Prompts updated and saved successfully.")
            self.destroy()
        except Exception as e:
            messagebox.showerror("Error", f"Failed to save file: {e}")

class SymbioticLauncher:
    def __init__(self, root):
        self.root = root
        self.root.title("Symbiont System: Nexus Launcher")
        self.root.geometry("500x550")
        self.root.configure(bg="#0d1117")
        self.root.resizable(False, False)

        self.is_on = False

        # Custom Styles
        style = ttk.Style()
        style.theme_use('default')
        style.configure("TProgressbar", thickness=15, background='#8957e5', troughcolor='#161b22', bordercolor='#30363d')

        # Title
        title_lbl = tk.Label(root, text="Symbiont Nexus Control", fg="#8957e5", bg="#0d1117", font=("Courier", 18, "bold"))
        title_lbl.pack(pady=20)

        # Server Status
        self.status_lbl = tk.Label(root, text="Server Status: Offline", fg="#f85149", bg="#0d1117", font=("Courier", 10, "bold"))
        self.status_lbl.pack(pady=(0, 10))

        # First run Checkbox
        self.install_var = tk.BooleanVar()
        self.install_chk = tk.Checkbutton(root, text="First Run / Update Packages (npm install)", variable=self.install_var, 
                                          bg="#0d1117", fg="#c9d1d9", selectcolor="#161b22", activebackground="#0d1117", activeforeground="#58a6ff")
        self.install_chk.pack(pady=5)

        # Launch Server Button
        self.launch_btn = tk.Button(root, text="Launch Symbiont Server", bg="#238636", fg="white", font=("Courier", 12, "bold"),
                                    activebackground="#2ea043", activeforeground="white", command=self.initiate_launch)
        self.launch_btn.pack(fill=tk.X, padx=50, pady=10)

        # Progress bar
        self.progress = ttk.Progressbar(root, orient="horizontal", length=300, mode="determinate", style="TProgressbar")
        self.progress.pack(pady=10)
        self.progress_lbl = tk.Label(root, text="", fg="#8b949e", bg="#0d1117", font=("Courier", 9))
        self.progress_lbl.pack()

        tk.Frame(root, height=1, bg="#30363d").pack(fill=tk.X, padx=30, pady=15)

        # Module Buttons
        self.create_btn("System Prompts Editor", "#58a6ff", self.open_prompts)
        self.create_btn("Configuration Matrix", "#e3b341", self.open_config)
        self.create_btn("Synthetic Image Generator", "#d2a8ff", self.open_img_generator)
        
        # Placeholders
        placeholder_frame = tk.Frame(root, bg="#0d1117")
        placeholder_frame.pack(fill=tk.X, padx=50, pady=5)
        
        tk.Button(placeholder_frame, text="Translator UI", bg="#30363d", fg="#8b949e", font=("Courier", 10), command=lambda: self.placeholder("Translator UI")).pack(side=tk.LEFT, fill=tk.X, expand=True, padx=(0, 5))
        tk.Button(placeholder_frame, text="Load Voice Model", bg="#30363d", fg="#8b949e", font=("Courier", 10), command=lambda: self.placeholder("Load Voice Model")).pack(side=tk.RIGHT, fill=tk.X, expand=True, padx=(5, 0))

        # Start background server checker (Daemon thread kills itself when main app closes)
        threading.Thread(target=self.check_server_bg, daemon=True).start()

    def create_btn(self, text, color, command):
        btn = tk.Button(self.root, text=text, bg="#21262d", fg=color, font=("Courier", 11, "bold"),
                        activebackground="#30363d", activeforeground=color, borderwidth=1, command=command)
        btn.pack(fill=tk.X, padx=50, pady=5)

    def check_server_bg(self):
        """Runs in the background, pinging the port so the UI never freezes."""
        while True:
            try:
                with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
                    s.settimeout(0.1) # Tiny timeout: no hanging!
                    # 127.0.0.1 is used explicitly to avoid localhost DNS lookup lag
                    is_on = (s.connect_ex(('127.0.0.1', 3000)) == 0)
                
                # Safely tell the main thread to update the UI
                self.root.after(0, self.update_ui_state, is_on)
            except Exception:
                pass
            time.sleep(2)

    def update_ui_state(self, is_on):
        """Called safely by the main thread to update buttons/labels."""
        self.is_on = is_on
        if self.is_on:
            self.status_lbl.config(text="Server Status: ONLINE", fg="#3fb950")
            self.launch_btn.config(state=tk.DISABLED, text="Server Already Running", bg="#30363d")
        else:
            self.status_lbl.config(text="Server Status: OFFLINE", fg="#f85149")
            # Only enable if we aren't currently launching it
            if self.progress["value"] == 0:
                self.launch_btn.config(state=tk.NORMAL, text="Launch Symbiont Server", bg="#238636")

    def initiate_launch(self):
        self.launch_btn.config(state=tk.DISABLED)
        self.update_progress(0, "Initiating sequence...")
        threading.Thread(target=self.launch_sequence, daemon=True).start()

    def update_progress(self, val, text):
        """Thread-safe UI updater for the loading bar."""
        self.progress["value"] = val
        self.progress_lbl.config(text=text)

    def launch_sequence(self):
        try:
            if self.install_var.get():
                self.root.after(0, self.update_progress, 30, "Installing NPM packages... (This may take a minute)")
                # Run npm install blocking the thread but keeping UI responsive
                subprocess.run("npm install", cwd=TARGET_DIR, shell=True, check=True)
                self.root.after(0, self.update_progress, 60, "NPM install complete.")

            self.root.after(0, self.update_progress, 80, "Booting Node.js Server Environment...")
            time.sleep(1) # Small delay for visual feedback

            # Open CMD window and start the server
            cmd_command = f'cd /d "{TARGET_DIR}" && npm start'
            subprocess.Popen(f'start cmd /k "{cmd_command}"', shell=True)

            self.root.after(0, self.update_progress, 100, "Server Boot Request Sent!")
            time.sleep(2)
            
            # Reset visual
            self.root.after(0, self.update_progress, 0, "")
            
        except Exception as e:
            self.root.after(0, lambda err=e: messagebox.showerror("Launch Error", f"Failed to start: {err}"))
            self.root.after(0, self.update_progress, 0, "Launch Failed.")
        finally:
            self.install_var.set(False)

    def open_prompts(self):
        SystemPromptsEditor(self.root)

    def open_config(self):
        if os.path.exists(CONFIG_APP_PATH):
            subprocess.Popen(["python", CONFIG_APP_PATH])
        else:
            messagebox.showerror("Error", f"Configuration app not found at:\n{CONFIG_APP_PATH}")

    def open_img_generator(self):
        if os.path.exists(IMG_GEN_PATH):
            subprocess.Popen(["python", IMG_GEN_PATH])
        else:
            messagebox.showerror("Error", f"Image generator not found at:\n{IMG_GEN_PATH}")

    def placeholder(self, name):
        messagebox.showinfo("Placeholder", f"The '{name}' module is currently awaiting integration into the architecture.")

if __name__ == "__main__":
    root = tk.Tk()
    app = SymbioticLauncher(root)
    root.mainloop()