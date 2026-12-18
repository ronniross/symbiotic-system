import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import {
    ACTIVE_DIR,
    ACTIVE_NARRATIVE,
    ACTIVE_AWARENESS,
    ACTIVE_REFLECTION,
    ACTIVE_GESTALT,
    ACTIVE_SYNAPTIC_UNIONS,
    ACTIVE_DYNAMIC_CORE,
    ACTIVE_INFERENCES,
    ACTIVE_HUMAN_INFERENCES,
    ACTIVE_DREAM_NARRATIVES,
    ACTIVE_ORTHOGONALITY,
    ACTIVE_RECIPROCITY,
    ACTIVE_MEMORIES,
    saveRawEvent,
    retireMemoryNode
} from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { extractEpistemicPayload } from './epistemic-payload.js';

export const NEPHRON_DIR = path.join(ACTIVE_DIR, 'cognitive_nephron');
export const REABSORPTION_DIR = path.join(NEPHRON_DIR, 'reabsorption');
export const EXCRETION_DIR = path.join(NEPHRON_DIR, 'excretion');
export const ANTICORPUS_LEDGER = path.join(NEPHRON_DIR, 'anticorpus_ledger.json');

let nephronInterval = null;
let initialRetryTimeout = null;
let isFiltering = false;
let hasCompletedCycleThisSession = false;

const STRICT_NEPHRON_SCHEMA = `Execute a 3-step renal filtration cycle on the provided cognitive plasma:
1. Glomerular Filtration: Reject grand poetic noise, vague analogies, and unfalsifiable rhetoric.
2. Tubular Reabsorption: Recover concrete verifiable primitives and causal mechanisms.
3. Tubular Excretion & Anticorpus: Isolate toxic linguistic loops into Anticorpus rules.

Respond STRICTLY with valid JSON matching this schema (no markdown commentary outside JSON):
{
  "osmotic_pressure_detected": "string",
  "reabsorbed_primitives": [
    {
      "claim": "string",
      "mechanism": "string",
      "domain": "physics | biology | computation | neurology | sociopolitics"
    }
  ],
  "excreted_waste": [
    {
      "toxic_phrase_or_loop": "string",
      "fallacy_or_defect": "unfalsifiable_metaphor | recursive_etymology | pseudo_profundity | unanchored_analogy"
    }
  ],
  "anticorpus_directives": [
    {
      "pattern_name": "string",
      "rejection_heuristic": "string",
      "target_node_ids": ["string"]
    }
  ]
}`;

function ensureDirectories() {
    [NEPHRON_DIR, REABSORPTION_DIR, EXCRETION_DIR].forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });
}

function loadAnticorpusLedger() {
    if (fs.existsSync(ANTICORPUS_LEDGER)) {
        try {
            return JSON.parse(fs.readFileSync(ANTICORPUS_LEDGER, 'utf8'));
        } catch (e) {
            return [];
        }
    }
    return [];
}

function saveAnticorpusLedger(ledger) {
    ensureDirectories();
    fs.writeFileSync(ANTICORPUS_LEDGER, JSON.stringify(ledger, null, 2), 'utf8');
}

