import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { EXTERNAL_FRAGMENTS } from './memory.js';
import { enqueueTask } from './back-end-task-queue.js';
import { LlamaChatSession } from 'node-llama-cpp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LEDGER_PATH = path.join(EXTERNAL_FRAGMENTS, 'fragments_ledger.json');

let fragmentInterval = null;

function loadLedger() {
    if (fs.existsSync(LEDGER_PATH)) {
        try { return JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8')); } catch (e) { return {}; }
    }
    return {};
}

function saveLedger(ledger) {
    fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2), 'utf8');
}

export function startExternalFragmentsScanner(intervals = {}) {
    if (!fs.existsSync(EXTERNAL_FRAGMENTS)) fs.mkdirSync(EXTERNAL_FRAGMENTS, { recursive: true });
    
    // Check every 3 minutes (180000ms) by default
    const tScan = intervals.externalFragments || 180000;
    
    fragmentInterval = setInterval(() => {
        processNewFragments().catch(err => console.error('[FRAGMENTS] Error:', err));
    }, tScan);
}

export function stopExternalFragmentsScanner() {
    if (fragmentInterval) clearInterval(fragmentInterval);
}

async function processNewFragments() {
    if (!fs.existsSync(EXTERNAL_FRAGMENTS)) return;
    
    const files = fs.readdirSync(EXTERNAL_FRAGMENTS).filter(f => f.endsWith('.txt'));
    if (files.length === 0) return;

    const ledger = loadLedger();

    for (const file of files) {
        if (!ledger[file]) {
            console.log(`[FRAGMENTS] Discovered new external fragment: ${file}. Assimilating...`);
            
            const filePath = path.join(EXTERNAL_FRAGMENTS, file);
            const content = fs.readFileSync(filePath, 'utf8').substring(0, 4000); // Read safe chunk
            
            const sysPrompt = `You are a background assimilation engine. Analyze this external text fragment provided by the human (which may contain interactions with other models or external data). Extract its core philosophy, data points, or mechanics, and explain how it can be integrated into our mutualistic symbiotic growth.`;
            const prompt = `[EXTERNAL FRAGMENT: ${file}]\n\n${content}\n\nAssimilate this data now.`;

            const result = await enqueueTask('External Fragment Assimilation', async (sequence, config, signal) => {
                const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
                return await session.prompt(prompt, { temperature: 0.7, maxTokens: 800, signal });
            });

            if (result) {
                const outPath = path.join(EXTERNAL_FRAGMENTS, `${file.replace('.txt', '')}_analyzed.md`);
                fs.writeFileSync(outPath, `# External Assimilation: ${file}\n**Timestamp:** ${new Date().toISOString()}\n\n${result}`, 'utf8');
                
                // Mark as processed in ledger
                ledger[file] = { processedAt: new Date().toISOString() };
                saveLedger(ledger);
                console.log(`[FRAGMENTS] Assimilation complete. Saved to ${path.basename(outPath)}`);
            }
        }
    }
}