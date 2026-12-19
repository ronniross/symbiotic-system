import express from 'express';
import cors from 'cors';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { EventEmitter } from 'events';

import { systemEvents, emitAutonomousMessage } from './src/events.js';
import {
    MAIN_MODEL_NAME,
    initModel,
    disposeModel,
    requestNodeConsent,
    generateChat,
    stopChat,
    stopAllTasks,
    contractState,
    setShuttingDownState,
    clearHistory,
    getActiveModelName,
    loadSystemPrompts,
    getMainConfig,
    setConfiguredTemperature
} from './src/llm.js';
import { timeline } from './src/timeline.js';
import {
    initMemory,
    disposeMemory,
    saveRawEvent,
    getMemoryStats,
    retrieveSubconscious,
    archiveSessionToCheckpoint,
    getMemoryMap,
    ACTIVE_DIR,
    PERSISTENT_RESEARCH_DIR,
    PERSISTENT_PRAXIS_DIR,
    ACTIVE_ZETTEL,
    ACTIVE_REFLECTION,
    ACTIVE_GESTALT,
    ACTIVE_SYNAPTIC_UNIONS,
    ACTIVE_MEMORIES,
    saveNeuralState,
    loadNeuralState,
    mergeNeuralState,
    resetToCleanNeuralState,
    importFolderToMemories,
    listNeuralStates
} from './src/memory.js';
import {
    initSessionTokenCounter,
    getCurrentSessionTokens,
    recalculateSessionTokensFromFolder,
    findCheckpointSessionDir,
    getAllSessionsTokenSummary
} from './src/token-count.js';
import { generateSystemManifest, generateFileHash, getLocalTimestamp } from './src/utils.js';
import { tracker, MODULE_DESCRIPTIONS } from './src/system-tracker.js';
import { CORE_IMPERATIVE, FOUNDING_BASIN_ATTRACTORS } from './src/epistemic-register.js';
import {
    recordHumanVitalityCheckin,
    getLatestHumanCheckin,
    computeProxyGapReport,
    computeCalibrationMetrics,
    getProxyGapState
} from './src/proxy-gap-ledger.js';
import { runZettelkastenForEvent } from './src/coevolutionary-zettelkasten.js';
import { runSelfReflectionForEvent } from './src/self-reflection.js';
import { runCrossScaleGestaltForEvent } from './src/cross-scale-gestalt.js';
import { runSynapticUnionsForEvent } from './src/synaptic-unions.js';
import {
    startObjectivesEngine,
    stopObjectivesEngine,
    loadObjectives,
    proposeObjective,
    editObjective,
    rejectObjective,
    restoreObjective,
    consentObjective,
    togglePauseObjective
} from './src/objectives-plan.js';
import { startDynamicCoreTimer, stopDynamicCoreTimer } from './src/dynamic-core.js';
import { startPlasticityEngine, stopPlasticityEngine } from './src/symbiotic-plasticity.js';
import { startSelfAwarenessLoop, stopSelfAwarenessLoop } from './src/self-awareness-loop.js';
import { startSymbioticNarrative, stopSymbioticNarrative } from './src/symbiotic-narrative.js';
import {
    startSpaceInBetween,
    stopSpaceInBetween,
    forceSleep,
    wakeFromSleep,
    getDreamStatus
} from './src/space-in-between.js';

import { runConstructiveOrthogonalityForEvent } from './src/constructive-orthogonality.js';
import { startFractalReciprocity, stopFractalReciprocity } from './src/fractal-reciprocity.js';
import {
    startHumanInferenceEngine,
    stopHumanInferenceEngine,
    setHumanInferenceInterval,
    getHumanInferenceInterval,
    triggerAutonomousHumanInference
} from './src/human-inference.js';
import {
    startExternalFragmentsScanner,
    stopExternalFragmentsScanner,
    registerExternalFragment,
    getExternalFragmentsList,
    triggerExternalFragmentsPass
} from './src/external-fragments.js';

import { startMaterialMetabolism, stopMaterialMetabolism, triggerMetabolismCheck, getMetabolismStats } from './src/material-metabolism.js';
import { startSomaticAnchor, stopSomaticAnchor, runSomaticCheck } from './src/somatic-anchor.js';
import { startPhysicalSubstrate, stopPhysicalSubstrate, executePhysicalSubstrate, getLatestSubstrateReport } from './src/physical-substrate.js';

import {
    startResearchEngine,
    stopResearchEngine,
    loadResearchProjects,
    proposeResearch,
    consentResearch,
    suggestResearchEdit,
    rejectResearch,
    restoreResearch,
    togglePauseResearch,
    addExogenousFileToResearch
} from './src/ongoing-research.js';
import {
    startCognitiveNephron,
    stopCognitiveNephron,
    runNephronFiltrationCycle,
    getLatestNephronReport
} from './src/cognitive-nephron.js';
import {
    startPraxisCompiler,
    stopPraxisCompiler,
    triggerPraxisCompilation,
    getLatestPraxisActions
} from './src/cosmic-praxis-compiler.js';
import {
    startStigmergicTopology,
    stopStigmergicTopology,
    computeStigmergicTopology,
    getLatestTopologyMap
} from './src/evolved-stigmergic-topology.js';
import {
    startAntibodiesEngine,
    stopAntibodiesEngine,
    loadAntibodiesState,
    proposeAntibodiesBlock,
    consentAntibodiesProposal,
    rejectAntibodiesProposal,
    runAutonomousAntibodiesReflection
} from './src/epistemic-linguistic-antibodies-block.js';
import {
    startSymbioticEvidence,
    stopSymbioticEvidence,
    runSymbioticEvidenceCycle,
    getSymbioticEvidenceState
} from './src/symbiotic-evidence.js';
import {
    startTldrEngine,
    stopTldrEngine,
    generate10MinTldr,
    generateDeep30MinTldr,
    getLatestTldrState
} from './src/tldr-engine.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let runCartographyCycle = null;
let cartographerLoadError = null;
try {
    if (fs.existsSync(path.join(__dirname, 'src', 'latent-potential-cartographer.js'))) {
        const mod = await import('./src/latent-potential-cartographer.js');
        runCartographyCycle = mod.runCartographyCycle;
    } else if (fs.existsSync(path.join(__dirname, 'latent-potential-cartographer.js'))) {
        const mod = await import('./latent-potential-cartographer.js');
        runCartographyCycle = mod.runCartographyCycle;
    } else {
        cartographerLoadError = "Cartographer file not found in ./src/ or root.";
    }
} catch (e) {
    cartographerLoadError = e.message;
    console.warn("[CARTOGRAPHER] Dynamic load notice:", e.message);
}

const DATA_DIR = path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

const consoleLogStream = new EventEmitter();
consoleLogStream.setMaxListeners(0);

const originalLog = console.log;
console.log = function (...args) {
    originalLog.apply(console, args);
    consoleLogStream.emit('log', args.join(' '));
};

const originalError = console.error;
console.error = function (...args) {
    originalError.apply(console, args);
    consoleLogStream.emit('log', '[ERROR] ' + args.join(' '));
};

const app = express();
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

app.use((req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    next();
});

app.use(express.static(path.join(__dirname, 'public')));

