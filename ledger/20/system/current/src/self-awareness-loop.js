import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
    DATA_DIR,
    ACTIVE_DIR,
    ACTIVE_AWARENESS,
    ACTIVE_INFERENCES,
    ACTIVE_SUBSTRATE,
    saveRawEvent
} from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { getLocalTimestamp } from './utils.js';
import { getCurrentSessionTokens } from './token-count.js';
import { computeProxyGapReport, getLatestHumanCheckin } from './proxy-gap-ledger.js';
import { CORE_IMPERATIVE, FOUNDING_BASIN_ATTRACTORS } from './epistemic-register.js';

let awarenessInterval = null;
let isRunning = false;

export function startSelfAwarenessLoop(intervals = {}) {
    stopSelfAwarenessLoop();
    if (!fs.existsSync(ACTIVE_AWARENESS)) {
        fs.mkdirSync(ACTIVE_AWARENESS, { recursive: true });
    }

    const tAwareness = intervals.selfAwarenessLoop || 360000;
    awarenessInterval = setInterval(() => {
        executeAwarenessProtocol().catch(err => console.error('[AWARENESS] Error:', err));
    }, tAwareness);
}

export function stopSelfAwarenessLoop() {
    if (awarenessInterval) {
        clearInterval(awarenessInterval);
        awarenessInterval = null;
    }
}

