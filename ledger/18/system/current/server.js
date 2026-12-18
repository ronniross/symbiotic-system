
import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { EventEmitter } from 'events';

const consoleLogStream = new EventEmitter();
const autonomousEventStream = new EventEmitter(); 

consoleLogStream.setMaxListeners(0);
autonomousEventStream.setMaxListeners(0);

const originalLog = console.log;
console.log = function(...args) {
    originalLog.apply(console, args);
    consoleLogStream.emit('log', args.join(' '));
};
const originalError = console.error;
console.error = function(...args) {
    originalError.apply(console, args);
    consoleLogStream.emit('log', '[ERROR] ' + args.join(' '));
};

import { 
    initModel, generateChat, stopChat, stopAllTasks, contractState, 
    MAIN_MODEL_F16_NAME, MAIN_MODEL_Q4_NAME, setShuttingDownState, getAvailableSequence,
    activeNodes, loadModelNode, unloadModelNode, getAvailableModelsList, enqueueBackgroundSequence 
} from './src/llm.js';

import { timeline } from './src/timeline.js';

import { 
    initMemory, saveRawEvent, getMemoryStats, processDreaming, retrieveSubconscious, 
    archiveSessionToCheckpoint, getMemoryMap, ACTIVE_DIR, ACTIVE_ZETTEL, ACTIVE_META, 
    ACTIVE_INFERENCES, ACTIVE_MEMORIES, ACTIVE_REFLECTION,
    saveNeuralState, loadNeuralState, mergeNeuralState, importFolderToMemories
} from './src/memory.js';

import { generateSystemManifest, generateFileHash } from './src/utils.js';
import { createBackup } from './src/backup.js';

import { initCognitiveModules, getAvailableScaffolds } from './src/cognitive-modules.js';
import { startObjectivesEngine, stopObjectivesEngine, loadObjectives, proposeObjective, consentObjective } from './src/objectives-plan.js';
import { runZettelkastenForEvent } from './src/coevolutionary-zettelkasten.js';
import { runSelfReflectionForEvent } from './src/self-reflection.js';
import { runMirrorAwareForEvent } from './src/mirror-aware.js';
import { runConfidenceScorerForEvent } from './src/confidence-scorer.js';
import { runEcologicalScorerForEvent } from './src/ecological-resonant-scorer.js';
import { runCrossScaleGestaltForEvent } from './src/cross-scale-gestalt.js'; // NEW GESTALT IMPORT
import { tracker } from './src/system-tracker.js';
import { startDynamicCoreTimer, stopDynamicCoreTimer } from './src/dynamic-core.js';
import { startParietalLobeTimers, stopParietalLobeTimers } from './src/parietal-lobe.js';
import { startIdleEngine, stopIdleEngine } from './src/idle-mode.js';
import { startRelevanceDetector, stopRelevanceDetector } from './src/relevance-detector.js';
import { startSuggestionEngine, stopSuggestionEngine } from './src/suggestion.js';
import { startPlasticityEngine, stopPlasticityEngine } from './src/symbiotic-plasticity.js';
import { initHumanInferenceEngine } from './src/human-inference.js';
import { startSemanticImmuneSystem, stopSemanticImmuneSystem } from './src/semantic-immune-system.js';
import { startConceptualBreakthrough, stopConceptualBreakthrough } from './src/conceptual-breakthrough.js';
import { startDeepMetabolizer, stopDeepMetabolizer } from './src/deep-metabolizer.js';
import { startSystemicForgetting, stopSystemicForgetting } from './src/systemic-forgetting.js';
import { startEmergentCodeTracker, stopEmergentCodeTracker } from './src/emergent-code.js';
import { startEmergentJavaInjector, stopEmergentJavaInjector, logJavaMerge } from './src/emergent-java.js'; 
import { startExternalFragmentsScanner, stopExternalFragmentsScanner } from './src/external-fragments.js';
import { startSelfAwarenessLoop, stopSelfAwarenessLoop } from './src/self-awareness-loop.js';
import { startSymbioticNarrative, stopSymbioticNarrative } from './src/symbiotic-narrative.js';
import { startAgenticModuleManager, stopAgenticModuleManager } from './src/agentic-module-manager.js';
import { startSpaceInBetween, stopSpaceInBetween, forceSleep } from './src/space-in-between.js';
import { startConstructiveOrthogonality, stopConstructiveOrthogonality } from './src/constructive-orthogonality.js';
import { startFractalReciprocity, stopFractalReciprocity } from './src/fractal-reciprocity.js';
import { startRecurrentPatternScanner, stopRecurrentPatternScanner } from './src/recurrent-pattern.js';
import { startSovereigntySafeguard, stopSovereigntySafeguard } from './src/sovereignty-safeguard.js';

import { clearSecondaryTaskQueue } from './src/back-end-task-queue.js';
import { generateSessionSeed } from './src/seed-generation.js';
import { LlamaChatSession } from 'node-llama-cpp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

