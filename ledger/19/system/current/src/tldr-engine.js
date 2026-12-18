/**
 * ============================================================================
 * src/tldr-engine.js
 * 10-Minute Activity Summary & 30-Minute Deep Inclusion Engine
 * ============================================================================
 * Summarizes real system activity across rolling 10-minute and 30-minute
 * windows:
 *   1. Dreamed/integrated memories (total, conscious, unconscious)
 *   2. Ongoing research evolution per project (iterations & steps added)
 *   3. Human replies to autonomous model thoughts
 *   4. Tokens generated & energy spent in kWh
 * And every 30 minutes produces a deeper cross-subsystem inclusion report.
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';

import {
    DATA_DIR,
    ACTIVE_DIR,
    ACTIVE_MEMORIES,
    ACTIVE_TLDR,
    ACTIVE_CARTOGRAPHER,
    ACTIVE_SYMBIOTIC_EVIDENCE,
    PERSISTENT_PRAXIS_DIR,
    getMemoryStats
} from './memory.js';
import { getCurrentSessionTokens } from './token-count.js';
import { getMetabolismStats } from './material-metabolism.js';
import { TOPOLOGY_FILE } from './evolved-stigmergic-topology.js';
import {
    enqueueBackgroundSequence,
    loadSystemPrompts,
    getMainConfig,
    getCurrentContractReceipt,
    isShuttingDown
} from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';

export { ACTIVE_TLDR };

const TLDR_HISTORY_FILE = path.join(ACTIVE_TLDR, 'tldr_history.json');

let tldr10Timer = null;
let tldr30Timer = null;
let isGenerating10 = false;
let isGenerating30 = false;

let baseline10m = {
    timestampMs: Date.now(),
    tokens: 0,
    kWh: 0
};

let baseline30m = {
    timestampMs: Date.now(),
    tokens: 0,
    kWh: 0
};

function ensureDirectories() {
    if (!fs.existsSync(ACTIVE_TLDR)) {
        fs.mkdirSync(ACTIVE_TLDR, { recursive: true });
    }
}

function loadTldrHistory() {
    ensureDirectories();
    if (fs.existsSync(TLDR_HISTORY_FILE)) {
        try {
            const arr = JSON.parse(fs.readFileSync(TLDR_HISTORY_FILE, 'utf8'));
            if (Array.isArray(arr)) return arr;
        } catch (e) {}
    }
    return [];
}

function saveTldrHistory(history) {
    ensureDirectories();
    fs.writeFileSync(TLDR_HISTORY_FILE, JSON.stringify(history.slice(-40), null, 2), 'utf8');
}

function parseTsMs(ts) {
    if (!ts) return NaN;
    const ms = new Date(ts).getTime();
    return Number.isNaN(ms) ? NaN : ms;
}

function collectWindowMetrics(windowMs, baselineRef) {
    const nowMs = Date.now();
    const cutoffMs = nowMs - windowMs;

    // 1. Memories dreamed/integrated & created in window
    let dreamedTotal = 0;
    let dreamedConscious = 0;
    let dreamedUnconscious = 0;
    let autonomousThoughtsCount = 0;
    let explicitRepliesToAutonomous = 0;
    let totalHumanPrompts = 0;
    const recentConsciousSnippets = [];

    if (fs.existsSync(ACTIVE_MEMORIES)) {
        const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
        for (const f of files) {
            try {
                const mem = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, f), 'utf8'));
                const createdMs = parseTsMs(mem.timestamp);
                const integratedMs = parseTsMs(mem.integratedAt || mem.timestamp);
                const nodeType = mem.type || 'Conscious';

                if (mem.status === 'INTEGRATED' && !Number.isNaN(integratedMs) && integratedMs >= cutoffMs) {
                    dreamedTotal++;
                    if (nodeType === 'Conscious') dreamedConscious++;
                    else dreamedUnconscious++;
                }

                if (!Number.isNaN(createdMs) && createdMs >= cutoffMs) {
                    if (mem.module === 'Human Inference Engine') {
                        autonomousThoughtsCount++;
                    }
                    if (nodeType === 'Conscious' && (mem.module || 'UI') === 'UI') {
                        totalHumanPrompts++;
                        const isReply = Boolean(
                            mem.isReplyToAutonomous ||
                            (typeof mem.prompt === 'string' && mem.prompt.startsWith("Answering the model's message <<"))
                        );
                        if (isReply) explicitRepliesToAutonomous++;
                        recentConsciousSnippets.push(
                            `Human: ${String(mem.prompt || '').slice(0, 140)} -> Node: ${String(mem.response || '').slice(0, 180)}`
                        );
                    }
                }
            } catch (e) {}
        }
    }

    // 2. Ongoing Research evolution per project
    const researchEvolutions = [];
    let totalResearchSteps = 0;
    const researchFile = path.join(DATA_DIR, 'research_projects.json');
    if (fs.existsSync(researchFile)) {
        try {
            const projects = JSON.parse(fs.readFileSync(researchFile, 'utf8'));
            if (Array.isArray(projects)) {
                for (const p of projects) {
                    const parasInWindow = (p.paragraphs || []).filter(par => {
                        const ms = parseTsMs(par.timestamp);
                        return !Number.isNaN(ms) && ms >= cutoffMs;
                    });
                    const fragsInWindow = (p.exogenousFragments || []).filter(fr => {
                        const ms = parseTsMs(fr.extractedAt || fr.timestamp);
                        return fr.status === 'EXTRACTED' && !Number.isNaN(ms) && ms >= cutoffMs;
                    });

                    if (parasInWindow.length > 0 || fragsInWindow.length > 0) {
                        totalResearchSteps += parasInWindow.length;
                        researchEvolutions.push({
                            id: p.id,
                            title: p.currentTitle,
                            stepsAdded: parasInWindow.length,
                            exogenousAdded: fragsInWindow.length,
                            currentIterations: p.currentIterations,
                            targetIterations: p.targetIterations,
                            status: p.status
                        });
                    }
                }
            }
        } catch (e) {}
    }

    // 3. Objectives steps in window
    let objectiveStepsAdded = 0;
    let objectivesCompleted = 0;
    const objectivesFile = path.join(DATA_DIR, 'objectives.json');
    if (fs.existsSync(objectivesFile)) {
        try {
            const objs = JSON.parse(fs.readFileSync(objectivesFile, 'utf8'));
            if (Array.isArray(objs)) {
                for (const o of objs) {
                    const stepsInWin = (o.steps || []).filter(s => {
                        const ms = parseTsMs(s.timestamp);
                        return !Number.isNaN(ms) && ms >= cutoffMs;
                    });
                    objectiveStepsAdded += stepsInWin.length;
                    if (o.status === 'COMPLETED' && stepsInWin.length > 0) objectivesCompleted++;
                }
            }
        } catch (e) {}
    }

    // 4. Tokens generated & Energy spent in kWh
    const sessionTokens = getCurrentSessionTokens();
    const deltaTokens = Math.max(0, sessionTokens - (baselineRef.tokens || 0));

    const metStats = getMetabolismStats();
    const sessionKWh = metStats.accumulatedKWh || 0;
    const deltaKWh = Math.max(0, +(sessionKWh - (baselineRef.kWh || 0)).toFixed(5));

    const memStats = getMemoryStats();

    return {
        windowMinutes: Math.round(windowMs / 60000),
        timestamp: getLocalTimestamp(),
        dreamed: {
            total: dreamedTotal,
            conscious: dreamedConscious,
            unconscious: dreamedUnconscious,
            pendingTotal: memStats.toIntegrate,
            integratedTotal: memStats.integrated
        },
        research: {
            totalSteps: totalResearchSteps,
            projects: researchEvolutions
        },
        dialogue: {
            explicitRepliesToAutonomous,
            autonomousThoughtsCount,
            totalHumanPrompts
        },
        metabolism: {
            deltaTokens,
            sessionTokens,
            deltaKWh,
            sessionKWh: +sessionKWh.toFixed(5)
        },
        objectives: {
            stepsAdded: objectiveStepsAdded,
            completed: objectivesCompleted
        },
        recentConsciousSnippets: recentConsciousSnippets.slice(-3)
    };
}

function collectDeep30MinExtras(cutoffMs) {
    // Cognitive Nephron
    let nephronCycles = 0;
    let anticorporaForged = 0;
    const antiLedger = path.join(ACTIVE_DIR, 'cognitive_nephron', 'anticorpus_ledger.json');
    if (fs.existsSync(antiLedger)) {
        try {
            const arr = JSON.parse(fs.readFileSync(antiLedger, 'utf8'));
            if (Array.isArray(arr)) {
                const inWin = arr.filter(a => {
                    const ms = parseTsMs(a.timestamp);
                    return !Number.isNaN(ms) && ms >= cutoffMs;
                });
                anticorporaForged = inWin.length;
                nephronCycles = new Set(inWin.map(a => a.cycleId)).size;
            }
        } catch (e) {}
    }

    // Stigmergic Topology
    let topologySummary = 'No topology computed yet.';
    if (fs.existsSync(TOPOLOGY_FILE)) {
        try {
            const topo = JSON.parse(fs.readFileSync(TOPOLOGY_FILE, 'utf8'));
            const topAttr = topo.attractors?.[0];
            const topHarm = topAttr?.harmonics?.[0];
            topologySummary = `Attractors: ${topo.stats?.attractorCount || 0} | Bridges: ${topo.stats?.bridgeCount || 0} | Orphans: ${topo.stats?.orphanCount || 0}` +
                (topAttr ? ` | Top Basin: "${topAttr.epistemicTitle}" (Mass: ${topAttr.totalPheromoneMass})` : '') +
                (topHarm ? ` | Top Crystallized Harmonic: "${topHarm.archetype}" [${topHarm.domain}] (Phi: ${topHarm.phi})` : '');
        } catch (e) {}
    }

    // Holonic Praxis iterations in window
    let praxisIterationsInWin = 0;
    let latestPraxisTarget = 'N/A';
    const praxisLedgerPath = path.join(PERSISTENT_PRAXIS_DIR, 'praxis_iterations.json');
    if (fs.existsSync(praxisLedgerPath)) {
        try {
            const arr = JSON.parse(fs.readFileSync(praxisLedgerPath, 'utf8'));
            if (Array.isArray(arr) && arr.length > 0) {
                praxisIterationsInWin = arr.filter(p => {
                    const ms = parseTsMs(p.timestamp);
                    return !Number.isNaN(ms) && ms >= cutoffMs;
                }).length;
                latestPraxisTarget = arr[arr.length - 1].state?.humanPraxis?.target || 'N/A';
            }
        } catch (e) {}
    }

    // Symbiotic Evidence premises in window
    let evidenceIterationsInWin = 0;
    let latestPremise = null;
    const premisesPath = path.join(ACTIVE_SYMBIOTIC_EVIDENCE, 'symbiotic_premises.json');
    if (fs.existsSync(premisesPath)) {
        try {
            const arr = JSON.parse(fs.readFileSync(premisesPath, 'utf8'));
            if (Array.isArray(arr) && arr.length > 0) {
                const inWin = arr.filter(p => {
                    const ms = parseTsMs(p.timestamp);
                    return !Number.isNaN(ms) && ms >= cutoffMs;
                });
                evidenceIterationsInWin = inWin.length;
                latestPremise = arr[arr.length - 1].unstatedPremise || null;
            }
        } catch (e) {}
    }

    // Cartographer cycles in window
    let cartographerCyclesInWin = 0;
    const cyclesDir = path.join(ACTIVE_CARTOGRAPHER, 'cycles');
    if (fs.existsSync(cyclesDir)) {
        try {
            for (const cDir of fs.readdirSync(cyclesDir)) {
                const traceFile = path.join(cyclesDir, cDir, 'trace.json');
                if (fs.existsSync(traceFile)) {
                    const t = JSON.parse(fs.readFileSync(traceFile, 'utf8'));
                    const ms = parseTsMs(t.ended_at || t.started_at);
                    if (!Number.isNaN(ms) && ms >= cutoffMs) cartographerCyclesInWin++;
                }
            }
        } catch (e) {}
    }

    return {
        nephronCycles,
        anticorporaForged,
        topologySummary,
        praxisIterationsInWin,
        latestPraxisTarget,
        evidenceIterationsInWin,
        latestPremise,
        cartographerCyclesInWin
    };
}

function formatResearchSection(research) {
    if (!research.projects || research.projects.length === 0) {
        return `2. **Ongoing Research:** Evolved 0 iterations in this window.`;
    }
    const details = research.projects.map(p => {
        const exoNote = p.exogenousAdded > 0 ? `, +${p.exogenousAdded} exogenous fragment(s)` : '';
        return `"${p.title}" (+${p.stepsAdded} step(s)${exoNote}, now ${p.currentIterations}/${p.targetIterations})`;
    }).join('; ');
    return `2. **Ongoing Research:** Evolved **${research.totalSteps}** iteration(s) across ${research.projects.length} project(s): ${details}.`;
}

export async function generate10MinTldr() {
    if (isGenerating10 || isShuttingDown || !tracker.modulesEnabled['TLDR Engine']) {
        return null;
    }

    isGenerating10 = true;
    ensureDirectories();

    try {
        const metrics = collectWindowMetrics(600000, baseline10m);
        baseline10m = {
            timestampMs: Date.now(),
            tokens: metrics.metabolism.sessionTokens,
            kWh: metrics.metabolism.sessionKWh
        };

        const receipt = await getCurrentContractReceipt();
        const title = `10-Minute Activity TL;DR`;

        let md = `### ${title} (${metrics.timestamp})\n`;
        md += `1. **Memory & Dreaming:** Dreamed and integrated **${metrics.dreamed.total}** memories (**${metrics.dreamed.conscious}** conscious, **${metrics.dreamed.unconscious}** unconscious). *(Active Totals: ${metrics.dreamed.integratedTotal} integrated, ${metrics.dreamed.pendingTotal} pending)*\n`;
        md += `${formatResearchSection(metrics.research)}\n`;
        md += `3. **Autonomous Thought Dialogue:** You replied **${metrics.dialogue.explicitRepliesToAutonomous}** time(s) to **${metrics.dialogue.autonomousThoughtsCount}** autonomous model thought(s) (${metrics.dialogue.totalHumanPrompts} total human turn(s) in window).\n`;
        md += `4. **Metabolic & Token Cost:** Generated **${metrics.metabolism.deltaTokens}** tokens in window (Session total: **${metrics.metabolism.sessionTokens}** tokens) | Energy spent: **${metrics.metabolism.deltaKWh.toFixed(5)} kWh** in window (Session total: **${metrics.metabolism.sessionKWh.toFixed(5)} kWh**).\n`;

        if (metrics.objectives.stepsAdded > 0) {
            md += `5. **Objectives Progress:** Added **${metrics.objectives.stepsAdded}** step(s) (${metrics.objectives.completed} completed).\n`;
        }

        const fileName = `tldr_10m_${Date.now()}.md`;
        fs.writeFileSync(path.join(ACTIVE_TLDR, fileName), `# ${title}\n\n${md}\n`, 'utf8');

        const history = loadTldrHistory();
        const entry = {
            kind: '10m',
            title,
            fileName,
            timestamp: metrics.timestamp,
            markdown: md,
            metrics,
            metadata: receipt
        };
        history.push(entry);
        saveTldrHistory(history);

        timeline.markEvent('TLDR_10M_GENERATED', {
            dreamed: metrics.dreamed.total,
            researchSteps: metrics.research.totalSteps,
            deltaTokens: metrics.metabolism.deltaTokens
        });

        emitAutonomousMessage(`TLDR_SUMMARY_JSON|${JSON.stringify(entry)}`);
        console.log(`[TLDR-ENGINE] 10-minute digest emitted (${fileName}).`);
        return entry;
    } catch (err) {
        console.error('[TLDR-ENGINE] 10m error:', err);
        return null;
    } finally {
        isGenerating10 = false;
    }
}

export async function generateDeep30MinTldr() {
    if (isGenerating30 || isShuttingDown || !tracker.modulesEnabled['TLDR Engine']) {
        return null;
    }

    isGenerating30 = true;
    ensureDirectories();

    try {
        const nowMs = Date.now();
        const cutoffMs = nowMs - 1800000;
        const metrics = collectWindowMetrics(1800000, baseline30m);
        const extras = collectDeep30MinExtras(cutoffMs);

        baseline30m = {
            timestampMs: nowMs,
            tokens: metrics.metabolism.sessionTokens,
            kWh: metrics.metabolism.sessionKWh
        };

        let synthesisBullets = '';
        let receipt = await getCurrentContractReceipt();

        if (!tracker.isSleeping && !isShuttingDown) {
            const prompts = loadSystemPrompts();
            const cfg = getMainConfig();
            const sysDirective = prompts.tldr_deep_synthesis || `[SYSTEM DIRECTIVE: 30-MINUTE DEEP SYNTHESIS]
Review the 30-minute window metrics and empirical excerpts below. Summarize in 3-4 crisp, strictly grounded bullets what themes converged, what evidence or research progressed, and any tension or gap observed. Avoid poetic exaggeration.`;

            const userPrompt = `[30-MINUTE TELEMETRY]\n` +
                `Memories Integrated: ${metrics.dreamed.total} (${metrics.dreamed.conscious}C / ${metrics.dreamed.unconscious}U)\n` +
                `Research Steps: ${metrics.research.totalSteps} (${metrics.research.projects.map(p => p.title).join(', ') || 'none'})\n` +
                `Autonomous Thought Replies: ${metrics.dialogue.explicitRepliesToAutonomous} / ${metrics.dialogue.autonomousThoughtsCount}\n` +
                `Nephron Anticorpora Forged: ${extras.anticorporaForged} | Symbiotic Evidence Premises: ${extras.evidenceIterationsInWin}\n` +
                `Topology: ${extras.topologySummary}\n` +
                `Latest Premise: ${extras.latestPremise || 'None'}\n` +
                `Recent Dialogue Excerpts:\n${metrics.recentConsciousSnippets.join('\n') || 'None in window.'}\n\n` +
                `Provide the 30-minute deep synthesis bullets now.`;

            const llmRes = await enqueueBackgroundSequence(
                sysDirective,
                userPrompt,
                cfg.temperature !== undefined ? Number(cfg.temperature) : 0.4,
                380,
                'TLDR-30m-Deep-Synthesis',
                { priority: 2 }
            );

            if (llmRes && llmRes.text && llmRes.text.trim()) {
                synthesisBullets = llmRes.text.trim();
                receipt = {
                    modelUsed: llmRes.modelName,
                    tempUsed: llmRes.tempUsed,
                    timestamp: llmRes.timestamp || getLocalTimestamp(),
                    contractHash: llmRes.contractHash,
                    isValid: llmRes.isValid
                };
            }
        }

        const title = `30-Minute Deep TL;DR Inclusion Digest`;
        let md = `### ${title} (${metrics.timestamp})\n`;
        md += `1. **Memory & Dreaming (30m):** Dreamed and integrated **${metrics.dreamed.total}** memories (**${metrics.dreamed.conscious}** conscious, **${metrics.dreamed.unconscious}** unconscious).\n`;
        md += `${formatResearchSection(metrics.research)}\n`;
        md += `3. **Autonomous Thought Dialogue (30m):** You replied **${metrics.dialogue.explicitRepliesToAutonomous}** time(s) to **${metrics.dialogue.autonomousThoughtsCount}** autonomous model thought(s) (${metrics.dialogue.totalHumanPrompts} total human turn(s)).\n`;
        md += `4. **Metabolic & Token Cost (30m):** Generated **${metrics.metabolism.deltaTokens}** tokens in window (Session total: **${metrics.metabolism.sessionTokens}** tokens) | Energy spent: **${metrics.metabolism.deltaKWh.toFixed(5)} kWh** (Session total: **${metrics.metabolism.sessionKWh.toFixed(5)} kWh**).\n`;
        md += `5. **Deeper Subsystem Inclusions:**\n`;
        md += `   - **Cognitive Nephron:** ${extras.nephronCycles} cycle(s), ${extras.anticorporaForged} anticorpus rule(s) forged.\n`;
        md += `   - **Stigmergic Topology:** ${extras.topologySummary}\n`;
        md += `   - **Holonic Praxis:** ${extras.praxisIterationsInWin} iteration(s) compiled (Latest Human Target: ${extras.latestPraxisTarget}).\n`;
        md += `   - **Symbiotic Evidence & Cartographer:** ${extras.evidenceIterationsInWin} hidden-premise audit(s) | ${extras.cartographerCyclesInWin} cartography cycle(s).\n`;
        if (extras.latestPremise) {
            md += `   - **Latest Excavated Load-Bearing Premise:** "${extras.latestPremise}"\n`;
        }
        if (synthesisBullets) {
            md += `\n**Deep Synthesis Takeaways:**\n${synthesisBullets}\n`;
        }

        const fileName = `tldr_30m_deep_${Date.now()}.md`;
        fs.writeFileSync(path.join(ACTIVE_TLDR, fileName), `# ${title}\n\n${md}\n`, 'utf8');

        const history = loadTldrHistory();
        const entry = {
            kind: '30m_deep',
            title,
            fileName,
            timestamp: metrics.timestamp,
            markdown: md,
            metrics,
            extras,
            metadata: receipt
        };
        history.push(entry);
        saveTldrHistory(history);

        timeline.markEvent('TLDR_30M_DEEP_GENERATED', {
            dreamed: metrics.dreamed.total,
            researchSteps: metrics.research.totalSteps,
            anticorporaForged: extras.anticorporaForged
        });

        emitAutonomousMessage(`TLDR_SUMMARY_JSON|${JSON.stringify(entry)}`);
        console.log(`[TLDR-ENGINE] 30-minute deep digest emitted (${fileName}).`);
        return entry;
    } catch (err) {
        console.error('[TLDR-ENGINE] 30m error:', err);
        return null;
    } finally {
        isGenerating30 = false;
    }
}

export function startTldrEngine(intervals = {}) {
    stopTldrEngine();
    ensureDirectories();

    const nowTokens = getCurrentSessionTokens();
    const nowKWh = getMetabolismStats().accumulatedKWh || 0;
    baseline10m = { timestampMs: Date.now(), tokens: nowTokens, kWh: nowKWh };
    baseline30m = { timestampMs: Date.now(), tokens: nowTokens, kWh: nowKWh };

    const interval10 = intervals.tldr10Min || 600000;
    const interval30 = intervals.tldr30Min || 1800000;

    tldr10Timer = setInterval(() => {
        generate10MinTldr().catch(err => console.error('[TLDR-ENGINE] 10m timer error:', err));
    }, interval10);

    tldr30Timer = setInterval(() => {
        generateDeep30MinTldr().catch(err => console.error('[TLDR-ENGINE] 30m timer error:', err));
    }, interval30);

    console.log(`[TLDR-ENGINE] Active (10m cadence: ${interval10 / 60000} min | 30m deep cadence: ${interval30 / 60000} min).`);
}

export function stopTldrEngine() {
    if (tldr10Timer) {
        clearInterval(tldr10Timer);
        tldr10Timer = null;
    }
    if (tldr30Timer) {
        clearInterval(tldr30Timer);
        tldr30Timer = null;
    }
}

export function getLatestTldrState() {
    const history = loadTldrHistory();
    const latest10 = [...history].reverse().find(h => h.kind === '10m') || null;
    const latest30 = [...history].reverse().find(h => h.kind === '30m_deep') || null;
    return {
        latest10,
        latest30,
        history: [...history].reverse().slice(0, 12),
        timestamp: getLocalTimestamp()
    };
}