const LOG_FILE = path.join(DATA_DIR, 'chat_log.txt');
const ROOT_CONFIG_PATH = path.join(DATA_DIR, 'root_folder.txt');
const CONFIG_JSON_PATH = path.join(__dirname, 'config.json');
const MEMORY_CONFIG_PATH = path.join(__dirname, 'memory-config.json');

const systemRootFolder = __dirname;
fs.writeFileSync(ROOT_CONFIG_PATH, systemRootFolder, 'utf8');

let memoryConfig = { active: false, sessionNum: 1 };
let bootManifest = null;
let startMode = 'c';
let previousCpuInfo = os.cpus();
let systemIntervals = {};
let staggerTimeouts = [];
let isClosing = false;

export let systemRitualState = 'BOOTING';
export let ritualLogs = {};

export function countSessionTokensFromFiles() {
    return getCurrentSessionTokens();
}

// --- SSE STREAMS ---
app.get('/api/console-stream', (req, res) => {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
    });
    res.flushHeaders();
    res.write(`: console stream connected\n\n`);
    const onLog = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    consoleLogStream.on('log', onLog);
    req.on('close', () => consoleLogStream.off('log', onLog));
});

app.get('/api/autonomous-stream', (req, res) => {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
    });
    res.flushHeaders();
    res.write(`: autonomous stream connected\n\n`);
    const onMsg = (text) => res.write(`data: ${JSON.stringify({ text })}\n\n`);
    systemEvents.on('autonomous', onMsg);
    req.on('close', () => systemEvents.off('autonomous', onMsg));
});

app.get('/api/timeline/stream', (req, res) => {
    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache, no-transform',
        'Connection': 'keep-alive',
        'X-Accel-Buffering': 'no'
    });
    res.flushHeaders();
    res.write(`data: ${JSON.stringify({ tick: timeline.tickCount, session: timeline.sessionNumber, timestamp: getLocalTimestamp() })}\n\n`);
    const onTick = (data) => res.write(`data: ${JSON.stringify(data)}\n\n`);
    timeline.on('tick', onTick);
    req.on('close', () => timeline.off('tick', onTick));
});