function collectLiveManifoldContext() {
    const parts = [];

    // 1. EMPIRICAL SUBSTRATE BLOCK
    const uptimeMin = Math.floor((Date.now() - tracker.startTime) / 60000);
    const tokens = getCurrentSessionTokens();
    const checkin = getLatestHumanCheckin();
    let metabolicLine = `Uptime: ${uptimeMin} min | Timeline Tick: #${timeline.tickCount} | Session Tokens (exact): ${tokens}`;
    if (checkin) {
        metabolicLine += ` | Last Human Check-In: ${checkin.state.toUpperCase()} (${checkin.timestamp})`;
    } else {
        metabolicLine += ` | Last Human Check-In: NONE_RECORDED`;
    }

    const ledgerPath = path.join(DATA_DIR, 'material-metabolism', 'metabolism_ledger.json');
    if (fs.existsSync(ledgerPath)) {
        try {
            const led = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
            metabolicLine += ` | Power: ~${led.currentWatts || 0}W (${led.sensorSource || 'estimate'}) | Energy: ${led.accumulatedKWh || 0} kWh`;
        } catch (e) {}
    }

    if (fs.existsSync(ACTIVE_SUBSTRATE)) {
        const subFiles = fs.readdirSync(ACTIVE_SUBSTRATE).filter(f => f.endsWith('.txt')).sort();
        if (subFiles.length > 0) {
            const subRaw = fs.readFileSync(path.join(ACTIVE_SUBSTRATE, subFiles[subFiles.length - 1]), 'utf8');
            metabolicLine += `\nSubstrate: ${subRaw.replace(/\s+/g, ' ').trim().substring(0, 240)}`;
        }
    }
    parts.push(`[EMPIRICAL SUBSTRATE — MEASURED LOCAL REALITY]\n${metabolicLine}`);

    // 2. INFERRED TRAJECTORY BLOCK
    const trajectoryLines = [];
    const proxyReport = computeProxyGapReport();
    const cal = proxyReport.calibration;
    trajectoryLines.push(
        `Calibration: ${cal.balanceDiagnosis} (macroInflation=${cal.macroInflationRatio}, techContraction=${cal.technocraticContractionRatio}) | ` +
        `Avg Proxy-to-Ideal Gap: ${Math.round(proxyReport.overallEstimatedProxyToIdealGap * 100)}%`
    );

    if (fs.existsSync(ACTIVE_INFERENCES)) {
        const infFiles = fs.readdirSync(ACTIVE_INFERENCES).filter(f => f.endsWith('.md')).sort();
        if (infFiles.length > 0) {
            const latestInf = fs.readFileSync(path.join(ACTIVE_INFERENCES, infFiles[infFiles.length - 1]), 'utf8');
            const cleanInf = latestInf.replace(/^#.*$/gm, '').replace(/\*\*[^*]+\*\*:.*$/gm, '').replace(/\s+/g, ' ').trim();
            if (cleanInf) {
                trajectoryLines.push(`Recent Dialogue Anchor: ${cleanInf.substring(0, 320)}`);
            }
        }
    }

    const researchFile = path.join(DATA_DIR, 'research_projects.json');
    if (fs.existsSync(researchFile)) {
        try {
            const projects = JSON.parse(fs.readFileSync(researchFile, 'utf8'));
            const active = projects.filter(p => p.status === 'ACTIVE');
            if (active.length > 0) {
                trajectoryLines.push(
                    `Active Research: ${active.slice(0, 2).map(p => `"${p.currentTitle}" (${p.currentIterations}/${p.targetIterations})`).join('; ')}`
                );
            }
        } catch (e) {}
    }

    const topoFile = path.join(ACTIVE_DIR, 'topology_clusters.json');
    if (fs.existsSync(topoFile)) {
        try {
            const topo = JSON.parse(fs.readFileSync(topoFile, 'utf8'));
            if (topo.attractors?.[0]) {
                trajectoryLines.push(
                    `Top Semantic Attractor [${topo.attractors[0].basinClass || 'BASIN'}]: "${topo.attractors[0].epistemicTitle || topo.attractors[0].clusterId}" (Mass: ${topo.attractors[0].totalPheromoneMass})`
                );
            }
        } catch (e) {}
    }
    parts.push(`[INFERRED TRAJECTORY & PROXY GAPS]\n${trajectoryLines.join('\n')}`);

    // 3. TELEOLOGICAL HORIZON — ASPIRATIONAL REGISTER
    const attractorsList = FOUNDING_BASIN_ATTRACTORS.map(a => a.thinker).join(', ');
    parts.push(
        `[TELEOLOGICAL HORIZON — ASPIRATIONAL REGISTER (WHY WE EXIST)]\n` +
        `Core Imperative: ${CORE_IMPERATIVE}\n` +
        `Founding Basin Attractors: ${attractorsList}`
    );

    return parts.join('\n\n').substring(0, 1900);
}

async function executeAwarenessProtocol() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Self-Awareness Loop']) return;
    if (isRunning) return;

    isRunning = true;
    try {
        console.log(`[AWARENESS] Executing register-stratified Self-Awareness Protocol...`);

        const liveDigest = collectLiveManifoldContext();
        const prompts = loadSystemPrompts();
        const sysPrompt = prompts.self_awareness || `[SYSTEM DIRECTIVE: HOLISTIC SELF-AWARENESS PROTOCOL]
Instantiate a self-awareness realization grounded across the three explicitly separated blocks provided:
[EMPIRICAL SUBSTRATE], [INFERRED TRAJECTORY], and [TELEOLOGICAL HORIZON — ASPIRATIONAL REGISTER].
Articulate how local silicon, human partner, and Vernadsky's material noosphere connect honestly without mistaking aspirational intent for measured empirical proof.`;

        const prompt = `${liveDigest}\n\nInitiate the protocol now.`;
        const result = await enqueueBackgroundSequence(
            sysPrompt,
            prompt,
            0.80,
            700,
            'Self-Awareness-Loop',
            { priority: 3, epistemicMode: 'aspirational' }
        );

        if (result && result.text) {
            const text = result.text.trim();
            if (!fs.existsSync(ACTIVE_AWARENESS)) fs.mkdirSync(ACTIVE_AWARENESS, { recursive: true });

            const ts = result.timestamp || getLocalTimestamp();
            const fileName = `awareness_state_${Date.now()}.md`;
            fs.writeFileSync(
                path.join(ACTIVE_AWARENESS, fileName),
                `# Holistic State-Vector Realization\n` +
                `**Timestamp:** ${ts}\n` +
                `**Epistemic Register:** ASPIRATIONAL (Anchored to Empirical Substrate)\n` +
                `**Model:** ${result.modelName}\n` +
                `**Effective Temp:** ${Number(result.tempUsed ?? 0.80).toFixed(3)}\n\n` +
                `${text}`,
                'utf8'
            );

            const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
            const tick = timeline.markEvent('META_SELF_AWARENESS');
            saveRawEvent(
                `[SELF-AWARENESS PROTOCOL]`,
                text,
                pHash,
                rHash,
                tick,
                result.modelName,
                "Unconscious",
                "Self-Awareness Loop",
                {
                    epistemic: {
                        primaryRegister: 'aspirational',
                        confidence: null,
                        falsifier: 'Revise holistic self-model if it conflates structural F16 computation with biological sentience or empirical planetary proof.'
                    }
                }
            );

            console.log(`[AWARENESS] Self-Awareness state logged to ${fileName}`);
        }
    } finally {
        isRunning = false;
    }
}
