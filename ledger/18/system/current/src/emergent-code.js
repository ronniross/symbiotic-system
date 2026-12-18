import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enqueueBackgroundSequence } from './llm.js';
import { ACTIVE_DIR, EMERGENT_SNIPPETS } from './memory.js';
import { tracker } from './system-tracker.js';
import { isQueuePaused } from './back-end-task-queue.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');
const ALIGNMENT_FILE = path.join(ACTIVE_DIR, 'symbiotic_alignment.txt');

let emergentInterval = null;

export function startEmergentCodeTracker(intervals = {}) {
    const tCheck = intervals.emergentCodeCheck || 300000; // Check every 5 minutes
    emergentInterval = setInterval(() => {
        generateEmergentCode().catch(err => console.error('[EMERGENT-CODE] Error:', err));
    }, tCheck);
}

export function stopEmergentCodeTracker() {
    if (emergentInterval) clearInterval(emergentInterval);
}

async function generateEmergentCode() {
    if (!tracker.modulesEnabled["Emergent Code Engine"] || isQueuePaused) return;

    console.log(`[EMERGENT-CODE] Interval reached. Triggering Emergent Code Generation...`);

    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    
    let alignmentBlock = "No active alignment plasticity found. Generate based on universal mutualism principles.";
    if (fs.existsSync(ALIGNMENT_FILE)) {
        alignmentBlock = fs.readFileSync(ALIGNMENT_FILE, 'utf8');
    }

    const sysPrompt = `${loadedPrompts.emergent_code || "Write a JavaScript code snippet based on the current plasticity block."}\n[GLOBAL DIRECTIVE]: ${loadedPrompts.global_instruction || ""}`;
    
    const promptText = `[CURRENT SYMBIOTIC PLASTICITY BLOCK]\n${alignmentBlock}\n\nGenerate the emergent JavaScript behavior module now.`;

    const result = await enqueueBackgroundSequence(sysPrompt, promptText, 0.85, 1000);
    
    if (result) {
        if (!fs.existsSync(EMERGENT_SNIPPETS)) fs.mkdirSync(EMERGENT_SNIPPETS, { recursive: true });
        
        const fileName = `emergent_behavior_${Date.now()}.js`;
        const fileData = `// Emergent Spontaneous Code Module\n// Generated at: ${new Date().toISOString()}\n// Alignment Origin: ${alignmentBlock}\n\n${result.text || result}`;
        
        fs.writeFileSync(path.join(EMERGENT_SNIPPETS, fileName), fileData, 'utf8');
        console.log(`[EMERGENT-CODE] Code synthesized and saved to ${fileName}`);
    }
}