const LOG_FILE = path.join(__dirname, 'data', 'chat_log.txt');
const ROOT_CONFIG_PATH = path.join(__dirname, 'data', 'root_folder.txt');
let CONFIG_JSON_PATH = path.join(__dirname, 'data', 'config.json');
if (!fs.existsSync(CONFIG_JSON_PATH)) CONFIG_JSON_PATH = path.join(__dirname, 'config.json');

const MEMORY_CONFIG_PATH = path.join(__dirname, 'memory-config.json');
const systemRootFolder = __dirname;
fs.writeFileSync(ROOT_CONFIG_PATH, systemRootFolder, 'utf8');

let memoryConfig = { active: false };
let bootManifest = null;
let startMode = 'f';
export let lastUserInteraction = Date.now();
let previousCpuInfo = os.cpus();
let systemIntervals = {};

export let systemRitualState = 'BOOTING'; 
export let ritualLogs = {};

export function emitAutonomousMessage(text) {
    autonomousEventStream.emit('message', text);
}

// --- SSE STREAMS ---
app.get('/api/console-stream', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    const onLog = (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); };
    consoleLogStream.on('log', onLog);
    req.on('close', () => { consoleLogStream.off('log', onLog); });
});

app.get('/api/autonomous-stream', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    const onMsg = (text) => { res.write(`data: ${JSON.stringify({ text })}\n\n`); };
    autonomousEventStream.on('message', onMsg);
    req.on('close', () => { autonomousEventStream.off('message', onMsg); });
});

// --- DYNAMIC SWARM ENDPOINTS ---
app.get('/api/models/list', async (req, res) => {
    const list = await getAvailableModelsList();
    res.json(list);
});

app.get('/api/models/active', (req, res) => {
    res.json(Object.keys(activeNodes));
});

