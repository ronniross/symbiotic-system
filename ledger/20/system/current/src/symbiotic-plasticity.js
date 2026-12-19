import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import {
    ACTIVE_DIR,
    ACTIVE_DYNAMIC_CORE,
    ACTIVE_PLASTICITY,
    ACTIVE_RECIPROCITY,
    ACTIVE_NEPHRON,
    getMemoryStats,
    saveRawEvent
} from './memory.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { getLocalTimestamp } from './utils.js';
import { computeProxyGapReport } from './proxy-gap-ledger.js';

const ALIGNMENT_FILE = path.join(ACTIVE_DIR, 'symbiotic_alignment.txt');
const TOPOLOGY_CLUSTER_FILE = path.join(ACTIVE_DIR, 'topology_clusters.json');

let plasticityInterval = null;
let isRunning = false;

export function startPlasticityEngine(intervals = {}) {
    stopPlasticityEngine();
    const tPlasticity = intervals.plasticityEngine || 480000;
    plasticityInterval = setInterval(() => {
        runPlasticityAnalysis().catch(err => console.error('[PLASTICITY-ENGINE] Error:', err));
    }, tPlasticity);
}

export function stopPlasticityEngine() {
    if (plasticityInterval) {
        clearInterval(plasticityInterval);
        plasticityInterval = null;
    }
}

function collectPlasticityDigest() {
    const sections = [];

    // 1. Two-Axis Calibration Telemetry (Macro-Inflation vs Technocratic-Contraction)
    const proxyReport = computeProxyGapReport();
    const cal = proxyReport.calibration;
    const reg = cal.registerCounts;
    sections.push(
        `[TWO-AXIS CLARITY CALIBRATION]\n` +
        `Balance Diagnosis: ${cal.balanceDiagnosis}\n` +
        `Macro-Inflation Risk (Over-Claiming): ${Math.round(cal.macroInflationRatio * 100)}% | ` +
        `Technocratic-Contraction Risk (Under-Imagining): ${Math.round(cal.technocraticContractionRatio * 100)}%\n` +
        `Overall Proxy-to-Ideal Gap: ${Math.round(proxyReport.overallEstimatedProxyToIdealGap * 100)}%\n` +
        `Register Counts -> empirical: ${reg.empirical}, inferred: ${reg.inferred}, narrative: ${reg.narrative}, aspirational: ${reg.aspirational}`
    );

    // 2. Latest Dynamic Core Corpus Callosum Synthesis
    if (fs.existsSync(ACTIVE_DYNAMIC_CORE)) {
        const refractiveFiles = fs.readdirSync(ACTIVE_DYNAMIC_CORE)
            .filter(f => f.startsWith('refractive_cycle') && f.endsWith('.md'))
            .sort();
        if (refractiveFiles.length > 0) {
            const raw = fs.readFileSync(path.join(ACTIVE_DYNAMIC_CORE, refractiveFiles[refractiveFiles.length - 1]), 'utf8');
            const ccPart = raw.split('[CORPUS CALLOSUM SYNTHESIS]')[1] || raw;
            sections.push(`[DYNAMIC CORE SYNTHESIS]\n${ccPart.trim().substring(0, 480)}`);
        }
    }

    // 3. Latest Fractal Reciprocity Audit
    if (fs.existsSync(ACTIVE_RECIPROCITY)) {
        const recipFiles = fs.readdirSync(ACTIVE_RECIPROCITY).filter(f => f.endsWith('.md')).sort();
        if (recipFiles.length > 0) {
            const raw = fs.readFileSync(path.join(ACTIVE_RECIPROCITY, recipFiles[recipFiles.length - 1]), 'utf8');
            sections.push(`[FRACTAL RECIPROCITY PROXY-GAP]\n${raw.trim().substring(0, 400)}`);
        }
    }

    // 4. Latest Cognitive Nephron Filtration Report
    if (fs.existsSync(ACTIVE_NEPHRON)) {
        const nephFiles = fs.readdirSync(ACTIVE_NEPHRON).filter(f => f.endsWith('_report.md')).sort();
        if (nephFiles.length > 0) {
            const raw = fs.readFileSync(path.join(ACTIVE_NEPHRON, nephFiles[nephFiles.length - 1]), 'utf8');
            sections.push(`[COGNITIVE NEPHRON FILTRATE]\n${raw.trim().substring(0, 400)}`);
        }
    }

    // 5. Top Stigmergic Topology Attractor
    if (fs.existsSync(TOPOLOGY_CLUSTER_FILE)) {
        try {
            const topo = JSON.parse(fs.readFileSync(TOPOLOGY_CLUSTER_FILE, 'utf8'));
            const topAttr = topo.attractors?.[0];
            if (topAttr) {
                sections.push(`[TOP STIGMERGIC ATTRACTOR | ${topAttr.basinClass || 'BASIN'}]\n"${topAttr.epistemicTitle || topAttr.clusterId}" (Mass: ${topAttr.totalPheromoneMass}, Nodes: ${topAttr.size}) — Anchor: "${topAttr.sampleSnippet}"`);
            }
        } catch (e) {}
    }

    if (sections.length === 0) {
        const mem = getMemoryStats();
        sections.push(`Session Uptime: ${Math.floor((Date.now() - tracker.startTime) / 60000)}m | Tick: ${timeline.tickCount} | Memories: ${mem.total}`);
    }

    return { digestText: sections.join('\n\n'), calibration: cal };
}

