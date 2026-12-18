import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// FIX 1: Save directly inside the local 'data' folder to match geography.js and dictionary.js
const DATA_DIR = path.join(__dirname, 'data');

// Ensure the data directory exists
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DATASETS = [
    {
        name: "Dictionary (~80,000 words)",
        // FIX 2: Rename to match the expected 'dictionary_en.json' format in dictionary.js
        filename: "dictionary_en.json",
        url: "https://raw.githubusercontent.com/matthewreagan/WebstersEnglishDictionary/master/dictionary_compact.json"
    },
    {
        name: "Geography (~250 Countries/Territories)",
        filename: "countries.json",
        url: "https://cdn.jsdelivr.net/npm/world-countries@5.0.0/countries.json"
    }
];

async function downloadData() {
    console.log("Starting offline data download...\n");

    for (const dataset of DATASETS) {
        const filePath = path.join(DATA_DIR, dataset.filename);
        console.log(`Downloading ${dataset.name}...`);
        
        try {
            const response = await fetch(dataset.url);
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            
            const textData = await response.text();
            fs.writeFileSync(filePath, textData);
            
            console.log(`✅ Saved to ${dataset.filename} (${(textData.length / 1024 / 1024).toFixed(2)} MB)`);
        } catch (error) {
            console.error(`❌ Failed to download ${dataset.filename}: ${error.message}`);
        }
    }
    console.log("\nSetup complete! Your tools are now ready for 100% offline use.");
}

downloadData();