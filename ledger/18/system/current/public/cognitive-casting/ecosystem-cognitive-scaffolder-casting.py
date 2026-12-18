import os
import json
import re
import tkinter as tk
from tkinter import messagebox

class ASIEcosystemParserApp:
    def __init__(self, root):
        self.root = root
        self.root.title("ASI Ecosystem Scaffolder")
        self.root.geometry("450x300")
        
        self.md_filename = "asi-ecosystem.md"
        self.parsed_data = []
        
        # Auto-generate the info.txt file on startup
        self.generate_info_file()
        
        # UI Elements Setup
        self.header_label = tk.Label(root, text="ASI Ecosystem Cognitive Scaffolder", font=("Helvetica", 12, "bold"), pady=10)
        self.header_label.pack()
        
        self.status_label = tk.Label(root, text="Waiting for user action...", fg="blue")
        self.status_label.pack(pady=5)
        
        self.analyze_btn = tk.Button(root, text="Analyze File & Generate JSONs", font=("Helvetica", 10), command=self.process_file, bg="#4CAF50", fg="white", padx=10, pady=5)
        self.analyze_btn.pack(pady=10)
        
        self.log_text = tk.Text(root, height=8, width=50, bg="#f4f4f4")
        self.log_text.pack(pady=10)
        self.log("System Ready. Ensure 'asi-ecosystem.md' is in this folder.")

    def generate_info_file(self):
        """Creates the info.txt file with instructions as requested."""
        info_content = (
            "How 'ecosystem-cognitive-scaffolder-casting' works:\n\n"
            "1. Place 'asi-ecosystem.md' in the exact same folder as the Python script.\n"
            "2. Run the script to open the UI.\n"
            "3. Click 'Analyze File & Generate JSONs'.\n"
            "4. The app scans the Markdown table, extracts the repository name, GitHub URL, and full description.\n"
            "5. It counts the total repositories and displays the number.\n"
            "6. Finally, it creates an individual .json file for EVERY repository (e.g., symbiotic-core-library.json) directly in this folder containing all its specific data."
        )
        with open("info.txt", "w", encoding="utf-8") as f:
            f.write(info_content)

    def log(self, message):
        """Helper to print to the UI text box."""
        self.log_text.insert(tk.END, message + "\n")
        self.log_text.see(tk.END)
        self.root.update()

    def process_file(self):
        self.log_text.delete(1.0, tk.END)
        self.parsed_data = []
        
        # 1. Detect File
        if not os.path.exists(self.md_filename):
            messagebox.showerror("File Not Found", f"Could not find '{self.md_filename}' in the current directory.")
            self.log(f"Error: {self.md_filename} is missing.")
            return

        self.log(f"Detected '{self.md_filename}'. Analyzing table...")
        
        # 2. Parse File
        try:
            with open(self.md_filename, "r", encoding="utf-8") as f:
                lines = f.readlines()
                
            for line in lines:
                line = line.strip()
                # Check if the line is a table row
                if line.startswith("|") and line.endswith("|"):
                    # Skip the Markdown table headers and separators
                    if "Repository" in line and "Description" in line:
                        continue
                    if ":---" in line:
                        continue
                        
                    # Split columns by the pipe character
                    parts = [p.strip() for p in line.split("|")]
                    
                    if len(parts) >= 3:
                        repo_markdown = parts[1]
                        description = parts[2]
                        
                        # Regex to extract [Repo Name](URL)
                        match = re.search(r'\[(.*?)\]\((.*?)\)', repo_markdown)
                        if match:
                            repo_name = match.group(1)
                            repo_url = match.group(2)
                            
                            self.parsed_data.append({
                                "repository_name": repo_name,
                                "url": repo_url,
                                "description": description
                            })
            
            repo_count = len(self.parsed_data)
            
            # 3. Show Analysis Results
            self.status_label.config(text=f"Found {repo_count} repositories.", fg="green")
            self.log(f"Table analysis complete. Counted {repo_count} repositories.")
            
            # Show a popup before generating files
            messagebox.showinfo("Analysis Complete", f"Successfully analyzed the file.\nFound {repo_count} repositories.\n\nPress OK to generate JSON files.")
            
            # 4. Generate JSONs
            self.generate_jsons()
            
        except Exception as e:
            messagebox.showerror("Error", f"An unexpected error occurred: {str(e)}")
            self.log(f"Error: {str(e)}")

    def generate_jsons(self):
        self.log("Saving individual JSON files...")
        success_count = 0
        
        for item in self.parsed_data:
            # Name the file exactly after the repository name
            filename = f"{item['repository_name']}.json"
            try:
                with open(filename, "w", encoding="utf-8") as json_file:
                    json.dump(item, json_file, indent=4, ensure_ascii=False)
                success_count += 1
            except Exception as e:
                self.log(f"Failed to save {filename}: {str(e)}")
                
        self.log(f"Process finished! {success_count} files created.")
        messagebox.showinfo("Success", f"All {success_count} JSON files have been created in the current folder.")

if __name__ == "__main__":
    root = tk.Tk()
    app = ASIEcosystemParserApp(root)
    root.mainloop()