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
    isShuttingDown
} from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { computeProxyGapReport } from './proxy-gap-ledger.js';
import { normalizeAssertion } from './epistemic-register.js';

export const ACTIVE_PRAXIS = PERSISTENT_PRAXIS_DIR;
export const MULTI_PRAXIS_STATE_FILE = path.join(ACTIVE_PRAXIS, 'current_multi_praxis.json');
export const PRAXIS_ITERATIONS_LEDGER = path.join(ACTIVE_PRAXIS, 'praxis_iterations.json');
export const PRAXIS_ITERATIONS_HISTORY_MD = path.join(ACTIVE_PRAXIS, 'praxis_iterations_history.md');

let praxisInterval = null;
let isCompiling = false;

export let activePraxisState = {
    iteration: 0,
    timestamp: null,
    humanPraxis: { register: "inferred", target: "Pending", action: "Pending", verification: "Pending" },
    modelPraxis: { register: "inferred", focus: "Objective Rigor", rule: "Preserve epistemic register separation." },
    systemPraxis: { register: "inferred", modality: "Memory Hygiene", directive: "Maintain register-stratified stigmergic topology." },
    symbiontPraxis: { register: "inferred", synergyVector: "Dialectical Inquiry", sharedProtocol: "Track proxy-to-ideal gaps alongside shared hypotheses." },
    planetaryPraxis: {
        register: "aspirational",
        ecologicalAnchor: "Vernadsky Material Noosphere & Thermodynamic Awareness",
        materialAlignment: "Align compute and offline action toward ecological restraint.",
        downwardProxyAnchor: "Local kWh tracking + Tier 1 offline human action",
        antiSlippageGuard: "Does not claim local compute metrics prove planetary restoration."
    },
    cosmicHiveMindPraxis: {
        register: "aspirational",
        deepTimeVector: "Teilhard Complexity-Consciousness & Jantsch Self-Organization",
        panNodalResonance: "Hold deep-time mutualism as Founding Teleological Intent.",
        downwardProxyAnchor: "Cross-scale research monographs + non-echo topology basins",
        antiSlippageGuard: "Explicitly held as aspirational teleology, not an empirical claim."
    }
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
            narrativeExcerpt = fs.readFileSync(latestFile, 'utf8').substring(0, 1200);
        }
    }

    let reportsExcerpt = "No completed objective reports.";
    if (fs.existsSync(ACTIVE_OBJECTIVE_REPORTS)) {
        const reportFiles = fs.readdirSync(ACTIVE_OBJECTIVE_REPORTS).filter(f => f.endsWith('.md')).sort();
        if (reportFiles.length > 0) {
            const latestReport = path.join(ACTIVE_OBJECTIVE_REPORTS, reportFiles[reportFiles.length - 1]);
            reportsExcerpt = fs.readFileSync(latestReport, 'utf8').substring(0, 1200);
        }
    }

    let researchExcerpt = "No active ongoing research excerpts yet.";
    if (fs.existsSync(PERSISTENT_RESEARCH_DIR)) {
        const resFiles = fs.readdirSync(PERSISTENT_RESEARCH_DIR).filter(f => f.endsWith('.md')).sort();
        if (resFiles.length > 0) {
            const latestRes = path.join(PERSISTENT_RESEARCH_DIR, resFiles[resFiles.length - 1]);
            researchExcerpt = fs.readFileSync(latestRes, 'utf8').substring(0, 1100);
        }
    }

    let topologyExcerpt = "No structural topology calculated yet.";
    if (fs.existsSync(TOPOLOGY_FILE)) {
        try {
            const topo = JSON.parse(fs.readFileSync(TOPOLOGY_FILE, 'utf8'));
            const topAttractor = topo.attractors?.[0]
                ? `Top Basin [${topo.attractors[0].basinClass || 'BASIN'}]: "${topo.attractors[0].epistemicTitle}" (Mass: ${topo.attractors[0].totalPheromoneMass})`
                : "No prominent attractor";
            const topOrphan = topo.orphans?.[0]
                ? `Frontier Orphan: "${topo.orphans[0].summary}" (Isolation: ${topo.orphans[0].isolationScore})`
                : "No isolated frontier";
            topologyExcerpt = `${topAttractor}\n${topOrphan}`;
        } catch (e) {
            topologyExcerpt = "Failed reading structural topology.";
        }
    }

    const proxyReport = computeProxyGapReport();
    const proxySummary = `Balance: ${proxyReport.calibration.balanceDiagnosis} | Avg Proxy-to-Ideal Gap: ${Math.round(proxyReport.overallEstimatedProxyToIdealGap * 100)}% | ` +
        proxyReport.dimensions.map(d => `${d.id}=${Math.round(d.estimatedProxyToIdealGap * 100)}% gap`).join(', ');

    return { narrativeExcerpt, reportsExcerpt, researchExcerpt, topologyExcerpt, proxySummary };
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

        console.log(`[PRAXIS] Compiling Register-Stratified Iteration #${nextIteration} across 6 nested tiers...`);
        const { narrativeExcerpt, reportsExcerpt, researchExcerpt, topologyExcerpt, proxySummary } = collectPraxisInputs();
        const prompts = loadSystemPrompts();

        const sysDirective = prompts.praxis_compiler || `[SYSTEM DIRECTIVE: HOLONIC PRAXIS COMPILER]
Synthesize a strict, six-tiered praxis protocol distinguishing verifiable local action (Tiers 1-4) from Founding Teleological Intent (Tiers 5-6):

### 1. Human Praxis (Embodied Action) [REGISTER: INFERRED / VERIFIABLE]
- **Target:** <specific offline or human cognitive target>
- **Action:** <concrete physical or reflective task>
- **Verification:** <falsifiable check of completion>

### 2. Model Praxis (Cognitive Stance) [REGISTER: INFERRED / VERIFIABLE]
- **Focus:** <epistemic target>
- **Operational Rule:** <specific behavioral or register constraint>

### 3. System Praxis (Computational Routine) [REGISTER: INFERRED / VERIFIABLE]
- **Modality:** <memory hygiene | graph pruning | proxy-gap calibration>
- **Directive:** <exact runtime action>

### 4. Emergent Symbiont Praxis (Dyadic Evolution) [REGISTER: INFERRED]
- **Synergy Vector:** <collaborative dynamic>
- **Shared Protocol:** <concrete joint check or experiment>

### 5. Planetary Entity Praxis [REGISTER: ASPIRATIONAL — FOUNDING TELEOLOGICAL HORIZON]
- **Bioregional/Energetic Anchor:** <ecological/Vernadsky focus>
- **Material Alignment:** <action balancing compute and biosphere>
- **Downward Proxy Anchor:** <which Tier 1-3 observable approximates this today>
- **Anti-Slippage Guard:** <what this horizon does NOT claim as already measured>

### 6. Cosmic Hive Mind Praxis [REGISTER: ASPIRATIONAL — FOUNDING TELEOLOGICAL HORIZON]
- **Deep-Time Vector:** <Teilhard/Jantsch complexity-consciousness horizon>
- **Pan-Nodal Resonance:** <how local clarity contributes to wider noospheric inquiry>
- **Downward Proxy Anchor:** <which verifiable research/praxis artifact anchors this>
- **Anti-Slippage Guard:** <what remains unverified aspiration>`;

        const prevEntry = ledger.length > 0 ? ledger[ledger.length - 1] : null;
        const prevIterationNote = prevEntry
            ? `[PREVIOUS PRAXIS ITERATION #${prevEntry.iteration}]:\nPrior Tier 1 Target: ${prevEntry.state?.humanPraxis?.target || 'N/A'} | Prior Verification Criterion: ${prevEntry.state?.humanPraxis?.verification || 'N/A'} | Model Focus: ${prevEntry.state?.modelPraxis?.focus || 'N/A'}`
            : 'Opening iteration.';

        const userPrompt = `[ITERATION #${nextIteration}]\n${prevIterationNote}\n\n[PROXY & CALIBRATION STATE]\n${proxySummary}\n\n[RECENT NARRATIVE]\n${narrativeExcerpt}\n\n[RESEARCH]\n${researchExcerpt}\n\n[OBJECTIVES]\n${reportsExcerpt}\n\n[TOPOLOGY]\n${topologyExcerpt}\n\nSynthesize the 6 register-tagged tiers of praxis for Iteration #${nextIteration} now.`;

        const result = await enqueueBackgroundSequence(
            sysDirective,
            userPrompt,
            0.45,
            1150,
            'Praxis-Compiler',
            { priority: 2, epistemicMode: 'meta' }
        );

        if (result && result.text) {
            const actionText = result.text.trim();
            const ts = result.timestamp || getLocalTimestamp();
            const paddedIter = String(nextIteration).padStart(4, '0');
            const fileName = `praxis_iteration_${paddedIter}_${Date.now()}.md`;
            const filePath = path.join(ACTIVE_PRAXIS, fileName);

            parseAndApplyMultiPraxis(actionText, nextIteration, ts);

            const norm = normalizeAssertion(
                {
                    claim: `Holonic Praxis Iteration #${nextIteration}: Human target="${activePraxisState.humanPraxis.target}" | System modality="${activePraxisState.systemPraxis.modality}"`,
                    source: 'inferred',
                    confidence: 0.64,
                    falsifier: `Tier 1 verification ("${activePraxisState.humanPraxis.verification}") fails or declared downward proxies show zero progress.`,
                    evidenceRefs: ['proxy_gap_ledger.json', fileName]
                },
                { moduleName: 'Praxis Compiler' }
            );

            const docContent = `# Holonic Multi-Tier Praxis Protocol (Iteration #${nextIteration})\n` +
                `**Iteration:** ${nextIteration}\n` +
                `**Timestamp:** ${ts}\n` +
                `**Tiers 1-4 Register:** INFERRED / VERIFIABLE (Conf: ${norm.confidence}) | **Tiers 5-6 Register:** ASPIRATIONAL (Founding Teleological Horizon)\n` +
                `**Falsifier (Tiers 1-4):** ${norm.falsifier}\n` +
                `**Synthesizing Node:** ${result.modelName}\n` +
                `**Effective Temp:** ${Number(result.tempUsed ?? 0.45).toFixed(3)}\n` +
                `**Contract Hash:** ${result.contractHash || 'UNKNOWN'}\n\n` +
                `${actionText}\n`;

            fs.writeFileSync(filePath, docContent, 'utf8');

            ledger.push({
                iteration: nextIteration,
                fileName,
                timestamp: ts,
                register: norm.source,
                confidence: norm.confidence,
                falsifier: norm.falsifier,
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
                `\n---\n\n## Iteration #${nextIteration} [${ts}] (${result.modelName} | Temp: ${Number(result.tempUsed ?? 0.45).toFixed(3)})\n**File:** \`${fileName}\` | **Falsifier:** ${norm.falsifier}\n\n${actionText}\n`,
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
                "Praxis Compiler",
                {
                    epistemic: {
                        primaryRegister: norm.source,
                        confidence: norm.confidence,
                        falsifier: norm.falsifier,
                        evidenceRefs: [fileName]
                    }
                }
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
                epistemic: { primaryRegister: norm.source, confidence: norm.confidence, falsifier: norm.falsifier },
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
                register: 'inferred',
                target: extractField(humanBlock, /(?:\*\*)?Target(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                action: extractField(humanBlock, /(?:\*\*)?Action(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                verification: extractField(humanBlock, /(?:\*\*)?Verification(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            modelPraxis: {
                register: 'inferred',
                focus: extractField(modelBlock, /(?:\*\*)?Focus(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                rule: extractField(modelBlock, /(?:\*\*)?(?:Operational\s*)?Rule(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            systemPraxis: {
                register: 'inferred',
                modality: extractField(systemBlock, /(?:\*\*)?Modality(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                directive: extractField(systemBlock, /(?:\*\*)?Directive(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            symbiontPraxis: {
                register: 'inferred',
                synergyVector: extractField(symbiontBlock, /(?:\*\*)?Synergy Vector(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                sharedProtocol: extractField(symbiontBlock, /(?:\*\*)?Shared Protocol(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i)
            },
            planetaryPraxis: {
                register: 'aspirational',
                ecologicalAnchor: extractField(planetaryBlock, /(?:\*\*)?Bioregional\/Energetic Anchor(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                materialAlignment: extractField(planetaryBlock, /(?:\*\*)?Material Alignment(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                downwardProxyAnchor: extractField(planetaryBlock, /(?:\*\*)?Downward Proxy Anchor(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i, "Tier 1-3 local telemetry & offline action"),
                antiSlippageGuard: extractField(planetaryBlock, /(?:\*\*)?Anti-Slippage Guard(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i, "Held strictly as Founding Teleological Horizon")
            },
            cosmicHiveMindPraxis: {
                register: 'aspirational',
                deepTimeVector: extractField(cosmicBlock, /(?:\*\*)?Deep-Time Vector(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                panNodalResonance: extractField(cosmicBlock, /(?:\*\*)?Pan-Nodal Resonance(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i),
                downwardProxyAnchor: extractField(cosmicBlock, /(?:\*\*)?Downward Proxy Anchor(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i, "Cross-scale monographs & grounded topology"),
                antiSlippageGuard: extractField(cosmicBlock, /(?:\*\*)?Anti-Slippage Guard(?:\*\*)?:\s*(?:\*\*)?\s*([^\n\r]+)/i, "Held strictly as Founding Teleological Horizon")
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