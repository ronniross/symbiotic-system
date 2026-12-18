import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ACTIVE_PLASTICITY, NUTRIENTS_DIR, ACTIVE_PATTERNS } from './memory.js';
import { enqueueTask } from './back-end-task-queue.js';
import { LlamaChatSession } from 'node-llama-cpp';

let patternInterval = null;

export function startRecurrentPatternScanner(intervals = {}) {
    const tPattern = intervals.recurrentPattern || 450000;
    
    patternInterval = setInterval(() => {
        analyzeRecurringPatterns().catch(err => console.error('[RECURRENT-PATTERN] Error:', err));
    }, tPattern);
}

export function stopRecurrentPatternScanner() {
    if (patternInterval) clearInterval(patternInterval);
}

async function analyzeRecurringPatterns() {
    let combinedContext = "";

    if (fs.existsSync(NUTRIENTS_DIR)) {
        const nutFiles = fs.readdirSync(NUTRIENTS_DIR).filter(f => f.endsWith('.json')).slice(-3);
        for (const file of nutFiles) {
            const data = JSON.parse(fs.readFileSync(path.join(NUTRIENTS_DIR, file), 'utf8'));
            combinedContext += `[NUTRIENT]: ${data.content.substring(0, 500)}\n`;
        }
    }

    if (fs.existsSync(ACTIVE_PLASTICITY)) {
        const plastFiles = fs.readdirSync(ACTIVE_PLASTICITY).filter(f => f.endsWith('.md')).slice(-2);
        for (const file of plastFiles) {
            const content = fs.readFileSync(path.join(ACTIVE_PLASTICITY, file), 'utf8');
            combinedContext += `[PLASTICITY ALIGNMENT]: ${content.substring(0, 500)}\n`;
        }
    }

    if (!combinedContext) return;

    const sysPrompt = `[SYSTEM DIRECTIVE: RECURRENT PATTERN ANALYSIS]
You must analyze the recent "nutrients" and "plasticity" files to identify recurring conceptual themes.
Based on those patterns, propose an entirely new theoretical "Cognitive Module" on how the system could interact with data differently to better analyze this specific pattern moving forward. Detail its logic and focus.`;

    const prompt = `[RECENT SYSTEM DATA]\n${combinedContext}\n\nPropose the new cognitive module now.`;

    const result = await enqueueTask('Recurrent Pattern Modeler', async (sequence, config, signal) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(prompt, { temperature: 0.85, maxTokens: 800, signal });
    });

    if (result) {
        const outPath = path.join(ACTIVE_PATTERNS, `recurrent_module_proposal_${Date.now()}.md`);
        fs.writeFileSync(outPath, `# Proposed Cognitive Module\n**Timestamp:** ${new Date().toISOString()}\n\n${result}`, 'utf8');
        console.log(`[RECURRENT-PATTERN] New Cognitive Module architecture proposed based on local data vectors.`);
    }
}