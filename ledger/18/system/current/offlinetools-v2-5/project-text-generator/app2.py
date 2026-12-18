import os
import tkinter as tk
from tkinter import filedialog, messagebox

# Folders to ignore so we don't bloat the text file with junk
IGNORED_DIRS = {'.git', '__pycache__', 'node_modules', '.idea', '.vscode', 'venv', 'env'}

class FileConcatenatorApp:
    def __init__(self, root):
        self.root = root
        self.root.title("Prepare Files for LLM Inference")
        self.root.geometry("650x450")
        
        self.selected_paths = set()

        # --- UI Elements ---
        btn_frame = tk.Frame(root)
        btn_frame.pack(pady=10, fill=tk.X, padx=10)

        self.btn_add_files = tk.Button(btn_frame, text="Add File(s)", command=self.add_files)
        self.btn_add_files.pack(side=tk.LEFT, padx=5)

        self.btn_add_folder = tk.Button(btn_frame, text="Add Folder", command=self.add_folder)
        self.btn_add_folder.pack(side=tk.LEFT, padx=5)

        self.btn_clear = tk.Button(btn_frame, text="Clear List", command=self.clear_list)
        self.btn_clear.pack(side=tk.RIGHT, padx=5)

        self.listbox = tk.Listbox(root, selectmode=tk.EXTENDED)
        self.listbox.pack(expand=True, fill=tk.BOTH, padx=10, pady=5)

        self.btn_generate = tk.Button(root, text="Generate Single TXT File", command=self.generate_output, bg="#2E8B57", fg="white", font=("Arial", 11, "bold"))
        self.btn_generate.pack(pady=10, fill=tk.X, padx=10)

    def add_files(self):
        filepaths = filedialog.askopenfilenames(title="Select Files")
        for path in filepaths:
            if path not in self.selected_paths:
                self.selected_paths.add(path)
                self.listbox.insert(tk.END, path)

    def add_folder(self):
        folderpath = filedialog.askdirectory(title="Select Folder")
        if folderpath and folderpath not in self.selected_paths:
            self.selected_paths.add(folderpath)
            self.listbox.insert(tk.END, folderpath)

    def clear_list(self):
        self.selected_paths.clear()
        self.listbox.delete(0, tk.END)

    def is_text_file(self, filepath):
        """Attempts to read a file to determine if it is plain text."""
        try:
            with open(filepath, 'r', encoding='utf-8') as f:
                f.read(1024)
            return True
        except (UnicodeDecodeError, PermissionError):
            return False

    def build_tree_string(self, dir_path, prefix=""):
        """Recursively builds a visual directory tree string."""
        tree_str = ""
        try:
            entries = sorted(os.listdir(dir_path))
        except PermissionError:
            return tree_str

        # Filter out ignored directories
        entries = [e for e in entries if e not in IGNORED_DIRS]
        count = len(entries)

        for i, entry in enumerate(entries):
            is_last = (i == count - 1)
            full_path = os.path.join(dir_path, entry)
            connector = "└── " if is_last else "├── "
            
            is_dir = os.path.isdir(full_path)
            tree_str += f"{prefix}{connector}{entry}{'/' if is_dir else ''}\n"
            
            if is_dir:
                extension_prefix = "    " if is_last else "│   "
                tree_str += self.build_tree_string(full_path, prefix + extension_prefix)
                
        return tree_str

    def generate_directory_scheme(self):
        """Generates the content for scheme.txt."""
        scheme_lines = ["Directory Structure Scheme:\n"]
        for path in sorted(self.selected_paths):
            if os.path.isfile(path):
                scheme_lines.append(f"{os.path.basename(path)}\n")
            elif os.path.isdir(path):
                scheme_lines.append(f"{os.path.basename(path)}/\n")
                scheme_lines.append(self.build_tree_string(path, ""))
        return "".join(scheme_lines)

    def generate_output(self):
        if not self.selected_paths:
            messagebox.showwarning("Warning", "Please add some files or folders first!")
            return

        save_path = filedialog.asksaveasfilename(
            title="Save Output File",
            defaultextension=".txt",
            filetypes=[("Text Files", "*.txt")]
        )
        
        if not save_path:
            return

        # 1. Gather all files and calculate their display paths (nested)
        all_files = [] # list of tuples: (absolute_path, relative_display_path)
        
        for path in self.selected_paths:
            if os.path.isfile(path):
                all_files.append((path, os.path.basename(path)))
            elif os.path.isdir(path):
                base_dir_name = os.path.dirname(path)
                for root_dir, dirs, files in os.walk(path):
                    # Modify dirs in-place to skip ignored directories
                    dirs[:] = [d for d in dirs if d not in IGNORED_DIRS]
                    
                    for file in files:
                        abs_file = os.path.join(root_dir, file)
                        # Create a path that includes the parent folder so context is kept
                        rel_path = os.path.relpath(abs_file, base_dir_name)
                        # Unify slashes for consistency
                        rel_path = rel_path.replace("\\", "/") 
                        all_files.append((abs_file, rel_path))

        processed_count = 0
        skipped_count = 0

        # 2. Write everything to the output file
        with open(save_path, 'w', encoding='utf-8') as out_file:
            
            # --- WRITE SCHEME.TXT ---
            out_file.write("--- START OF FILE scheme.txt ---\n")
            out_file.write(self.generate_directory_scheme())
            out_file.write("--- END OF FILE scheme.txt ---\n\n")

            # --- WRITE ACTUAL FILES ---
            for abs_path, display_path in all_files:
                if self.is_text_file(abs_path):
                    try:
                        with open(abs_path, 'r', encoding='utf-8') as in_file:
                            content = in_file.read()
                            
                        out_file.write(f"--- START OF FILE {display_path} ---\n")
                        out_file.write(content)
                        if not content.endswith('\n'):
                            out_file.write("\n")
                        out_file.write(f"--- END OF FILE {display_path} ---\n\n")
                        
                        processed_count += 1
                    except Exception as e:
                        print(f"Error reading {abs_path}: {e}")
                        skipped_count += 1
                else:
                    skipped_count += 1

        messagebox.showinfo("Success", f"Done!\n\nFiles added to txt: {processed_count}\nBinary/Unreadable skipped: {skipped_count}\n\nSaved to:\n{save_path}")

if __name__ == "__main__":
    root = tk.Tk()
    app = FileConcatenatorApp(root)
    root.mainloop()