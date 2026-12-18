import os
import tkinter as tk
from tkinter import filedialog, messagebox

# Folders you might want to ignore (like node_modules or .git) so the file doesn't get too massive
IGNORE_FOLDERS = {'.git', 'node_modules', '__pycache__', '.venv'}

def generate_tree(dir_path, prefix=""):
    """Recursively generates a tree structure of the directory."""
    tree_str = ""
    
    try:
        # Get all items in the directory
        items = os.listdir(dir_path)
    except PermissionError:
        return tree_str + prefix + "└── [Access Denied]\n"

    # Separate folders and files to list folders first
    folders = []
    files = []
    for item in sorted(items):
        if os.path.isdir(os.path.join(dir_path, item)):
            if item not in IGNORE_FOLDERS:
                folders.append(item)
        else:
            files.append(item)
            
    sorted_items = folders + files
    count = len(sorted_items)

    for i, item in enumerate(sorted_items):
        is_last = (i == count - 1)
        item_path = os.path.join(dir_path, item)

        # Choose the right branch characters
        pointer = "└── " if is_last else "├── "
        tree_str += prefix + pointer + item + "\n"

        # If it's a folder, recursively call this function
        if os.path.isdir(item_path):
            extension = "    " if is_last else "│   "
            tree_str += generate_tree(item_path, prefix + extension)

    return tree_str

def main():
    # Hide the main tkinter window
    root = tk.Tk()
    root.withdraw()

    # Prompt user to select a folder
    print("Please select a folder from the popup dialog...")
    selected_folder = filedialog.askdirectory(title="Select Folder to Map")

    if not selected_folder:
        print("No folder selected. Exiting.")
        return

    print(f"Generating tree for: {selected_folder}")
    
    # Create the top level of the tree
    folder_name = os.path.basename(selected_folder)
    if not folder_name:  # Handles edge case of selecting a root drive (e.g., C:\)
        folder_name = selected_folder
        
    tree_output = folder_name + "\n"
    tree_output += generate_tree(selected_folder)

    # Prompt user where to save the generated txt file
    save_path = filedialog.asksaveasfilename(
        defaultextension=".txt",
        initialfile=f"{folder_name}_tree.txt",
        title="Save Tree Output As",
        filetypes=[("Text Files", "*.txt")]
    )

    if save_path:
        # Save with utf-8 encoding so the tree lines (├──, └──) render correctly
        with open(save_path, "w", encoding="utf-8") as f:
            f.write(tree_output)
        
        print(f"Success! Saved to {save_path}")
        messagebox.showinfo("Success", f"Directory tree saved to:\n{save_path}")
    else:
        print("Save cancelled. Exiting.")

if __name__ == "__main__":
    main()