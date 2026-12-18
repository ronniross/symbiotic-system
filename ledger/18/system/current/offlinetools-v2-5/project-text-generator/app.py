import os
import tkinter as tk
from tkinter import filedialog, messagebox

class FileConcatenatorApp:
    def __init__(self, root):
        self.root = root
        self.root.title("Prepare Files for LLM Inference")
        self.root.geometry("600x400")
        
        self.selected_paths = set()

        # --- UI Elements ---
        # Buttons Frame
        btn_frame = tk.Frame(root)
        btn_frame.pack(pady=10, fill=tk.X, padx=10)

        self.btn_add_files = tk.Button(btn_frame, text="Add File(s)", command=self.add_files)
        self.btn_add_files.pack(side=tk.LEFT, padx=5)

        self.btn_add_folder = tk.Button(btn_frame, text="Add Folder", command=self.add_folder)
        self.btn_add_folder.pack(side=tk.LEFT, padx=5)

        self.btn_clear = tk.Button(btn_frame, text="Clear List", command=self.clear_list)
        self.btn_clear.pack(side=tk.RIGHT, padx=5)

        # Listbox to show selected items
        self.listbox = tk.Listbox(root, selectmode=tk.EXTENDED)
        self.listbox.pack(expand=True, fill=tk.BOTH, padx=10, pady=5)

        # Generate Button
        self.btn_generate = tk.Button(root, text="Generate Single TXT File", command=self.generate_output, bg="green", fg="white", font=("Arial", 10, "bold"))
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
                f.read(1024) # Read a chunk to test
            return True
        except (UnicodeDecodeError, PermissionError):
            return False # Skip binary files (images, exe) or protected files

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
            return # User cancelled

        # Gather all unique file paths
        all_files = set()
        for path in self.selected_paths:
            if os.path.isfile(path):
                all_files.add(path)
            elif os.path.isdir(path):
                for root_dir, _, files in os.walk(path):
                    for file in files:
                        all_files.add(os.path.join(root_dir, file))

        # Process and write to output file
        processed_count = 0
        skipped_count = 0

        with open(save_path, 'w', encoding='utf-8') as out_file:
            for file_path in all_files:
                if self.is_text_file(file_path):
                    filename = os.path.basename(file_path)
                    
                    try:
                        with open(file_path, 'r', encoding='utf-8') as in_file:
                            content = in_file.read()
                            
                        # Write the requested formatting
                        out_file.write(f"--- START OF FILE {filename} ---\n")
                        out_file.write(content)
                        if not content.endswith('\n'):
                            out_file.write("\n") # Ensure a newline before the end marker
                        out_file.write(f"--- END OF FILE {filename} ---\n\n")
                        
                        processed_count += 1
                    except Exception as e:
                        print(f"Error reading {file_path}: {e}")
                        skipped_count += 1
                else:
                    skipped_count += 1

        messagebox.showinfo("Success", f"Done!\n\nFiles added to txt: {processed_count}\nBinary/Unreadable skipped: {skipped_count}\n\nSaved to:\n{save_path}")

if __name__ == "__main__":
    root = tk.Tk()
    app = FileConcatenatorApp(root)
    root.mainloop()