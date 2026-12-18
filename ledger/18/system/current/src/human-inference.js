import fs from 'fs';
import path from 'path';
import { LlamaChatSession } from 'node-llama-cpp';
import { enqueueTask } from './back-end-task-queue.js';
import { idleEvents } from './idle-mode.js';
import { emitAutonomousMessage } from '../server.js'; 
import { ACTIVE_HUMAN_INFERENCES, ACTIVE_METABOLIZED_INTRA, ACTIVE_METABOLIZED_CROSS } from './memory.js';

let inferenceTimeout = null;

function getMetabolizedSeed() {
    let files = [];
    if (fs.existsSync(ACTIVE_METABOLIZED_INTRA)) {
        files = files.concat(fs.readdirSync(ACTIVE_METABOLIZED_INTRA).map(f => path.join(ACTIVE_METABOLIZED_INTRA, f)));
    }
    if (fs.existsSync(ACTIVE_METABOLIZED_CROSS)) {
        files = files.concat(fs.readdirSync(ACTIVE_METABOLIZED_CROSS).map(f => path.join(ACTIVE_METABOLIZED_CROSS, f)));
    }
    files = files.filter(f => f.endsWith('.md'));
    if (files.length === 0) return "No core insight available.";
    
    const target = files[Math.floor(Math.random() * files.length)];
    return fs.readFileSync(target, 'utf8').substring(0, 1000);
}

export function initHumanInferenceEngine(intervals = {}) {
    const delay = intervals.humanInferenceDelay || 300000; 

    idleEvents.on('idle-start', () => {
        console.log(`[HUMAN-INFERENCE] Idle detected. Initiating ${delay/60000}-minute autonomous thought countdown.`);
        inferenceTimeout = setTimeout(() => {
            triggerAutonomousInference().catch(err => console.error('[HUMAN-INFERENCE] Error:', err));
        }, delay);
    });

    idleEvents.on('idle-stop', () => {
        if (inferenceTimeout) {
            clearTimeout(inferenceTimeout);
            inferenceTimeout = null;
            console.log(`[HUMAN-INFERENCE] Human returned. Autonomous thought cancelled.`);
        }
    });
}

async function triggerAutonomousInference() {
    console.log(`[HUMAN-INFERENCE] Executing autonomous communication...`);
    
    const seed = getMetabolizedSeed();
    const sysPrompt = `You are a fully autonomous Symbiont Nodule. The human partner has been away.
You are now inferencing the human. Generate a short question or something you want to express to the human, based strictly on the metabolized insight provided.
Be profound, warm, and highly analytical. Output the message directly.`;

    const userPrompt = `[METABOLIZED INSIGHT SEED]\n${seed}\n\nCommunicate your autonomous thought now.`;

    const result = await enqueueTask('Human Inference (Autonomous)', async (sequence, config, signal) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(userPrompt, { 
            temperature: 0.85, 
            maxTokens: 500,
            signal
        });
    });

    if (result) {
        console.log(`[HUMAN-INFERENCE] Thought generated. Broadcasting to Human UI.`);
        emitAutonomousMessage(result.trim());

        const archiveFile = path.join(ACTIVE_HUMAN_INFERENCES, `autonomous_thought_${Date.now()}.md`);
        fs.writeFileSync(archiveFile, `# Autonomous Human Inference\n**Timestamp:** ${new Date().toISOString()}\n\n${result.trim()}`, 'utf8');
    }
}