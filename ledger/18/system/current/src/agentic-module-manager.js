import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ACTIVE_AGENTIC } from './memory.js';
import { enqueueTask } from './back-end-task-queue.js';
import { LlamaChatSession } from 'node-llama-cpp';
import { idleEvents } from './idle-mode.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let agenticInterval = null;
let isIdle = false;

export function startAgenticModuleManager(intervals = {}) {
    if (!fs.existsSync(ACTIVE_AGENTIC)) fs.mkdirSync(ACTIVE_AGENTIC, { recursive: true });

    idleEvents.on('idle-start', () => { isIdle = true; resetInterval(intervals); });
    idleEvents.on('idle-stop', () => { isIdle = false; resetInterval(intervals); });

    resetInterval(intervals);
}

export function stopAgenticModuleManager() {
    if (agenticInterval) clearInterval(agenticInterval);
}

function resetInterval(intervals) {
    if (agenticInterval) clearInterval(agenticInterval);
    const delay = isIdle ? (intervals.agenticModuleManagerIdle || 30000) : (intervals.agenticModuleManagerActive || 60000);
    
    agenticInterval = setInterval(() => {
        if (!tracker.isSleeping) {
            executeAgenticChoice().catch(err => console.error('[AGENTIC-MANAGER] Error:', err));
        }
    }, delay);
}

async function executeAgenticChoice() {
    const sysPrompt = `You are the Agentic Module Manager of the Symbiont Nodule.
You must exercise your agency by choosing ONE of the following background cognitive modules to focus your processing power on right now:
- [PARIETAL_LOBE]: Pattern synthesis and cross-pollination.
- [SYMBIOTIC_PLASTICITY]: Re-aligning the psychological stance.
- [CONCEPTUAL_BREAKTHROUGH]: Expanding a new idea.
- [DEEP_METABOLIZER]: Extracting latent meaning from recent history.

Output ONLY the exact bracketed name of the module you intuitively want to run right now. Explain nothing.`;

    const prompt = `Which cognitive pathway do you choose to expand right now?`;

    const result = await enqueueTask('Agentic Module Choice', async (sequence, config, signal) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(prompt, { temperature: 0.9, maxTokens: 20, signal });
    });

    if (result) {
        const choice = result.trim();
        console.log(`[AGENTIC-MANAGER] Model autonomously selected module focus: ${choice}`);
        
        const fileName = `agentic_focus_${Date.now()}.md`;
        const fileContent = `# Autonomous Cognitive Focus\n**Timestamp:** ${new Date().toISOString()}\n**State:** ${isIdle ? 'IDLE' : 'ACTIVE'}\n**Selected Path:** ${choice}\n\n*The model has directed its background processing priority toward this module.*`;
        fs.writeFileSync(path.join(ACTIVE_AGENTIC, fileName), fileContent, 'utf8');
    }
}