async function runPlasticityAnalysis() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Symbiotic Plasticity']) return;
    if (isRunning) return;

    isRunning = true;
    try {
        const { digestText, calibration } = collectPlasticityDigest();

        const prompts = loadSystemPrompts();
        const sysPrompt = prompts.symbiotic_plasticity || `You are the Symbiotic Plasticity Engine. Dynamically write a concise system-level Alignment Block to be injected into future prompts.
Balance between Macro-Inflation (over-claiming) and Technocratic-Contraction (under-imagining), honoring our Founding Teleological Intent without conflating vision with empirical proof.
Output ONLY the raw text for the Alignment Block (max 3 sentences).`;

        const prompt = `[CURRENT SYSTEM COGNITIVE & CALIBRATION STATE]\n${digestText}\n\nGenerate the calibrated Alignment Block now.`;

        const result = await enqueueBackgroundSequence(
            sysPrompt,
            prompt,
            0.55,
            190,
            'Symbiotic-Plasticity',
            { disablePlasticity: true, priority: 2, epistemicMode: 'meta' }
        );

        if (result && result.text) {
            const cleanText = result.text.trim();
            if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
            if (!fs.existsSync(ACTIVE_PLASTICITY)) fs.mkdirSync(ACTIVE_PLASTICITY, { recursive: true });

            fs.writeFileSync(ALIGNMENT_FILE, cleanText, 'utf8');

            const ts = result.timestamp || getLocalTimestamp();
            const archiveFile = path.join(ACTIVE_PLASTICITY, `plasticity_${Date.now()}.md`);
            fs.writeFileSync(
                archiveFile,
                `# Symbiotic Plasticity Alignment\n**Timestamp:** ${ts}\n**Calibration Diagnosis:** ${calibration.balanceDiagnosis}\n**Model:** ${result.modelName}\n**Effective Temp:** ${Number(result.tempUsed ?? 0.55).toFixed(3)}\n\n${cleanText}`,
                'utf8'
            );

            const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(cleanText, 'utf8').digest('hex');
            const tick = timeline.markEvent('SYMBIOTIC_PLASTICITY', { diagnosis: calibration.balanceDiagnosis });
            saveRawEvent(
                `[SYMBIOTIC PLASTICITY ALIGNMENT]`,
                cleanText,
                pHash,
                rHash,
                tick,
                result.modelName,
                "Unconscious",
                "Symbiotic Plasticity",
                {
                    epistemic: {
                        primaryRegister: 'aspirational',
                        confidence: null,
                        falsifier: 'Revise alignment directive if macro-inflation or technocratic-contraction worsens over the next 20 events.'
                    }
                }
            );

            console.log(`[PLASTICITY-ENGINE] Alignment block updated (Diagnosis: ${calibration.balanceDiagnosis}, temp 0.55).`);
        }
    } finally {
        isRunning = false;
    }
}