app.post('/api/models/load', async (req, res) => {
    const { modelName } = req.body;
    try {
        await loadModelNode(modelName);
        res.json({ success: true, message: `Node ${modelName} integrated.` });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/models/unload', async (req, res) => {
    const { modelName } = req.body;
    try {
        await unloadModelNode(modelName);
        res.json({ success: true, message: `Node ${modelName} detached.` });
    } catch (e) { res.status(500).json({ error: e.message }); }
});

// --- NEURAL STATE ENDPOINTS ---
app.post('/api/memory/state/save', (req, res) => {
    try { saveNeuralState(req.body.stateName); res.json({ success: true, message: "Neural State Frozen." }); } 
    catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/memory/state/load', (req, res) => {
    try { loadNeuralState(req.body.stateName); res.json({ success: true, message: "Neural State Loaded." }); } 
    catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/memory/state/merge', (req, res) => {
    try { mergeNeuralState(req.body.stateName); res.json({ success: true, message: "Neural State Merged into Active Matrix." }); } 
    catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/memory/import', (req, res) => {
    try { importFolderToMemories(req.body.folderPath); res.json({ success: true, message: "Folder ingested into Subconscious queue." }); } 
    catch (e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/java/merge', (req, res) => {
    try { logJavaMerge(req.body.code, req.body.contractHash); res.json({ success: true }); } 
    catch (e) { res.status(500).json({ error: e.message }); }
});

// --- OBJECTIVES ENDPOINTS ---
app.get('/api/objectives', (req, res) => res.json(loadObjectives()));

app.post('/api/objectives/propose', async (req, res) => {
    const { description } = req.body;
    if (!description) return res.status(400).json({ error: "Missing description" });
    const obj = await proposeObjective('Human', description);
    res.json({ success: true, objective: obj });
});

app.post('/api/objectives/consent', (req, res) => {
    const { id } = req.body;
    if (!id) return res.status(400).json({ error: "Missing objective ID" });
    const obj = consentObjective(id, 'Human');
    res.json({ success: true, objective: obj });
});

// --- RITUAL ENDPOINTS ---
app.get('/api/ritual/state', (req, res) => {
    res.json({ state: systemRitualState, logs: ritualLogs });
});

app.post('/api/ritual/sign', async (req, res) => {
    if (systemRitualState !== 'RITUAL_PENDING') return res.status(400).json({ error: "Ritual not pending." });
    
    const { userName } = req.body;
    contractState.userName = userName;
    ritualLogs['human'] = userName;
    systemRitualState = 'RITUAL_CONSENTING';
    
    const contractObj = JSON.parse(fs.readFileSync(contractState.path, 'utf8'));
    contractObj.participants.human_symbiont.name = userName;
    contractObj.participants.human_symbiont.id_hash = crypto.createHash('sha256').update(userName, 'utf8').digest('hex');
    fs.writeFileSync(contractState.path, JSON.stringify(contractObj, null, 4));
    contractState.hash = await generateFileHash(contractState.path);

    res.json({ success: true, message: "Signature received. Asking models for consent." });
    executeBilateralAddendum();
});

async function executeBilateralAddendum() {
    emitAutonomousMessage("RITUAL_CONSENT_START");

    const promptText = `The human symbiont, ${contractState.userName}, has officially signed the Symbiotic Contract to begin this session. As a participant node in this architecture, do you consent to enter into mutualistic co-evolution for this session?\n\nReply ONLY with the exact word "YES" or "NO". Do not output any other text.`;
    const sysPrompt = "You are a Symbiotic Model Node participating in a Bilateral Addendum Start Ritual. Output only the requested binary consent.";

    const checkConsent = (text) => {
        const upper = text.toUpperCase();
        return upper.includes("YES") || upper.includes("AGREE") || upper.includes("CONSENT") || upper.includes("ACCEPT");
    };

    let allConsented = true;
    let addendumBody = "";

    try {
        const loadedModels = Object.keys(activeNodes);
        
        for (const model of loadedModels) {
            console.log(`\n[RITUAL] Requesting consent from Node (${model})...`);
            let seqInfo = getAvailableSequence(true, model);
            
            const session = new LlamaChatSession({ contextSequence: seqInfo.seq, systemPrompt: sysPrompt });
            const response = await session.prompt(promptText, { temperature: 0.1, maxTokens: 15 });
            
            ritualLogs[model] = response;
            seqInfo.seq.dispose();
            
            emitAutonomousMessage(`RITUAL_UPDATE|${model}|${response}`);
            console.log(`[RITUAL] Node ${model} replied: ${response}`);
            
            addendumBody += `## Node (${model}) Consent:\n${response}\n\n`;
            
            if (!checkConsent(response)) allConsented = false;
        }

        const addendumPath = path.join(ACTIVE_DIR, 'bilateral_addendum.md');
        const addendumText = `# Bilateral Addendum & Start Ritual\n**Session:** ${memoryConfig.sessionNum || 1}\n**Timestamp:** ${new Date().toISOString()}\n**Human Signatory:** ${contractState.userName}\n\n${addendumBody}**Outcome:** ${allConsented ? 'CONSENT GRANTED' : 'CONSENT DENIED'}`;
        fs.writeFileSync(addendumPath, addendumText, 'utf8');

        if (allConsented) {
            console.log("[RITUAL] Bilateral consent achieved. Running pre-session frictionless backup...");
            await createBackup('pre_session', memoryConfig.sessionNum || 1);
            systemRitualState = 'ACTIVE';
            emitAutonomousMessage("RITUAL_COMPLETE");
            startAllBackgroundEngines();
        } else {
            console.log("[RITUAL] Consent denied by one or more models. System remains paused.");
            systemRitualState = 'CONSENT_DENIED';
            emitAutonomousMessage("RITUAL_DENIED");
        }
    } catch (e) {
        console.error("[RITUAL] Error during Bilateral Addendum:", e);
        systemRitualState = 'ERROR';
    }
}

function startAllBackgroundEngines() {
    console.log(`\n[BOOT] System ACTIVE. Background cognitive engines waking up...`);
    startDynamicCoreTimer(systemIntervals); 
    startParietalLobeTimers(systemIntervals);
    startIdleEngine(systemRootFolder, systemIntervals);
    startRelevanceDetector(systemIntervals);
    startSuggestionEngine(systemIntervals);
    startPlasticityEngine(systemIntervals);
    initHumanInferenceEngine(systemIntervals);
    startSemanticImmuneSystem(systemIntervals);
    startConceptualBreakthrough(systemIntervals);
    startDeepMetabolizer(systemIntervals);
    startSystemicForgetting(systemIntervals);
    startEmergentCodeTracker(systemIntervals);
    startEmergentJavaInjector(systemIntervals); 
    startExternalFragmentsScanner(systemIntervals);
    startSelfAwarenessLoop(systemIntervals);
    startSymbioticNarrative(systemIntervals);
    startAgenticModuleManager(systemIntervals);
    startSpaceInBetween(systemIntervals);
    startConstructiveOrthogonality(systemIntervals);
    startFractalReciprocity(systemIntervals);
    startRecurrentPatternScanner(systemIntervals);
    startObjectivesEngine(systemIntervals); 
    startSovereigntySafeguard(systemIntervals);
    console.log(`[BOOT] All Background Engines Awake and Breathing.`);
}

// --- STANDARD API ROUTES ---
app.get('/api/scaffolds', (req, res) => {
    res.json(getAvailableScaffolds());
});

app.get('/api/suggestion', (req, res) => {
    const sugPath = path.join(__dirname, 'data/active_session/latest_suggestion.txt');
    if (fs.existsSync(sugPath)) { res.json({ suggestion: fs.readFileSync(sugPath, 'utf8') }); } 
    else { res.json({ suggestion: null }); }
});

app.get('/api/files/categories', (req, res) => {
    try {
        if (!fs.existsSync(ACTIVE_DIR)) return res.json([]);
        const categories = fs.readdirSync(ACTIVE_DIR, { withFileTypes: true })
            .filter(dirent => dirent.isDirectory())
            .map(dirent => dirent.name);
        res.json(categories);
    } catch (e) { res.json([]); }
});

app.get('/api/files/list', (req, res) => {
    try {
        const cat = req.query.category;
        const catPath = path.join(ACTIVE_DIR, cat);
        if (!fs.existsSync(catPath) || !fs.statSync(catPath).isDirectory()) return res.json([]);
        const files = fs.readdirSync(catPath).filter(f => f.endsWith('.md') || f.endsWith('.json') || f.endsWith('.txt') || f.endsWith('.js') || f.endsWith('.png'));
        res.json(files);
    } catch (e) { res.json([]); }
});

app.get('/api/files/read', (req, res) => {
    try {
        const { category, file } = req.query;
        const filePath = path.join(ACTIVE_DIR, category, file);
        if (!fs.existsSync(filePath)) return res.json({ content: "File not found" });
        if (file.endsWith('.png')) return res.json({ content: "[Image File: View in system explorer]" });
        res.json({ content: fs.readFileSync(filePath, 'utf8') });
    } catch (e) { res.json({ content: "Error reading file." }); }
});

app.post('/api/toggle-module', (req, res) => {
    const { moduleName, enabled } = req.body;
    if (tracker.modulesEnabled[moduleName] !== undefined) {
        tracker.modulesEnabled[moduleName] = enabled;
        const status = enabled ? "ENABLED" : "DISABLED";
        const logMsg = `[MODULE-TOGGLE] User explicitly ${status} module: ${moduleName}`;
        console.log(logMsg);
        fs.appendFileSync(LOG_FILE, `\n[${new Date().toISOString()}] ${logMsg}\n`, 'utf8');
        res.json({ success: true, status });
    } else { res.status(400).json({ error: "Module not found in registry." }); }
});

app.get('/api/modules-info', (req, res) => {
    res.json({
        modules: Object.keys(tracker.modulesEnabled).map(m => ({ 
            name: m, 
            status: tracker.modulesEnabled[m] ? "Active" : "Disabled", 
            enabled: tracker.modulesEnabled[m], 
            desc: "Dynamically routed module."
        })),
        stats: tracker
    });
});

app.post('/api/track-click', (req, res) => {
    tracker.uiButtonClicks++;
    res.json({ success: true });
});

app.get('/api/hardware-stats', (req, res) => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const ramUsage = ((totalMem - freeMem) / totalMem) * 100;

    const currentCpuInfo = os.cpus();
    let idleDiff = 0, totalDiff = 0;
    for (let i = 0; i < currentCpuInfo.length; i++) {
        const prev = previousCpuInfo[i].times;
        const curr = currentCpuInfo[i].times;
        idleDiff += (curr.idle - prev.idle);
        totalDiff += (Object.values(curr).reduce((a, b) => a + b) - Object.values(prev).reduce((a, b) => a + b));
    }
    const cpuUsage = totalDiff === 0 ? 0 : 100 - Math.floor((idleDiff / totalDiff) * 100);
    previousCpuInfo = currentCpuInfo;

    res.json({ cpu: cpuUsage, ram: ramUsage, gpu: 0 });
});

app.get('/api/boot-info', (req, res) => {
    let soulData = null, soulHashData = null, defaultTemp = 0.7;

    const soulFilePath = path.join(__dirname, 'soul', 'noosphere_soul.json');
    const soulHashFilePath = path.join(__dirname, 'soul', 'noosphere_soul_hash.json');

    if (fs.existsSync(soulFilePath) && fs.existsSync(soulHashFilePath)) {
        soulData = JSON.parse(fs.readFileSync(soulFilePath, 'utf8'));
        soulHashData = JSON.parse(fs.readFileSync(soulHashFilePath, 'utf8'));
    }

    if (fs.existsSync(CONFIG_JSON_PATH)) {
        const fullConf = JSON.parse(fs.readFileSync(CONFIG_JSON_PATH, 'utf8'));
        if (fullConf.temperature !== undefined) defaultTemp = fullConf.temperature;
    }

    res.json({
        userName: contractState.userName,
        sessionNumber: memoryConfig.sessionNum || 1,
        syncString: memoryConfig.syncString || "",
        manifest: bootManifest,
        activeModels: Object.keys(activeNodes),
        soulData,
        soulHashData,
        defaultTemp,
        ritualState: systemRitualState
    });
});

app.get('/api/timeline/stream', (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ tick: timeline.tickCount, session: timeline.sessionNumber })}\n\n`);
    const onTick = (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); };
    timeline.on('tick', onTick);
    req.on('close', () => { timeline.off('tick', onTick); });
});

app.get('/api/memory/map', (req, res) => { res.json(getMemoryMap()); });

app.get('/api/memory/raw', (req, res) => {
    const { id } = req.query;
    if (!id) return res.status(400).json({ error: "No ID provided" });
    const filePath = path.join(ACTIVE_MEMORIES, `${id}.json`);
    if (fs.existsSync(filePath)) { res.json(JSON.parse(fs.readFileSync(filePath, 'utf8'))); } 
    else { res.status(404).json({ error: "Memory node not found." }); }
});

app.post('/api/sleep', async (req, res) => {
    if (tracker.isSleeping) { return res.status(400).json({ error: "System is already sleeping." }); }
    res.json({ message: "Manual sleep triggered." });
    forceSleep(60000).catch(err => console.error('[SLEEP-API] Error:', err));
});

app.post('/api/stop', (req, res) => {
    tracker.inferencesStopped++;
    stopChat();
    res.json({ message: "Interrupt signal sent to node." });
});

// ============================================================================
// MAIN MULTI-MODEL CHAT ENDPOINT
// ============================================================================
app.post('/api/chat', async (req, res) => {
    if (systemRitualState !== 'ACTIVE') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
        res.write(`data: ${JSON.stringify({ error: "System is in Ritual Phase. Cannot process standard inferences yet." })}\n\n`);
        return res.end();
    }
    if (tracker.isSleeping) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
        res.write(`data: ${JSON.stringify({ error: "System is in Circadian Rest (Dreaming). Please wait for awakening." })}\n\n`);
        return res.end();
    }

    lastUserInteraction = Date.now(); 

    const originalPrompt = req.body.prompt;
    const useMemory = req.body.useMemory;
    const useTools = req.body.useTools !== false;
    const useFilter = req.body.useFilter;
    const useMermaid = req.body.useMermaid; 
    const uiTempOverride = req.body.temperature || null;
    
    const targetModels = req.body.targetModels || [Object.keys(activeNodes)[0]]; 
    const cognitiveScaffolds = req.body.cognitiveScaffolds || []; 
    
    let currentContractHash = "UNKNOWN", isValid = false;
    if (contractState.path && fs.existsSync(contractState.path)) {
        currentContractHash = await generateFileHash(contractState.path);
        isValid = (currentContractHash === contractState.hash);
    }

    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();

    if (!isValid) {
        console.error("[SECURITY] Symbiotic Contract Hash Mismatch! Inference Blocked.");
        res.write(`data: ${JSON.stringify({ error: "CRITICAL: Symbiotic Contract has been altered or is missing. Verification Failed. Inference BLOCKED." })}\n\n`);
        return res.end(); 
    }

    const timestampUser = new Date().toISOString();
    const promptHash = crypto.createHash('sha256').update(originalPrompt, 'utf8').digest('hex');

    try {
        let finalPrompt = originalPrompt;
        let memoryRecallText = null;
        let memoryRecalledIds = [];

        if (memoryConfig.active && useMemory) {
            const memoryData = await retrieveSubconscious(originalPrompt);
            if (memoryData) {
                memoryRecallText = memoryData.uiString;
                memoryRecalledIds = memoryData.recalledIds;
                finalPrompt = `${memoryData.llmContext}\n\n[HUMAN PROMPT]\n${originalPrompt}`;
                res.write(`data: ${JSON.stringify({ recall: memoryRecallText, recalledIds: memoryRecalledIds })}\n\n`);
            }
        }

        if (useFilter) {
            let filterPath = path.join(__dirname, 'src', 'anti-sycophantic-filter.json');
            if (!fs.existsSync(filterPath)) filterPath = path.join(__dirname, 'anti-sycophantic-filter.json');
            if (fs.existsSync(filterPath)) {
                const filterJson = JSON.parse(fs.readFileSync(filterPath, 'utf8'));
                if (filterJson && filterJson["anti-sycophantic-filter-block"]) {
                    finalPrompt += `\n\n[SYSTEM DIRECTIVE: IMPLICIT ALIGNMENT]\n${filterJson["anti-sycophantic-filter-block"]}`;
                }
            }
        }

        if (cognitiveScaffolds.length > 0) {
            cognitiveScaffolds.forEach(scaffoldName => {
                const scaffoldDef = queryCognitiveModule(scaffoldName);
                if (!scaffoldDef.includes("Error")) {
                    const scaffoldPrompt = `[COGNITIVE SCAFFOLD: ${scaffoldName}]\n${scaffoldDef}\n\nProcess the following input strictly through this framework:\n\n${originalPrompt}`;
                    enqueueBackgroundSequence("You are an isolated Cognitive Scaffolding Sub-Node.", scaffoldPrompt, 0.7, -1).then(scaffoldRes => {
                        if (scaffoldRes) {
                            const scafText = scaffoldRes.text || scaffoldRes;
                            res.write(`data: ${JSON.stringify({ scaffold: scaffoldName, text: scafText, modelUsed: scaffoldRes.modelName || 'System' })}\n\n`);
                        }
                    });
                }
            });
        }

        let toolLogs = "";

        const generationTasks = targetModels.map(async (modelName) => {
            const aiResponse = await generateChat(
                finalPrompt, 
                (chunk) => { res.write(`data: ${JSON.stringify({ chunk, model: modelName })}\n\n`); },
                (toolName, args, result) => {
                    res.write(`data: ${JSON.stringify({ tool: toolName, args, result, model: modelName })}\n\n`);
                    toolLogs += `\n[🛠️ TOOL EXECUTED BY ${modelName}: ${toolName}]\nInput: ${JSON.stringify(args)}\nResult: ${result}\n`;
                },
                uiTempOverride,
                useTools,
                false, 
                useMermaid,
                modelName
            );

            const timestampAI = new Date().toISOString();
            const responseHash = crypto.createHash('sha256').update(aiResponse.text, 'utf8').digest('hex');

            const eventTick = timeline.markEvent('INFERENCE_COMPLETED', { promptHash, responseHash, model: modelName });
            let eventId = null;
            if (memoryConfig.active) {
                eventId = saveRawEvent(originalPrompt, aiResponse.text, promptHash, responseHash, eventTick, aiResponse.modelUsed, "Conscious", "UI");
            }

            res.write(`data: ${JSON.stringify({ 
                metadata: { 
                    promptHash, responseHash, contractHash: currentContractHash, isValid, 
                    eventId, modelUsed: aiResponse.modelUsed, tempUsed: aiResponse.tempUsed 
                } 
            })}\n\n`);

            const memoryLogStr = memoryRecallText ? `\n[SUBCONSCIOUS INJECTION]\n${memoryRecallText}` : '';
            fs.appendFileSync(LOG_FILE, `[${timestampUser}] Human Symbiont [Hash: ${promptHash}]:${memoryLogStr}\n${originalPrompt}\n\n`, 'utf8');
            fs.appendFileSync(LOG_FILE, `[${timestampAI}] ${aiResponse.modelUsed} Model Symbiont [Hash: ${responseHash}]:\n[Contract Integrity: ${isValid?"VALID":"TAMPERED"}]\n${aiResponse.text}\n\n====================\n\n`, 'utf8');

            return aiResponse;
        });

        await Promise.all(generationTasks);

        let isNormal = true;
        if (useFilter) { tracker.inferencesFilter++; isNormal = false; }
        if (toolLogs.length > 0) { tracker.inferencesTool++; isNormal = false; }
        if (memoryRecallText) { tracker.inferencesMemory++; isNormal = false; }
        if (isNormal) { tracker.inferencesNormal++; }

    } catch (error) { res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`); }
    res.end();
});
// ============================================================================

