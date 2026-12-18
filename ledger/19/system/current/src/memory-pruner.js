import fs from 'fs';
import crypto from 'crypto';
import {
    ACTIVE_GRAPH,
    saveRawEvent,
    retireMemoryNode,
    getAllIntegratedVectors,
    getMemoryById
} from './memory.js';
import { timeline } from './timeline.js';
import { runDreamingInference, isShuttingDown } from './llm.js';
import { extractEpistemicPayload } from './epistemic-payload.js';

export const PRUNING_CONFIG = {
    minClusterSize: 3,
    maxClusterSize: 12,
    maxClustersPerCycle: 3,
    perClusterTimeoutMs: 45000,
    cosineSimilarityThreshold: 0.90,
    decayHalfLifeMs: 86400000 * 3,
    minAgeBeforeCondenseMs: 1000 * 60 * 60 * 6,
    retentionScoreThreshold: 0.18,
    exemplarsToPreserve: 2,
    syntheticTemp: 0.4
};

const PRUNING_EXCLUDED_MODULES = new Set([
    'Harmonic Condensation',
    'Material Metabolism',
    'Somatic Anchor',
    'Physical Substrate',
    'Epistemic Antibodies',
    'TLDR Engine'
]);

function dotProduct(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
}

function magnitude(a) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * a[i];
    return Math.sqrt(sum);
}

export function cosineSimilarity(a, b) {
    if (!a || !b || a.length !== b.length) return 0;
    const magA = magnitude(a);
    const magB = magnitude(b);
    if (magA === 0 || magB === 0) return 0;
    return Math.max(-1, Math.min(1, dotProduct(a, b) / (magA * magB)));
}

export function calculateRetentionScore(weight = 1.0, hits = 0, lastAccessedIso = null) {
    const now = Date.now();
    let elapsedMs = 0;
    if (lastAccessedIso) {
        const parsed = new Date(lastAccessedIso).getTime();
        if (!Number.isNaN(parsed)) elapsedMs = Math.max(0, now - parsed);
    }
    const lambda = Math.LN2 / PRUNING_CONFIG.decayHalfLifeMs;
    const timeDecay = Math.exp(-lambda * elapsedMs);
    const usageBoost = Math.log(1 + (hits * 1.5));
    return weight * (1.0 + usageBoost) * timeDecay;
}

function getNodeAgeMs(rec, mem = null) {
    const refIso = mem?.integratedAt || mem?.timestamp || rec.lastAccessed;
    if (!refIso) return 0;
    const parsed = new Date(refIso).getTime();
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, Date.now() - parsed);
}

export function detectHarmonicClusters(vectorRecords, threshold = PRUNING_CONFIG.cosineSimilarityThreshold) {
    const eligible = vectorRecords.filter(r => !PRUNING_EXCLUDED_MODULES.has(r.module));
    const visited = new Set();
    const clusters = [];

    for (let i = 0; i < eligible.length; i++) {
        const root = eligible[i];
        if (visited.has(root.eventId)) continue;

        const currentCluster = [root];

        for (let j = 0; j < eligible.length; j++) {
            if (i === j) continue;
            const target = eligible[j];
            if (visited.has(target.eventId)) continue;

            const sim = cosineSimilarity(root.vector, target.vector);
            if (sim >= threshold) {
                currentCluster.push(target);
            }
        }

        if (currentCluster.length >= PRUNING_CONFIG.minClusterSize) {
            const sliced = currentCluster.slice(0, PRUNING_CONFIG.maxClusterSize);
            sliced.forEach(c => visited.add(c.eventId));
            clusters.push(sliced);
        }
    }

    clusters.sort((a, b) => b.length - a.length);
    return clusters;
}

