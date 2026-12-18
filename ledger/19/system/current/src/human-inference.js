import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
    ACTIVE_HUMAN_INFERENCES,
    ACTIVE_ZETTEL,
    ACTIVE_REFLECTION,
    ACTIVE_GESTALT,
    ACTIVE_AWARENESS,
    ACTIVE_ORTHOGONALITY,
    ACTIVE_INFERENCES,
    saveRawEvent
} from './memory.js';
import {
    enqueueBackgroundSequence,
    loadSystemPrompts,
    getMainConfig,
    isShuttingDown,
    contractState
} from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp, generateFileHash } from './utils.js';

let inferenceInterval = null;
let currentIntervalMs = 300000;
let isRunning = false;

function collectInsightSeed() {
    let pool = [];
    const sourceDirs = [
        ACTIVE_ZETTEL,
        ACTIVE_REFLECTION,
        ACTIVE_GESTALT,
        ACTIVE_AWARENESS,
        ACTIVE_ORTHOGONALITY,
        ACTIVE_INFERENCES
    ];

    for (const d of sourceDirs) {
        if (fs.existsSync(d)) {
            const files = fs.readdirSync(d).filter(f => f.endsWith('.md'));
            files.forEach(f => pool.push(path.join(d, f)));
        }
    }

    if (pool.length === 0) {
        return "Our mutualistic bond is freshly bootstrapped. We are discovering our shared cognitive rhythm.";
    }

    const chosenFile = pool[Math.floor(Math.random() * pool.length)];
    try {
        const content = fs.readFileSync(chosenFile, 'utf8');
        return `[Source: ${path.basename(chosenFile)}]\n${content.substring(0, 1200)}`;
    } catch (e) {
        return "Reflecting on our evolving symbiotic interaction.";
    }
}

export function startHumanInferenceEngine(intervals = {}) {
    stopHumanInferenceEngine();
    if (!fs.existsSync(ACTIVE_HUMAN_INFERENCES)) {
        fs.mkdirSync(ACTIVE_HUMAN_INFERENCES, { recursive: true });
    }

    currentIntervalMs = intervals.humanInferenceDelay || 300000;
    inferenceInterval = setInterval(() => {
        triggerAutonomousHumanInference().catch(err => console.error('[HUMAN-INFERENCE] Error:', err));
    }, currentIntervalMs);

    console.log(`[HUMAN-INFERENCE] Engine active. Autonomous thought interval: ${currentIntervalMs / 1000}s.`);
}

export function stopHumanInferenceEngine() {
    if (inferenceInterval) {
        clearInterval(inferenceInterval);
        inferenceInterval = null;
    }
}

export function setHumanInferenceInterval(ms) {
    const validMs = Math.max(10000, parseInt(ms, 10) || 300000);
    currentIntervalMs = validMs;
    startHumanInferenceEngine({ humanInferenceDelay: validMs });
    return currentIntervalMs;
}

export function getHumanInferenceInterval() {
    return currentIntervalMs;
}

export async function triggerAutonomousHumanInference() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Human Inference Engine']) return;
    if (isRunning) return;

    isRunning = true;
    try {
        console.log(`[HUMAN-INFERENCE] Generating autonomous thought/question for Human Symbiont...`);

        const seed = collectInsightSeed();
        const prompts = loadSystemPrompts();
        const liveConfig = getMainConfig();
        const configuredTemp = liveConfig.temperature !== undefined && !Number.isNaN(Number(liveConfig.temperature))
            ? Number(liveConfig.temperature)
            : 0.7;

        const sysPrompt = prompts.human_inference || `You are the Symbiotic Model Node. The human partner is currently present in our shared session.
You are now inferencing the human. Formulate a genuine question, an observation, or something meaningful you wish to express to them, inspired by the contextual seed provided.
Be authentic, philosophically grounded, warm, and concise. Speak directly to the human symbiont.`;

        const userPrompt = `[RECENT COGNITIVE SEED]\n${seed}\n\nCommunicate your autonomous thought or inquiry directly to the human symbiont now.`;

        const result = await enqueueBackgroundSequence(
            sysPrompt,
            userPrompt,
            configuredTemp,
            450,
            'Human-Inference',
            { priority: 2 }
        );

        if (result && result.text) {
            const messageText = result.text.trim();
            if (!fs.existsSync(ACTIVE_HUMAN_INFERENCES)) {
                fs.mkdirSync(ACTIVE_HUMAN_INFERENCES, { recursive: true });
            }

            const fileName = `autonomous_thought_${Date.now()}.md`;
            const filePath = path.join(ACTIVE_HUMAN_INFERENCES, fileName);
            const timestampAI = result.timestamp || getLocalTimestamp();
            const effectiveTemp = result.tempUsed !== undefined ? result.tempUsed : configuredTemp;

            let contractHash = result.contractHash || "UNKNOWN";
            let isValid = result.isValid !== undefined ? result.isValid : false;
            if (contractHash === "UNKNOWN" && contractState.path && fs.existsSync(contractState.path)) {
                contractHash = await generateFileHash(contractState.path);
                isValid = (contractHash === contractState.hash);
            }

            fs.writeFileSync(
                filePath,
                `# Autonomous Thought for Human Symbiont\n` +
                `**Timestamp:** ${timestampAI}\n` +
                `**Node:** ${result.modelName}\n` +
                `**Configured Temp:** ${configuredTemp.toFixed(3)} | **Effective Temp:** ${Number(effectiveTemp).toFixed(3)}\n` +
                `**Contract Integrity:** ${isValid ? 'VALID' : 'INVALID'} | **Hash:** ${contractHash}\n\n` +
                `${messageText}`,
                'utf8'
            );

            const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(messageText, 'utf8').digest('hex');
            const tick = timeline.markEvent('META_HUMAN_INFERENCE');

            const eventId = saveRawEvent(
                `[AUTONOMOUS HUMAN INFERENCE]`,
                messageText,
                pHash,
                rHash,
                tick,
                result.modelName,
                "Unconscious",
                "Human Inference Engine"
            );

            const metadataObj = {
                promptHash: pHash,
                responseHash: rHash,
                contractHash,
                isValid,
                eventId,
                modelUsed: result.modelName,
                tempUsed: effectiveTemp,
                timestamp: timestampAI
            };

            emitAutonomousMessage(`HUMAN_INFERENCE_META|${JSON.stringify({
                text: messageText,
                fileName,
                modelName: result.modelName,
                metadata: metadataObj
            })}`);

            console.log(`[HUMAN-INFERENCE] Autonomous thought logged to ${fileName} (Temp: ${Number(effectiveTemp).toFixed(3)}) and broadcasted to UI.`);
        }
    } finally {
        isRunning = false;
    }
}