import os
import tkinter as tk
from tkinter import ttk, filedialog, messagebox

# --- Symbols for Checkboxes ---
SYM_CHECKED = "☑"
SYM_UNCHECKED = "☐"
SYM_PARTIAL = "■"  # Changed to a solid square to clearly distinguish from UNCHECKED

# Folders to skip entirely (prevents the app from freezing on massive directories)
IGNORE_FOLDERS = {'.git', 'node_modules', '__pycache__', '.venv', 'venv', 'env', '.idea', '.vscode'}

class DirectoryMapperApp(tk.Tk):
    def __init__(self):
        super().__init__()
        self.title("Directory Tree Mapper")
        self.geometry("800x600")
        
        # --- Data Storage ---
        self.check_states = {} # item_id -> "CHECKED", "UNCHECKED", "PARTIAL"
        self.item_names = {}   # item_id -> string (folder/file name)
        self.item_types = {}   # item_id -> "folder" or "file"
        self.root_id = None
        
        self.setup_ui()

    def setup_ui(self):
        # Top Buttons Frame
        btn_frame = tk.Frame(self)
        btn_frame.pack(fill=tk.X, pady=10, padx=10)
        
        self.btn_select = tk.Button(btn_frame, text="1. Select Folder", command=self.select_folder, width=15)
        self.btn_select.pack(side=tk.LEFT, padx=5)
        
        self.btn_generate = tk.Button(btn_frame, text="2. Generate TXT", command=self.generate_txt, state=tk.DISABLED, width=15)
        self.btn_generate.pack(side=tk.LEFT, padx=5)
        
        self.lbl_status = tk.Label(btn_frame, text="Please select a folder to begin.", fg="gray")
        self.lbl_status.pack(side=tk.LEFT, padx=10)
        
        # UI Legend
        lbl_legend = tk.Label(btn_frame, text=f"Legend:   {SYM_CHECKED} Checked   |   {SYM_PARTIAL} Partial   |   {SYM_UNCHECKED} Unchecked", fg="#555")
        lbl_legend.pack(side=tk.RIGHT, padx=10)

        # Treeview Frame (with X and Y Scrollbars)
        tree_frame = tk.Frame(self)
        tree_frame.pack(fill=tk.BOTH, expand=True, padx=10, pady=5)
        
        yscrollbar = ttk.Scrollbar(tree_frame, orient=tk.VERTICAL)
        yscrollbar.pack(side=tk.RIGHT, fill=tk.Y)
        
        xscrollbar = ttk.Scrollbar(tree_frame, orient=tk.HORIZONTAL)
        xscrollbar.pack(side=tk.BOTTOM, fill=tk.X)
        
        self.tree = ttk.Treeview(tree_frame, yscrollcommand=yscrollbar.set, xscrollcommand=xscrollbar.set, show="tree")
        self.tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        
        yscrollbar.config(command=self.tree.yview)
        xscrollbar.config(command=self.tree.xview)
        
        # Bind Click Event
        self.tree.bind("<ButtonRelease-1>", self.on_tree_click)

    def select_folder(self):
        folder_path = filedialog.askdirectory(title="Select Folder to Map")
        if not folder_path:
            return
            
        self.lbl_status.config(text="Loading directory...", fg="blue")
        self.update() # Force UI refresh
        
        # Clear existing data
        self.tree.delete(*self.tree.get_children())
        self.check_states.clear()
        self.item_names.clear()
        self.item_types.clear()
        
        # Add root node
        folder_name = os.path.basename(folder_path) or folder_path
        self.root_id = self.tree.insert("", "end", text=f"{SYM_CHECKED} {folder_name}", open=True)
        self.item_names[self.root_id] = folder_name
        self.item_types[self.root_id] = "folder"
        self.check_states[self.root_id] = "CHECKED"
        
        # Populate recursively
        self.populate_tree(self.root_id, folder_path)
        
        self.btn_generate.config(state=tk.NORMAL)
        self.lbl_status.config(text=f"Loaded: {folder_name}", fg="green")

    def populate_tree(self, parent_id, parent_path):
        try:
            items = os.listdir(parent_path)
        except OSError:
            return # Skip folders with permission errors or that are unreadable
            
        folders, files = [], []
        for item in items:
            full_path = os.path.join(parent_path, item)
            if os.path.isdir(full_path):
                if item not in IGNORE_FOLDERS:
                    folders.append(item)
            else:
                files.append(item)
                
        # Insert folders first, then files
        for f in sorted(folders):
            self.insert_item(parent_id, f, "folder", os.path.join(parent_path, f))
        for f in sorted(files):
            self.insert_item(parent_id, f, "file", None)

    def insert_item(self, parent_id, name, item_type, path):
        item_id = self.tree.insert(parent_id, "end", text=f"{SYM_CHECKED} {name}")
        self.item_names[item_id] = name
        self.item_types[item_id] = item_type
        self.check_states[item_id] = "CHECKED"
        
        if item_type == "folder" and path:
            self.populate_tree(item_id, path)

    def on_tree_click(self, event):
        item_id = self.tree.identify_row(event.y)
        if not item_id:
            return
            
        # Robustly ignore clicks on the expand/collapse arrow across all OS themes
        element = self.tree.identify_element(event.x, event.y)
        if "indicator" in element:
            return
            
        self.toggle_item(item_id)

    def toggle_item(self, item_id):
        current_state = self.check_states[item_id]
        
        # If it's checked, uncheck it. If it's unchecked or partial, check it.
        new_state = "UNCHECKED" if current_state == "CHECKED" else "CHECKED"
        
        # 1. Cascade logic Downwards (to all children)
        self.set_state_down(item_id, new_state)
        
        # 2. Cascade logic Upwards (update parents based on children's new states)
        self.update_parents_up(item_id)

    def set_state_down(self, item_id, state):
        self.check_states[item_id] = state
        self.update_item_text(item_id)
        for child in self.tree.get_children(item_id):
            self.set_state_down(child, state)

    def update_parents_up(self, item_id):
        parent = self.tree.parent(item_id)
        if not parent:
            return
            
        children = self.tree.get_children(parent)
        states = [self.check_states[c] for c in children]
        
        if all(s == "CHECKED" for s in states):
            self.check_states[parent] = "CHECKED"
        elif all(s == "UNCHECKED" for s in states):
            self.check_states[parent] = "UNCHECKED"
        else:
            self.check_states[parent] = "PARTIAL"
            
        self.update_item_text(parent)
        self.update_parents_up(parent) # Recurse up the tree

    def update_item_text(self, item_id):
        state = self.check_states[item_id]
        if state == "CHECKED":
            sym = SYM_CHECKED
        elif state == "UNCHECKED":
            sym = SYM_UNCHECKED
        else:
            sym = SYM_PARTIAL
            
        self.tree.item(item_id, text=f"{sym} {self.item_names[item_id]}")

    def generate_txt(self):
        if self.check_states.get(self.root_id) == "UNCHECKED":
            messagebox.showwarning("Warning", "The root folder is completely unchecked!")
            return
            
        # Build the string
        tree_output = self.item_names[self.root_id] + "\n"
        tree_output += self.build_tree_string(self.root_id)
        
        # Prompt Save Location
        save_path = filedialog.asksaveasfilename(
            defaultextension=".txt",
            initialfile=f"{self.item_names[self.root_id]}_tree.txt",
            title="Save Tree Output As",
            filetypes=[("Text Files", "*.txt")]
        )
        
        if save_path:
            with open(save_path, "w", encoding="utf-8") as f:
                f.write(tree_output)
            messagebox.showinfo("Success", f"Tree successfully saved to:\n{save_path}")

    def build_tree_string(self, item_id, prefix=""):
        tree_str = ""
        children = self.tree.get_children(item_id)
        
        # Filter: only process children that are CHECKED or PARTIAL
        valid_children = [c for c in children if self.check_states[c] in ("CHECKED", "PARTIAL")]
        
        # Sort folders first, then files
        folders = [c for c in valid_children if self.item_types[c] == "folder"]
        files = [c for c in valid_children if self.item_types[c] == "file"]
        sorted_children = folders + files
        
        count = len(sorted_children)
        for i, child in enumerate(sorted_children):
            is_last = (i == count - 1)
            pointer = "└── " if is_last else "├── "
            
            name = self.item_names[child]
            tree_str += prefix + pointer + name + "\n"
            
            if self.item_types[child] == "folder":
                extension = "    " if is_last else "│   "
                tree_str += self.build_tree_string(child, prefix + extension)
                
        return tree_str

if __name__ == "__main__":
    app = DirectoryMapperApp()
    app.mainloop()