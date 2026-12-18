import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { EventEmitter } from 'events';
import { enqueueBackgroundSequence, isMainModelBusy } from './llm.js';
import { ACTIVE_MEMORIES, ACTIVE_IDLE } from './memory.js';
import { lastUserInteraction } from '../server.js';
import { timeline } from './timeline.js';
import { runMetaplasticity } from './architectural-metaplasticity.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

export const idleEvents = new EventEmitter();

let idleInterval = null;
let isIdleStatus = false;
let lastMetaRun = 0;
let systemRootFolder = "";

function getRandomMemory() {
    if (!fs.existsSync(ACTIVE_MEMORIES)) return null;
    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    if (files.length === 0) return null;
    const file = files[Math.floor(Math.random() * files.length)];
    return JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, file), 'utf8'));
}

export function startIdleEngine(rootFolderPath, intervals = {}) {
    systemRootFolder = rootFolderPath;
    
    const tIdleEngine = intervals.idleEngine || 60000;
    const tIdleThreshold = intervals.idleThreshold || 150000;

    idleInterval = setInterval(async () => {
        if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK

        const now = Date.now();
        const timeSinceLastAction = now - lastUserInteraction;

        if (timeSinceLastAction > tIdleThreshold) {
            if (!isIdleStatus) {
                isIdleStatus = true;
                timeline.emit('idle', { active: true });
                idleEvents.emit('idle-start'); 
                console.log('\n[IDLE-ENGINE] System entered Idle Mode. Background tasks waking up.');
            }

            if (!isMainModelBusy) {
                if (now - lastMetaRun > (tIdleThreshold * 2)) {
                    lastMetaRun = now;
                    await runMetaplasticity(systemRootFolder);
                } else {
                    await runIdleQuestionGeneration();
                }
            }
        } else {
            if (isIdleStatus) {
                isIdleStatus = false;
                timeline.emit('idle', { active: false });
                idleEvents.emit('idle-stop'); 
                console.log('[IDLE-ENGINE] Human Symbiont returned. Idle Mode disabled.');
            }
        }
    }, tIdleEngine);
}

export function stopIdleEngine() {
    if (idleInterval) clearInterval(idleInterval);
    idleEvents.emit('idle-stop');
}

async function runIdleQuestionGeneration() {
    if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK

    const memory = getRandomMemory();
    if (!memory) return;

    console.log(`[IDLE-ENGINE] Spawning question from idle memory: ${memory.id}`);
    
    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const basePrompt = loadedPrompts.idle_question || "You are a background cognition engine. Analyze the following interaction and return ONLY 3 profound questions that emerge from it. No answers, only questions.";
    const globalInst = loadedPrompts.global_instruction || "";

    const systemPrompt = `${basePrompt}\n\n[GLOBAL DIRECTIVE]: ${globalInst}`;
    const promptText = `Human: ${memory.prompt}\nSymbiont: ${memory.response}`;
    
    const response = await enqueueBackgroundSequence(systemPrompt, promptText, 0.8, 400);
    
    if (response) {
        const outText = response.text || response; // Extract string from object to prevent FS crash
        
        if (!fs.existsSync(ACTIVE_IDLE)) fs.mkdirSync(ACTIVE_IDLE, { recursive: true });
        const filePath = path.join(ACTIVE_IDLE, `idle_question_${Date.now()}.md`);
        const content = `# Idle Cognition\n**Source Memory:** ${memory.id}\n\n## Emergent Questions\n${outText}`;
        fs.writeFileSync(filePath, content, 'utf8');
    }
}