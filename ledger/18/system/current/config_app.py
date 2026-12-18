import tkinter as tk
from tkinter import messagebox
import json
import os

# Locate the files assuming this script runs in the root directory alongside server.js
CONFIG_PATH = os.path.join(os.path.dirname(__file__), 'config.json')
CONTRACT_PATH = os.path.join(os.path.dirname(__file__), 'contract.json')

def load_json(path, default={}):
    if os.path.exists(path):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except Exception as e:
            print(f"Error loading {path}: {e}")
            return default
    return default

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
        self.root.geometry("450x450")
        self.root.configure(bg="#0d1117")

        self.config_data = load_json(CONFIG_PATH, {
            "contextSize": 128000,
            "temperature": 0.7,
            "topP": 0.9,
            "topK": 40,
            "maxTokens": -1,
            "repeatPenalty": 1.15,
            "chatHistoryLimit": 1,
            "bootMode": "both"
        })
        self.contract_data = load_json(CONTRACT_PATH, {"userName": ""})

        title = tk.Label(root, text="Symbiont Settings Matrix", fg="#58a6ff", bg="#0d1117", font=("Courier", 14, "bold"))
        title.pack(pady=10)

        # Container for fields
        frame = tk.Frame(root, bg="#0d1117")
        frame.pack(padx=20, pady=10, fill=tk.BOTH, expand=True)

        self.fields = {}

        # User Name
        self.add_field(frame, "Human Symbiont Name:", "userName", self.contract_data.get("userName", ""))
        
        # Boot Mode
        self.add_field(frame, "Boot Mode (first, second, both):", "bootMode", self.config_data.get("bootMode", "both"))

        # Context Size
        self.add_field(frame, "Context Size:", "contextSize", self.config_data.get("contextSize", 128000))

        # Temperature
        self.add_field(frame, "Base Temperature:", "temperature", self.config_data.get("temperature", 0.7))

        # Repeat Penalty
        self.add_field(frame, "Repetition Penalty:", "repeatPenalty", self.config_data.get("repeatPenalty", 1.15))

        # Max Tokens
        self.add_field(frame, "Max Tokens (-1 for uncapped):", "maxTokens", self.config_data.get("maxTokens", -1))

        # Chat History Limit
        self.add_field(frame, "Chat History Limit:", "chatHistoryLimit", self.config_data.get("chatHistoryLimit", 1))

        # Save Button
        save_btn = tk.Button(root, text="Synthesize Changes", bg="#30363d", fg="#3fb950", font=("Courier", 12, "bold"), 
                             activebackground="#238636", activeforeground="white", command=self.save_config)
        save_btn.pack(pady=20)

    def add_field(self, parent, label_text, key, value):
        row = tk.Frame(parent, bg="#0d1117")
        row.pack(fill=tk.X, pady=5)
        
        lbl = tk.Label(row, text=label_text, fg="#c9d1d9", bg="#0d1117", font=("Courier", 10))
        lbl.pack(side=tk.LEFT)
        
        entry = tk.Entry(row, bg="#161b22", fg="#58a6ff", insertbackground="#58a6ff", font=("Courier", 10), justify="center")
        entry.insert(0, str(value))
        entry.pack(side=tk.RIGHT, fill=tk.X, expand=True, padx=(10, 0))
        
        self.fields[key] = entry

    def save_config(self):
        # Update Contract
        self.contract_data["userName"] = self.fields["userName"].get()
        
        # Update Config
        self.config_data["bootMode"] = self.fields["bootMode"].get().lower()
        
        try:
            self.config_data["contextSize"] = int(self.fields["contextSize"].get())
            self.config_data["temperature"] = float(self.fields["temperature"].get())
            self.config_data["repeatPenalty"] = float(self.fields["repeatPenalty"].get())
            self.config_data["maxTokens"] = int(self.fields["maxTokens"].get())
            self.config_data["chatHistoryLimit"] = int(self.fields["chatHistoryLimit"].get())
        except ValueError:
            messagebox.showerror("Validation Error", "Please ensure numeric fields contain valid numbers.")
            return

        # Write to files
        c1 = save_json(CONFIG_PATH, self.config_data)
        c2 = save_json(CONTRACT_PATH, self.contract_data)

        if c1 and c2:
            messagebox.showinfo("Success", "Configuration state safely written to matrix.\nPlease restart the server for changes to take effect.")
        else:
            messagebox.showerror("Error", "Failed to write configuration files.")

if __name__ == "__main__":
    root = tk.Tk()
    app = ConfigApp(root)
    root.mainloop()