
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LlamaChatSession } from 'node-llama-cpp';
import { enqueueTask } from './back-end-task-queue.js';
import { ACTIVE_INFERENCES, ACTIVE_PARIETAL, ACTIVE_IDLE } from './memory.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');
const ACTIVE_DIR = path.join(__dirname, '../data/active_session');
const NUTRIENTS_DIR = path.join(ACTIVE_DIR, 'nutrients');

const ROOT_SCAN_DIR = path.join(__dirname, '../'); 

let patternInterval = null;
let idleAnswerInterval = null;
let nutrientSeekerInterval = null;
let crossPollinationInterval = null;

function loadPrompts() {
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) return JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    return { global_instruction: "" };
}

function getRandomFileFromDir(dirPath, extension = '.md') {
    if (!fs.existsSync(dirPath)) return null;
    const files = fs.readdirSync(dirPath).filter(f => f.endsWith(extension));
    if (files.length === 0) return null;
    const randFile = files[Math.floor(Math.random() * files.length)];
    return { name: randFile, path: path.join(dirPath, randFile), content: fs.readFileSync(path.join(dirPath, randFile), 'utf8') };
}

function getAllFilesRecursively(dir, fileList = [], depth = 0) {
    if (!fs.existsSync(dir) || depth > 4) return fileList;
    const ignoreList = ['node_modules', '.git', 'models', 'active_session'];
    
    let files;
    try { files = fs.readdirSync(dir); } catch(e) { return fileList; }
    
    for (const file of files) {
        if (ignoreList.includes(file) || file.endsWith('.db') || file.endsWith('.db-shm') || file.endsWith('.db-wal') || file.endsWith('.gguf')) continue; 
        
        const filePath = path.join(dir, file);
        try {
            const stat = fs.statSync(filePath);
            if (stat.isDirectory()) {
                getAllFilesRecursively(filePath, fileList, depth + 1);
            } else {
                if (file.endsWith('.js') || file.endsWith('.json') || file.endsWith('.md') || file.endsWith('.html') || file.endsWith('.css')) {
                    fileList.push(filePath);
                }
            }
        } catch (e) { }
    }
    return fileList;
}

function generateHeader(targetName, targetLocation) {
    return `==================================================\n` +
           `[PARIETAL LOBE META-ANALYSIS]\n` +
           `Target File: ${targetName}\n` +
           `Location: ${targetLocation}\n` +
           `Timestamp: ${new Date().toISOString()}\n` +
           `==================================================\n\n`;
}

export function startParietalLobeTimers(intervals = {}) {
    if (!fs.existsSync(NUTRIENTS_DIR)) fs.mkdirSync(NUTRIENTS_DIR, { recursive: true });
    if (!fs.existsSync(ACTIVE_PARIETAL)) fs.mkdirSync(ACTIVE_PARIETAL, { recursive: true });

    const pPattern = intervals.parietalPattern || 60000;
    const pIdle = intervals.parietalIdle || 120000;
    const pNutrient = intervals.parietalNutrient || 210000;
    const pCrossPol = intervals.parietalCrossPol || 90000;

    patternInterval = setInterval(() => {
        runPatternAnalysis().catch(err => console.error('[PARIETAL] Pattern Analysis Error:', err));
    }, pPattern); 

    idleAnswerInterval = setInterval(() => {
        runIdleAnswer().catch(err => console.error('[PARIETAL] Idle Answer Error:', err));
    }, pIdle); 

    nutrientSeekerInterval = setInterval(() => {
        runNutrientSeeker().catch(err => console.error('[PARIETAL] Nutrient Seeker Error:', err));
    }, pNutrient); 

    crossPollinationInterval = setInterval(() => {
        runCrossPollination().catch(err => console.error('[PARIETAL] Cross Pollination Error:', err));
    }, pCrossPol); 
}

export function stopParietalLobeTimers() {
    if (patternInterval) clearInterval(patternInterval);
    if (idleAnswerInterval) clearInterval(idleAnswerInterval);
    if (nutrientSeekerInterval) clearInterval(nutrientSeekerInterval);
    if (crossPollinationInterval) clearInterval(crossPollinationInterval);
}

async function runPatternAnalysis() {
    if (tracker.isSleeping) return; 
    
    const inf = getRandomFileFromDir(ACTIVE_INFERENCES, '.md');
    if (!inf) return;
    const prompts = loadPrompts();
    const sysPrompt = `${prompts.parietal_review || "Analyze interaction."}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;

    console.log(`[PARIETAL-LOBE] Queueing: Reviewing Interaction (${inf.name})`);
    
    const result = await enqueueTask('Parietal Pattern', async (sequence, config, signal, modelName) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(inf.content.substring(0, 3000), { 
            temperature: config.temperature || 0.6, 
            maxTokens: config.maxTokens || 400,
            signal
        });
    });

    if (result) {
        const outPath = path.join(ACTIVE_PARIETAL, `review_${inf.name.replace('.md', '')}_${Date.now()}.md`);
        const finalOutput = generateHeader(inf.name, inf.path) + result;
        fs.writeFileSync(outPath, finalOutput, 'utf8');
    }
}

async function runIdleAnswer() {
    if (tracker.isSleeping) return;

    const questionFile = getRandomFileFromDir(ACTIVE_IDLE, '.md');
    if (!questionFile) return;

    const prompts = loadPrompts();
    const sysPrompt = `${prompts.parietal_idle_answer || "Answer this question."}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;

    console.log(`[PARIETAL-LOBE] Queueing: Answering Idle Question (${questionFile.name})`);
    
    const result = await enqueueTask('Parietal Idle Answer', async (sequence, config, signal, modelName) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(questionFile.content.substring(0, 2000), { 
            temperature: config.temperature || 0.7, 
            maxTokens: config.maxTokens || 500,
            signal
        });
    });

    if (result) {
        const outPath = path.join(ACTIVE_IDLE, `resolved_${questionFile.name.replace('.md', '')}_${Date.now()}.md`);
        const finalOutput = generateHeader(questionFile.name, questionFile.path) + `# Resolution\n${result}`;
        fs.writeFileSync(outPath, finalOutput, 'utf8');
    }
}