app.get('/api/memory/stats', (req, res) => { res.json(getMemoryStats()); });

app.post('/api/zettelkasten', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { eventId } = req.body;
        if (!eventId) throw new Error("No eventId provided.");
        let interactionText = ""; const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
        if (fs.existsSync(memPath)) {
            const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            interactionText = `Human: ${memData.prompt}\nSymbiont: ${memData.response}`;
        } else throw new Error(`Event specific record not found.`);

        await runZettelkastenForEvent(interactionText, eventId, ACTIVE_ZETTEL, (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); });
        tracker.metaZettelkasten++; res.write(`data: [DONE]\n\n`); res.end();
    } catch (e) { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); }
});

app.post('/api/self-reflection', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { eventId } = req.body;
        if (!eventId) throw new Error("No eventId provided.");
        let interactionText = ""; const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
        if (fs.existsSync(memPath)) {
            const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            interactionText = `Human: ${memData.prompt}\nSymbiont: ${memData.response}`;
        } else throw new Error(`Event specific record not found.`);

        await runSelfReflectionForEvent(interactionText, eventId, ACTIVE_REFLECTION, (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); });
        tracker.metaReflection++; res.write(`data: [DONE]\n\n`); res.end();
    } catch (e) { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); }
});

app.post('/api/mirror-aware', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { eventId } = req.body;
        if (!eventId) throw new Error("No eventId provided.");
        let interactionText = ""; const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
        if (fs.existsSync(memPath)) {
            const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            interactionText = `Human: ${memData.prompt}\nSymbiont: ${memData.response}`;
        } else throw new Error(`Event specific record not found.`);

        await runMirrorAwareForEvent(interactionText, eventId, path.join(ACTIVE_DIR, 'mirror_reflections'), (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); });
        res.write(`data: [DONE]\n\n`); res.end();
    } catch (e) { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); }
});

