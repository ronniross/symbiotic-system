/**
 * 100% Production Ready Offline Multi-Language Dictionary
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dataDir = path.join(__dirname, 'data');

// We will store loaded languages here
let dictionaries = {};

// Helper to load a dictionary into memory if it exists
function loadDictionary(langCode) {
    if (dictionaries[langCode]) return true; // Already loaded

    const dictPath = path.join(dataDir, `dictionary_${langCode}.json`);
    
    try {
        if (fs.existsSync(dictPath)) {
            const rawData = fs.readFileSync(dictPath, 'utf8');
            dictionaries[langCode] = JSON.parse(rawData);
            return true;
        }
    } catch (e) {
        console.error(`Error loading dictionary for '${langCode}':`, e.message);
    }
    return false;
}

export function defineWord(word, language = 'en') {
    const lang = language.toLowerCase();
    const q = word.toLowerCase().trim();
    
    // Try to load the requested language
    if (!loadDictionary(lang)) {
        return `System Error: No offline dictionary found for language '${lang}'. Please download dictionary_${lang}.json.`;
    }

    const currentDict = dictionaries[lang];

    if (currentDict[q]) {
        return `Definition of ${q} (${lang}): ${currentDict[q]}`;
    }

    // Partial match if exact fails
    const possibleMatches = Object.keys(currentDict)
        .filter(k => k.startsWith(q))
        .slice(0, 5);

    if (possibleMatches.length > 0) {
        return `Word '${word}' not found exactly in ${lang}. Did you mean: ${possibleMatches.join(', ')}?`;
    }

    return `Word '${word}' not found in the ${lang} offline dictionary.`;
}