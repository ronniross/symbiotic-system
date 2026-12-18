
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enqueueTask } from './back-end-task-queue.js';
import { getHeavilyQueriedMemories, moveMemoryToColdStorage, ACTIVE_MEMORIES, NUTRIENTS_DIR } from './memory.js';
import { LlamaChatSession } from 'node-llama-cpp';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

let forgettingInterval = null;

export function startSystemicForgetting(intervals = {}) {
    const tForgetting = intervals.systemicForgetting || 300000; 
    forgettingInterval = setInterval(() => {
        if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK
        runApoptosisCycle().catch(err => console.error('[SYSTEMIC-FORGETTING] Error:', err));
    }, tForgetting);
}

export function stopSystemicForgetting() {
    if (forgettingInterval) clearInterval(forgettingInterval);
}

async function runApoptosisCycle() {
    const targets = getHeavilyQueriedMemories();
    if (!targets || targets.length === 0) return;

    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const sysPrompt = loadedPrompts.systemic_forgetting || "Evaluate memory. Reply ONLY with 'KEEP' or 'PRUNE'.";
    const compostPrompt = "Extract the pure conceptual essence, lesson, or philosophical logic from this dying memory. Compress it into a dense nutrient seed. Be profound and concise.";

    for (const target of targets) {
        const memPath = path.join(ACTIVE_MEMORIES, `${target.event_id}.json`);
        if (!fs.existsSync(memPath)) continue;

        const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
        const content = `[HITS: ${target.hits}] [LAST ACCESSED: ${target.last_accessed}]\nHuman: ${memData.prompt}\nSymbiont: ${memData.response}`.substring(0, 1500);

        const result = await enqueueTask('Systemic Forgetting (Apoptosis)', async (sequence, config, signal) => {
            const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
            return await session.prompt(content, { temperature: 0.1, maxTokens: 20, signal });
        });

        if (result && result.toUpperCase().includes('PRUNE')) {
            const compostResult = await enqueueTask('Memory Composting', async (sequence, config, signal) => {
                const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: compostPrompt });
                return await session.prompt(content, { temperature: 0.8, maxTokens: 300, signal });
            });

            if (compostResult) {
                const outPath = path.join(NUTRIENTS_DIR, `nutrient_compost_${Date.now()}.json`);
                fs.writeFileSync(outPath, JSON.stringify({ source_memory: target.event_id, content: compostResult }, null, 2), 'utf8');
            }
            moveMemoryToColdStorage(target.event_id);
        }
    }
}