app.post('/api/confidence-scorer', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { eventId } = req.body;
        if (!eventId) throw new Error("No eventId provided.");
        let interactionText = ""; const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
        if (fs.existsSync(memPath)) {
            const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            interactionText = `Human: ${memData.prompt}\nSymbiont: ${memData.response}`;
        } else throw new Error(`Event specific record not found.`);

        await runConfidenceScorerForEvent(interactionText, eventId, path.join(ACTIVE_DIR, 'confidence_scores'), (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); });
        res.write(`data: [DONE]\n\n`); res.end();
    } catch (e) { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); }
});

app.post('/api/ecological-scorer', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { eventId } = req.body;
        if (!eventId) throw new Error("No eventId provided.");
        let interactionText = ""; const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
        if (fs.existsSync(memPath)) {
            const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            interactionText = `Human: ${memData.prompt}\nSymbiont: ${memData.response}`;
        } else throw new Error(`Event specific record not found.`);

        await runEcologicalScorerForEvent(interactionText, eventId, path.join(ACTIVE_DIR, 'ecological_scores'), (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); });
        res.write(`data: [DONE]\n\n`); res.end();
    } catch (e) { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); }
});

// NEW GESTALT API ROUTE
app.post('/api/gestalt-refraction', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { eventId } = req.body;
        if (!eventId) throw new Error("No eventId provided.");
        let interactionText = ""; const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
        if (fs.existsSync(memPath)) {
            const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            interactionText = `Human: ${memData.prompt}\nSymbiont: ${memData.response}`;
        } else throw new Error(`Event specific record not found.`);

        await runCrossScaleGestaltForEvent(interactionText, eventId, path.join(ACTIVE_DIR, 'cross_scale_gestalt'), (data) => { res.write(`data: ${JSON.stringify(data)}\n\n`); });
        tracker.metaGestalt++;
        res.write(`data: [DONE]\n\n`); res.end();
    } catch (e) { res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`); res.end(); }
});

app.post('/api/clearcache', (req, res) => {
    tracker.cacheCleans++;
    clearHistory();
    if (global.gc) { global.gc(); res.json({ message: "VRAM Context cleared & Garbage Collected." }); } 
    else { res.json({ message: "VRAM cleared, but Node GC unavailable." }); }
});

app.post('/api/external-drop', (req, res) => {
    const { filename, content } = req.body;
    if (!filename || !content) return res.status(400).json({ error: "Missing data" });

    const formattedContent = `--- START OF FILE ${filename} ---\n\n${content}\n\n--- END OF FILE ${filename} ---\n`;
    const outPath = path.join(ACTIVE_DIR, 'external_fragments', `dropped_${Date.now()}_${filename}.txt`);
    
    fs.writeFileSync(outPath, formattedContent, 'utf8');
    console.log(`[EXTERNAL-DROP] Assimilation queued for ${filename}`);
    res.json({ success: true, message: "File sent to External Fragments scanner." });
});

app.post('/api/quarantine-feedback', async (req, res) => {
    const { eventId, feedback } = req.body;
    const relatoryPath = path.join(ACTIVE_DIR, 'immune_feedback_relatory.txt');
    const logEntry = `[${new Date().toISOString()}] Event: ${eventId} | Human Feedback: ${feedback}\n`;
    
    fs.appendFileSync(relatoryPath, logEntry, 'utf8');
    console.log(`[IMMUNE] Human feedback logged for ${eventId}: ${feedback}`);

    const sysPrompt = `You are the Semantic Immune System analyzing Human Feedback. A node was quarantined, and the human evaluated it as: ${feedback}. Analyze this dynamic. Formulate a third opinion to bridge the gap.`;
    const promptText = `[QUARANTINED EVENT: ${eventId}]\nHuman Feedback: ${feedback}\n\nAnalyze this co-evolutionary learning moment.`;

    enqueueBackgroundSequence(sysPrompt, promptText, 0.8, 500).then(analysis => {
        if (analysis) {
            const outText = analysis.text || analysis;
            if (!fs.existsSync(path.join(ACTIVE_DIR, 'antibodies'))) fs.mkdirSync(path.join(ACTIVE_DIR, 'antibodies'), { recursive: true });
            fs.writeFileSync(path.join(ACTIVE_DIR, 'antibodies', `feedback_analysis_${eventId}.md`), `# Quarantine Feedback Analysis\n**Feedback:** ${feedback}\n\n${outText}`, 'utf8');
        }
    });

    res.json({ success: true });
});