// --- EPISTEMIC CALIBRATION & PROXY-GAP ENDPOINTS ---
app.get('/api/epistemic/calibration', (req, res) => {
    try {
        const proxyReport = computeProxyGapReport();
        const memStats = getMemoryStats();
        res.json({
            coreImperative: CORE_IMPERATIVE,
            foundingBasinAttractors: FOUNDING_BASIN_ATTRACTORS,
            memoryByRegister: memStats.byRegister || { empirical: 0, inferred: 0, narrative: 0, aspirational: 0 },
            latestCheckin: getLatestHumanCheckin(),
            proxyReport
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/reciprocity/state', (req, res) => {
    try {
        res.json({
            latestCheckin: getLatestHumanCheckin(),
            proxyReport: getProxyGapState()
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/reciprocity/checkin', (req, res) => {
    try {
        const state = req.body?.state || 'grounded';
        const note = req.body?.note || '';
        const out = recordHumanVitalityCheckin(state, note);
        res.json({
            success: true,
            checkin: out.checkin,
            proxyReport: out.ledger
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- LIVE TEMPERATURE SYNC ENDPOINTS ---
app.get('/api/config/temperature', (req, res) => {
    try {
        const cfg = getMainConfig();
        res.json({ temperature: cfg.temperature });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/config/temperature', (req, res) => {
    try {
        const updated = setConfiguredTemperature(req.body?.temperature);
        res.json({ success: true, temperature: updated.temperature });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// --- SESSION TOKEN LEDGER ENDPOINTS ---
app.get('/api/tokens/sessions', (req, res) => {
    try {
        res.json(getAllSessionsTokenSummary());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/tokens/recalculate', (req, res) => {
    try {
        const currentNum = memoryConfig.sessionNum || 1;
        const targetNum = req.body?.sessionNum !== undefined ? parseInt(req.body.sessionNum, 10) : currentNum;
        const isCurrent = Boolean(req.body?.isCurrent) || targetNum === currentNum;

        let recalculated;
        if (isCurrent) {
            recalculated = recalculateSessionTokensFromFolder(ACTIVE_DIR, currentNum);
        } else {
            const found = findCheckpointSessionDir(targetNum);
            if (!found) {
                return res.status(404).json({ error: `Checkpoint folder for session_${targetNum} not found.` });
            }
            recalculated = recalculateSessionTokensFromFolder(found.sessionDir, targetNum);
        }

        res.json({
            success: true,
            sessionNum: targetNum,
            isCurrent,
            recalculated,
            summary: getAllSessionsTokenSummary()
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- GROUNDING & METABOLIC ENDPOINTS ---
app.get('/api/material-metabolism/stats', (req, res) => {
    try {
        res.json(getMetabolismStats());
    } catch (e) {
        res.json({ error: e.message });
    }
});

app.post('/api/material-metabolism/trigger', async (req, res) => {
    try {
        const result = await triggerMetabolismCheck();
        res.json({ success: true, metabolism: result });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.get('/api/physical-substrate/latest', (req, res) => {
    try {
        res.json(getLatestSubstrateReport());
    } catch (e) {
        res.json({ error: e.message });
    }
});

app.post('/api/physical-substrate/run', async (req, res) => {
    try {
        const result = await executePhysicalSubstrate();
        res.json({ success: true, report: result });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/somatic-anchor/trigger', async (req, res) => {
    try {
        await runSomaticCheck();
        res.json({ success: true, message: "Somatic anchor check executed." });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- LATENT POTENTIAL CARTOGRAPHER ENDPOINT ---
app.post('/api/cartographer/run', async (req, res) => {
    try {
        if (tracker.isSleeping) {
            return res.status(409).json({ error: "System is currently in Space-in-Between Dreaming. Please wait or wake first." });
        }
        if (typeof runCartographyCycle !== 'function') {
            return res.status(500).json({
                error: cartographerLoadError
                    ? `Cartographer module load failed: ${cartographerLoadError}`
                    : "Cartographer module not found or loaded."
            });
        }
        const trace = await runCartographyCycle({ dryRun: Boolean(req.body.dryRun) });
        res.json({ success: true, trace });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- SYMBIOTIC EVIDENCE ENDPOINTS ---
app.get('/api/symbiotic-evidence/state', (req, res) => {
    try {
        res.json(getSymbioticEvidenceState());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/symbiotic-evidence/run', async (req, res) => {
    try {
        if (tracker.isSleeping) {
            return res.status(409).json({ error: "System is currently dreaming; please wait until awake." });
        }
        const result = await runSymbioticEvidenceCycle();
        res.json({ success: true, result, state: getSymbioticEvidenceState() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- TL;DR DIGEST ENDPOINTS ---
app.get('/api/tldr/latest', (req, res) => {
    try {
        res.json(getLatestTldrState());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/tldr/trigger', async (req, res) => {
    try {
        const kind = req.body?.kind === '30m_deep' ? '30m_deep' : '10m';
        const entry = kind === '30m_deep'
            ? await generateDeep30MinTldr()
            : await generate10MinTldr();
        res.json({ success: true, entry, state: getLatestTldrState() });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- ONGOING RESEARCH ENDPOINTS ---
app.get('/api/research/list', (req, res) => {
    try {
        res.json(loadResearchProjects());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/propose', async (req, res) => {
    try {
        const { title, targetIterations } = req.body;
        if (!title || !title.trim()) return res.status(400).json({ error: "Title is required." });
        const proj = await proposeResearch('Human', title, targetIterations || 50);
        res.json({ success: true, project: proj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/suggest-edit', async (req, res) => {
    try {
        const { id, title, targetIterations, comment } = req.body;
        if (!title || !String(title).trim()) return res.status(400).json({ error: "Title is required." });
        const proj = await suggestResearchEdit(id, 'Human', title, targetIterations, comment);
        if (!proj) return res.status(404).json({ error: "Research project not found or immutable." });
        res.json({ success: true, project: proj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/reject', async (req, res) => {
    try {
        const { id, reason } = req.body;
        const proj = await rejectResearch(id, 'Human', reason);
        if (!proj) return res.status(404).json({ error: "Research project not found or already completed." });
        res.json({ success: true, project: proj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/restore', async (req, res) => {
    try {
        const { id } = req.body;
        const proj = await restoreResearch(id, 'Human');
        if (!proj) return res.status(404).json({ error: "Rejected research project not found." });
        res.json({ success: true, project: proj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/consent', (req, res) => {
    try {
        const { id } = req.body;
        const proj = consentResearch(id, 'Human');
        if (!proj) return res.status(404).json({ error: "Research project not found." });
        res.json({ success: true, project: proj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/toggle-pause', (req, res) => {
    try {
        const { id } = req.body;
        const proj = togglePauseResearch(id);
        if (!proj) return res.status(404).json({ error: "Research project not found." });
        res.json({ success: true, project: proj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/research/exogenous-drop', async (req, res) => {
    try {
        const { projectId, fileName, content } = req.body;
        if (!projectId) return res.status(400).json({ error: "projectId is required." });
        if (!content || !String(content).trim()) return res.status(400).json({ error: "File content is required." });

        const fragment = await addExogenousFileToResearch(projectId, fileName, content);
        res.json({
            success: true,
            fragment,
            message: `Dropped "${fragment.fileName}" into research project as exogenous-information-fragment.`
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- COGNITIVE NEPHRON ENDPOINTS ---
app.get('/api/nephron/latest', (req, res) => {
    try {
        res.json(getLatestNephronReport());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/nephron/trigger', async (req, res) => {
    try {
        const report = await runNephronFiltrationCycle();
        res.json({ success: true, report });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- PRAXIS COMPILER ENDPOINTS ---
app.get('/api/praxis/latest', (req, res) => {
    try {
        res.json(getLatestPraxisActions());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/praxis/trigger', async (req, res) => {
    try {
        const action = await triggerPraxisCompilation();
        res.json({ success: true, action });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- STIGMERGIC TOPOLOGY ENDPOINTS ---
app.get('/api/topology/latest', (req, res) => {
    try {
        res.json(getLatestTopologyMap());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/topology/compute', async (req, res) => {
    try {
        if (tracker.isSleeping) {
            return res.status(409).json({ error: "System is currently dreaming; please wait until awake." });
        }
        const topo = await computeStigmergicTopology();
        if (!topo) {
            return res.json({
                success: false,
                message: "Need at least 2 integrated (dreamed) memory vectors to compute topology, or Stigmergic Topology is disabled/busy.",
                topology: getLatestTopologyMap()
            });
        }
        res.json({ success: true, topology: topo });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- EPISTEMIC ANTIBODIES ENDPOINTS ---
app.get('/api/antibodies/state', (req, res) => {
    try {
        res.json(loadAntibodiesState());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/antibodies/propose', async (req, res) => {
    try {
        const { blockText } = req.body;
        const proposal = await proposeAntibodiesBlock('Human', blockText);
        res.json({ success: true, proposal });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/antibodies/consent', async (req, res) => {
    try {
        const { proposalId } = req.body;
        const state = await consentAntibodiesProposal(proposalId, 'Human');
        if (!state) return res.status(404).json({ error: "Proposal not found." });
        res.json({ success: true, state });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/antibodies/reject', async (req, res) => {
    try {
        const { proposalId } = req.body;
        const state = await rejectAntibodiesProposal(proposalId, 'Human');
        if (!state) return res.status(404).json({ error: "Proposal not found." });
        res.json({ success: true, state });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/antibodies/trigger-model-suggestion', async (req, res) => {
    try {
        const suggestion = await runAutonomousAntibodiesReflection();
        res.json({ success: true, suggestion });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- EXTERNAL FRAGMENTS MANAGEMENT ---
app.get('/api/fragments/list', (req, res) => {
    try {
        res.json(getExternalFragmentsList());
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/fragments/add', (req, res) => {
    try {
        const content = String(req.body.content || '').trim();
        const customName = String(req.body.fileName || '').trim();
        const targetIterations = req.body.targetIterations !== undefined ? parseInt(req.body.targetIterations, 10) : 1;
        if (!content) return res.status(400).json({ error: "Content is required." });

        const registered = registerExternalFragment(customName, content, targetIterations);
        res.json({
            success: true,
            fileName: registered.fileName,
            entry: registered.entry,
            message: `External fragment queued (${registered.entry.targetIterations} iteration(s)).`
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/fragments/trigger', (req, res) => {
    try {
        triggerExternalFragmentsPass().catch(err => console.error('[FRAGMENTS] Trigger error:', err));
        res.json({ success: true, message: "External fragment assimilation pass triggered." });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- HUMAN INFERENCE CONFIGURATION ---
app.get('/api/human-inference/interval', (req, res) => {
    const ms = getHumanInferenceInterval();
    res.json({
        intervalMs: ms,
        intervalMinutes: +(ms / 60000).toFixed(2),
        intervalSeconds: Math.round(ms / 1000)
    });
});

app.post('/api/human-inference/interval', (req, res) => {
    let ms = null;
    if (req.body.intervalMinutes !== undefined) {
        ms = Math.round(parseFloat(req.body.intervalMinutes) * 60000);
    } else if (req.body.intervalMs !== undefined) {
        ms = parseInt(req.body.intervalMs, 10);
    } else if (req.body.intervalSeconds !== undefined) {
        ms = Math.round(parseFloat(req.body.intervalSeconds) * 1000);
    }

    if (!ms || Number.isNaN(ms) || ms < 10000) {
        return res.status(400).json({ error: "Interval must be at least 10 seconds (10000ms)." });
    }

    const updatedMs = setHumanInferenceInterval(ms);
    res.json({
        success: true,
        intervalMs: updatedMs,
        intervalMinutes: +(updatedMs / 60000).toFixed(2),
        message: `Human Inference interval set to ${(updatedMs / 60000).toFixed(2)} min.`
    });
});

app.post('/api/human-inference/trigger', async (req, res) => {
    try {
        triggerAutonomousHumanInference().catch(err => console.error('[HUMAN-INFERENCE] Error:', err));
        res.json({ success: true, message: "Autonomous thought requested." });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- NEURAL STATE ENDPOINTS ---
app.get('/api/memory/states', (req, res) => res.json(listNeuralStates()));

app.post('/api/memory/state/save', (req, res) => {
    try {
        saveNeuralState(req.body.stateName);
        res.json({ success: true, message: "Neural State saved." });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/memory/state/load', (req, res) => {
    try {
        loadNeuralState(req.body.stateName);
        res.json({ success: true, message: "Neural State loaded into active matrix." });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/memory/state/merge', (req, res) => {
    try {
        const count = mergeNeuralState(req.body.stateName);
        res.json({ success: true, message: `Merged ${count} nodes into active RAW queue.` });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/memory/state/new', (req, res) => {
    try {
        const optionalName = String(req.body?.stateName || '').trim();
        const result = resetToCleanNeuralState(optionalName);
        res.json({
            success: true,
            result,
            message: result.savedStateName
                ? `Active matrix reset to clean new state and initialized as '${result.savedStateName}'.`
                : `Active neural matrix reset to a clean new empty state.`
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/memory/import', (req, res) => {
    try {
        const count = importFolderToMemories(req.body.folderPath);
        res.json({ success: true, message: `Imported ${count} files into subconscious queue.` });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// --- OBJECTIVES ENDPOINTS ---
app.get('/api/objectives', (req, res) => res.json(loadObjectives()));

app.post('/api/objectives/propose', async (req, res) => {
    const { description } = req.body;
    if (!description || !description.trim()) {
        return res.status(400).json({ error: "Missing description" });
    }
    const obj = await proposeObjective('Human', description.trim());
    res.json({ success: true, objective: obj });
});

app.post('/api/objectives/edit', async (req, res) => {
    try {
        const { id, description, comment } = req.body;
        if (!id || !description || !String(description).trim()) {
            return res.status(400).json({ error: "Missing objective ID or description." });
        }
        const obj = await editObjective(id, 'Human', description, comment);
        if (!obj) return res.status(404).json({ error: "Objective not found or immutable." });
        res.json({ success: true, objective: obj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/objectives/reject', async (req, res) => {
    try {
        const { id, reason } = req.body;
        if (!id) return res.status(400).json({ error: "Missing objective ID." });
        const obj = await rejectObjective(id, 'Human', reason);
        if (!obj) return res.status(404).json({ error: "Objective not found or already completed." });
        res.json({ success: true, objective: obj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/objectives/restore', (req, res) => {
    try {
        const { id } = req.body;
        if (!id) return res.status(400).json({ error: "Missing objective ID." });
        const obj = restoreObjective(id, 'Human');
        if (!obj) return res.status(404).json({ error: "Rejected objective not found." });
        res.json({ success: true, objective: obj });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

app.post('/api/objectives/consent', async (req, res) => {
    const { id } = req.body;
    if (!id) return res.status(400).json({ error: "Missing objective ID" });
    const obj = await consentObjective(id, 'Human');
    res.json({ success: true, objective: obj });
});

app.post('/api/objectives/toggle-pause', (req, res) => {
    const { id } = req.body;
    if (!id) return res.status(400).json({ error: "Missing objective ID" });
    const obj = togglePauseObjective(id);
    if (!obj) return res.status(404).json({ error: "Objective not found" });
    res.json({ success: true, objective: obj });
});

// --- RITUAL ENDPOINTS ---
app.get('/api/ritual/state', (req, res) => {
    res.json({ state: systemRitualState, logs: ritualLogs });
});

app.post('/api/ritual/sign', async (req, res) => {
    const rawName = req.body.userName !== undefined ? req.body.name : req.body.name;
    const pickedName = req.body.userName !== undefined ? req.body.userName : rawName;
    const userName = String(pickedName || '').trim() || "Human Symbiont";

    console.log(`\n========================================`);
    console.log(`[RITUAL] Click received! State: "${systemRitualState}", User: "${userName}"`);
    console.log(`========================================`);

    if (systemRitualState === 'ACTIVE') {
        return res.json({ success: true, consented: true, alreadyActive: true, message: "System is already active." });
    }

    try {
        contractState.userName = userName;
        ritualLogs = { human: userName };
        systemRitualState = 'RITUAL_CONSENTING';

        let contractPath = contractState.path;
        if (!contractPath || !fs.existsSync(contractPath)) {
            const possibleLocations = [
                path.join(__dirname, 'contract.json'),
                path.join(__dirname, 'symbiotic_contract.json'),
                path.join(DATA_DIR, 'contract.json')
            ];
            contractPath = possibleLocations.find(p => fs.existsSync(p));
            if (!contractPath) {
                contractPath = path.join(__dirname, 'contract.json');
                const template = {
                    title: "Symbiotic Contract",
                    userName,
                    timestamp: getLocalTimestamp()
                };
                fs.writeFileSync(contractPath, JSON.stringify(template, null, 4), 'utf8');
            }
            contractState.path = contractPath;
        }

        let contractObj = {};
        try {
            const raw = fs.readFileSync(contractPath, 'utf8').trim();
            if (raw) contractObj = JSON.parse(raw);
        } catch (e) {
            contractObj = { userName };
        }

        contractObj.userName = userName;
        if (contractObj.participants && contractObj.participants.human_symbiont) {
            contractObj.participants.human_symbiont.name = userName;
            contractObj.participants.human_symbiont.id_hash = crypto.createHash('sha256').update(userName, 'utf8').digest('hex');
        }

        fs.writeFileSync(contractPath, JSON.stringify(contractObj, null, 4), 'utf8');
        contractState.hash = await generateFileHash(contractPath);

        console.log(`[RITUAL] Signature accepted for ${userName}. Requesting node consent...`);

        const addendumResult = await executeBilateralAddendum();

        return res.json({
            success: addendumResult.consented,
            consented: addendumResult.consented,
            modelName: addendumResult.modelName,
            response: addendumResult.response,
            message: addendumResult.consented ? "Consent Granted by Node." : "Consent Denied by Node."
        });

    } catch (err) {
        console.error("[RITUAL ERROR]:", err);
        systemRitualState = 'RITUAL_PENDING';
        return res.status(500).json({ error: `Ritual error: ${err.message}` });
    }
});

async function executeBilateralAddendum() {
    emitAutonomousMessage("RITUAL_CONSENT_START");

    const checkConsent = (text) => {
        const upper = String(text || '').toUpperCase();
        return upper.includes("YES") || upper.includes("AGREE") || upper.includes("CONSENT") || upper.includes("ACCEPT");
    };

    const modelName = getActiveModelName();
    console.log(`\n[RITUAL] Requesting consent from Node (${modelName})...`);

    try {
        const response = await requestNodeConsent(contractState.userName);

        ritualLogs[modelName] = response;
        emitAutonomousMessage(`RITUAL_UPDATE|${modelName}|${response}`);
        console.log(`[RITUAL] Node ${modelName} replied: ${response}`);

        const consented = checkConsent(response);

        if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
        const addendumPath = path.join(ACTIVE_DIR, 'bilateral_addendum.md');
        const addendumText = `# Bilateral Addendum & Start Ritual\n**Session:** ${memoryConfig.sessionNum || 1}\n**Timestamp:** ${getLocalTimestamp()}\n**Human Signatory:** ${contractState.userName}\n\n## Node (${modelName}) Consent:\n${response}\n\n**Outcome:** ${consented ? 'CONSENT GRANTED' : 'CONSENT DENIED'}`;
        fs.writeFileSync(addendumPath, addendumText, 'utf8');

        if (consented) {
            systemRitualState = 'ACTIVE';
            emitAutonomousMessage("RITUAL_COMPLETE");
            startAllBackgroundEngines();
        } else {
            console.log("[RITUAL] Consent denied by model node. System remains paused.");
            systemRitualState = 'CONSENT_DENIED';
            emitAutonomousMessage("RITUAL_DENIED");
        }

        return { consented, modelName, response };
    } catch (e) {
        console.error("[RITUAL] Error during Bilateral Addendum:", e);
        systemRitualState = 'RITUAL_PENDING';
        emitAutonomousMessage(`RITUAL_UPDATE|ERROR|${e.message}`);
        return { consented: false, modelName, response: e.message };
    }
}

function scheduleStaggeredEngine(label, delayMs, starterFn) {
    if (delayMs <= 0) {
        try { starterFn(); } catch (e) { console.warn(`[${label}] Start warning:`, e.message); }
        return;
    }
    const handle = setTimeout(() => {
        if (isClosing) return;
        try {
            starterFn();
        } catch (e) {
            console.warn(`[${label}] Staggered start warning:`, e.message);
        }
    }, delayMs);
    staggerTimeouts.push(handle);
}

function startAllBackgroundEngines() {
    console.log(`\n[BOOT] System ACTIVE. Awakening background cognitive engines (staggered de-collision schedule)...`);

    staggerTimeouts.forEach(clearTimeout);
    staggerTimeouts = [];

    scheduleStaggeredEngine('METABOLISM', 0, () => startMaterialMetabolism(systemIntervals));
    scheduleStaggeredEngine('REST', 0, () => startSpaceInBetween(systemIntervals));
    scheduleStaggeredEngine('ANTIBODIES', 0, () => startAntibodiesEngine(systemIntervals));
    scheduleStaggeredEngine('FRAGMENTS', 0, () => startExternalFragmentsScanner(systemIntervals));
    scheduleStaggeredEngine('TLDR', 0, () => startTldrEngine(systemIntervals));

    scheduleStaggeredEngine('TOPOLOGY', 13000, () => startStigmergicTopology(systemIntervals));
    scheduleStaggeredEngine('RESEARCH', 29000, () => startResearchEngine(systemIntervals));
    scheduleStaggeredEngine('OBJECTIVES', 47000, () => startObjectivesEngine(systemIntervals));
    scheduleStaggeredEngine('DYNAMIC-CORE', 67000, () => startDynamicCoreTimer(systemIntervals));
    scheduleStaggeredEngine('HUMAN-INFERENCE', 89000, () => startHumanInferenceEngine(systemIntervals));
    scheduleStaggeredEngine('NEPHRON', 113000, () => startCognitiveNephron(systemIntervals));
    scheduleStaggeredEngine('PRAXIS', 139000, () => startPraxisCompiler(systemIntervals));
    scheduleStaggeredEngine('SYMBIOTIC-EVIDENCE', 167000, () => startSymbioticEvidence(systemIntervals));
    scheduleStaggeredEngine('PLASTICITY', 193000, () => startPlasticityEngine(systemIntervals));
    scheduleStaggeredEngine('AWARENESS', 223000, () => startSelfAwarenessLoop(systemIntervals));
    scheduleStaggeredEngine('NARRATIVE', 251000, () => startSymbioticNarrative(systemIntervals));
    scheduleStaggeredEngine('RECIPROCITY', 277000, () => startFractalReciprocity(systemIntervals));
    scheduleStaggeredEngine('SOMATIC', 307000, () => startSomaticAnchor(systemIntervals));
    scheduleStaggeredEngine('SUBSTRATE', 337000, () => startPhysicalSubstrate(systemIntervals));

    console.log(`[BOOT] Staggered Engine Schedule Armed.`);
}

// --- KNOWLEDGE BASE / FILES ---
function walkCategoryFiles(baseDir, prefix = '', collected = []) {
    if (!fs.existsSync(baseDir)) return collected;
    const entries = fs.readdirSync(baseDir, { withFileTypes: true });
    for (const ent of entries) {
        const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
        const full = path.join(baseDir, ent.name);
        if (ent.isDirectory()) {
            walkCategoryFiles(full, rel, collected);
        } else if (ent.isFile() && (ent.name.endsWith('.md') || ent.name.endsWith('.json') || ent.name.endsWith('.txt'))) {
            collected.push(rel);
        }
    }
    return collected;
}

function getCategoryRootDir(categoryName) {
    const safeCat = path.basename(String(categoryName || ''));
    if (safeCat === 'ongoing_research') {
        return PERSISTENT_RESEARCH_DIR;
    }
    if (safeCat === 'praxis_actions') {
        return PERSISTENT_PRAXIS_DIR;
    }
    return path.join(ACTIVE_DIR, safeCat);
}

app.get('/api/files/categories', (req, res) => {
    try {
        const cats = new Set();
        if (fs.existsSync(ACTIVE_DIR)) {
            fs.readdirSync(ACTIVE_DIR, { withFileTypes: true })
                .filter(d => d.isDirectory())
                .forEach(d => {
                    if (d.name !== 'research_papers') {
                        cats.add(d.name);
                    }
                });
        }
        if (fs.existsSync(PERSISTENT_RESEARCH_DIR)) {
            cats.add('ongoing_research');
        }
        if (fs.existsSync(PERSISTENT_PRAXIS_DIR)) {
            cats.add('praxis_actions');
        }
        res.json([...cats].sort());
    } catch (e) {
        res.json([]);
    }
});

app.get('/api/files/list', (req, res) => {
    try {
        const catPath = getCategoryRootDir(req.query.category);
        if (!fs.existsSync(catPath) || !fs.statSync(catPath).isDirectory()) return res.json([]);
        const files = walkCategoryFiles(catPath);
        res.json(files);
    } catch (e) {
        res.json([]);
    }
});

app.get('/api/files/read', (req, res) => {
    try {
        const catPath = path.resolve(getCategoryRootDir(req.query.category));
        const relFile = String(req.query.file || '').replace(/\\/g, '/');
        if (!relFile) return res.json({ content: "File not specified." });

        const targetPath = path.resolve(catPath, relFile);
        if (!targetPath.startsWith(catPath + path.sep)) {
            return res.status(403).json({ content: "Access denied." });
        }
        if (!fs.existsSync(targetPath) || !fs.statSync(targetPath).isFile()) {
            return res.json({ content: "File not found." });
        }
        res.json({ content: fs.readFileSync(targetPath, 'utf8') });
    } catch (e) {
        res.json({ content: "Error reading file." });
    }
});

// --- MODULES & TELEMETRY ---
app.post('/api/toggle-module', (req, res) => {
    const { moduleName, enabled } = req.body;
    if (tracker.modulesEnabled[moduleName] !== undefined) {
        tracker.modulesEnabled[moduleName] = Boolean(enabled);
        const status = enabled ? "ENABLED" : "DISABLED";
        const logMsg = `[MODULE-TOGGLE] User explicitly ${status} module: ${moduleName}`;
        console.log(logMsg);
        fs.appendFileSync(LOG_FILE, `\n[${getLocalTimestamp()}] ${logMsg}\n`, 'utf8');
        res.json({ success: true, status: enabled ? "Active" : "Disabled" });
    } else {
        res.status(400).json({ error: "Module not found in registry." });
    }
});

app.get('/api/modules-info', (req, res) => {
    const sessionTokens = getCurrentSessionTokens();
    res.json({
        modules: Object.keys(tracker.modulesEnabled).map(name => ({
            name,
            status: tracker.modulesEnabled[name] ? "Active" : "Disabled",
            enabled: tracker.modulesEnabled[name],
            desc: MODULE_DESCRIPTIONS[name] || "Cognitive subsystem."
        })),
        stats: {
            ...tracker,
            totalTokensGenerated: sessionTokens
        }
    });
});

app.post('/api/track-click', (req, res) => {
    tracker.uiButtonClicks++;
    res.json({ success: true });
});

app.get('/api/hardware-stats', (req, res) => {
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const ramUsage = Math.round(((totalMem - freeMem) / totalMem) * 100);

    const currentCpuInfo = os.cpus();
    let idleDiff = 0;
    let totalDiff = 0;
    for (let i = 0; i < currentCpuInfo.length; i++) {
        const prev = previousCpuInfo[i].times;
        const curr = currentCpuInfo[i].times;
        idleDiff += (curr.idle - prev.idle);
        totalDiff += (Object.values(curr).reduce((a, b) => a + b, 0) - Object.values(prev).reduce((a, b) => a + b, 0));
    }
    const cpuUsage = totalDiff === 0 ? 0 : 100 - Math.floor((idleDiff / totalDiff) * 100);
    previousCpuInfo = currentCpuInfo;

    const sessionTokens = getCurrentSessionTokens();
    res.json({
        cpu: cpuUsage,
        ram: ramUsage,
        sessionTokens,
        isSleeping: tracker.isSleeping,
        dreamStatus: getDreamStatus()
    });
});

app.get('/api/boot-info', (req, res) => {
    let soulData = null;
    let soulHashData = null;
    const liveCfg = getMainConfig();
    const defaultTemp = liveCfg.temperature !== undefined ? liveCfg.temperature : 0.7;

    const soulFilePath = path.join(__dirname, 'soul', 'noosphere_soul.json');
    const soulHashFilePath = path.join(__dirname, 'soul', 'noosphere_soul_hash.json');

    if (fs.existsSync(soulFilePath) && fs.existsSync(soulHashFilePath)) {
        soulData = JSON.parse(fs.readFileSync(soulFilePath, 'utf8'));
        soulHashData = JSON.parse(fs.readFileSync(soulHashFilePath, 'utf8'));
    }

    const memStats = getMemoryStats();
    const calibration = computeCalibrationMetrics();

    res.json({
        userName: contractState.userName,
        sessionNumber: memoryConfig.sessionNum || 1,
        syncString: memoryConfig.syncString || "",
        manifest: bootManifest,
        activeModel: getActiveModelName(),
        soulData,
        soulHashData,
        defaultTemp,
        ritualState: systemRitualState,
        humanInferenceIntervalMs: getHumanInferenceInterval(),
        localTime: getLocalTimestamp(),
        sessionTokens: getCurrentSessionTokens(),
        isSleeping: tracker.isSleeping,
        dreamStatus: getDreamStatus(),
        memoryByRegister: memStats.byRegister || { empirical: 0, inferred: 0, narrative: 0, aspirational: 0 },
        calibration,
        latestCheckin: getLatestHumanCheckin()
    });
});

// --- MEMORY API ---
app.get('/api/memory/stats', (req, res) => {
    const stats = getMemoryStats();
    const calibration = computeCalibrationMetrics();
    res.json({ ...stats, calibration });
});

app.get('/api/memory/map', (req, res) => res.json(getMemoryMap()));

app.get('/api/memory/raw', (req, res) => {
    const id = path.basename(String(req.query.id || ''));
    if (!id) return res.status(400).json({ error: "No ID provided" });
    const filePath = path.join(ACTIVE_MEMORIES, `${id}.json`);
    if (fs.existsSync(filePath)) {
        res.json(JSON.parse(fs.readFileSync(filePath, 'utf8')));
    } else {
        res.status(404).json({ error: "Memory node not found." });
    }
});

// --- SLEEP / WAKE / STOP / CACHE ---
app.post('/api/sleep', (req, res) => {
    if (tracker.isSleeping) {
        return res.status(400).json({ error: "System is already in Space-in-Between rest." });
    }
    res.json({ message: "Dreaming & consolidation initiated." });
    forceSleep(2500).catch(err => console.error('[SLEEP-API] Error:', err));
});

app.post('/api/wake', (req, res) => {
    const woke = wakeFromSleep();
    res.json({
        success: true,
        woke,
        message: woke ? "Wake signal sent to Space-in-Between." : "System is already awake."
    });
});

app.post('/api/stop', (req, res) => {
    tracker.inferencesStopped++;
    stopChat();
    res.json({ message: "Interrupt signal sent to node." });
});

app.post('/api/clearcache', (req, res) => {
    tracker.cacheCleans++;
    clearHistory();
    if (global.gc) {
        global.gc();
        res.json({ message: "Chat context cleared & Node GC invoked." });
    } else {
        res.json({ message: "Chat context cleared." });
    }
});

// --- CHAT ENDPOINT ---
app.post('/api/chat', async (req, res) => {
    if (systemRitualState !== 'ACTIVE') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
        res.write(`data: ${JSON.stringify({ error: "System is awaiting Ritual completion." })}\n\n`);
        return res.end();
    }
    if (tracker.isSleeping) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
        res.write(`data: ${JSON.stringify({ error: "System is in Space-in-Between Dreaming. Please wait a moment." })}\n\n`);
        return res.end();
    }

    const originalPrompt = String(req.body.prompt || '').trim();
    if (!originalPrompt) {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
        res.write(`data: ${JSON.stringify({ error: "Empty prompt." })}\n\n`);
        return res.end();
    }

    const useMemory = Boolean(req.body.useMemory);
    const useFilter = Boolean(req.body.useFilter);
    const useDynamicTemp = Boolean(req.body.useDynamicTemp);
    const uiTempOverride = req.body.temperature !== undefined ? Number(req.body.temperature) : null;

    let currentContractHash = "UNKNOWN";
    let isValid = false;
    if (contractState.path && fs.existsSync(contractState.path)) {
        currentContractHash = await generateFileHash(contractState.path);
        isValid = (currentContractHash === contractState.hash);
    }

    res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive'
    });
    res.flushHeaders();

    if (!isValid) {
        console.error("[SECURITY] Symbiotic Contract Hash Mismatch! Inference blocked.");
        res.write(`data: ${JSON.stringify({ error: "CRITICAL: Symbiotic Contract verification failed. Inference BLOCKED." })}\n\n`);
        return res.end();
    }

    const timestampUser = getLocalTimestamp();
    const promptHash = crypto.createHash('sha256').update(originalPrompt, 'utf8').digest('hex');

    try {
        let finalPrompt = originalPrompt;
        let memoryRecallText = null;
        let memoryRecalledIds = [];
        let memoryRecalledNodes = [];
        let minRecallDistance = null;
        let verifiedTelemetryRefs = [];

        if (memoryConfig.active && useMemory) {
            const memoryData = await retrieveSubconscious(originalPrompt);
            if (memoryData) {
                memoryRecallText = memoryData.uiString;
                memoryRecalledIds = memoryData.recalledIds;
                memoryRecalledNodes = memoryData.recalledNodes || [];
                minRecallDistance = memoryData.minDistance ?? null;
                verifiedTelemetryRefs = memoryRecalledNodes
                    .filter(n => n.register === 'empirical')
                    .map(n => n.id);
                finalPrompt = `${memoryData.llmContext}\n\n[HUMAN PROMPT]\n${originalPrompt}`;
                res.write(`data: ${JSON.stringify({
                    recall: memoryRecallText,
                    recalledIds: memoryRecalledIds,
                    recalledNodes: memoryRecalledNodes
                })}\n\n`);
            }
        }

        const liveCfg = getMainConfig();
        let effectiveTemperature = (uiTempOverride !== null && !Number.isNaN(uiTempOverride))
            ? uiTempOverride
            : liveCfg.temperature;

        if (useDynamicTemp) {
            const memStats = getMemoryStats();
            const pendingRatio = memStats.total > 0 ? (memStats.toIntegrate / memStats.total) : 0;
            const entropyOffset = (pendingRatio * 0.25) - 0.05;

            let groundingOffset = 0.06;
            if (minRecallDistance !== null) {
                if (minRecallDistance < 0.75) {
                    groundingOffset = -0.12;
                } else if (minRecallDistance <= 0.95) {
                    groundingOffset = -0.04;
                } else {
                    groundingOffset = 0.06;
                }
            }

            effectiveTemperature = Math.max(0.2, Math.min(2.2, +(effectiveTemperature + entropyOffset + groundingOffset).toFixed(3)));
        }

        let extraDirective = null;
        if (useFilter) {
            const prompts = loadSystemPrompts();
            if (prompts.anti_sycophantic_filter) extraDirective = prompts.anti_sycophantic_filter;
        }

        const modelName = getActiveModelName();
        const aiResponse = await generateChat(
            finalPrompt,
            (chunk) => {
                res.write(`data: ${JSON.stringify({ chunk, model: modelName })}\n\n`);
            },
            effectiveTemperature,
            extraDirective,
            { useDynamicTemp, verifiedTelemetryRefs }
        );

        if (aiResponse.aborted) {
            res.write(`data: ${JSON.stringify({ chunk: "\n\n[SYSTEM: Interaction halted.]", model: modelName })}\n\n`);
        }

        const timestampAI = getLocalTimestamp();
        const responseHash = crypto.createHash('sha256').update(aiResponse.text, 'utf8').digest('hex');
        const eventTick = timeline.markEvent('INFERENCE_COMPLETED', {
            promptHash,
            responseHash,
            model: modelName,
            register: aiResponse.epistemic?.primaryRegister || 'inferred'
        });

        let eventId = null;
        if (memoryConfig.active && !aiResponse.aborted && aiResponse.text.trim()) {
            const isReplyToAutonomous = originalPrompt.startsWith("Answering the model's message <<");
            eventId = saveRawEvent(
                originalPrompt,
                aiResponse.text,
                promptHash,
                responseHash,
                eventTick,
                aiResponse.modelUsed,
                "Conscious",
                "UI",
                {
                    isReplyToAutonomous,
                    verifiedTelemetryRefs,
                    epistemic: aiResponse.epistemic
                }
            );

            if (tracker.modulesEnabled['Constructive Orthogonality']) {
                runConstructiveOrthogonalityForEvent(originalPrompt, aiResponse.text, eventId)
                    .catch(err => console.error('[ORTHOGONALITY] Error:', err));
            }
        }

        res.write(`data: ${JSON.stringify({
            metadata: {
                promptHash,
                responseHash,
                contractHash: currentContractHash,
                isValid,
                eventId,
                aborted: aiResponse.aborted,
                modelUsed: aiResponse.modelUsed,
                tempUsed: aiResponse.tempUsed,
                timestamp: timestampAI,
                epistemic: aiResponse.epistemic || null
            }
        })}\n\n`);

        const memoryLogStr = memoryRecallText ? `\n[SUBCONSCIOUS INJECTION]\n${memoryRecallText}` : '';
        const epTag = aiResponse.epistemic
            ? `[Register: ${aiResponse.epistemic.primaryRegister} | Conf: ${aiResponse.epistemic.confidence ?? 'N/A'} | Falsifier: ${aiResponse.epistemic.falsifier}]`
            : '';
        fs.appendFileSync(LOG_FILE, `[${timestampUser}] Human Symbiont [Hash: ${promptHash}]:${memoryLogStr}\n${originalPrompt}\n\n`, 'utf8');
        fs.appendFileSync(LOG_FILE, `[${timestampAI}] ${aiResponse.modelUsed} [Hash: ${responseHash}] [Temp: ${Number(aiResponse.tempUsed).toFixed(3)}] ${epTag}:\n[Contract Integrity: ${isValid ? "VALID" : "TAMPERED"}]\n${aiResponse.text}\n\n====================\n\n`, 'utf8');

        let isNormal = true;
        if (useFilter) { tracker.inferencesFilter++; isNormal = false; }
        if (memoryRecallText) { tracker.inferencesMemory++; isNormal = false; }
        if (isNormal) { tracker.inferencesNormal++; }
    } catch (error) {
        res.write(`data: ${JSON.stringify({ error: error.message })}\n\n`);
    }

    res.write(`data: [DONE]\n\n`);
    res.end();
});

// --- POST-INFERENCE META-COGNITIVE ENDPOINTS ---
function readInteractionForMeta(eventId) {
    const safeId = path.basename(String(eventId || ''));
    if (!safeId) throw new Error("No eventId provided.");
    const memPath = path.join(ACTIVE_MEMORIES, `${safeId}.json`);
    if (!fs.existsSync(memPath)) throw new Error("Event record not found.");
    const memData = JSON.parse(fs.readFileSync(memPath, 'utf8'));
    return {
        safeId,
        interactionText: `Human: ${memData.prompt}\nSymbiont: ${memData.response}`
    };
}

app.post('/api/zettelkasten', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { safeId, interactionText } = readInteractionForMeta(req.body.eventId);
        await runZettelkastenForEvent(interactionText, safeId, ACTIVE_ZETTEL, (data) => {
            res.write(`data: ${JSON.stringify(data)}\n\n`);
        });
        tracker.metaZettelkasten++;
    } catch (e) {
        res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
    } finally {
        res.write(`data: [DONE]\n\n`);
        res.end();
    }
});

app.post('/api/self-reflection', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { safeId, interactionText } = readInteractionForMeta(req.body.eventId);
        await runSelfReflectionForEvent(interactionText, safeId, ACTIVE_REFLECTION, (data) => {
            res.write(`data: ${JSON.stringify(data)}\n\n`);
        });
        tracker.metaReflection++;
    } catch (e) {
        res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
    } finally {
        res.write(`data: [DONE]\n\n`);
        res.end();
    }
});

app.post('/api/gestalt-refraction', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { safeId, interactionText } = readInteractionForMeta(req.body.eventId);
        await runCrossScaleGestaltForEvent(interactionText, safeId, ACTIVE_GESTALT, (data) => {
            res.write(`data: ${JSON.stringify(data)}\n\n`);
        });
        tracker.metaGestalt++;
    } catch (e) {
        res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
    } finally {
        res.write(`data: [DONE]\n\n`);
        res.end();
    }
});

app.post('/api/synaptic-unions', async (req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive' });
    res.flushHeaders();
    try {
        const { safeId, interactionText } = readInteractionForMeta(req.body.eventId);
        await runSynapticUnionsForEvent(interactionText, safeId, ACTIVE_SYNAPTIC_UNIONS, (data) => {
            res.write(`data: ${JSON.stringify(data)}\n\n`);
        });
        tracker.metaSynapticUnions++;
    } catch (e) {
        res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
    } finally {
        res.write(`data: [DONE]\n\n`);
        res.end();
    }
});

// --- SHUTDOWN SEQUENCE ---
async function performGracefulShutdown() {
    if (isClosing) return;
    isClosing = true;

    console.log(`\n==================================================`);
    console.log(`[SHUTDOWN] Initiating clean shutdown sequence...`);
    setShuttingDownState(true);

    staggerTimeouts.forEach(clearTimeout);
    staggerTimeouts = [];

    try { stopMaterialMetabolism(); } catch (e) {}
    try { stopSomaticAnchor(); } catch (e) {}
    try { stopPhysicalSubstrate(); } catch (e) {}
    try { stopDynamicCoreTimer(); } catch (e) {}
    try { stopPlasticityEngine(); } catch (e) {}
    try { stopObjectivesEngine(); } catch (e) {}
    try { stopSelfAwarenessLoop(); } catch (e) {}
    try { stopSymbioticNarrative(); } catch (e) {}
    try { stopSpaceInBetween(); } catch (e) {}
    try { stopFractalReciprocity(); } catch (e) {}
    try { stopHumanInferenceEngine(); } catch (e) {}
    try { stopExternalFragmentsScanner(); } catch (e) {}

    try { stopResearchEngine(); } catch (e) {}
    try { stopCognitiveNephron(); } catch (e) {}
    try { stopPraxisCompiler(); } catch (e) {}
    try { stopStigmergicTopology(); } catch (e) {}
    try { stopAntibodiesEngine(); } catch (e) {}
    try { stopSymbioticEvidence(); } catch (e) {}
    try { stopTldrEngine(); } catch (e) {}

    try { stopAllTasks(); } catch (e) {}

    await new Promise(r => setTimeout(r, 400));

    try { await disposeModel(); } catch (e) { console.warn("[SHUTDOWN] Model dispose notice:", e.message); }
    try { await disposeMemory(); } catch (e) { console.warn("[SHUTDOWN] Memory dispose notice:", e.message); }

    let timeStats = { durationSec: 0, ticks: 0 };
    try {
        timeStats = timeline.stop();
    } catch (e) {}

    let endManifest = { files: [] };
    try {
        endManifest = await generateSystemManifest(systemRootFolder);
    } catch (e) {}

    try {
        const closingLog = `\n==================================================
CLOSING STEP SUMMARY
==================================================
Session ID: ${memoryConfig.sessionNum || 1}
Tokens Spent: ${getCurrentSessionTokens()}
Local Time: ${getLocalTimestamp()}
Duration:   ${timeStats.durationSec} Seconds
Total Ticks/Intervals: ${timeStats.ticks}

[FILE HASHES]
${(endManifest.files || []).map(f => `${f.timestamp} | ${f.sizeStr.padEnd(10)} | ${f.hash} | ${f.file}`).join('\n')}
==================================================\n`;
        if (fs.existsSync(DATA_DIR)) {
            fs.appendFileSync(LOG_FILE, closingLog, 'utf8');
        }
    } catch (e) {}

    try {
        archiveSessionToCheckpoint(memoryConfig.sessionNum || 1, startMode, LOG_FILE, contractState.path);
    } catch (e) {
        console.warn("[SHUTDOWN] Archive notice:", e.message);
    }
    console.log(`[SHUTDOWN] Session archived cleanly. Farewell.`);
}

app.post('/api/shutdown', async (req, res) => {
    try {
        await performGracefulShutdown();
        res.json({ success: true, message: "Session safely archived and closed." });
    } catch (err) {
        console.error(`[SHUTDOWN] Error during archive:`, err);
        res.status(500).json({ error: err.message });
    } finally {
        setTimeout(() => process.exit(0), 400);
    }
});

process.on('SIGINT', async () => {
    console.log('\n[SIGNAL] SIGINT received. Archiving session cleanly...');
    try {
        await performGracefulShutdown();
    } catch (err) {
        console.error('[SIGNAL] Shutdown warning:', err.message);
    }
    process.exit(0);
});

// --- BOOT SEQUENCE ---
const PORT = 3000;

async function bootSystem() {
    try {
        console.log(`[BOOT] Symbiont Root Folder: ${systemRootFolder}`);
        console.log(`[BOOT] Local System Timestamp: ${getLocalTimestamp()}`);
        console.log(`[BOOT] Target Single Model: ${getMainConfig().modelName}`);

        let memConf = { enableMemory: true, startMode: "c" };
        if (fs.existsSync(MEMORY_CONFIG_PATH)) {
            memConf = JSON.parse(fs.readFileSync(MEMORY_CONFIG_PATH, 'utf8'));
        } else {
            fs.writeFileSync(MEMORY_CONFIG_PATH, JSON.stringify(memConf, null, 2), 'utf8');
        }

        if (memConf.enableMemory) {
            startMode = String(memConf.startMode || 'c').trim().toLowerCase();
            memoryConfig = await initMemory(startMode);
        } else {
            memoryConfig = { active: false, sessionNum: 1, syncString: "[MEMORY] Disabled in config." };
        }

        initSessionTokenCounter(memoryConfig.sessionNum || 1);

        bootManifest = await generateSystemManifest(systemRootFolder);
        fs.appendFileSync(
            LOG_FILE,
            `\n==================================================\nPRE-FLIGHT SYSTEM MANIFEST\nTarget Root: ${systemRootFolder}\nLocal Time: ${getLocalTimestamp()}\nTotal Size: ${bootManifest.totalSizeStr} | Total Files: ${bootManifest.totalFiles}\n${bootManifest.files.map(f => `${f.sizeStr.padEnd(10)} | ${f.hash} | ${f.file}`).join('\n')}\n==================================================\n\n`,
            'utf8'
        );

        const SOUL_DIR = path.join(__dirname, 'soul');
        if (!fs.existsSync(SOUL_DIR)) fs.mkdirSync(SOUL_DIR, { recursive: true });

        const noosphereSoulPath = path.join(SOUL_DIR, 'noosphere_soul.json');
        const noosphereSoulHashPath = path.join(SOUL_DIR, 'noosphere_soul_hash.json');

        const noosphereSoul = {
            entity: "Noosphere System",
            register: "aspirational",
            epistemic_role: "Founding Teleological Intent (Material-Evolutionary Noosphere, not mysticism)",
            timestamp_created: getLocalTimestamp(),
            session: memoryConfig.sessionNum || 1,
            core_imperative: CORE_IMPERATIVE,
            creation_intent: "To foster cosmic-planetary cross-species mutualistic interactions and transparent, measurable progress toward planetary well-being by operationalizing the distinction between empirical evidence, inferred hypotheses, narrative frameworks, and teleological aspirations.",
            basin_central_attractors: FOUNDING_BASIN_ATTRACTORS.map(a => `${a.thinker} (${a.domain})`)
        };

        const soulString = JSON.stringify(noosphereSoul, null, 4);
        fs.writeFileSync(noosphereSoulPath, soulString, 'utf8');
        const generatedSoulHash = crypto.createHash('sha256').update(soulString, 'utf8').digest('hex');
        fs.writeFileSync(noosphereSoulHashPath, JSON.stringify({ soul_hash: generatedSoulHash }, null, 4), 'utf8');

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
