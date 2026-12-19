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
    retireMemoryNode,
    demoteMemoryRegister
} from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { extractEpistemicPayload } from './epistemic-payload.js';
import { normalizeAssertion } from './epistemic-register.js';

export const NEPHRON_DIR = path.join(ACTIVE_DIR, 'cognitive_nephron');
export const REABSORPTION_DIR = path.join(NEPHRON_DIR, 'reabsorption');
export const EXCRETION_DIR = path.join(NEPHRON_DIR, 'excretion');
export const ANTICORPUS_LEDGER = path.join(NEPHRON_DIR, 'anticorpus_ledger.json');

let nephronInterval = null;
let initialRetryTimeout = null;
let isFiltering = false;
let hasCompletedCycleThisSession = false;

const STRICT_NEPHRON_SCHEMA = `Execute a 3-step renal filtration & register-audit cycle on the cognitive plasma:
1. Glomerular Filtration: Catch REGISTER SLIPPAGE (where aspirational ideals or poetic metaphors masquerade as empirical proof) and unanchored abstractions. Do NOT treat the Founding Teleological Intent itself as waste—flag only when it slips out of its [aspirational] or [narrative] register.
2. Tubular Reabsorption: Recover concrete verifiable claims/mechanisms with calibrated confidence (0.0-1.0) and explicit falsifiers.
3. Tubular Excretion & Anticorpus: Issue demotion or pruning directives referencing exact event_* node IDs shown in the plasma.

Respond STRICTLY with valid JSON matching this schema (no markdown commentary outside JSON):
{
  "osmotic_pressure_detected": "string",
  "reabsorbed_primitives": [
    {
      "claim": "string",
      "mechanism": "string",
      "domain": "physics | biology | computation | neurology | sociopolitics",
      "register": "empirical | inferred",
      "confidence": 0.65,
      "falsifier": "string",
      "evidence_refs": ["event_id_or_file"]
    }
  ],
  "excreted_waste": [
    {
      "toxic_phrase_or_loop": "string",
      "fallacy_or_defect": "register_slippage | unfalsifiable_metaphor | recursive_etymology | pseudo_profundity | unanchored_analogy"
    }
  ],
  "anticorpus_directives": [
    {
      "pattern_name": "string",
      "action": "demote_to_narrative | demote_to_aspirational | prune",
      "rejection_heuristic": "string",
      "target_node_ids": ["event_..."]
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
    let combinedText = '';
    const sampledNodeIds = [];
    const MAX_PLASMA_CHARS = 3800;

    // 1. Sample directly from ACTIVE_MEMORIES first so exact event_* IDs and registers are auditable
    if (fs.existsSync(ACTIVE_MEMORIES)) {
        const memFiles = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json')).sort().reverse();
        let taken = 0;

        for (const mf of memFiles) {
            if (taken >= 6 || combinedText.length >= 2400) break;
            try {
                const mem = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, mf), 'utf8'));
                if (mem.module === 'Cognitive Nephron' || String(mem.status || '').startsWith('PRUNED')) continue;

                const extracted = extractEpistemicPayload(mem);
                const reg = mem?.epistemic?.primaryRegister || 'inferred';
                const conf = mem?.epistemic?.confidence ?? 'N/A';
                const body = String(extracted.embedText || mem.response || mem.prompt || '').trim();
                if (!body) continue;

                const snippet = body.substring(0, 380);
                combinedText += `\n--- [NODE ID: ${mem.id} | REGISTER: ${reg} | CONF: ${conf} | MODULE: ${mem.module || mem.type}] ---\n${snippet}\n`;
                if (mem.id && !sampledNodeIds.includes(mem.id)) sampledNodeIds.push(mem.id);
                taken++;
            } catch (e) {}
        }
    }

    // 2. Supplement with recent markdown logs across cognitive subsystems
    const plasmaSources = [
        { dir: ACTIVE_INFERENCES, label: 'Conscious Inferences' },
        { dir: ACTIVE_NARRATIVE, label: 'Active Narrative' },
        { dir: ACTIVE_AWARENESS, label: 'Self-Awareness' },
        { dir: ACTIVE_REFLECTION, label: 'Self-Reflection' },
        { dir: ACTIVE_GESTALT, label: 'Cross-Scale Gestalt' },
        { dir: ACTIVE_SYNAPTIC_UNIONS, label: 'Synaptic Unions' },
        { dir: ACTIVE_DYNAMIC_CORE, label: 'Dynamic Core' },
        { dir: ACTIVE_HUMAN_INFERENCES, label: 'Human Inferences' },
        { dir: ACTIVE_DREAM_NARRATIVES, label: 'Dream Narratives' },
        { dir: ACTIVE_ORTHOGONALITY, label: 'Constructive Orthogonality' },
        { dir: ACTIVE_RECIPROCITY, label: 'Fractal Reciprocity' }
    ];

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
            const snippet = content.substring(0, Math.min(500, remaining));
            combinedText += `\n--- [STREAM: ${source.label} | ${latestFile}] ---\n${snippet}\n`;

            const matches = content.match(/event_\d+_\d+/g) || latestFile.match(/event_\d+_\d+/g) || [];
            for (const m of matches) {
                if (!sampledNodeIds.includes(m)) sampledNodeIds.push(m);
            }
        } catch (e) {}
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

    console.log(`[COGNITIVE-NEPHRON] Renal osmotic & register-slippage filtration online (${intervalMs / 60000} min cadence).`);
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
        console.log(`[COGNITIVE-NEPHRON] Engaging Glomerular Filtration & Register-Slippage Audit...`);

        const { plasmaText, sampledNodeIds } = collectCognitivePlasma();
        if (!plasmaText.trim()) {
            console.log(`[COGNITIVE-NEPHRON] Cognitive plasma is empty. Waiting for session inferences or logs.`);
            return {
                cycleId: null,
                empty: true,
                message: 'No cognitive plasma detected yet. Send a chat message or allow a background loop to generate output first.'
            };
        }

        const prompts = loadSystemPrompts();
        const baseDirective = prompts.cognitive_nephron ||
            `You are the Cognitive Nephron of the Symbiotic Architecture—maintaining osmotic fidelity between the system's Founding Teleological Intent and physical/empirical evidence.`;

        const sysDirective = `${baseDirective}\n\n${STRICT_NEPHRON_SCHEMA}`;

        const userPrompt = `[COGNITIVE PLASMA SAMPLE]\n${plasmaText}\n\n[AUDITABLE NODE IDS]\n${sampledNodeIds.join(', ') || 'None indexed'}\n\nPerform Glomerular Filtration, Register-Slippage Audit, and Tubular Reabsorption now. Output ONLY valid JSON.`;

        const result = await enqueueBackgroundSequence(
            sysDirective,
            userPrompt,
            0.25,
            950,
            'Cognitive-Nephron',
            { priority: 1, epistemicMode: 'structured_json' }
        );

        if (!result || !result.text || !result.text.trim()) {
            console.warn('[COGNITIVE-NEPHRON] Model returned empty output during filtration cycle.');
            return null;
        }

        const timestamp = result.timestamp || getLocalTimestamp();
        const cycleId = `nephron_${Date.now()}`;

        let parsed;
        try {
            parsed = repairAndParseJson(result.text);
        } catch (e) {
            // Do NOT launder unparsed prose into an empirical/reabsorbed primitive!
            console.warn('[COGNITIVE-NEPHRON] Strict JSON parse failed; saving raw unverified diagnostic without vector laundering:', e.message);
            const rawFailDoc = `# Cognitive Nephron Raw Audit (Parse Failed — Unverified)\n` +
                `**Timestamp:** ${timestamp}\n**Cycle:** ${cycleId}\n**Error:** ${e.message}\n` +
                `**Epistemic Rule:** Excluded from reabsorbed primitives and vector memory to prevent unparsed prose laundering.\n\n` +
                `\`\`\`\n${result.text.trim().slice(0, 1800)}\n\`\`\`\n`;
            fs.writeFileSync(path.join(NEPHRON_DIR, `${cycleId}_parse_failed.md`), rawFailDoc, 'utf8');
            return {
                cycleId,
                parseFailed: true,
                reabsorbedCount: 0,
                excretedCount: 0,
                anticorporaCount: 0,
                purgedCount: 0,
                demotedCount: 0
            };
        }

        const rawPrimitives = Array.isArray(parsed.reabsorbed_primitives) ? parsed.reabsorbed_primitives : [];
        const reabsorbedList = rawPrimitives
            .filter(p => p && String(p.claim || '').trim())
            .map(p => {
                const refs = Array.isArray(p.evidence_refs) ? p.evidence_refs.filter(Boolean) : [];
                const norm = normalizeAssertion(
                    {
                        claim: p.claim,
                        source: p.register || 'inferred',
                        confidence: p.confidence,
                        falsifier: p.falsifier,
                        evidenceRefs: refs
                    },
                    {
                        moduleName: 'Cognitive Nephron',
                        verifiedTelemetryRefs: refs.filter(r => sampledNodeIds.includes(r))
                    }
                );
                return {
                    ...norm,
                    mechanism: String(p.mechanism || 'Unspecified causal mechanism').trim(),
                    domain: String(p.domain || 'computation').trim().toLowerCase()
                };
            });

        let reabsorptionDoc = `# Tubular Reabsorption: Verified Filtrate\n` +
            `**Timestamp:** ${timestamp}\n**Cycle:** ${cycleId}\n**Model:** ${result.modelName}\n` +
            `**Effective Temp:** ${Number(result.tempUsed ?? 0.25).toFixed(3)}\n` +
            `**Osmotic Assessment:** ${parsed.osmotic_pressure_detected || 'Evaluated'}\n\n`;

        if (reabsorbedList.length === 0) {
            reabsorptionDoc += `*No discrete verifiable primitives isolated in this cycle.*\n\n`;
        } else {
            reabsorbedList.forEach((p, idx) => {
                const confStr = p.confidence !== null && p.confidence !== undefined ? p.confidence : 'N/A';
                reabsorptionDoc += `### Primitive ${idx + 1} [${p.domain.toUpperCase()} | REGISTER: ${p.source.toUpperCase()} | Conf: ${confStr}]\n` +
                    `- **Claim:** ${p.claim}\n` +
                    `- **Causal Mechanism:** ${p.mechanism}\n` +
                    `- **Falsifier:** ${p.falsifier}\n` +
                    (p.downgradedFrom ? `- **Truth Gate Note:** Downgraded from \`${p.downgradedFrom}\` (${p.downgradeReason})\n` : '') +
                    `\n`;
            });
        }

        const reabsorptionFile = path.join(REABSORPTION_DIR, `${cycleId}_reabsorption.md`);
        fs.writeFileSync(reabsorptionFile, reabsorptionDoc, 'utf8');

        const excretedWaste = Array.isArray(parsed.excreted_waste) ? parsed.excreted_waste : [];
        const anticorpora = Array.isArray(parsed.anticorpus_directives) ? parsed.anticorpus_directives : [];

        let excretionDoc = `# Excreted Metabolic Toxicity, Register Slippage & Anticorpus Ledger\n` +
            `**Timestamp:** ${timestamp}\n**Cycle:** ${cycleId}\n**Model:** ${result.modelName}\n\n` +
            `## Excreted Linguistic Toxins & Register Slippage\n`;

        if (excretedWaste.length === 0) {
            excretionDoc += `*No toxic loops or register slippage excreted in this cycle.*\n`;
        } else {
            excretedWaste.forEach(w => {
                const defect = w?.fallacy_or_defect || 'unanchored_analogy';
                const phrase = w?.toxic_phrase_or_loop || '';
                excretionDoc += `- **[${defect}]:** "${phrase}"\n`;
            });
        }

        excretionDoc += `\n## Generated Anticorpora & Register Correction Directives\n`;
        if (anticorpora.length === 0) {
            excretionDoc += `*No new anticorpus directives triggered.*\n`;
        } else {
            anticorpora.forEach(a => {
                const patName = a?.pattern_name || 'Unnamed Pattern';
                const action = a?.action || 'demote_to_narrative';
                const rule = a?.rejection_heuristic || 'Avoid ungrounded register slippage.';
                const targets = Array.isArray(a?.target_node_ids) ? a.target_node_ids : [];
                excretionDoc += `### Anticorpus: ${patName} (${action})\n**Directive:** ${rule}\n`;
                if (targets.length > 0) {
                    excretionDoc += `**Targeted Nodes:** ${targets.join(', ')}\n`;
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

        if (reabsorbedList.length > 0) {
            const top = reabsorbedList[0];
            const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(reabsorptionDoc, 'utf8').digest('hex');
            const tick = timeline.markEvent('NEPHRON_TUBULAR_REABSORPTION', { cycleId, primitivesCount: reabsorbedList.length });

            saveRawEvent(
                `[COGNITIVE NEPHRON: REABSORBED VERIFIED SIGNAL]`,
                reabsorptionDoc,
                pHash,
                rHash,
                tick,
                result.modelName,
                'Unconscious',
                'Cognitive Nephron',
                {
                    verifiedTelemetryRefs: top.evidenceRefs,
                    epistemic: {
                        primaryRegister: top.source,
                        confidence: top.confidence,
                        falsifier: top.falsifier,
                        evidenceRefs: top.evidenceRefs,
                        assertions: reabsorbedList
                    }
                }
            );
        }

        const ledger = loadAnticorpusLedger();
        anticorpora.forEach(a => {
            ledger.push({
                timestamp,
                cycleId,
                patternName: a?.pattern_name || 'Unnamed Pattern',
                action: a?.action || 'demote_to_narrative',
                rejectionHeuristic: a?.rejection_heuristic || '',
                targets: Array.isArray(a?.target_node_ids) ? a.target_node_ids : []
            });
        });
        saveAnticorpusLedger(ledger);

        let purgedCount = 0;
        let demotedCount = 0;
        anticorpora.forEach(a => {
            const action = String(a?.action || 'demote_to_narrative').toLowerCase();
            if (Array.isArray(a?.target_node_ids)) {
                a.target_node_ids.forEach(nodeId => {
                    const cleanId = String(nodeId || '').trim();
                    if (!cleanId || !/^event_\d+_\d+$/.test(cleanId)) return;

                    if (action === 'prune') {
                        if (retireMemoryNode(cleanId, 'PRUNED_NEPHRON_TOXIN')) {
                            purgedCount++;
                            console.log(`[COGNITIVE-NEPHRON] Excreted toxic node from vector space: ${cleanId}`);
                        }
                    } else {
                        const targetReg = action === 'demote_to_aspirational' ? 'aspirational' : 'narrative';
                        if (demoteMemoryRegister(cleanId, targetReg, 'nephron_register_slippage', 0.55)) {
                            demotedCount++;
                            console.log(`[COGNITIVE-NEPHRON] Demoted node ${cleanId} -> [${targetReg}] (preserving idea in accurate register).`);
                        }
                    }
                });
            }
        });

        timeline.markEvent('NEPHRON_EXCRETION_COMPLETED', {
            cycleId,
            primitivesReabsorbed: reabsorbedList.length,
            anticorporaForged: anticorpora.length,
            nodesPurged: purgedCount,
            nodesDemoted: demotedCount
        });

        hasCompletedCycleThisSession = true;

        const summary = `Reabsorbed: ${reabsorbedList.length} primitives | Excreted: ${excretedWaste.length} toxins/slippages | Demoted: ${demotedCount} | Purged: ${purgedCount}`;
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
            demotedCount,
            purgedCount,
            reportFile: `${cycleId}_report.md`,
            metadata
        })}`);

        console.log(`\n======================================================`);
        console.log(`[COGNITIVE NEPHRON] Osmotic Balance Restored (${cycleId})`);
        console.log(summary);
        console.log(`======================================================\n`);

        return {
            cycleId,
            reabsorbedCount: reabsorbedList.length,
            excretedCount: excretedWaste.length,
            anticorporaCount: anticorpora.length,
            demotedCount,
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