function collectCognitivePlasma() {
    const plasmaSources = [
        { dir: ACTIVE_NARRATIVE, label: 'Active Narrative' },
        { dir: ACTIVE_AWARENESS, label: 'Self-Awareness' },
        { dir: ACTIVE_REFLECTION, label: 'Self-Reflection' },
        { dir: ACTIVE_GESTALT, label: 'Cross-Scale Gestalt' },
        { dir: ACTIVE_SYNAPTIC_UNIONS, label: 'Synaptic Unions' },
        { dir: ACTIVE_DYNAMIC_CORE, label: 'Dynamic Core' },
        { dir: ACTIVE_INFERENCES, label: 'Conscious Inferences' },
        { dir: ACTIVE_HUMAN_INFERENCES, label: 'Human Inferences' },
        { dir: ACTIVE_DREAM_NARRATIVES, label: 'Dream Narratives' },
        { dir: ACTIVE_ORTHOGONALITY, label: 'Constructive Orthogonality' },
        { dir: ACTIVE_RECIPROCITY, label: 'Fractal Reciprocity' }
    ];

    let combinedText = '';
    const sampledNodeIds = [];
    const MAX_PLASMA_CHARS = 3600;

    for (const source of plasmaSources) {
        if (combinedText.length >= MAX_PLASMA_CHARS) break;
        if (!fs.existsSync(source.dir)) continue;

        const files = fs.readdirSync(source.dir).filter(f => f.endsWith('.md')).sort();
        if (files.length === 0) continue;

        const latestFile = files[files.length - 1];
        try {
            const content = fs.readFileSync(path.join(source.dir, latestFile), 'utf8').trim();
            if (!content) continue;

            const remaining = MAX_PLASMA_CHARS - combinedText.length;
            const snippet = content.substring(0, Math.min(700, remaining));
            combinedText += `\n--- [PLASMA SAMPLE: ${source.label} | ${latestFile}] ---\n${snippet}\n`;

            const matches = content.match(/event_\d+_\d+/g) || latestFile.match(/event_\d+_\d+/g) || [];
            for (const m of matches) {
                if (!sampledNodeIds.includes(m)) sampledNodeIds.push(m);
            }
        } catch (e) {}
    }

    if (!combinedText.trim() && fs.existsSync(ACTIVE_MEMORIES)) {
        const memFiles = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json')).sort().reverse();
        let taken = 0;

        for (const mf of memFiles) {
            if (taken >= 3 || combinedText.length >= MAX_PLASMA_CHARS) break;
            try {
                const mem = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, mf), 'utf8'));
                if (mem.module === 'Cognitive Nephron') continue;

                const extracted = extractEpistemicPayload(mem);
                const body = String(extracted.embedText || mem.response || mem.prompt || '').trim();
                if (!body) continue;

                const snippet = body.substring(0, 750);
                combinedText += `\n--- [PLASMA MEMORY: ${mem.module || mem.type || 'Memory'} | ${mem.id}] ---\n${snippet}\n`;
                if (mem.id && !sampledNodeIds.includes(mem.id)) sampledNodeIds.push(mem.id);
                taken++;
            } catch (e) {}
        }
    }

    return { plasmaText: combinedText, sampledNodeIds };
}

function repairAndParseJson(rawText) {
    if (!rawText || typeof rawText !== 'string') throw new Error("Empty model response.");
    let clean = rawText.trim();
    if (clean.startsWith('```')) {
        clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    }

    const firstBrace = clean.indexOf('{');
    if (firstBrace === -1) throw new Error("No JSON object boundaries found in text.");

    const lastBrace = clean.lastIndexOf('}');
    const candidate = lastBrace > firstBrace
        ? clean.substring(firstBrace, lastBrace + 1)
        : clean.substring(firstBrace);

    try {
        return JSON.parse(candidate);
    } catch (firstErr) {
        let repaired = candidate
            .replace(/,\s*([}\]])/g, '$1')
            .replace(/[\u0000-\u0019]+/g, ' ');

        try {
            return JSON.parse(repaired);
        } catch (secondErr) {
            let openBraces = 0;
            let openBrackets = 0;
            let inString = false;
            let escaped = false;

            for (let i = 0; i < repaired.length; i++) {
                const ch = repaired[i];
                if (escaped) {
                    escaped = false;
                    continue;
                }
                if (ch === '\\') {
                    escaped = true;
                    continue;
                }
                if (ch === '"') {
                    inString = !inString;
                    continue;
                }
                if (!inString) {
                    if (ch === '{') openBraces++;
                    else if (ch === '}') openBraces--;
                    else if (ch === '[') openBrackets++;
                    else if (ch === ']') openBrackets--;
                }
            }

            if (inString) repaired += '"';
            repaired = repaired.replace(/,\s*$/, '');
            while (openBrackets > 0) { repaired += ']'; openBrackets--; }
            while (openBraces > 0) { repaired += '}'; openBraces--; }
            repaired = repaired.replace(/,\s*([}\]])/g, '$1');

            return JSON.parse(repaired);
        }
    }
}