function selectRetireCandidatesForCluster(clusterNodes) {
    const scoredNodes = clusterNodes.map(node => {
        const mem = getMemoryById(node.eventId);
        const score = calculateRetentionScore(node.weight, node.hits, node.lastAccessed);
        const ageMs = getNodeAgeMs(node, mem);
        return { node, score, ageMs };
    });

    // Preserve the top canonical exemplars so dense basins retain concrete epistemic anchors
    scoredNodes.sort((a, b) =>
        b.score - a.score ||
        (b.node.hits || 0) - (a.node.hits || 0) ||
        a.ageMs - b.ageMs
    );

    const keepCount = Math.min(
        PRUNING_CONFIG.exemplarsToPreserve,
        Math.max(1, Math.floor(clusterNodes.length / 3))
    );

    const candidates = [];
    for (let idx = keepCount; idx < scoredNodes.length; idx++) {
        const { node, score, ageMs } = scoredNodes[idx];
        const agedRedundant =
            ageMs >= PRUNING_CONFIG.minAgeBeforeCondenseMs &&
            ((node.hits || 0) === 0 || score < 0.72);
        const heavilyDecayed = score < 0.45;

        if (agedRedundant || heavilyDecayed) {
            candidates.push(node);
        }
    }

    return candidates;
}

async function synthesizeHarmonics(clusterNodes, abortSignal = null) {
    const clusterData = [];
    for (const item of clusterNodes) {
        const mem = getMemoryById(item.eventId);
        if (mem) {
            const { anchorText, provenance } = extractEpistemicPayload(mem);
            clusterData.push({
                id: mem.id,
                type: provenance.type,
                module: provenance.module,
                tick: mem.tick || 0,
                epistemicContent: anchorText.substring(0, 520)
            });
        }
    }

    if (clusterData.length < 2) return null;

    let sourceSummary = "";
    clusterData.forEach((cd, idx) => {
        sourceSummary += `\n[Memory Node ${idx + 1} | ID: ${cd.id} | Provenance: ${cd.type} (${cd.module}) | Tick: ${cd.tick}]\n`;
        sourceSummary += `Epistemic Content: ${cd.epistemicContent}\n`;
    });

    const sysPrompt = `[SYSTEM DIRECTIVE: HARMONIC MEMORY SYNTHESIZER]
Synthesize this dense harmonic cluster of ${clusterData.length} near-duplicate memory nodes based strictly on their epistemic content:
1. Synthesize the OVERARCHING SIGNAL (the consensus principle).
2. For EACH constituent node, isolate its specific HARMONIC NUANCE.

FORMAT:
## Overarching Signal (Consensus Core)
<concise summary>

## Harmonic Nuance Matrix
- **[Node ID]** (<Type>/<Module> | Tick <N>): <unique nuance>`;

    const userPrompt = `Cluster of ${clusterData.length} memories:\n${sourceSummary}\n\nSynthesize now.`;

    let synthesisText = "";
    if (!isShuttingDown && !abortSignal?.aborted && typeof runDreamingInference === 'function') {
        const res = await runDreamingInference(
            sysPrompt,
            userPrompt,
            PRUNING_CONFIG.syntheticTemp,
            600,
            'Harmonic-Memory-Condenser',
            {
                disableAntibodies: false,
                timeoutMs: PRUNING_CONFIG.perClusterTimeoutMs,
                abortSignal
            }
        );
        synthesisText = res?.text?.trim() || "";
    }

    if (abortSignal?.aborted || isShuttingDown) return null;

    if (!synthesisText) {
        synthesisText = `## Overarching Signal (Consensus Core)\nCluster convergence identified across ${clusterData.length} nodes.\n\n## Harmonic Nuance Matrix\n` +
            clusterData.map(c => `- **${c.id}** (${c.type}/${c.module} | Tick: ${c.tick}): ${c.epistemicContent.substring(0, 100)}...`).join('\n');
    }

    return {
        synthesisText,
        sourceIds: clusterData.map(c => c.id),
        clusterSize: clusterData.length
    };
}

function linkHarmonicsInGraph(sourceIds, harmonicNodeId) {
    if (!fs.existsSync(ACTIVE_GRAPH)) return;
    try {
        const graph = JSON.parse(fs.readFileSync(ACTIVE_GRAPH, 'utf8'));
        if (!Array.isArray(graph.edges)) graph.edges = [];
        if (!Array.isArray(graph.nodes)) graph.nodes = [];

        if (!graph.nodes.some(n => n.id === harmonicNodeId)) {
            graph.nodes.push({
                id: harmonicNodeId,
                timestamp: new Date().toISOString(),
                tick: timeline.tickCount,
                type: 'Unconscious',
                module: 'Harmonic Condensation'
            });
        }

        sourceIds.forEach(srcId => {
            if (!graph.edges.some(e => e.source === srcId && e.target === harmonicNodeId)) {
                graph.edges.push({
                    source: srcId,
                    target: harmonicNodeId,
                    relation: 'condensed_into_harmonic'
                });
            }
        });

        fs.writeFileSync(ACTIVE_GRAPH, JSON.stringify(graph, null, 2), 'utf8');
    } catch (e) {
        console.warn('[MEMORY-PRUNER] Graph linking notice:', e.message);
    }
}

