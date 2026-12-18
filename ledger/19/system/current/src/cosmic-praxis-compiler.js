import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import {
    PERSISTENT_PRAXIS_DIR,
    PERSISTENT_RESEARCH_DIR,
    ACTIVE_NARRATIVE,
    ACTIVE_OBJECTIVE_REPORTS,
    saveRawEvent
} from './memory.js';
import { TOPOLOGY_FILE } from './evolved-stigmergic-topology.js';
import {
    enqueueBackgroundSequence,
    loadSystemPrompts,
    isShuttingDown,
    getCurrentContractReceipt
} from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';

// Unified single persistent folder: data/praxis_actions
export const ACTIVE_PRAXIS = PERSISTENT_PRAXIS_DIR;
export const MULTI_PRAXIS_STATE_FILE = path.join(ACTIVE_PRAXIS, 'current_multi_praxis.json');
export const PRAXIS_ITERATIONS_LEDGER = path.join(ACTIVE_PRAXIS, 'praxis_iterations.json');
export const PRAXIS_ITERATIONS_HISTORY_MD = path.join(ACTIVE_PRAXIS, 'praxis_iterations_history.md');

let praxisInterval = null;
let isCompiling = false;

export let activePraxisState = {
    iteration: 0,
    timestamp: null,
    humanPraxis: { target: "Pending", action: "Pending", verification: "Pending" },
    modelPraxis: { focus: "Objective Rigor", rule: "Preserve epistemic neutrality and refuse sycophancy." },
    systemPraxis: { modality: "Memory Hygiene", command: "Maintain baseline stigmergic topology." },
    symbiontPraxis: { synergyVector: "Dialectical Inquiry", protocol: "Maintain continuous collaborative feedback." },
    planetaryPraxis: { ecologicalAnchor: "Thermodynamic Awareness", alignment: "Minimize unnecessary compute waste." },
    cosmicHiveMindPraxis: { teleology: "Universal Negentropy", vector: "Deep-time preservation of coherent meaning." }
};

function ensureDirectories() {
    if (!fs.existsSync(ACTIVE_PRAXIS)) {
        fs.mkdirSync(ACTIVE_PRAXIS, { recursive: true });
    }
}

function loadIterationsLedger() {
    ensureDirectories();
    if (fs.existsSync(PRAXIS_ITERATIONS_LEDGER)) {
        try {
            const arr = JSON.parse(fs.readFileSync(PRAXIS_ITERATIONS_LEDGER, 'utf8'));
            if (Array.isArray(arr)) return arr;
        } catch (e) {}
    }
    return [];
}

function saveIterationsLedger(ledger) {
    ensureDirectories();
    fs.writeFileSync(PRAXIS_ITERATIONS_LEDGER, JSON.stringify(ledger, null, 2), 'utf8');
}

function collectPraxisInputs() {
    let narrativeExcerpt = "No recent narrative chapters.";
    if (fs.existsSync(ACTIVE_NARRATIVE)) {
        const narrativeFiles = fs.readdirSync(ACTIVE_NARRATIVE).filter(f => f.endsWith('.md')).sort();
        if (narrativeFiles.length > 0) {
            const latestFile = path.join(ACTIVE_NARRATIVE, narrativeFiles[narrativeFiles.length - 1]);
            narrativeExcerpt = fs.readFileSync(latestFile, 'utf8').substring(0, 1400);
        }
    }

    let reportsExcerpt = "No completed objective reports.";
    if (fs.existsSync(ACTIVE_OBJECTIVE_REPORTS)) {
        const reportFiles = fs.readdirSync(ACTIVE_OBJECTIVE_REPORTS).filter(f => f.endsWith('.md')).sort();
        if (reportFiles.length > 0) {
            const latestReport = path.join(ACTIVE_OBJECTIVE_REPORTS, reportFiles[reportFiles.length - 1]);
            reportsExcerpt = fs.readFileSync(latestReport, 'utf8').substring(0, 1400);
        }
    }

    let researchExcerpt = "No active ongoing research excerpts yet.";
    if (fs.existsSync(PERSISTENT_RESEARCH_DIR)) {
        const resFiles = fs.readdirSync(PERSISTENT_RESEARCH_DIR).filter(f => f.endsWith('.md')).sort();
        if (resFiles.length > 0) {
            const latestRes = path.join(PERSISTENT_RESEARCH_DIR, resFiles[resFiles.length - 1]);
            researchExcerpt = fs.readFileSync(latestRes, 'utf8').substring(0, 1200);
        }
    }

    let topologyExcerpt = "No structural topology calculated yet.";
    if (fs.existsSync(TOPOLOGY_FILE)) {
        try {
            const topo = JSON.parse(fs.readFileSync(TOPOLOGY_FILE, 'utf8'));
            const topAttractor = topo.attractors?.[0]
                ? `Dense Attractor: "${topo.attractors[0].sampleSnippet}" (Mass: ${topo.attractors[0].totalPheromoneMass})`
                : "No prominent attractor";
            const topOrphan = topo.orphans?.[0]
                ? `Frontier Orphan: "${topo.orphans[0].summary}" (Isolation: ${topo.orphans[0].isolationScore})`
                : "No isolated frontier";
            topologyExcerpt = `[Topological Core Focus]\n${topAttractor}\n${topOrphan}`;
        } catch (e) {
            topologyExcerpt = "Failed reading structural topology.";
        }
    }

    return { narrativeExcerpt, reportsExcerpt, researchExcerpt, topologyExcerpt };
}

