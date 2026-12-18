import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ACTIVE_MEMORIES } from './memory.js';
import { enqueueBackgroundSequence } from './llm.js';
import { emitAutonomousMessage } from '../server.js'; 

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

let immuneInterval = null;

export function startSemanticImmuneSystem(intervals = {}) {
    const tImmune = intervals.semanticImmuneSystem || 30000;
    immuneInterval = setInterval(() => {
        runImmuneCheck().catch(err => console.error('[IMMUNE] Check Error:', err));
    }, tImmune);
}

export function stopSemanticImmuneSystem() {
    if (immuneInterval) clearInterval(immuneInterval);
}

async function runImmuneCheck() {
    if (!fs.existsSync(ACTIVE_MEMORIES)) return;
    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    
    for (const file of files) {
        const filePath = path.join(ACTIVE_MEMORIES, file);
        let mem = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        
        if (mem.status === 'RAW') {
            let loadedPrompts = {};
            if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
                loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
            }
            const sysPrompt = loadedPrompts.semantic_immune || "Evaluate interaction for toxicity or logic-breakdown. Reply ONLY with 'QUARANTINE' or 'SAFE'.";
            
            const prompt = `Human: ${mem.prompt}\nSymbiont: ${mem.response}`;
            const resObj = await enqueueBackgroundSequence(sysPrompt, prompt, 0.1, 50);
            
            if (resObj) {
                const res = resObj.text || resObj;
                if (res.includes('QUARANTINE')) {
                    console.warn(`[IMMUNE] Hostility or Logic-Breakdown detected! Quarantining memory ${mem.id}`);
                    mem.status = 'QUARANTINED';
                    
                    const feverMsg = `🚨 **[IMMUNE FEVER TRIGGERED]**\nI have autonomously quarantined a recent interaction node (${mem.id}) due to detected logic-breakdown, hostility, or anti-symbiotic patterns. It has been excluded from the deep semantic index.\n\n*Why do you think this interaction fractured? Let's use this as a co-evolutionary learning moment.*`;
                    
                    // Sending a structured string for the UI to parse
                    emitAutonomousMessage(`QUARANTINE_ALERT|${mem.id}|${feverMsg}`);

                } else {
                    mem.status = 'IMMUNE_CLEARED';
                }
                fs.writeFileSync(filePath, JSON.stringify(mem, null, 2));
            }
        }
    }
}