export async function executeHarmonicPruning(onProgress = () => {}, abortSignal = null) {
    console.log(`[MEMORY-PRUNER] Initiating Harmonic Condensation & Orthogonal Decay pass...`);
    onProgress("Scanning vector space for near-duplicate clustering & decay candidates...", 10);

    const records = getAllIntegratedVectors();
    if (records.length === 0) {
        return { clustersSynthesized: 0, nodesPruned: 0 };
    }

    let clustersSynthesized = 0;
    let nodesPruned = 0;

    const allClusters = detectHarmonicClusters(records);
    const actionableClusters = [];

    for (const cluster of allClusters) {
        const retireCandidates = selectRetireCandidatesForCluster(cluster);
        if (retireCandidates.length >= 2) {
            actionableClusters.push({ cluster, retireCandidates });
        }
    }

    const clusters = actionableClusters.slice(0, PRUNING_CONFIG.maxClustersPerCycle);
    console.log(`[MEMORY-PRUNER] Discovered ${allClusters.length} near-duplicate clusters (${actionableClusters.length} aged/actionable, processing top ${clusters.length} this cycle).`);

    for (let i = 0; i < clusters.length; i++) {
        if (isShuttingDown || abortSignal?.aborted) break;
        const { cluster, retireCandidates } = clusters[i];
        onProgress(
            `Synthesizing harmonic consensus for cluster ${i + 1} of ${clusters.length} (${actionableClusters.length} actionable)...`,
            20 + Math.round(((i + 1) / Math.max(1, clusters.length)) * 55)
        );

        try {
            const harmonic = await synthesizeHarmonics(cluster, abortSignal);
            if (!harmonic) continue;

            const tick = timeline.markEvent('HARMONIC_MEMORY_CONDENSATION', {
                clusterSize: harmonic.clusterSize,
                sourceIds: harmonic.sourceIds
            });

            const pHash = crypto.createHash('sha256').update(harmonic.sourceIds.join(','), 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(harmonic.synthesisText, 'utf8').digest('hex');

            const headline = `[HARMONIC CONDENSATION: ${harmonic.clusterSize} MEMORIES CONVERGED]\nSource Nodes: ${harmonic.sourceIds.join(', ')}`;

            const newEventId = saveRawEvent(
                headline,
                harmonic.synthesisText,
                pHash,
                rHash,
                tick,
                'LFM2.5-1.2B-Instruct-F16.gguf',
                'Unconscious',
                'Harmonic Condensation'
            );

            linkHarmonicsInGraph(harmonic.sourceIds, newEventId);
            clustersSynthesized++;

            for (const node of retireCandidates) {
                const retired = retireMemoryNode(node.eventId, 'PRUNED_HARMONIC_ABSORBED');
                if (retired) nodesPruned++;
            }
        } catch (err) {
            console.error(`[MEMORY-PRUNER] Error synthesizing cluster:`, err.message);
        }
    }

    if (!isShuttingDown && !abortSignal?.aborted) {
        onProgress("Evaluating remaining nodes under biological activation decay curve...", 80);
        const updatedRecords = getAllIntegratedVectors();

        for (const rec of updatedRecords) {
            if (isShuttingDown || abortSignal?.aborted) break;
            if (PRUNING_EXCLUDED_MODULES.has(rec.module)) continue;

            const score = calculateRetentionScore(rec.weight, rec.hits, rec.lastAccessed);
            if (score < PRUNING_CONFIG.retentionScoreThreshold && rec.hits === 0) {
                const retired = retireMemoryNode(rec.eventId, 'PRUNED_DECAYED');
                if (retired) {
                    nodesPruned++;
                    console.log(`[MEMORY-PRUNER] Node decayed due to zero hits: ${rec.eventId} (Score: ${score.toFixed(3)})`);
                }
            }
        }
    }

    onProgress(`Pruning complete: ${clustersSynthesized} harmonic syntheses, ${nodesPruned} nodes retired.`, 100);
    return { clustersSynthesized, nodesPruned };
}