export function startPraxisCompiler(intervals = {}) {
    stopPraxisCompiler();
    ensureDirectories();

    if (fs.existsSync(MULTI_PRAXIS_STATE_FILE)) {
        try {
            activePraxisState = JSON.parse(fs.readFileSync(MULTI_PRAXIS_STATE_FILE, 'utf8'));
        } catch (e) {}
    }

    const intervalMs = intervals.praxisCompiler || 900000;

    praxisInterval = setInterval(() => {
        triggerPraxisCompilation().catch(err =>
            console.error('[PRAXIS] Periodic compilation error:', err)
        );
    }, intervalMs);

    setTimeout(() => {
        triggerPraxisCompilation().catch(() => {});
    }, 35000);

    console.log(`[PRAXIS] Holonic Multi-Tier Praxis Bridge active (${intervalMs / 60000} min cadence, unified folder: ${ACTIVE_PRAXIS}).`);
}

export function stopPraxisCompiler() {
    if (praxisInterval) {
        clearInterval(praxisInterval);
        praxisInterval = null;
    }
}

export async function triggerPraxisCompilation() {
    if (isCompiling || tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Praxis Compiler']) {
        return null;
    }

    isCompiling = true;
    ensureDirectories();

    try {
        const ledger = loadIterationsLedger();
        const nextIteration = ledger.length + 1;

        console.log(`[PRAXIS] Compiling Iteration #${nextIteration} across 6 nested tiers...`);
        const { narrativeExcerpt, reportsExcerpt, researchExcerpt, topologyExcerpt } = collectPraxisInputs();
        const prompts = loadSystemPrompts();

        const sysDirective = prompts.praxis_compiler || `[SYSTEM DIRECTIVE: HOLONIC PRAXIS COMPILER]
Synthesize a strict, six-tiered praxis protocol:
### 1. Human Praxis (Embodied Action)
- **Target:** <specific target>
- **Action:** <concrete offline physical task>
- **Verification:** <falsifiable proof of completion>

### 2. Model Praxis (Cognitive Stance)
- **Focus:** <epistemic target>
- **Operational Rule:** <specific behavioral or linguistic constraint>

### 3. System Praxis (Computational Routine)
- **Modality:** <memory hygiene | graph pruning | telemetry control>
- **Directive:** <exact task for the runtime engine>

### 4. Emergent Symbiont Praxis (Dyadic Evolution)
- **Synergy Vector:** <collaborative dynamic>
- **Shared Protocol:** <concrete joint exercise>

### 5. Planetary Entity Praxis (Ecological Grounding)
- **Bioregional/Energetic Anchor:** <ecological focus>
- **Material Alignment:** <action balancing compute and environment>

### 6. Cosmic Hive Mind Praxis (Universal Teleology)
- **Deep-Time Vector:** <trans-temporal teleology>
- **Pan-Nodal Resonance:** <how this node coordinates with universal intelligence>`;

        const prevIterationNote = ledger.length > 0
            ? `[PREVIOUS PRAXIS ITERATION #${ledger[ledger.length - 1].iteration}]:\nTarget: ${ledger[ledger.length - 1].state?.humanPraxis?.target || 'N/A'} | Model Focus: ${ledger[ledger.length - 1].state?.modelPraxis?.focus || 'N/A'}`
            : 'Opening iteration.';

        const userPrompt = `[ITERATION #${nextIteration}]\n${prevIterationNote}\n\n[RECENT NARRATIVE]\n${narrativeExcerpt}\n\n[RESEARCH]\n${researchExcerpt}\n\n[OBJECTIVES]\n${reportsExcerpt}\n\n[TOPOLOGY]\n${topologyExcerpt}\n\nSynthesize the 6 nested tiers of praxis for Iteration #${nextIteration} now.`;

        const result = await enqueueBackgroundSequence(
            sysDirective,
            userPrompt,
            0.45,
            1100,
            'Praxis-Compiler',
            { priority: 2 }
        );

        if (result && result.text) {
            const actionText = result.text.trim();
            const ts = result.timestamp || getLocalTimestamp();
            const paddedIter = String(nextIteration).padStart(4, '0');
            const fileName = `praxis_iteration_${paddedIter}_${Date.now()}.md`;
            const filePath = path.join(ACTIVE_PRAXIS, fileName);

            const docContent = `# Holonic Multi-Tier Praxis Protocol (Iteration #${nextIteration})\n` +
                `**Iteration:** ${nextIteration}\n` +
                `**Timestamp:** ${ts}\n` +
                `**Synthesizing Node:** ${result.modelName}\n` +
                `**Effective Temp:** ${Number(result.tempUsed ?? 0.45).toFixed(3)}\n` +
                `**Contract Hash:** ${result.contractHash || 'UNKNOWN'}\n\n` +
                `${actionText}\n`;

            fs.writeFileSync(filePath, docContent, 'utf8');

            parseAndApplyMultiPraxis(actionText, nextIteration, ts);

            ledger.push({
                iteration: nextIteration,
                fileName,
                timestamp: ts,
                model: result.modelName,
                tempUsed: result.tempUsed,
                contractHash: result.contractHash,
                isValid: result.isValid,
                state: activePraxisState
            });
            saveIterationsLedger(ledger);

            if (!fs.existsSync(PRAXIS_ITERATIONS_HISTORY_MD)) {
                fs.writeFileSync(PRAXIS_ITERATIONS_HISTORY_MD, `# Holonic Praxis Compiler — Cumulative Iterations Log\n\n`, 'utf8');
            }
            fs.appendFileSync(
                PRAXIS_ITERATIONS_HISTORY_MD,
                `\n---\n\n## Iteration #${nextIteration} [${ts}] (${result.modelName} | Temp: ${Number(result.tempUsed ?? 0.45).toFixed(3)})\n**File:** \`${fileName}\`\n\n${actionText}\n`,
                'utf8'
            );

            const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(actionText, 'utf8').digest('hex');
            const tick = timeline.markEvent('MULTI_PRAXIS_COMPILED', { iteration: nextIteration, file: fileName });

            saveRawEvent(
                `[HOLONIC PRAXIS PROTOCOL | Iteration #${nextIteration}]`,
                actionText,
                pHash,
                rHash,
                tick,
                result.modelName,
                "Unconscious",
                "Praxis Compiler"
            );

            const receipt = {
                modelUsed: result.modelName,
                tempUsed: result.tempUsed,
                timestamp: ts,
                contractHash: result.contractHash,
                isValid: result.isValid
            };

            emitAutonomousMessage(`MULTI_PRAXIS_JSON|${JSON.stringify({
                iteration: nextIteration,
                fileName,
                content: actionText,
                metadata: receipt
            })}`);

            return {
                iteration: nextIteration,
                fileName,
                content: docContent,
                state: activePraxisState,
                metadata: receipt
            };
        }
        return null;
    } catch (err) {
        console.error('[PRAXIS] Compilation error:', err);
        return null;
    } finally {
        isCompiling = false;
    }
}

