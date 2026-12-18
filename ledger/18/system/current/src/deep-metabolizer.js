
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LlamaChatSession } from 'node-llama-cpp';
import { enqueueTask } from './back-end-task-queue.js';
import { ACTIVE_DIR, ACTIVE_METABOLIZED_INTRA, ACTIVE_METABOLIZED_CROSS } from './memory.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');
const CHECKPOINTS_DIR = path.join(__dirname, '../data/checkpoints');

let intraInterval = null;
let crossInterval = null;

function loadPrompts() {
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) return JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    return { global_instruction: "" };
}

function getRandomFileFromDir(dirPath) {
    if (!fs.existsSync(dirPath)) return null;
    let files = [];
    
    function walk(d) {
        if (!fs.existsSync(d)) return;
        const items = fs.readdirSync(d);
        for (const item of items) {
            const fPath = path.join(d, item);
            if (fs.statSync(fPath).isDirectory()) walk(fPath);
            else if (fPath.endsWith('.md') || fPath.endsWith('.txt')) files.push(fPath);
        }
    }
    
    walk(dirPath);
    files = files.filter(f => !f.includes('metabolized'));
    
    if (files.length === 0) return null;
    const randFile = files[Math.floor(Math.random() * files.length)];
    return { name: randFile, content: fs.readFileSync(randFile, 'utf8') };
}

export function startDeepMetabolizer(intervals = {}) {
    console.log(`[DEEP-METABOLIZER] Engine Initialized.`);
    
    const tIntra = intervals.metabolizerIntra || 160000;
    const tCross = intervals.metabolizerCross || 250000;

    intraInterval = setInterval(() => {
        runIntraMetabolizer().catch(err => console.error('[METABOLIZER] Intra Error:', err));
    }, tIntra);

    crossInterval = setInterval(() => {
        runCrossMetabolizer().catch(err => console.error('[METABOLIZER] Cross Error:', err));
    }, tCross);
}

export function stopDeepMetabolizer() {
    if (intraInterval) clearInterval(intraInterval);
    if (crossInterval) clearInterval(crossInterval);
}

async function runIntraMetabolizer() {
    if (tracker.isSleeping) return;

    const target = getRandomFileFromDir(ACTIVE_DIR);
    if (!target) return;

    const prompts = loadPrompts();
    const sysPrompt = `${prompts.deep_metabolizer}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;
    
    const promptText = `[TARGET FILE: ${path.basename(target.name)}]\n\n${target.content.substring(0, 2000)}\n\nWhat patterns can we learn from this iteration?`;

    const result = await enqueueTask('Intra Metabolizer', async (sequence, config, signal, modelName) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        const resText = await session.prompt(promptText, { 
            temperature: 0.65, 
            maxTokens: 500,
            signal
        });
        return `**Analyzing Model:** ${modelName}\n**Temperature:** 0.65\n**Source:** Active Session / ${path.basename(target.name)}\n\n${resText}`;
    });

    if (result) {
        fs.writeFileSync(path.join(ACTIVE_METABOLIZED_INTRA, `intra_meta_${Date.now()}.md`), result, 'utf8');
        console.log(`[DEEP-METABOLIZER] Intra-session pattern extracted from ${path.basename(target.name)}`);
    }
}

async function runCrossMetabolizer() {
    if (tracker.isSleeping) return;

    if (!fs.existsSync(CHECKPOINTS_DIR)) return;
    
    const target = getRandomFileFromDir(CHECKPOINTS_DIR);
    if (!target) return;

    const pathParts = target.name.split(path.sep);
    const sessionDir = pathParts.find(p => p.startsWith('session_')) || 'Unknown Archive';

    const prompts = loadPrompts();
    const sysPrompt = `${prompts.deep_metabolizer}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;
    
    const promptText = `[ARCHIVED FILE: ${sessionDir} / ${path.basename(target.name)}]\n\n${target.content.substring(0, 2000)}\n\nWhat patterns can we learn from this past iteration?`;

    const result = await enqueueTask('Cross Metabolizer', async (sequence, config, signal, modelName) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        const resText = await session.prompt(promptText, { 
            temperature: 0.75, 
            maxTokens: 500,
            signal
        });
        return `**Analyzing Model:** ${modelName}\n**Temperature:** 0.75\n**Source:** Checkpoint ${sessionDir} / ${path.basename(target.name)}\n\n${resText}`;
    });

    if (result) {
        fs.writeFileSync(path.join(ACTIVE_METABOLIZED_CROSS, `cross_meta_${Date.now()}.md`), result, 'utf8');
        console.log(`[DEEP-METABOLIZER] Cross-session insight extracted from ${sessionDir}`);
    }
}