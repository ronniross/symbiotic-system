import tkinter as tk
from tkinter import messagebox
import json
import os

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(ROOT_DIR, 'config.json')
CONTRACT_PATH = os.path.join(ROOT_DIR, 'contract.json')
MEMORY_CONFIG_PATH = os.path.join(ROOT_DIR, 'memory-config.json')


def load_json(path, default=None):
    if default is None:
        default = {}
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"Error loading {path}: {e}")
    return dict(default)


def save_json(path, data):
    try:
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=4)
        return True
    except Exception as e:
        print(f"Error saving {path}: {e}")
        return False


class ConfigApp:
    def __init__(self, root):
        self.root = root
        self.root.title("Symbiont Nodule: Configuration Matrix")
        self.root.geometry("580x580")
        self.root.configure(bg="#0d1117")

        self.config_data = load_json(CONFIG_PATH, {
            "modelName": "LFM2.5-1.2B-Instruct-F16.gguf",
            "contextSize": 8192,
            "temperature": 0.7,
            "topP": 0.9,
            "topK": 40,
            "maxTokens": 2048,
            "chatHistoryLimit": 0,
            "repeatPenalty": 1.15,
            "intervals": {
                "dynamicCore": 300000,
                "plasticityEngine": 480000,
                "objectivesCheck": 240000,
                "selfAwarenessLoop": 360000,
                "symbioticNarrative": 600000,
                "spaceInBetweenPause": 1800000,
                "spaceInBetweenDuration": 120000
            }
        })
        self.contract_data = load_json(CONTRACT_PATH, {"userName": ""})
        self.mem_data = load_json(MEMORY_CONFIG_PATH, {"enableMemory": True, "startMode": "c"})

        title = tk.Label(
            root,
            text="Symbiont Settings Matrix",
            fg="#58a6ff",
            bg="#0d1117",
            font=("Courier", 14, "bold")
        )
        title.pack(pady=(12, 4))

        subtitle = tk.Label(
            root,
            text="Single Node Configuration (models/*.gguf)",
            fg="#d2a8ff",
            bg="#0d1117",
            font=("Courier", 9)
        )
        subtitle.pack(pady=(0, 10))

        frame = tk.Frame(root, bg="#0d1117")
        frame.pack(padx=20, pady=5, fill=tk.BOTH, expand=True)

        self.fields = {}

        self.add_field(frame, "Human Symbiont Name:", "userName", self.contract_data.get("userName", ""))
        self.add_field(frame, "Memory Start Mode (c=continue, f=fresh):", "startMode", self.mem_data.get("startMode", "c"))
        self.add_field(frame, "Model Filename (.gguf):", "modelName", self.config_data.get("modelName", "LFM2.5-1.2B-Instruct-F16.gguf"))
        self.add_field(frame, "Context Size (per sequence):", "contextSize", self.config_data.get("contextSize", 8192))
        self.add_field(frame, "Base Temperature:", "temperature", self.config_data.get("temperature", 0.7))
        self.add_field(frame, "Top-P:", "topP", self.config_data.get("topP", 0.9))
        self.add_field(frame, "Top-K:", "topK", self.config_data.get("topK", 40))
        self.add_field(frame, "Repetition Penalty:", "repeatPenalty", self.config_data.get("repeatPenalty", 1.15))
        self.add_field(frame, "Max Tokens (-1 for uncapped):", "maxTokens", self.config_data.get("maxTokens", 2048))
        self.add_field(frame, "Chat History Limit (0=stateless):", "chatHistoryLimit", self.config_data.get("chatHistoryLimit", 0))

        save_btn = tk.Button(
            root,
            text="Save Configuration",
            bg="#30363d",
            fg="#3fb950",
            font=("Courier", 12, "bold"),
            activebackground="#238636",
            activeforeground="white",
            command=self.save_config
        )
        save_btn.pack(pady=15)

    def add_field(self, parent, label_text, key, value):
        row = tk.Frame(parent, bg="#0d1117")
        row.pack(fill=tk.X, pady=5)

        lbl = tk.Label(row, text=label_text, fg="#c9d1d9", bg="#0d1117", font=("Courier", 9))
        lbl.pack(side=tk.LEFT)

        entry = tk.Entry(
            row,
            bg="#161b22",
            fg="#58a6ff",
            insertbackground="#58a6ff",
            font=("Courier", 10),
            justify="center",
            width=30
        )
        entry.insert(0, str(value))
        entry.pack(side=tk.RIGHT, padx=(10, 0))

        self.fields[key] = entry

    def save_config(self):
        self.contract_data["userName"] = self.fields["userName"].get().strip()

        start_mode = self.fields["startMode"].get().strip().lower()
        if start_mode not in ("c", "f"):
            messagebox.showerror("Validation Error", "Memory Start Mode must be 'c' or 'f'.")
            return
        self.mem_data["startMode"] = start_mode

        model_name = self.fields["modelName"].get().strip()
        if not model_name:
            messagebox.showerror("Validation Error", "Model Filename cannot be empty.")
            return

        try:
            self.config_data["modelName"] = model_name
            self.config_data["contextSize"] = int(self.fields["contextSize"].get())
            self.config_data["temperature"] = float(self.fields["temperature"].get())
            self.config_data["topP"] = float(self.fields["topP"].get())
            self.config_data["topK"] = int(self.fields["topK"].get())
            self.config_data["repeatPenalty"] = float(self.fields["repeatPenalty"].get())
            self.config_data["maxTokens"] = int(self.fields["maxTokens"].get())
            self.config_data["chatHistoryLimit"] = int(self.fields["chatHistoryLimit"].get())
        except ValueError:
            messagebox.showerror("Validation Error", "Please ensure numeric fields contain valid numbers.")
            return

        c1 = save_json(CONFIG_PATH, self.config_data)
        c2 = save_json(CONTRACT_PATH, self.contract_data)
        c3 = save_json(MEMORY_CONFIG_PATH, self.mem_data)

        if c1 and c2 and c3:
            messagebox.showinfo(
                "Success",
                "Configuration safely written.\nRestart the server for changes to take effect."
            )
        else:
            messagebox.showerror("Error", "Failed to write one or more configuration files.")


if __name__ == "__main__":
    root = tk.Tk()
    app = ConfigApp(root)
    root.mainloop()