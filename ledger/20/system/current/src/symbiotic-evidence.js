/**
 * ============================================================================
 * src/symbiotic-evidence.js
 * Symbiotic Hidden-Premise Excavator & Empirical Evidence Engine
 * ============================================================================
 * Looks underneath dense semantic clusters for unstated load-bearing premises,
 * distinguishes Grounded Basins from Orienting/Narrative Basins, wires in
 * Cartographer MVTs and Proxy-Gap diagnostics, and tests each premise for
 * observable evidence, logical gaps, and explicit falsifiers.
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import {
    DATA_DIR,
    ACTIVE_SYMBIOTIC_EVIDENCE,
    ACTIVE_CARTOGRAPHER,
    ACTIVE_MEMORIES,
    getMemoryById,
    getAllIntegratedVectors,
    getMemoryStats,
    saveRawEvent
} from './memory.js';
import { detectHarmonicClusters } from './memory-pruner.js';
import { TOPOLOGY_FILE } from './evolved-stigmergic-topology.js';
import { extractEpistemicPayload } from './epistemic-payload.js';
import {
    enqueueBackgroundSequence,
    loadSystemPrompts,
    isShuttingDown,
    getMainConfig
} from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { getCurrentSessionTokens } from './token-count.js';
import { computeProxyGapReport } from './proxy-gap-ledger.js';
import { MODULE_DEFAULT_REGISTER } from './epistemic-register.js';

export { ACTIVE_SYMBIOTIC_EVIDENCE };

const PERSISTENT_EVIDENCE_DIR = path.join(DATA_DIR, 'symbiotic_evidence');
const PREMISES_FILE = path.join(PERSISTENT_EVIDENCE_DIR, 'symbiotic_premises.json');
const PREMISES_MD_FILE = path.join(PERSISTENT_EVIDENCE_DIR, 'symbiotic_premises.md');

const ACTIVE_PREMISES_FILE = path.join(ACTIVE_SYMBIOTIC_EVIDENCE, 'symbiotic_premises.json');
const ACTIVE_PREMISES_MD_FILE = path.join(ACTIVE_SYMBIOTIC_EVIDENCE, 'symbiotic_premises.md');

const DEFAULT_EVIDENCE_TEST_PROMPT = `The system holds planetary mutualism and Vernadsky's material noosphere as its Founding Teleological Intent—which makes strict empirical transparency essential so the vision steers concrete plans rather than drifting into unearned claims.
- Demand causal grounding and operational proxies for conceptual claims, ensuring analogies are testable rather than merely metaphorical.
- Maintain transparency about logical gaps, tensions, proxy-to-ideal blind spots, and missing external data.
- Prioritize direct, evidence-based assertions over speculative or overly broad statements.
Verify whether the premise corresponds to observable system behavior, Cartographer MVTs, or exogenous data—or remains an untested hypothesis / aspirational horizon.
Generate concise, keyword-focused queries for missing empirical checks.`;

let evidenceInterval = null;
let initialCheckTimeout = null;
let isCycleRunning = false;

function ensureDirectories() {
    [PERSISTENT_EVIDENCE_DIR, ACTIVE_SYMBIOTIC_EVIDENCE].forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });
}

function loadPremisesLedger() {
    ensureDirectories();
    if (fs.existsSync(PREMISES_FILE)) {
        try {
            const arr = JSON.parse(fs.readFileSync(PREMISES_FILE, 'utf8'));
            if (Array.isArray(arr)) return arr;
        } catch (e) {}
    }
    return [];
}

function savePremisesLedger(ledger) {
    ensureDirectories();
    const jsonStr = JSON.stringify(ledger, null, 2);
    fs.writeFileSync(PREMISES_FILE, jsonStr, 'utf8');
    fs.writeFileSync(ACTIVE_PREMISES_FILE, jsonStr, 'utf8');

    let md = `# Symbiotic-Premises Cumulative Ledger\n**Total Iterations:** ${ledger.length}\n**Last Updated:** ${getLocalTimestamp()}\n\n`;
    if (ledger.length === 0) {
        md += `*No unstated premises excavated yet.*\n`;
    } else {
        [...ledger].reverse().forEach(item => {
            md += `---\n\n## Iteration #${item.iteration}: ${item.clusterLabel}\n`;
            md += `- **Status:** ${item.status} | **Basin Class:** ${item.clusterBasinClass || 'GROUNDED_BASIN'}\n`;
            md += `- **Register:** ${item.premiseRegister || 'inferred'} | **Confidence:** ${item.confidence ?? 'N/A'}\n`;
            md += `- **Falsifier:** ${item.falsifier || 'Unspecified'}\n`;
            md += `- **Timestamp:** ${item.timestamp}\n`;
            md += `- **Cluster Size:** ${item.memberCount} statements\n`;
            md += `- **Unstated Load-Bearing Premise:** ${item.unstatedPremise}\n`;
            if (Array.isArray(item.keywordQueries) && item.keywordQueries.length > 0) {
                md += `- **Concise Keyword Queries:** ${item.keywordQueries.map(q => `\`${q}\``).join(', ')}\n`;
            }
            if (item.evidenceTest) {
                md += `\n### Empirical Evidence Verification\n${item.evidenceTest}\n`;
            }
            md += `\n`;
        });
    }

    fs.writeFileSync(PREMISES_MD_FILE, md, 'utf8');
    fs.writeFileSync(ACTIVE_PREMISES_MD_FILE, md, 'utf8');
}

function gatherDenseClusterTarget(existingLedger = []) {
    if (fs.existsSync(TOPOLOGY_FILE)) {
        try {
            const topo = JSON.parse(fs.readFileSync(TOPOLOGY_FILE, 'utf8'));
            const attractors = Array.isArray(topo.attractors) ? topo.attractors : [];
            if (attractors.length > 0) {
                const usedCounts = new Map();
                existingLedger.forEach(item => {
                    if (item.clusterKey) {
                        usedCounts.set(item.clusterKey, (usedCounts.get(item.clusterKey) || 0) + 1);
                    }
                });

                const sorted = [...attractors].sort((a, b) => {
                    const keyA = `${a.clusterId}:${a.anchorNodeId}`;
                    const keyB = `${b.clusterId}:${b.anchorNodeId}`;
                    const countDiff = (usedCounts.get(keyA) || 0) - (usedCounts.get(keyB) || 0);
                    if (countDiff !== 0) return countDiff;
                    // Prefer grounded basins slightly over pure narrative basins when equally fresh
                    const gDiff = Number(b.basinClass === 'GROUNDED_BASIN') - Number(a.basinClass === 'GROUNDED_BASIN');
                    if (gDiff !== 0) return gDiff;
                    return (b.totalPheromoneMass || 0) - (a.totalPheromoneMass || 0);
                });

                const chosen = sorted[0];
                const statements = [];
                for (const id of (chosen.memberIds || []).slice(0, 8)) {
                    const mem = getMemoryById(id);
                    if (!mem) continue;
                    const payload = extractEpistemicPayload(mem);
                    const text = (payload.anchorText || mem.response || '').trim();
                    const reg = mem?.epistemic?.primaryRegister || MODULE_DEFAULT_REGISTER[mem.module] || 'inferred';
                    if (text) {
                        statements.push({
                            id,
                            module: mem.module || 'UI',
                            type: mem.type || 'Conscious',
                            register: reg,
                            confidence: mem?.epistemic?.confidence ?? null,
                            summary: text.substring(0, 260)
                        });
                    }
                }

                if (statements.length >= 2) {
                    return {
                        source: 'topology_attractor',
                        clusterKey: `${chosen.clusterId}:${chosen.anchorNodeId}`,
                        clusterLabel: chosen.epistemicTitle || chosen.clusterId,
                        basinClass: chosen.basinClass || 'GROUNDED_BASIN',
                        registerDistribution: chosen.registerDistribution || null,
                        pheromoneMass: chosen.totalPheromoneMass || 0,
                        statements
                    };
                }
            }
        } catch (e) {}
    }

    const vectors = getAllIntegratedVectors();
    if (vectors.length >= 3) {
        const clusters = detectHarmonicClusters(vectors, 0.74, { stratifyByRegister: true });
        if (clusters.length > 0) {
            const c = clusters[0];
            const statements = [];
            for (const rec of c.slice(0, 8)) {
                const mem = getMemoryById(rec.eventId);
                if (!mem) continue;
                const payload = extractEpistemicPayload(mem);
                const text = (payload.anchorText || mem.response || '').trim();
                const reg = mem?.epistemic?.primaryRegister || rec.register || 'inferred';
                if (text) {
                    statements.push({
                        id: rec.eventId,
                        module: mem.module || 'UI',
                        type: mem.type || 'Conscious',
                        register: reg,
                        confidence: mem?.epistemic?.confidence ?? null,
                        summary: text.substring(0, 260)
                    });
                }
            }
            if (statements.length >= 2) {
                const reg = statements[0].register;
                return {
                    source: 'vector_cluster',
                    clusterKey: `vec_${c[0].eventId}`,
                    clusterLabel: `Vector Density Basin (${statements.length} ${reg} nodes)`,
                    basinClass: (reg === 'narrative' || reg === 'aspirational') ? 'ORIENTING_NARRATIVE_BASIN' : 'GROUNDED_BASIN',
                    pheromoneMass: statements.length,
                    statements
                };
            }
        }
    }

    if (fs.existsSync(ACTIVE_MEMORIES)) {
        const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json')).sort().reverse();
        const statements = [];
        for (const f of files) {
            if (statements.length >= 5) break;
            try {
                const mem = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, f), 'utf8'));
                if (mem.module === 'Symbiotic Evidence' || mem.module === 'Material Metabolism' || mem.module === 'Somatic Anchor') continue;
                const payload = extractEpistemicPayload(mem);
                const text = (payload.anchorText || mem.response || '').trim();
                const reg = mem?.epistemic?.primaryRegister || MODULE_DEFAULT_REGISTER[mem.module] || 'inferred';
                if (text && text.length >= 25) {
                    statements.push({
                        id: mem.id,
                        module: mem.module || 'UI',
                        type: mem.type || 'Conscious',
                        register: reg,
                        confidence: mem?.epistemic?.confidence ?? null,
                        summary: text.substring(0, 260)
                    });
                }
            } catch (e) {}
        }

        if (statements.length >= 2) {
            return {
                source: 'recent_epistemic_cluster',
                clusterKey: `recent_${statements[0].id}`,
                clusterLabel: `Recent Epistemic Convergence (${statements.length} nodes)`,
                basinClass: 'HYBRID_BASIN',
                pheromoneMass: statements.length,
                statements
            };
        }
    }

    return null;
}

function getLatestCartographerMvts() {
    const cyclesDir = path.join(ACTIVE_CARTOGRAPHER, 'cycles');
    if (!fs.existsSync(cyclesDir)) return 'No Cartographer MVTs computed yet.';
    try {
        const cycleDirs = fs.readdirSync(cyclesDir)
            .map(name => ({
                name,
                full: path.join(cyclesDir, name),
                mtime: fs.statSync(path.join(cyclesDir, name)).mtimeMs
            }))
            .sort((a, b) => b.mtime - a.mtime);

        const found = [];
        for (const cd of cycleDirs.slice(0, 2)) {
            const ballastPath = path.join(cd.full, 'phase4_ballast.json');
            if (fs.existsSync(ballastPath)) {
                const b = JSON.parse(fs.readFileSync(ballastPath, 'utf8'));
                found.push(`Cycle ${cd.name}: "${b.minimum_viable_test}" (Ballast: ${b.passed ? 'PASSED' : 'FAILED'}, ${b.grounded_vs_poetry}, Score: ${b.ballast_score})`);
            }
        }
        return found.length > 0 ? found.join(' | ') : 'No Cartographer MVTs computed yet.';
    } catch (e) {
        return 'Cartographer MVT read error.';
    }
}

function collectObservableSystemTelemetry() {
    const memStats = getMemoryStats();
    const tokens = getCurrentSessionTokens();
    const uptimeMin = Math.max(1, Math.round((Date.now() - tracker.startTime) / 60000));
    const proxyReport = computeProxyGapReport();

    let kwhStr = 'N/A';
    let wattsStr = 'N/A';
    let powerBasis = 'unknown';
    const ledgerPath = path.join(DATA_DIR, 'material-metabolism', 'metabolism_ledger.json');
    if (fs.existsSync(ledgerPath)) {
        try {
            const led = JSON.parse(fs.readFileSync(ledgerPath, 'utf8'));
            kwhStr = `${led.accumulatedKWh ?? 0} kWh`;
            wattsStr = `${led.currentWatts ?? 0}W`;
            powerBasis = led.sensorSource || 'os_ram_heuristic_estimate';
        } catch (e) {}
    }

    let researchObs = 'No active research projects.';
    const researchPath = path.join(DATA_DIR, 'research_projects.json');
    if (fs.existsSync(researchPath)) {
        try {
            const list = JSON.parse(fs.readFileSync(researchPath, 'utf8'));
            const active = list.filter(p => p.status === 'ACTIVE' || p.status === 'COMPLETED');
            if (active.length > 0) {
                researchObs = active.slice(0, 3).map(p =>
                    `"${p.currentTitle}" (${p.currentIterations}/${p.targetIterations}, status=${p.status}, exogenous=${(p.exogenousFragments || []).length})`
                ).join('; ');
            }
        } catch (e) {}
    }

    let anticorporaCount = 0;
    const antiLedger = path.join(DATA_DIR, 'active_session', 'cognitive_nephron', 'anticorpus_ledger.json');
    if (fs.existsSync(antiLedger)) {
        try {
            const arr = JSON.parse(fs.readFileSync(antiLedger, 'utf8'));
            anticorporaCount = Array.isArray(arr) ? arr.length : 0;
        } catch (e) {}
    }

    const byReg = memStats.byRegister || { empirical: 0, inferred: 0, narrative: 0, aspirational: 0 };
    const mvtSummary = getLatestCartographerMvts();

    return [
        `Uptime: ${uptimeMin} min | Timeline Tick: ${timeline.tickCount}`,
        `Session Tokens Generated: ${tokens} | Energy: ${kwhStr} (~${wattsStr}, basis: ${powerBasis})`,
        `Memory Matrix: ${memStats.integratedConscious} Conscious integrated, ${memStats.integratedUnconscious} Unconscious integrated, ${memStats.pruned} pruned`,
        `Active Registers: empirical=${byReg.empirical}, inferred=${byReg.inferred}, narrative=${byReg.narrative}, aspirational=${byReg.aspirational}`,
        `Calibration: ${proxyReport.calibration.balanceDiagnosis} (macroInflation=${proxyReport.calibration.macroInflationRatio}, techContraction=${proxyReport.calibration.technocraticContractionRatio}, avgProxyToIdealGap=${proxyReport.overallEstimatedProxyToIdealGap})`,
        `Conscious UI Inferences: normal=${tracker.inferencesNormal}, withRecall=${tracker.inferencesMemory}, antiSycophantic=${tracker.inferencesFilter}, stopped=${tracker.inferencesStopped}`,
        `Nephron Anticorpora Forged: ${anticorporaCount}`,
        `Research Observable State: ${researchObs}`,
        `Cartographer MVTs: ${mvtSummary}`
    ].join('\n');
}

function parsePremiseAndQueries(rawText) {
    const clean = String(rawText || '').trim();
    let premise = clean;
    let queries = [];
    let register = 'inferred';
    let falsifier = 'Observable local logs, exogenous data, or MVT outcomes contradict this load-bearing premise.';

    try {
        const jsonMatch = clean.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
            const parsed = JSON.parse(jsonMatch[0]);
            if (parsed.unstated_premise) premise = String(parsed.unstated_premise).trim();
            if (parsed.premise_register && ['inferred', 'aspirational'].includes(String(parsed.premise_register).toLowerCase())) {
                register = String(parsed.premise_register).toLowerCase();
            }
            if (parsed.falsifier) falsifier = String(parsed.falsifier).trim();
            if (Array.isArray(parsed.keyword_queries)) {
                queries = parsed.keyword_queries.map(q => String(q).trim()).filter(Boolean).slice(0, 4);
            }
        }
    } catch (e) {
        const lineMatch = clean.match(/(?:Unstated Premise|Premise):\s*(.+)/i);
        if (lineMatch) premise = lineMatch[1].trim();
    }

    if (queries.length === 0) {
        const words = premise.toLowerCase().match(/\b[a-z]{5,18}\b/g) || [];
        const unique = [...new Set(words)].slice(0, 4);
        if (unique.length > 0) queries = [unique.join(' ')];
    }

    return { premise, register, falsifier, queries };
}

export function startSymbioticEvidence(intervals = {}) {
    stopSymbioticEvidence();
    ensureDirectories();

    const intervalMs = intervals.symbioticEvidence || 900000;
    evidenceInterval = setInterval(() => {
        runSymbioticEvidenceCycle().catch(err =>
            console.error('[SYMBIOTIC-EVIDENCE] Cycle error:', err)
        );
    }, intervalMs);

    initialCheckTimeout = setTimeout(() => {
        runSymbioticEvidenceCycle().catch(() => {});
    }, 130000);

    console.log(`[SYMBIOTIC-EVIDENCE] Hidden-Premise & Empirical Evidence Engine online (${intervalMs / 60000} min cadence).`);
}

export function stopSymbioticEvidence() {
    if (initialCheckTimeout) {
        clearTimeout(initialCheckTimeout);
        initialCheckTimeout = null;
    }
    if (evidenceInterval) {
        clearInterval(evidenceInterval);
        evidenceInterval = null;
    }
}

export async function runSymbioticEvidenceCycle() {
    if (isCycleRunning || tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Symbiotic Evidence']) {
        return null;
    }

    isCycleRunning = true;
    ensureDirectories();

    try {
        const ledger = loadPremisesLedger();
        const target = gatherDenseClusterTarget(ledger);

        if (!target) {
            return {
                empty: true,
                message: 'Need at least 2 integrated or active memory statements in a dense cluster before excavating unstated premises.'
            };
        }

        const nextIteration = ledger.length + 1;
        const padIter = String(nextIteration).padStart(4, '0');
        const prompts = loadSystemPrompts();
        const cfg = getMainConfig();
        const baseTemp = cfg.temperature !== undefined ? Number(cfg.temperature) : 0.45;
        const isOrientingBasin = target.basinClass === 'ORIENTING_NARRATIVE_BASIN';

        console.log(`[SYMBIOTIC-EVIDENCE] Phase 1: Excavating unstated premise underneath "${target.clusterLabel}" [${target.basinClass}] (Iteration #${nextIteration})...`);

        const statementsBlock = target.statements
            .map((s, idx) => `${idx + 1}. [${s.register.toUpperCase()} | ${s.module} | ${s.id}]: "${s.summary}"`)
            .join('\n');

        const premiseSysPrompt = `${prompts.symbiotic_evidence_premise || ''}
Identify the single unstated premise that must be true for ALL of these statements to make sense together.
Respond ONLY with valid JSON:
{
  "unstated_premise": "One crisp sentence naming the hidden load-bearing assumption.",
  "premise_register": "${isOrientingBasin ? 'aspirational' : 'inferred'}",
  "falsifier": "Concrete observation or proxy failure that would refute or require revising this premise.",
  "why_load_bearing": "1-2 sentences showing which statements collapse if this premise is false.",
  "keyword_queries": ["concise keyword query 1", "concise keyword query 2"]
}`.trim();

        const premiseUserPrompt = `[DENSE CLUSTER: ${target.clusterLabel} | Basin Class: ${target.basinClass} | Source: ${target.source}]\n\n[CLUSTERED STATEMENTS]\n${statementsBlock}\n\nIdentify the single unstated premise now.`;

        const phase1Res = await enqueueBackgroundSequence(
            premiseSysPrompt,
            premiseUserPrompt,
            Math.max(0.25, Math.min(0.65, baseTemp)),
            420,
            `Symbiotic-Evidence-Premise-${nextIteration}`,
            { priority: 1, epistemicMode: 'structured_json' }
        );

        if (!phase1Res || !phase1Res.text || !phase1Res.text.trim()) {
            return null;
        }

        const { premise, register: premiseRegister, falsifier, queries } = parsePremiseAndQueries(phase1Res.text);
        const ts1 = phase1Res.timestamp || getLocalTimestamp();

        const premiseFileName = `premise_iteration_${padIter}_${Date.now()}.md`;
        const premiseDoc = `# Symbiotic-Premises Iteration #${nextIteration}\n` +
            `**Iteration:** ${nextIteration}\n` +
            `**Target Dense Cluster:** ${target.clusterLabel} (\`${target.clusterKey}\`) [${target.basinClass}]\n` +
            `**Premise Register:** ${premiseRegister.toUpperCase()}\n` +
            `**Falsifier:** ${falsifier}\n` +
            `**Source:** ${target.source} (${target.statements.length} statements)\n` +
            `**Timestamp:** ${ts1}\n` +
            `**Model Node:** ${phase1Res.modelName}\n` +
            `**Effective Temp:** ${Number(phase1Res.tempUsed ?? baseTemp).toFixed(3)}\n` +
            `**Contract Hash:** ${phase1Res.contractHash || 'UNKNOWN'}\n\n` +
            `## Unstated Load-Bearing Premise\n${premise}\n\n` +
            `## Concise Verification Queries\n${queries.map(q => `- \`${q}\``).join('\n') || '- (none)'}\n\n` +
            `## Underlying Statements Audited\n${statementsBlock}\n`;

        fs.writeFileSync(path.join(PERSISTENT_EVIDENCE_DIR, premiseFileName), premiseDoc, 'utf8');
        fs.writeFileSync(path.join(ACTIVE_SYMBIOTIC_EVIDENCE, premiseFileName), premiseDoc, 'utf8');

        const premiseEntry = {
            iteration: nextIteration,
            status: 'EXCAVATED',
            timestamp: ts1,
            clusterSource: target.source,
            clusterKey: target.clusterKey,
            clusterLabel: target.clusterLabel,
            clusterBasinClass: target.basinClass,
            premiseRegister,
            confidence: premiseRegister === 'inferred' ? 0.58 : null,
            falsifier,
            memberCount: target.statements.length,
            unstatedPremise: premise,
            keywordQueries: queries,
            premiseFile: premiseFileName,
            evidenceFile: null,
            evidenceTest: null,
            metadata: {
                modelUsed: phase1Res.modelName,
                tempUsed: phase1Res.tempUsed,
                timestamp: ts1,
                contractHash: phase1Res.contractHash,
                isValid: phase1Res.isValid
            }
        };

        ledger.push(premiseEntry);
        savePremisesLedger(ledger);

        const pHash1 = crypto.createHash('sha256').update(premiseUserPrompt, 'utf8').digest('hex');
        const rHash1 = crypto.createHash('sha256').update(premise, 'utf8').digest('hex');
        const tick1 = timeline.markEvent('SYMBIOTIC_PREMISE_EXTRACTED', {
            iteration: nextIteration,
            cluster: target.clusterLabel,
            basinClass: target.basinClass
        });

        saveRawEvent(
            `[SYMBIOTIC PREMISE ITERATION #${nextIteration} | Cluster: ${target.clusterLabel}]`,
            premise,
            pHash1,
            rHash1,
            tick1,
            phase1Res.modelName,
            'Unconscious',
            'Symbiotic Evidence',
            {
                epistemic: {
                    primaryRegister: premiseRegister,
                    confidence: premiseRegister === 'inferred' ? 0.58 : null,
                    falsifier,
                    evidenceRefs: target.statements.map(s => s.id)
                }
            }
        );

        if (isShuttingDown || tracker.isSleeping) {
            return premiseEntry;
        }

        console.log(`[SYMBIOTIC-EVIDENCE] Phase 2: Testing premise #${nextIteration} against observable behavior & proxy gaps...`);

        const observableTelemetry = collectObservableSystemTelemetry();
        const verifySysPrompt = prompts.symbiotic_evidence_verify || DEFAULT_EVIDENCE_TEST_PROMPT;

        const basinGuidance = isOrientingBasin
            ? `NOTE: This cluster is an ORIENTING_NARRATIVE_BASIN (Founding Teleological Intent / Narrative). Do NOT attempt to prove a metaphor empirically; instead test whether its declared operational proxies and MVTs show measurable movement, and report the Proxy-to-Ideal Gap.`
            : `Test whether observable local telemetry, Cartographer MVTs, or exogenous data corroborate or falsify this inferred premise.`;

        const verifyUserPrompt = `[SYMBIOTIC-PREMISE ITERATION #${nextIteration} | REGISTER: ${premiseRegister.toUpperCase()}]\n"${premise}"\n[FALSIFIER]: ${falsifier}\n[GUIDANCE]: ${basinGuidance}\n\n` +
            `[SOURCE CLUSTER STATEMENTS]\n${statementsBlock}\n\n` +
            `[OBSERVABLE SYSTEM TELEMETRY, PROXY GAPS & MVTs]\n${observableTelemetry}\n\n` +
            `Format cleanly in Markdown under:\n` +
            `1. **Observable Behavioral Evidence & Proxy Signals Found**\n` +
            `2. **Logical Gaps, Register Slippage & Proxy-to-Ideal Blind Spots**\n` +
            `3. **Minimum Testable Check / MVT & Keyword Queries**`;

        const phase2Res = await enqueueBackgroundSequence(
            verifySysPrompt,
            verifyUserPrompt,
            Math.max(0.2, Math.min(0.55, baseTemp)),
            750,
            `Symbiotic-Evidence-Verify-${nextIteration}`,
            { priority: 1, epistemicMode: 'meta' }
        );

        if (!phase2Res || !phase2Res.text || !phase2Res.text.trim()) {
            return premiseEntry;
        }

        const evidenceText = phase2Res.text.trim();
        const ts2 = phase2Res.timestamp || getLocalTimestamp();
        const evidenceFileName = `evidence_iteration_${padIter}_${Date.now()}.md`;

        const evidenceDoc = `# Symbiotic Empirical Evidence Audit (Premise #${nextIteration})\n` +
            `**Premise Tested:** ${premise}\n` +
            `**Basin Class:** ${target.basinClass} | **Premise Register:** ${premiseRegister.toUpperCase()}\n` +
            `**Falsifier:** ${falsifier}\n` +
            `**Cluster:** ${target.clusterLabel}\n` +
            `**Timestamp:** ${ts2}\n` +
            `**Model Node:** ${phase2Res.modelName}\n` +
            `**Effective Temp:** ${Number(phase2Res.tempUsed ?? baseTemp).toFixed(3)}\n` +
            `**Contract Hash:** ${phase2Res.contractHash || 'UNKNOWN'}\n\n` +
            `${evidenceText}\n`;

        fs.writeFileSync(path.join(PERSISTENT_EVIDENCE_DIR, evidenceFileName), evidenceDoc, 'utf8');
        fs.writeFileSync(path.join(ACTIVE_SYMBIOTIC_EVIDENCE, evidenceFileName), evidenceDoc, 'utf8');

        const freshLedger = loadPremisesLedger();
        const targetEntry = freshLedger.find(item => item.iteration === nextIteration);
        const receipt = {
            modelUsed: phase2Res.modelName,
            tempUsed: phase2Res.tempUsed,
            timestamp: ts2,
            contractHash: phase2Res.contractHash,
            isValid: phase2Res.isValid
        };

        if (targetEntry) {
            targetEntry.status = 'TESTED';
            targetEntry.evidenceFile = evidenceFileName;
            targetEntry.evidenceTest = evidenceText;
            targetEntry.metadata = receipt;
            savePremisesLedger(freshLedger);
        }

        const pHash2 = crypto.createHash('sha256').update(verifyUserPrompt, 'utf8').digest('hex');
        const rHash2 = crypto.createHash('sha256').update(evidenceText, 'utf8').digest('hex');
        const tick2 = timeline.markEvent('SYMBIOTIC_EVIDENCE_EXTRACTED', {
            iteration: nextIteration,
            evidenceFile: evidenceFileName
        });

        saveRawEvent(
            `[SYMBIOTIC EMPIRICAL EVIDENCE #${nextIteration} | Premise: ${premise.substring(0, 120)}]`,
            evidenceText,
            pHash2,
            rHash2,
            tick2,
            phase2Res.modelName,
            'Unconscious',
            'Symbiotic Evidence',
            {
                epistemic: {
                    primaryRegister: 'inferred',
                    confidence: 0.68,
                    falsifier,
                    evidenceRefs: [evidenceFileName, premiseFileName]
                }
            }
        );

        emitAutonomousMessage(`SYMBIOTIC_EVIDENCE_JSON|${JSON.stringify({
            iteration: nextIteration,
            clusterLabel: target.clusterLabel,
            basinClass: target.basinClass,
            premiseRegister,
            falsifier,
            premise,
            evidenceText,
            evidenceFile: evidenceFileName,
            metadata: receipt
        })}`);

        console.log(`[SYMBIOTIC-EVIDENCE] Iteration #${nextIteration} complete (Premise + Empirical Evidence saved).`);
        return targetEntry || premiseEntry;
    } catch (err) {
        console.error('[SYMBIOTIC-EVIDENCE] Execution error:', err);
        return null;
    } finally {
        isCycleRunning = false;
    }
}

export function getSymbioticEvidenceState() {
    const ledger = loadPremisesLedger();
    return {
        totalPremises: ledger.length,
        testedCount: ledger.filter(x => x.status === 'TESTED').length,
        premises: [...ledger].reverse(),
        timestamp: getLocalTimestamp()
    };
}