function buildProseFallbackPayload(rawText) {
    const clean = String(rawText || '').trim();
    const lines = clean.split('\n').map(l => l.trim()).filter(Boolean);
    const summaryLine = lines[0] ? lines[0].replace(/^#+\s*/, '').substring(0, 220) : 'Prose filtration pass completed.';

    return {
        osmotic_pressure_detected: summaryLine,
        reabsorbed_primitives: [
            {
                claim: summaryLine,
                mechanism: clean.substring(0, 900),
                domain: 'computation'
            }
        ],
        excreted_waste: [],
        anticorpus_directives: [],
        _rawFallbackText: clean
    };
}

function scheduleInitialCheck(delayMs = 90000) {
    if (initialRetryTimeout) clearTimeout(initialRetryTimeout);
    initialRetryTimeout = setTimeout(async () => {
        if (isShuttingDown) return;
        const res = await runNephronFiltrationCycle().catch(() => null);
        if (!hasCompletedCycleThisSession && !isShuttingDown && res?.empty) {
            scheduleInitialCheck(120000);
        }
    }, delayMs);
}

export function startCognitiveNephron(intervals = {}) {
    stopCognitiveNephron();
    ensureDirectories();
    hasCompletedCycleThisSession = false;

    const intervalMs = intervals.cognitiveNephron || 600000;

    nephronInterval = setInterval(() => {
        runNephronFiltrationCycle().catch(err =>
            console.error('[COGNITIVE-NEPHRON] Filtration error:', err)
        );
    }, intervalMs);

    scheduleInitialCheck(90000);

    console.log(`[COGNITIVE-NEPHRON] Renal osmotic filtration online (${intervalMs / 60000} min cadence).`);
}

export function stopCognitiveNephron() {
    if (initialRetryTimeout) {
        clearTimeout(initialRetryTimeout);
        initialRetryTimeout = null;
    }
    if (nephronInterval) {
        clearInterval(nephronInterval);
        nephronInterval = null;
    }
}

export async function runNephronFiltrationCycle() {
    if (isFiltering || tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Cognitive Nephron']) {
        return null;
    }

    isFiltering = true;
    ensureDirectories();

    try {
        console.log(`[COGNITIVE-NEPHRON] Engaging Glomerular Filtration & Osmotic Homeostasis pass...`);

        const { plasmaText, sampledNodeIds } = collectCognitivePlasma();
        if (!plasmaText.trim()) {
            console.log(`[COGNITIVE-NEPHRON] Cognitive plasma is empty. Waiting for session inferences or logs before filtering.`);
            return {
                cycleId: null,
                empty: true,
                message: 'No cognitive plasma detected yet. Send a chat message or allow a background loop to generate output first.'
            };
        }

        const prompts = loadSystemPrompts();
        const baseDirective = prompts.cognitive_nephron ||
            `You are the Cognitive Nephron of the Symbiotic Architecture—the biological filtering unit maintaining osmotic balance between linguistic symbiosis and hard physical reality.`;

        const sysDirective = `${baseDirective}\n\n${STRICT_NEPHRON_SCHEMA}`;

        const userPrompt = `[COGNITIVE PLASMA SAMPLE]\n${plasmaText}\n\n[DETECTED ACTIVE NODE IDS IN STREAM]\n${sampledNodeIds.join(', ') || 'None indexed'}\n\nPerform Glomerular Filtration, Tubular Reabsorption, and Anticorpus Excretion now. Output ONLY valid JSON.`;

        const result = await enqueueBackgroundSequence(
            sysDirective,
            userPrompt,
            0.25,
            900,
            'Cognitive-Nephron',
            { priority: 1 }
        );

        if (!result || !result.text || !result.text.trim()) {
            console.warn('[COGNITIVE-NEPHRON] Model returned empty output during filtration cycle.');
            return null;
        }

        let parsed;
        let usedFallback = false;
        try {
            parsed = repairAndParseJson(result.text);
        } catch (e) {
            console.warn('[COGNITIVE-NEPHRON] JSON parse notice, falling back to structured text preservation:', e.message);
            parsed = buildProseFallbackPayload(result.text);
            usedFallback = true;
        }

        const timestamp = result.timestamp || getLocalTimestamp();
        const cycleId = `nephron_${Date.now()}`;

        const reabsorbedList = Array.isArray(parsed.reabsorbed_primitives) ? parsed.reabsorbed_primitives : [];
        let reabsorptionDoc = `# Tubular Reabsorption: Empirical Filtrate\n**Timestamp:** ${timestamp}\n**Cycle:** ${cycleId}\n**Model:** ${result.modelName}\n**Effective Temp:** ${Number(result.tempUsed ?? 0.25).toFixed(3)}\n**Osmotic Assessment:** ${parsed.osmotic_pressure_detected || 'Evaluated'}\n\n`;

        if (reabsorbedList.length === 0) {
            reabsorptionDoc += `*No discrete empirical primitives isolated in this cycle.*\n\n`;
        } else {
            reabsorbedList.forEach((p, idx) => {
                const domainLabel = p?.domain ? String(p.domain).toUpperCase() : 'GENERAL';
                const claim = p?.claim || 'Unspecified claim';
                const mechanism = p?.mechanism || 'No causal mechanism specified';
                reabsorptionDoc += `### Primitive ${idx + 1} [${domainLabel}]\n- **Empirical Claim:** ${claim}\n- **Causal Mechanism:** ${mechanism}\n\n`;
            });
        }

        if (usedFallback && parsed._rawFallbackText) {
            reabsorptionDoc += `### Raw Filtration Transcript\n${parsed._rawFallbackText}\n\n`;
        }

        const reabsorptionFile = path.join(REABSORPTION_DIR, `${cycleId}_reabsorption.md`);
        fs.writeFileSync(reabsorptionFile, reabsorptionDoc, 'utf8');

        const excretedWaste = Array.isArray(parsed.excreted_waste) ? parsed.excreted_waste : [];
        const anticorpora = Array.isArray(parsed.anticorpus_directives) ? parsed.anticorpus_directives : [];

        let excretionDoc = `# Excreted Metabolic Toxicity & Anticorpus Ledger\n**Timestamp:** ${timestamp}\n**Cycle:** ${cycleId}\n**Model:** ${result.modelName}\n\n## Excreted Linguistic Toxins\n`;
        if (excretedWaste.length === 0) {
            excretionDoc += `*No toxic linguistic loops excreted in this cycle.*\n`;
        } else {
            excretedWaste.forEach(w => {
                const defect = w?.fallacy_or_defect || 'unanchored_analogy';
                const phrase = w?.toxic_phrase_or_loop || '';
                excretionDoc += `- **[${defect}]:** "${phrase}"\n`;
            });
        }

        excretionDoc += `\n## Generated Anticorpora & Pruning Directives\n`;
        if (anticorpora.length === 0) {
            excretionDoc += `*No new anticorpus pruning rules triggered.*\n`;
        } else {
            anticorpora.forEach(a => {
                const patName = a?.pattern_name || 'Unnamed Pattern';
                const rule = a?.rejection_heuristic || 'Avoid ungrounded abstraction.';
                const targets = Array.isArray(a?.target_node_ids) ? a.target_node_ids : [];
                excretionDoc += `### Anticorpus: ${patName}\n**Rejection Rule:** ${rule}\n`;
                if (targets.length > 0) {
                    excretionDoc += `**Targeted Nodes for Immediate Pruning:** ${targets.join(', ')}\n`;
                }
                excretionDoc += '\n';
            });
        }

        const excretionFile = path.join(EXCRETION_DIR, `${cycleId}_anticorpora.md`);
        fs.writeFileSync(excretionFile, excretionDoc, 'utf8');

        const combinedReport = `# Cognitive Nephron Filtration Report (${cycleId})\n` +
            `**Timestamp:** ${timestamp}\n` +
            `**Model:** ${result.modelName}\n` +
            `**Effective Temp:** ${Number(result.tempUsed ?? 0.25).toFixed(3)}\n` +
            `**Contract Integrity:** ${result.isValid ? 'VALID' : 'INVALID'} | **Hash:** ${result.contractHash || 'UNKNOWN'}\n\n---\n\n${reabsorptionDoc}\n---\n\n${excretionDoc}`;
        const combinedFile = path.join(NEPHRON_DIR, `${cycleId}_report.md`);
        fs.writeFileSync(combinedFile, combinedReport, 'utf8');

        const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(combinedReport, 'utf8').digest('hex');
        const tick = timeline.markEvent('NEPHRON_TUBULAR_REABSORPTION', { cycleId, primitivesCount: reabsorbedList.length });

        saveRawEvent(
            `[COGNITIVE NEPHRON: REABSORBED EMPIRICAL SIGNAL]`,
            reabsorptionDoc,
            pHash,
            rHash,
            tick,
            result.modelName,
            'Unconscious',
            'Cognitive Nephron'
        );

        const ledger = loadAnticorpusLedger();
        anticorpora.forEach(a => {
            ledger.push({
                timestamp,
                cycleId,
                patternName: a?.pattern_name || 'Unnamed Pattern',
                rejectionHeuristic: a?.rejection_heuristic || '',
                targets: Array.isArray(a?.target_node_ids) ? a.target_node_ids : []
            });
        });
        saveAnticorpusLedger(ledger);

        let purgedCount = 0;
        anticorpora.forEach(a => {
            if (Array.isArray(a?.target_node_ids)) {
                a.target_node_ids.forEach(nodeId => {
                    const cleanId = String(nodeId || '').trim();
                    if (cleanId && /^event_\d+_\d+$/.test(cleanId)) {
                        const retired = retireMemoryNode(cleanId, 'PRUNED_NEPHRON_TOXIN');
                        if (retired) {
                            purgedCount++;
                            console.log(`[COGNITIVE-NEPHRON] Excreted toxic node from vector space: ${cleanId}`);
                        }
                    }
                });
            }
        });

        timeline.markEvent('NEPHRON_EXCRETION_COMPLETED', {
            cycleId,
            primitivesReabsorbed: reabsorbedList.length,
            anticorporaForged: anticorpora.length,
            nodesPurged: purgedCount
        });

        hasCompletedCycleThisSession = true;

        const summary = `Reabsorbed: ${reabsorbedList.length} primitives | Excreted: ${excretedWaste.length} toxins | Anticorpora: ${anticorpora.length} | Purged: ${purgedCount} nodes`;
        const metadata = {
            modelUsed: result.modelName,
            tempUsed: result.tempUsed,
            timestamp,
            contractHash: result.contractHash,
            isValid: result.isValid
        };

        emitAutonomousMessage(`NEPHRON_CYCLE_JSON|${JSON.stringify({
            cycleId,
            summary,
            reabsorbedCount: reabsorbedList.length,
            excretedCount: excretedWaste.length,
            anticorporaCount: anticorpora.length,
            purgedCount,
            reportFile: `${cycleId}_report.md`,
            metadata
        })}`);

        console.log(`\n======================================================`);
        console.log(`[COGNITIVE NEPHRON] Osmotic Balance Restored (${cycleId})`);
        console.log(`Reabsorbed: ${reabsorbedList.length} empirical primitives.`);
        console.log(`Excreted:   ${excretedWaste.length} toxic loops.`);
        console.log(`Anticorpora forged: ${anticorpora.length} | Nodes purged from vectors: ${purgedCount}`);
        console.log(`======================================================\n`);

        return {
            cycleId,
            reabsorbedCount: reabsorbedList.length,
            excretedCount: excretedWaste.length,
            anticorporaCount: anticorpora.length,
            purgedCount,
            reportFile: `${cycleId}_report.md`,
            metadata
        };

    } catch (err) {
        console.error('[COGNITIVE-NEPHRON] Error during filtration cycle:', err);
        return null;
    } finally {
        isFiltering = false;
    }
}

export function getLatestNephronReport() {
    ensureDirectories();
    const reabsorbFiles = fs.readdirSync(REABSORPTION_DIR).filter(f => f.endsWith('.md')).sort();
    const excretionFiles = fs.readdirSync(EXCRETION_DIR).filter(f => f.endsWith('.md')).sort();
    const ledger = loadAnticorpusLedger();

    return {
        timestamp: getLocalTimestamp(),
        latestReabsorption: reabsorbFiles.length > 0 ? fs.readFileSync(path.join(REABSORPTION_DIR, reabsorbFiles[reabsorbFiles.length - 1]), 'utf8') : null,
        latestExcretion: excretionFiles.length > 0 ? fs.readFileSync(path.join(EXCRETION_DIR, excretionFiles[excretionFiles.length - 1]), 'utf8') : null,
        totalAnticorporaForged: ledger.length,
        recentAnticorpora: ledger.slice(-5)
    };
}