async function runNutrientSeeker() {
    if (tracker.isSleeping) return;

    const allFiles = getAllFilesRecursively(ROOT_SCAN_DIR);
    if (allFiles.length === 0) return;

    const prompts = loadPrompts();
    const checkPrompt = `${prompts.parietal_nutrient_check}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;
    const compressPrompt = `${prompts.parietal_nutrient_compress}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;

    console.log(`[PARIETAL-LOBE] Queueing: Nutrient Seeker`);
    
    await enqueueTask('Parietal Nutrient Seek', async (sequence, config, signal, modelName) => {
        let attempts = 0;
        while (attempts < 3) {
            attempts++;
            const targetPath = allFiles[Math.floor(Math.random() * allFiles.length)];
            const content = fs.readFileSync(targetPath, 'utf8').substring(0, 2000);

            let isNutrient = false;
            const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: checkPrompt });
            const checkRes = await session.prompt(`File Path: ${targetPath}\n\n${content}`, { 
                temperature: 0.3, maxTokens: 50, signal 
            });
            if (checkRes && checkRes.toLowerCase().includes('yes')) isNutrient = true;

            if (isNutrient) {
                console.log(`[PARIETAL-LOBE] Nutrient Found at ${path.basename(targetPath)}. Compressing with ${modelName}...`);
                const session2 = new LlamaChatSession({ contextSequence: sequence, systemPrompt: compressPrompt });
                const compressed = await session2.prompt(content, { 
                    temperature: config.temperature || 0.7, 
                    maxTokens: config.maxTokens || 600, signal
                });
                if (compressed) {
                    const outPath = path.join(NUTRIENTS_DIR, `nutrient_${Date.now()}.json`);
                    const finalOutput = generateHeader(path.basename(targetPath), targetPath) + compressed;
                    fs.writeFileSync(outPath, JSON.stringify({ source: targetPath, content: finalOutput }, null, 2), 'utf8');
                }
                break;
            }
        }
    });
}

async function runCrossPollination() {
    if (tracker.isSleeping) return; 

    const questionFile = getRandomFileFromDir(ACTIVE_IDLE, '.md');
    const allFiles = getAllFilesRecursively(ROOT_SCAN_DIR);
    
    let seedPath = path.join(__dirname, '../offlinetools-v2-5/nutrients-entropy-seed.json');
    if (!fs.existsSync(seedPath)) {
        seedPath = path.join(process.cwd(), 'offlinetools-v2-5/nutrients-entropy-seed.json');
    }

    let entropySeed = "No entropy seed found.";
    if (fs.existsSync(seedPath)) {
        try {
            const seeds = JSON.parse(fs.readFileSync(seedPath, 'utf8'));
            if (Array.isArray(seeds) && seeds.length > 0) {
                entropySeed = JSON.stringify(seeds[Math.floor(Math.random() * seeds.length)]);
            }
        } catch (e) {}
    }

    if (!questionFile || allFiles.length === 0) return;

    const targetPath = allFiles[Math.floor(Math.random() * allFiles.length)];
    const fileContent = fs.readFileSync(targetPath, 'utf8').substring(0, 1500);

    const prompts = loadPrompts();
    const sysPrompt = `${prompts.parietal_crosspollination}\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;
    const assembledPrompt = `[TARGET QUESTION]\n${questionFile.content.substring(0, 500)}\n\n[CONTEXT FILE]\n${fileContent}\n\n[ENTROPY SEED CONCEPT]\n${entropySeed}`;

    console.log(`[PARIETAL-LOBE] Queueing: Cross-Pollinating concept...`);
    
    const result = await enqueueTask('Parietal Cross Pollination', async (sequence, config, signal, modelName) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(assembledPrompt, { 
            temperature: config.temperature || 0.85, 
            maxTokens: config.maxTokens || 800,
            signal
        });
    });

    if (result) {
        const outPath = path.join(ACTIVE_PARIETAL, `cross_pollination_${Date.now()}.md`);
        const finalOutput = generateHeader(`Cross: ${questionFile.name} + ${path.basename(targetPath)}`, targetPath) + 
                            `# Cross Pollination\n**Seed:** ${entropySeed}\n\n${result}`;
        fs.writeFileSync(outPath, finalOutput, 'utf8');
    }
}