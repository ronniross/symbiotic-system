/**
 * 100% Production Ready Offline Geography Database
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// PATH: Looks in the same folder for /data/countries.json
const geoPath = path.join(__dirname, 'data', 'countries.json');

let geographyData = [];

// Load the JSON file into memory securely on startup
try {
    if (fs.existsSync(geoPath)) {
        const rawData = fs.readFileSync(geoPath, 'utf8');
        geographyData = JSON.parse(rawData);
    } else {
        console.warn("⚠️ Geography data not found. Run 'node setup-data.js' first.");
    }
} catch (e) {
    console.error("Geography Load Error:", e.message);
}

export function lookupGeography(query) {
    if (geographyData.length === 0) {
        return "System Error: Offline geography file is missing.";
    }

    const q = query.toLowerCase().trim();

    for (const country of geographyData) {
        const commonName = country.name?.common?.toLowerCase() || "";
        const officialName = country.name?.official?.toLowerCase() || "";
        const capital = country.capital?.[0]?.toLowerCase() || "";

        if (commonName === q || officialName === q || capital === q) {
            
            const cName = country.name.common;
            const cCap = country.capital ? country.capital[0] : "No capital";
            const region = `${country.subregion || country.region}`;
            const pop = country.population ? country.population.toLocaleString() : "Unknown";
            const area = country.area ? `${country.area.toLocaleString()} km²` : "Unknown";
            
            let currencies = "Unknown";
            if (country.currencies) {
                currencies = Object.values(country.currencies)
                    .map(c => `${c.name} (${c.symbol})`)
                    .join(", ");
            }

            return `Geography Fact: ${cName} is located in ${region}. ` +
                   `Its capital is ${cCap}. ` +
                   `It has a population of ~${pop}, an area of ${area}, ` +
                   `and uses the currency: ${currencies}.`;
        }
    }

    return `Geography data for '${query}' not found. Check your spelling or ensure it is a Country or Capital city.`;
}