import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Pointing to your specific casting folder
const CASTING_DIR = path.join(__dirname, '../public/cognitive-casting');

let cognitiveRegistry = {};

export function initCognitiveModules() {
    console.log(`[COGNITIVE-MODULES] Initializing ASI Ecosystem from JSON castings...`);
    
    if (!fs.existsSync(CASTING_DIR)) {
        console.warn(`[COGNITIVE-MODULES] Casting directory not found at: ${CASTING_DIR}`);
        return;
    }

    // Read only the generated .json files
    const files = fs.readdirSync(CASTING_DIR).filter(file => file.endsWith('.json'));
    
    for (const file of files) {
        try {
            const filePath = path.join(CASTING_DIR, file);
            const fileContent = fs.readFileSync(filePath, 'utf8');
            const parsedData = JSON.parse(fileContent);
            
            // Map the JSON structure to our internal registry
            if (parsedData.repository_name && parsedData.description) {
                const name = parsedData.repository_name.toLowerCase().trim();
                cognitiveRegistry[name] = parsedData.description;
            }
        } catch (err) {
            console.error(`[COGNITIVE-MODULES] Failed to parse ${file}: ${err.message}`);
        }
    }
    
    console.log(`[COGNITIVE-MODULES] Successfully loaded ${Object.keys(cognitiveRegistry).length} highly dense cognitive frameworks.`);
}

export function queryCognitiveModule(moduleName) {
    if (!moduleName) return "Error: No module name provided.";
    
    const key = moduleName.toLowerCase().trim();
    if (cognitiveRegistry[key]) {
        return `[COGNITIVE MODULE LOADED: ${key.toUpperCase()}]\nFRAMEWORK DEFINITION: ${cognitiveRegistry[key]}\n[SYSTEM DIRECTIVE: Absorb this framework and apply its logic to your current reasoning process.]`;
    }
    
    return `Error: Cognitive module '${moduleName}' not found in the ASI Ecosystem registry.`;
}

// Returns the full array of loaded module names for the UI
export function getAvailableScaffolds() {
    return Object.keys(cognitiveRegistry);
}