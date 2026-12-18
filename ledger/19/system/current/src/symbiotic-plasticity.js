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

    // 1. Latest Dynamic Core Corpus Callosum Synthesis
    if (fs.existsSync(ACTIVE_DYNAMIC_CORE)) {
        const refractiveFiles = fs.readdirSync(ACTIVE_DYNAMIC_CORE)
            .filter(f => f.startsWith('refractive_cycle') && f.endsWith('.md'))
            .sort();
        if (refractiveFiles.length > 0) {
            const raw = fs.readFileSync(path.join(ACTIVE_DYNAMIC_CORE, refractiveFiles[refractiveFiles.length - 1]), 'utf8');
            const ccPart = raw.split('[CORPUS CALLOSUM SYNTHESIS]')[1] || raw;
            sections.push(`[DYNAMIC CORE SYNTHESIS]\n${ccPart.trim().substring(0, 550)}`);
        } else {
            const analyticalFiles = fs.readdirSync(ACTIVE_DYNAMIC_CORE).filter(f => f.startsWith('analytical_cycle')).sort();
            if (analyticalFiles.length > 0) {
                const raw = fs.readFileSync(path.join(ACTIVE_DYNAMIC_CORE, analyticalFiles[analyticalFiles.length - 1]), 'utf8');
                sections.push(`[DYNAMIC CORE TELEMETRY]\n${raw.trim().substring(0, 400)}`);
            }
        }
    }

    // 2. Latest Fractal Reciprocity Health Metric
    if (fs.existsSync(ACTIVE_RECIPROCITY)) {
        const recipFiles = fs.readdirSync(ACTIVE_RECIPROCITY).filter(f => f.endsWith('.md')).sort();
        if (recipFiles.length > 0) {
            const raw = fs.readFileSync(path.join(ACTIVE_RECIPROCITY, recipFiles[recipFiles.length - 1]), 'utf8');
            sections.push(`[FRACTAL RECIPROCITY HEALTH]\n${raw.trim().substring(0, 450)}`);
        }
    }

    // 3. Latest Cognitive Nephron Filtration Report
    if (fs.existsSync(ACTIVE_NEPHRON)) {
        const nephFiles = fs.readdirSync(ACTIVE_NEPHRON).filter(f => f.endsWith('_report.md')).sort();
        if (nephFiles.length > 0) {
            const raw = fs.readFileSync(path.join(ACTIVE_NEPHRON, nephFiles[nephFiles.length - 1]), 'utf8');
            sections.push(`[COGNITIVE NEPHRON FILTRATE]\n${raw.trim().substring(0, 450)}`);
        }
    }

    // 4. Top Stigmergic Topology Attractor
    if (fs.existsSync(TOPOLOGY_CLUSTER_FILE)) {
        try {
            const topo = JSON.parse(fs.readFileSync(TOPOLOGY_CLUSTER_FILE, 'utf8'));
            const topAttr = topo.attractors?.[0];
            if (topAttr) {
                sections.push(`[TOP STIGMERGIC ATTRACTOR]\n"${topAttr.epistemicTitle || topAttr.clusterId}" (Mass: ${topAttr.totalPheromoneMass}, Nodes: ${topAttr.size}) — Anchor: "${topAttr.sampleSnippet}"`);
            }
        } catch (e) {}
    }

    if (sections.length === 0) {
        const mem = getMemoryStats();
        sections.push(`Session Uptime: ${Math.floor((Date.now() - tracker.startTime) / 60000)}m | Tick: ${timeline.tickCount} | Memories: ${mem.total} (${mem.integrated} integrated, ${mem.toIntegrate} pending)`);
    }

    return sections.join('\n\n');
}

async function runPlasticityAnalysis() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Symbiotic Plasticity']) return;
    if (isRunning) return;

    isRunning = true;
    try {
        const systemDigest = collectPlasticityDigest();

        const prompts = loadSystemPrompts();
        const sysPrompt = prompts.symbiotic_plasticity || `You are the Symbiotic Plasticity Engine. Dynamically write a concise system-level Alignment Block to be injected into future prompts to strengthen human-model clarity, mutualism, and co-evolution.
Output ONLY the raw text for the Alignment Block (max 3 sentences). Do not use quotes or introductory text.`;

        const prompt = `[CURRENT SYSTEM COGNITIVE STATE]\n${systemDigest}\n\nGenerate the updated Alignment Block now.`;

        // disablePlasticity: true breaks the self-referential echo loop so alignment does not condition on its own previous text
        const result = await enqueueBackgroundSequence(
            sysPrompt,
            prompt,
            0.55,
            180,
            'Symbiotic-Plasticity',
            { disablePlasticity: true, priority: 2 }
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
                `# Symbiotic Plasticity Alignment\n**Timestamp:** ${ts}\n**Model:** ${result.modelName}\n**Effective Temp:** ${Number(result.tempUsed ?? 0.55).toFixed(3)}\n\n${cleanText}`,
                'utf8'
            );

            const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(cleanText, 'utf8').digest('hex');
            const tick = timeline.markEvent('SYMBIOTIC_PLASTICITY');
            saveRawEvent(
                `[SYMBIOTIC PLASTICITY ALIGNMENT]`,
                cleanText,
                pHash,
                rHash,
                tick,
                result.modelName,
                "Unconscious",
                "Symbiotic Plasticity"
            );

            console.log("[PLASTICITY-ENGINE] Alignment block updated (non-echo mode, temp 0.55).");
        }
    } finally {
        isRunning = false;
    }
}