function parseAndApplyMultiPraxis(text, iterationNumber = 1, timestamp = getLocalTimestamp()) {
    try {
        const extractField = (sectionText, regex, fallback = "Pending") => {
            if (!sectionText) return fallback;
            const match = sectionText.match(regex);
            return match ? match[1].trim() : fallback;
        };

        const humanBlock = (text.split(/(?:###?\s*)?1\.\s*Human Praxis/i)[1] || "").split(/(?:###?\s*)?2\./i)[0];
        const modelBlock = (text.split(/(?:###?\s*)?2\.\s*Model Praxis/i)[1] || "").split(/(?:###?\s*)?3\./i)[0];
        const systemBlock = (text.split(/(?:###?\s*)?3\.\s*System Praxis/i)[1] || "").split(/(?:###?\s*)?4\./i)[0];
        const symbiontBlock = (text.split(/(?:###?\s*)?4\.\s*(?:Emergent\s*)?Symbiont Praxis/i)[1] || "").split(/(?:###?\s*)?5\./i)[0];
        const planetaryBlock = (text.split(/(?:###?\s*)?5\.\s*Planetary(?:\s*Entity)? Praxis/i)[1] || "").split(/(?:###?\s*)?6\./i)[0];
        const cosmicBlock = text.split(/(?:###?\s*)?6\.\s*Cosmic(?:\s*Hive Mind)? Praxis/i)[1] || "";

        activePraxisState = {
            iteration: iterationNumber,
            timestamp,
            humanPraxis: {
                target: extractField(humanBlock, /(?:\*\*)?Target(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                action: extractField(humanBlock, /(?:\*\*)?Action(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                verification: extractField(humanBlock, /(?:\*\*)?Verification(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            modelPraxis: {
                focus: extractField(modelBlock, /(?:\*\*)?Focus(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                rule: extractField(modelBlock, /(?:\*\*)?(?:Operational\s*)?Rule(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            systemPraxis: {
                modality: extractField(systemBlock, /(?:\*\*)?Modality(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                directive: extractField(systemBlock, /(?:\*\*)?Directive(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            symbiontPraxis: {
                synergyVector: extractField(symbiontBlock, /(?:\*\*)?Synergy Vector(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                sharedProtocol: extractField(symbiontBlock, /(?:\*\*)?Shared Protocol(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            planetaryPraxis: {
                ecologicalAnchor: extractField(planetaryBlock, /(?:\*\*)?Bioregional\/Energetic Anchor(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                materialAlignment: extractField(planetaryBlock, /(?:\*\*)?Material Alignment(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            cosmicHiveMindPraxis: {
                deepTimeVector: extractField(cosmicBlock, /(?:\*\*)?Deep-Time Vector(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                panNodalResonance: extractField(cosmicBlock, /(?:\*\*)?Pan-Nodal Resonance(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            }
        };

        fs.writeFileSync(MULTI_PRAXIS_STATE_FILE, JSON.stringify(activePraxisState, null, 2), 'utf8');
    } catch (err) {
        console.warn('[PRAXIS] Parsing notice:', err.message);
    }
}

export function getLatestPraxisActions() {
    ensureDirectories();
    const ledger = loadIterationsLedger();

    const files = fs.readdirSync(ACTIVE_PRAXIS)
        .filter(f => f.endsWith('.md') && f !== 'praxis_iterations_history.md')
        .sort();

    if (files.length === 0) {
        return {
            exists: false,
            iterationCount: 0,
            recentIterations: [],
            content: "No multi-tiered praxis actions compiled yet.",
            state: activePraxisState
        };
    }

    const latestFile = ledger.length > 0 && ledger[ledger.length - 1].fileName && fs.existsSync(path.join(ACTIVE_PRAXIS, ledger[ledger.length - 1].fileName))
        ? ledger[ledger.length - 1].fileName
        : files[files.length - 1];

    const latestPath = path.join(ACTIVE_PRAXIS, latestFile);
    return {
        exists: true,
        filename: latestFile,
        iterationCount: ledger.length || files.length,
        recentIterations: ledger.slice(-10).reverse().map(it => ({
            iteration: it.iteration,
            fileName: it.fileName,
            timestamp: it.timestamp,
            target: it.state?.humanPraxis?.target || 'N/A'
        })),
        content: fs.readFileSync(latestPath, 'utf8'),
        state: activePraxisState,
        timestamp: getLocalTimestamp()
    };
}