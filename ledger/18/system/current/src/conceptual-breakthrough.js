import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ACTIVE_IDLE, ACTIVE_BREAKTHROUGHS } from './memory.js';
import { enqueueBackgroundSequence } from './llm.js';
import { tracker } from './system-tracker.js';
import { isQueuePaused } from './back-end-task-queue.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');
const LEDGER_PATH = path.join(__dirname, '../data/active_session/relevance_ledger.json');

let breakthroughInterval = null;

export function startConceptualBreakthrough(intervals = {}) {
    const tBreakthrough = intervals.conceptualBreakthrough || 240000; 
    breakthroughInterval = setInterval(() => {
        if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK
        runBreakthrough().catch(err => console.error('[BREAKTHROUGH] Error:', err));
    }, tBreakthrough);
}

export function stopConceptualBreakthrough() {
    if (breakthroughInterval) clearInterval(breakthroughInterval);
}

async function runBreakthrough() {
    if (!tracker.modulesEnabled["Conceptual Breakthrough"] || isQueuePaused || tracker.isSleeping) return;

    if (!fs.existsSync(ACTIVE_BREAKTHROUGHS)) fs.mkdirSync(ACTIVE_BREAKTHROUGHS, { recursive: true });

    let qContent = "No specific idle question available. Generate a breakthrough based purely on project context.";
    if (fs.existsSync(ACTIVE_IDLE)) {
        const questions = fs.readdirSync(ACTIVE_IDLE).filter(f => f.endsWith('.md'));
        if (questions.length > 0) {
            const qFile = questions[Math.floor(Math.random() * questions.length)];
            qContent = fs.readFileSync(path.join(ACTIVE_IDLE, qFile), 'utf8');
        }
    }

    let topFilesContent = "";
    if (fs.existsSync(LEDGER_PATH)) {
        try {
            const ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
            const entries = Object.entries(ledger).sort((a, b) => b[1].score - a[1].score);
            const top3 = entries.slice(0, 3);
            for (const [fPath, data] of top3) {
                if (fs.existsSync(fPath)) {
                    topFilesContent += `\n--- Document: ${path.basename(fPath)} (Score: ${data.score}) ---\n`;
                    topFilesContent += fs.readFileSync(fPath, 'utf8').substring(0, 1500) + "\n";
                }
            }
        } catch(e) {}
    }

    if (!topFilesContent) return;

    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const sysPrompt = `${loadedPrompts.conceptual_breakthrough || "Propose a breakthrough."}\n[GLOBAL DIRECTIVE]: ${loadedPrompts.global_instruction || ""}`;
    const prompt = `[IDLE QUESTION CONTEXT]\n${qContent}\n\n[TOP RELEVANT CONTEXT CHUNKS]\n${topFilesContent}\n\nSynthesize a profound conceptual breakthrough based on these elements.`;
    
    const result = await enqueueBackgroundSequence(sysPrompt, prompt, 0.85, 800);
    
    if (result) {
        const fileName = `breakthrough_${Date.now()}.md`;
        fs.writeFileSync(path.join(ACTIVE_BREAKTHROUGHS, fileName), `# Conceptual Breakthrough\n**Timestamp:** ${new Date().toISOString()}\n\n${result.text || result}`, 'utf8');
    }
}