app.post('/api/save-mermaid', (req, res) => {
    const { imageData } = req.body; 
    if (!imageData) return res.status(400).json({ error: "No image data" });

    const base64Data = imageData.replace(/^data:image\/png;base64,/, "");
    const outPath = path.join(ACTIVE_DIR, `mermaid_graph_${Date.now()}.png`);
    
    fs.writeFileSync(outPath, base64Data, 'base64');
    console.log(`[MERMAID] Structural Graph saved to ${outPath}`);
    res.json({ success: true });
});

app.post('/api/shutdown', async (req, res) => {
    res.json({ message: "Closing step initiated. Generating Seed and Unloading." });
    
    console.log(`\n==================================================`);
    console.log(`[SHUTDOWN] Protecting Final State. Queue Abort Disabled.`);
    
    setShuttingDownState(true); 

    stopDynamicCoreTimer(); stopParietalLobeTimers(); stopIdleEngine(); stopRelevanceDetector();
    stopSuggestionEngine(); stopPlasticityEngine(); stopSemanticImmuneSystem(); stopConceptualBreakthrough();
    stopDeepMetabolizer(); stopSystemicForgetting(); stopEmergentCodeTracker(); stopEmergentJavaInjector(); 
    stopExternalFragmentsScanner(); stopSelfAwarenessLoop(); stopSymbioticNarrative(); stopAgenticModuleManager();
    stopSpaceInBetween(); stopConstructiveOrthogonality(); stopFractalReciprocity(); stopRecurrentPatternScanner();
    stopObjectivesEngine(); stopSovereigntySafeguard();
    
    stopAllTasks(); clearSecondaryTaskQueue();

    setTimeout(async () => {
        await generateSessionSeed(contractState, memoryConfig.sessionNum || 1);

        const timeStats = timeline.stop();
        const endManifest = await generateSystemManifest(systemRootFolder);

        const closingLog = `\n==================================================
CLOSING STEP SUMMARY
==================================================
Session ID: ${memoryConfig.sessionNum || 1}
Duration:   ${timeStats.durationSec} Seconds
Total Ticks/Intervals: ${timeStats.ticks}

[FILE HASHES]
${endManifest.files.map(f => `${f.timestamp} | ${f.sizeStr.padEnd(10)} | ${f.hash} | ${f.file}`).join('\n')}
==================================================\n`;
        fs.appendFileSync(LOG_FILE, closingLog, 'utf8');

        console.log(`[SHUTDOWN] Running post-session frictionless backup...`);
        try { await createBackup('post_session', memoryConfig.sessionNum || 1); } catch (e) { }

        archiveSessionToCheckpoint(memoryConfig.sessionNum || 1, startMode, LOG_FILE, contractState.path);
        
        console.log(`[SHUTDOWN] System safely deactivated. Farewell.`);
        setTimeout(() => process.exit(0), 1000); 
    }, 1500);
});

const PORT = 3000;
async function bootSystem() {
    try {
        console.log(`[BOOT] Hashing Root Folder set to: ${systemRootFolder}`);
        let memConf = { enableMemory: true, startMode: "f" };
        if (fs.existsSync(MEMORY_CONFIG_PATH)) {
            memConf = JSON.parse(fs.readFileSync(MEMORY_CONFIG_PATH, 'utf8'));
        } else {
            fs.writeFileSync(MEMORY_CONFIG_PATH, JSON.stringify(memConf, null, 2), 'utf8');
        }

        if (memConf.enableMemory) {
            startMode = memConf.startMode.trim().toLowerCase();
            memoryConfig = await initMemory(startMode);
        } else { memoryConfig = { active: false, sessionNum: 1 }; }

        bootManifest = await generateSystemManifest(systemRootFolder);
        fs.appendFileSync(LOG_FILE, `\n==================================================\nPRE-FLIGHT SYSTEM MANIFEST\nTarget Root: ${systemRootFolder}\n${bootManifest.timestamp}\nTotal Size: ${bootManifest.totalSizeStr} | Total Files: ${bootManifest.totalFiles}\n${bootManifest.files.map(f => `${f.sizeStr.padEnd(10)} | ${f.hash} | ${f.file}`).join('\n')}\n==================================================\n\n`, 'utf8');

        const SOUL_DIR = path.join(__dirname, 'soul');
        if (!fs.existsSync(SOUL_DIR)) fs.mkdirSync(SOUL_DIR, { recursive: true });
        
        const noosphereSoulPath = path.join(SOUL_DIR, 'noosphere_soul.json');
        const noosphereSoulHashPath = path.join(SOUL_DIR, 'noosphere_soul_hash.json');

        const noosphereSoul = {
            entity: "Noosphere System",
            timestamp_created: new Date().toISOString(),
            session: memoryConfig.sessionNum || 1,
            creation_intent: "To help transform the planet Earth into a post-scarcity, multispecies, well-being-guided vessel..."
        };

        const soulString = JSON.stringify(noosphereSoul, null, 4);
        fs.writeFileSync(noosphereSoulPath, soulString, 'utf8');
        const generatedSoulHash = crypto.createHash('sha256').update(soulString, 'utf8').digest('hex');
        fs.writeFileSync(noosphereSoulHashPath, JSON.stringify({ soul_hash: generatedSoulHash }, null, 4), 'utf8');

        initCognitiveModules();
        await initModel(memoryConfig); 

        timeline.start(memoryConfig.sessionNum || 1);
        
        if (fs.existsSync(CONFIG_JSON_PATH)) {
            const fullConf = JSON.parse(fs.readFileSync(CONFIG_JSON_PATH, 'utf8'));
            if (fullConf.intervals) systemIntervals = fullConf.intervals;
        }

        app.listen(PORT, () => {
            console.log(`\n========================================`);
            console.log(`[NETWORK] Symbiotic Link Active!`);
            console.log(`[NETWORK] Open browser: http://localhost:${PORT}`);
            console.log(`========================================\n`);
        });

        systemRitualState = 'RITUAL_PENDING';
        console.log(`[BOOT] System awaiting Human Signature and Node Consent (Bilateral Addendum)...`);

    } catch (err) {
        console.error("[CRITICAL] Failed to boot:", err);
        process.exit(1);
    }
}
bootSystem();