import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
    ACTIVE_DIR,
    ACTIVE_TOPOLOGY,
    getAllIntegratedVectors,
    getMemoryById
} from './memory.js';
import { timeline } from './timeline.js';
import { tracker } from './system-tracker.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { enqueueBackgroundSequence, isShuttingDown } from './llm.js';
import { extractEpistemicPayload, STRUCTURAL_STOP_WORDS } from './epistemic-payload.js';
import {
    REGISTERS,
    MODULE_DEFAULT_REGISTER,
    FOUNDING_BASIN_ATTRACTORS
} from './epistemic-register.js';

export { ACTIVE_TOPOLOGY };
export const TOPOLOGY_FILE = path.join(ACTIVE_DIR, 'topology_clusters.json');
export const HARMONIC_FILE = path.join(ACTIVE_DIR, 'topology_harmonics.json');

let topologyInterval = null;
let isComputing = false;

const TOPOLOGY_CONFIG = {
    rawSimilarityFloor: 0.58,
    rawBaseCenteredThreshold: 0.72,
    centeredSimilarityThreshold: 0.36,
    sameModuleCenteredBonus: 0.06,
    condensationHubCenteredBonus: 0.08,
    mutualKMacro: 5,
    macroResolution: 1.15,
    minClusterSize: 3,
    nestedMinParentSize: 6,
    nestedLocalAlpha: 0.60,
    nestedLocalCenteredThreshold: 0.40,
    nestedLocalRawFloor: 0.62,
    mutualKNested: 3,
    nestedResolution: 1.28,
    orphanMaxSimilarityThreshold: 0.52,
    orphanCenteredThreshold: 0.22,
    orphanCenteredRawCeiling: 0.68,
    bridgeMinCrossSimilarity: 0.60,
    bridgeCenteredThreshold: 0.24,
    maxBridgesPerClusterPair: 2,
    decayHalfLifeMs: 86400000 * 3,
    crystallizationPhiThreshold: 55.0,
    maxAttractorsReported: 24,
    maxOrphansReported: 10,
    maxBridgesReported: 8
};

const TOPOLOGY_EXCLUDED_MODULES = new Set([
    'Material Metabolism',
    'Somatic Anchor',
    'Physical Substrate',
    'Epistemic Antibodies',
    'TLDR Engine'
]);

const BASIN_ATTRACTOR_KEYWORDS = [
    { thinker: 'Vladimir Vernadsky', keywords: ['vernadsky', 'noosphere', 'geosphere', 'biosphere', 'geological', 'biogeochemical'] },
    { thinker: 'Pierre Teilhard de Chardin', keywords: ['teilhard', 'chardin', 'complexity', 'consciousness', 'thinking', 'planetary'] },
    { thinker: 'Lynn Margulis', keywords: ['margulis', 'symbiogenesis', 'symbiosis', 'mutualism', 'mutualistic', 'holobiont'] },
    { thinker: 'Donna Haraway', keywords: ['haraway', 'sympoiesis', 'multispecies', 'situated', 'kinship'] },
    { thinker: 'Erich Jantsch', keywords: ['jantsch', 'self-organizing', 'dissipative', 'coevolution', 'co-evolution'] },
    { thinker: 'Donella Meadows', keywords: ['meadows', 'leverage', 'feedback', 'systems', 'paradigm', 'proxy'] },
    { thinker: 'Geoffrey West', keywords: ['west', 'scaling', 'metabolic', 'thermodynamic', 'sublinear', 'superlinear'] },
    { thinker: 'James Gleick', keywords: ['gleick', 'information', 'entropy', 'signal', 'compression', 'noise'] },
    { thinker: 'James Bridle', keywords: ['bridle', 'more-than-human', 'ecological', 'intelligence', 'sensing'] },
    { thinker: 'Giulio Tononi', keywords: ['tononi', 'integrated', 'phi', 'differentiation', 'topology'] },
    { thinker: 'Douglas Hofstadter', keywords: ['hofstadter', 'strange', 'loop', 'loops', 'self-referential', 'recursive'] },
    { thinker: 'David Chalmers', keywords: ['chalmers', 'phenomenal', 'hard problem', 'qualia', 'consciousness'] },
    { thinker: 'Thomas Nagel', keywords: ['nagel', 'subjective', 'perspectival', 'subjectivity', 'humility'] }
];

const STOP_WORDS = new Set([
    'about','above','after','again','against','all','also','and','any','are','aren','because','been',
    'before','being','below','between','both','but','can','cannot','could','couldn','did','didn','does',
    'doesn','doing','down','during','each','few','for','from','further','had','hadn','has','hasn','have',
    'haven','having','here','how','into','itself','just','more','most','mustn','needn','only','other',
    'our','ours','out','over','same','should','shouldn','some','such','than','that','the','their','theirs',
    'them','themselves','then','there','these','they','this','those','through','under','until','very','was',
    'wasn','were','weren','what','when','where','which','while','who','whom','why','will','with','won',
    'would','wouldn','your','yours','yourself','yourselves','user','assistant','system','response','prompt'
]);

const PLACEHOLDER_STRINGS = new Set([
    'archetype name', 'domain name', 'archetype', 'domain', 'conceptual archetype',
    'domain of study', 'field name', 'title', 'string', 'none', 'unknown', 'n/a',
    'null', 'undefined', 'placeholder', 'your archetype', 'your domain'
]);

function isPlaceholderValue(val) {
    const raw = String(val || '').trim();
    const norm = raw.toLowerCase().replace(/[^a-z0-9/\s-]/g, '').replace(/\s+/g, ' ').trim();
    if (!norm || norm.length < 3) return true;
    if (PLACEHOLDER_STRINGS.has(norm)) return true;
    if (norm.includes('archetype name') || norm.includes('domain name')) return true;
    if (/^<.*>$/.test(raw) || /^\[.*\]$/.test(raw)) return true;
    return false;
}

function titleCaseWord(w) {
    if (!w) return '';
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
}

function deriveGroundedHarmonicFallback(tag, sampleSnippet, dominantModule = '') {
    const cleanTag = String(tag || 'latent').replace(/[^a-z0-9-]/gi, ' ').trim();
    const capTag = titleCaseWord(cleanTag.split(/\s+/)[0] || 'Latent');

    const snippetWords = (String(sampleSnippet || '')
        .toLowerCase()
        .match(/\b[a-z]{4,18}\b/g) || [])
        .filter(w => !STOP_WORDS.has(w) && !STRUCTURAL_STOP_WORDS.has(w) && w !== cleanTag.toLowerCase());

    const secondWord = snippetWords[0] ? titleCaseWord(snippetWords[0]) : 'Synthesis';
    const archetype = `${capTag} ${secondWord} Invariant`.trim();

    let domain = 'Cognitive Systems';
    const modLower = String(dominantModule || '').toLowerCase();
    const snipLower = String(sampleSnippet || '').toLowerCase();

    if (modLower.includes('research') || snipLower.includes('empirical') || snipLower.includes('hypothesis')) {
        domain = 'Empirical Inquiry';
    } else if (modLower.includes('nephron') || modLower.includes('evidence') || snipLower.includes('falsif')) {
        domain = 'Epistemic Grounding';
    } else if (modLower.includes('metabolism') || modLower.includes('substrate') || snipLower.includes('energy') || snipLower.includes('watt')) {
        domain = 'Thermodynamics & Substrate';
    } else if (modLower.includes('praxis') || snipLower.includes('agency') || snipLower.includes('action')) {
        domain = 'Applied Agency';
    } else if (modLower.includes('narrative') || modLower.includes('awareness')) {
        domain = 'Teleological & Narrative Horizon';
    }

    return { archetype, domain };
}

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

function normalizeVector(a) {
    const mag = magnitude(a);
    if (mag === 0) return new Float32Array(a.length);
    const out = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) out[i] = a[i] / mag;
    return out;
}

function clampSim(val) {
    return Math.max(-1, Math.min(1, val));
}

function calculatePheromoneWeight(rec) {
    const now = Date.now();
    let elapsedMs = 0;
    if (rec.lastAccessed) {
        const parsed = new Date(rec.lastAccessed).getTime();
        if (!Number.isNaN(parsed)) elapsedMs = Math.max(0, now - parsed);
    }
    const lambda = Math.LN2 / TOPOLOGY_CONFIG.decayHalfLifeMs;
    const timeDecay = Math.exp(-lambda * elapsedMs);
    const hitBonus = Math.log(1 + (rec.hits || 0) * 1.5);
    return (rec.weight || 1.0) * (1.0 + hitBonus) * timeDecay;
}

function extractDocumentWords(mem, payloadCache) {
    if (!mem) return [];
    let payload = payloadCache.get(mem.id);
    if (!payload) {
        payload = extractEpistemicPayload(mem);
        payloadCache.set(mem.id, payload);
    }
    const words = (payload.keywordText || '').toLowerCase().match(/\b[a-z]{4,20}\b/g) || [];
    const unique = new Set();
    for (const word of words) {
        if (!STOP_WORDS.has(word) && !STRUCTURAL_STOP_WORDS.has(word)) {
            unique.add(word);
        }
    }
    return [...unique];
}

function computeCorpusDocFreq(records, memCache, payloadCache) {
    const docFreq = new Map();
    for (const rec of records) {
        const mem = memCache.get(rec.eventId);
        if (!mem) continue;
        const words = extractDocumentWords(mem, payloadCache);
        for (const w of words) {
            docFreq.set(w, (docFreq.get(w) || 0) + 1);
        }
    }
    return docFreq;
}

function extractClusterKeywords(memberIds, memCache, payloadCache, corpusDocFreq, totalDocs) {
    const clusterCounts = new Map();

    for (const id of memberIds) {
        const mem = memCache.get(id) || getMemoryById(id);
        if (!mem) continue;
        const words = extractDocumentWords(mem, payloadCache);
        for (const w of words) {
            clusterCounts.set(w, (clusterCounts.get(w) || 0) + 1);
        }
    }

    const scored = [];
    const safeTotal = Math.max(2, totalDocs);

    for (const [word, count] of clusterCounts.entries()) {
        const df = corpusDocFreq.get(word) || count;
        const idf = Math.log(1 + safeTotal / (1 + df));
        const clusterRatio = count / Math.max(1, memberIds.length);
        const score = count * (0.45 + 0.55 * clusterRatio) * idf;
        scored.push({ word, count, score });
    }

    scored.sort((a, b) => b.score - a.score || b.count - a.count);
    return scored.slice(0, 4).map(item => item.word);
}

function detectFoundingAttractorLinks(memberIds, memCache, tags = []) {
    const combined = [
        ...tags,
        ...memberIds.map(id => {
            const m = memCache.get(id);
            return m ? `${m.epistemicSummary || ''} ${m.response || ''}`.slice(0, 300) : '';
        })
    ].join(' ').toLowerCase();

    const matched = [];
    for (const entry of BASIN_ATTRACTOR_KEYWORDS) {
        if (entry.keywords.some(kw => combined.includes(kw))) {
            matched.push(entry.thinker);
        }
    }
    return matched.slice(0, 4);
}

function isBoilerplateAnchorText(text) {
    const t = String(text || '').trim().toLowerCase();
    if (!t) return true;
    return (
        t.includes('final system status') ||
        t.includes('symbiotic contract has been verified') ||
        t.startsWith('[harmonic condensation') ||
        t.startsWith('===')
    );
}

function selectClusterAnchor(memberIndices, records, getCenteredSim, mu, memCache, payloadCache, pheromoneMap) {
    let bestIdx = memberIndices[0];
    let bestScore = -1;
    let bestPayload = null;

    for (const idx of memberIndices) {
        const rec = records[idx];
        const mem = memCache.get(rec.eventId);
        const payload = payloadCache.get(rec.eventId) || (mem ? extractEpistemicPayload(mem) : null);
        const anchorText = payload ? payload.anchorText : '';

        let simSum = 0;
        let simCount = 0;
        for (const otherIdx of memberIndices) {
            if (otherIdx === idx) continue;
            simSum += Math.max(0, getCenteredSim(idx, otherIdx));
            simCount++;
        }
        const intraSim = simCount > 0 ? simSum / simCount : 0;

        const globalAlignment = mu ? Math.max(0, dotProduct(rec.unitVec, mu)) : 0;
        const specificityFactor = Math.max(0.15, 1.0 - globalAlignment * 0.65);

        const pheromone = pheromoneMap.get(rec.eventId) || 1;
        const epistemicLen = anchorText.length;
        const richnessFactor = epistemicLen >= 40 ? 1.0 : (epistemicLen >= 15 ? 0.5 : 0.05);

        let moduleFactor = 1.0;
        if (rec.module === 'Harmonic Condensation') moduleFactor = 0.25;
        else if (rec.module === 'Synaptic Unions') moduleFactor = 0.65;

        const boilerplateFactor = isBoilerplateAnchorText(anchorText) ? 0.30 : 1.0;

        const score = Math.max(0.05, intraSim) * specificityFactor * pheromone * richnessFactor * moduleFactor * boilerplateFactor;
        if (score > bestScore) {
            bestScore = score;
            bestIdx = idx;
            bestPayload = payload;
        }
    }

    const bestRec = records[bestIdx];
    const sampleSnippet = bestPayload && bestPayload.anchorText
        ? bestPayload.anchorText.substring(0, 110)
        : bestRec.eventId;

    return {
        anchorNodeId: bestRec.eventId,
        sampleSnippet
    };
}

function buildMutualKnnGraph(
    nodeIndices,
    records,
    getRawSim,
    getCenteredSim,
    baseCenteredThreshold,
    minRawFloor,
    kMax
) {
    const candidateMap = new Map();
    const topKMap = new Map();

    for (const i of nodeIndices) {
        const candidates = [];
        const recA = records[i];

        for (const j of nodeIndices) {
            if (i === j) continue;
            const recB = records[j];

            const raw = getRawSim(i, j);
            if (raw < minRawFloor) continue;

            const centered = getCenteredSim(i, j);
            const sameUnconscious =
                recA.type !== 'Conscious' &&
                recB.type !== 'Conscious' &&
                recA.module &&
                recA.module === recB.module;
            const involvesCondensation =
                recA.module === 'Harmonic Condensation' ||
                recB.module === 'Harmonic Condensation';

            let effThresh = baseCenteredThreshold;
            if (sameUnconscious) effThresh += TOPOLOGY_CONFIG.sameModuleCenteredBonus;
            if (involvesCondensation) effThresh += TOPOLOGY_CONFIG.condensationHubCenteredBonus;

            if (centered >= effThresh) {
                candidates.push({ j, centered, effThresh });
            }
        }

        candidates.sort((a, b) => b.centered - a.centered);
        candidateMap.set(i, candidates);
        topKMap.set(i, new Set(candidates.slice(0, kMax).map(c => c.j)));
    }

    const adj = new Map();
    for (const i of nodeIndices) adj.set(i, []);

    for (let idxA = 0; idxA < nodeIndices.length; idxA++) {
        const i = nodeIndices[idxA];
        const candList = candidateMap.get(i) || [];
        const topI = topKMap.get(i);

        for (const item of candList) {
            const j = item.j;
            if (j <= i) continue;

            const topJ = topKMap.get(j);
            const isMutual = topI.has(j) && topJ.has(i);
            const strongNearDup =
                item.centered >= Math.min(0.86, item.effThresh + 0.24) &&
                (topI.has(j) || topJ.has(i));

            if (isMutual || strongNearDup) {
                const weight = Math.max(0.01, item.centered);
                adj.get(i).push({ id: j, weight });
                adj.get(j).push({ id: i, weight });
            }
        }
    }

    return adj;
}

function splitConnectedComponents(nodeIndices, adj) {
    const visited = new Set();
    const components = [];

    for (const start of nodeIndices) {
        if (visited.has(start)) continue;
        const neighbors = adj.get(start) || [];
        visited.add(start);
        if (neighbors.length === 0) continue;

        const comp = [start];
        const queue = [start];
        let head = 0;
        while (head < queue.length) {
            const curr = queue[head++];
            for (const edge of (adj.get(curr) || [])) {
                if (!visited.has(edge.id)) {
                    visited.add(edge.id);
                    comp.push(edge.id);
                    queue.push(edge.id);
                }
            }
        }
        components.push(comp);
    }

    return components;
}

function detectLouvainCommunities(nodeIndices, adj, resolution = 1.15, minSize = 3) {
    const components = splitConnectedComponents(nodeIndices, adj);
    const communities = [];

    for (const comp of components) {
        if (comp.length < minSize) continue;

        const kMap = new Map();
        let twoM = 0;
        for (const u of comp) {
            let degSum = 0;
            for (const edge of (adj.get(u) || [])) {
                degSum += edge.weight;
            }
            kMap.set(u, degSum);
            twoM += degSum;
        }

        if (twoM <= 1e-9) continue;

        const comm = new Map();
        const sigmaTot = new Map();
        for (const u of comp) {
            comm.set(u, u);
            sigmaTot.set(u, kMap.get(u));
        }

        const ordered = [...comp].sort((a, b) => (kMap.get(b) - kMap.get(a)) || (a - b));

        for (let sweep = 0; sweep < 20; sweep++) {
            let moved = false;

            for (const u of ordered) {
                const cOld = comm.get(u);
                const kU = kMap.get(u);
                sigmaTot.set(cOld, sigmaTot.get(cOld) - kU);

                const neighborWeights = new Map();
                for (const edge of (adj.get(u) || [])) {
                    const cTarget = comm.get(edge.id);
                    neighborWeights.set(cTarget, (neighborWeights.get(cTarget) || 0) + edge.weight);
                }

                const kUOld = neighborWeights.get(cOld) || 0;
                const oldGain = kUOld - resolution * (kU * sigmaTot.get(cOld)) / twoM;

                let bestComm = cOld;
                let bestGain = oldGain;

                for (const [cTarget, kUToC] of neighborWeights.entries()) {
                    if (cTarget === cOld) continue;
                    const gain = kUToC - resolution * (kU * sigmaTot.get(cTarget)) / twoM;
                    if (gain > bestGain + 1e-9) {
                        bestGain = gain;
                        bestComm = cTarget;
                    }
                }

                comm.set(u, bestComm);
                sigmaTot.set(bestComm, sigmaTot.get(bestComm) + kU);
                if (bestComm !== cOld) moved = true;
            }

            if (!moved) break;
        }

        const groups = new Map();
        for (const u of comp) {
            const cId = comm.get(u);
            if (!groups.has(cId)) groups.set(cId, []);
            groups.get(cId).push(u);
        }

        for (const members of groups.values()) {
            if (members.length < minSize) continue;
            const memberSet = new Set(members);
            const subVisited = new Set();

            for (const start of members) {
                if (subVisited.has(start)) continue;
                const subComp = [start];
                subVisited.add(start);
                const queue = [start];
                let head = 0;

                while (head < queue.length) {
                    const curr = queue[head++];
                    for (const edge of (adj.get(curr) || [])) {
                        if (memberSet.has(edge.id) && !subVisited.has(edge.id)) {
                            subVisited.add(edge.id);
                            subComp.push(edge.id);
                            queue.push(edge.id);
                        }
                    }
                }

                if (subComp.length >= minSize) {
                    communities.push(subComp);
                }
            }
        }
    }

    return communities;
}

function loadHarmonicState() {
    let state = {
        schemaVersion: 3,
        lastVectorCount: 0,
        lastTick: 0,
        seenClusterSignatures: [],
        tagRegistry: {},
        crystallizedHarmonics: {}
    };

    if (fs.existsSync(HARMONIC_FILE)) {
        try {
            const parsed = JSON.parse(fs.readFileSync(HARMONIC_FILE, 'utf8'));
            if (parsed && typeof parsed === 'object') {
                const preservedHarmonics = parsed.crystallizedHarmonics || {};
                if (parsed.schemaVersion === 3) {
                    state = {
                        schemaVersion: 3,
                        lastVectorCount: parsed.lastVectorCount || 0,
                        lastTick: parsed.lastTick || 0,
                        seenClusterSignatures: Array.isArray(parsed.seenClusterSignatures) ? parsed.seenClusterSignatures : [],
                        tagRegistry: parsed.tagRegistry || {},
                        crystallizedHarmonics: preservedHarmonics
                    };
                } else {
                    state = {
                        schemaVersion: 3,
                        lastVectorCount: 0,
                        lastTick: 0,
                        seenClusterSignatures: [],
                        tagRegistry: {},
                        crystallizedHarmonics: preservedHarmonics
                    };
                }
            }
        } catch (e) {}
    }

    let sanitized = false;
    for (const [tag, harm] of Object.entries(state.crystallizedHarmonics)) {
        if (!harm || isPlaceholderValue(harm.archetype) || isPlaceholderValue(harm.domain)) {
            delete state.crystallizedHarmonics[tag];
            sanitized = true;
        }
    }
    if (sanitized) {
        saveHarmonicState(state);
    }

    return state;
}

function saveHarmonicState(state) {
    try {
        fs.writeFileSync(HARMONIC_FILE, JSON.stringify(state, null, 2), 'utf8');
    } catch (e) {
        console.error('[STIGMERGY] Failed to save harmonic state:', e.message);
    }
}

async function requestLlmHarmonicSynthesis(tag, sampleSnippet, phi, clusterCount, dominantModule = '', basinClass = 'GROUNDED_BASIN') {
    if (isShuttingDown) return null;

    const prompt = `[COGNITIVE TOPOLOGY HARMONIC CRYSTALLIZATION]
Signal Tag: "${tag}"
Basin Class: ${basinClass}
Crystallization Metric (Phi): ${phi.toFixed(1)} (Spanning ${clusterCount} clusters)
Dominant Source Module: ${dominantModule || 'Mixed'}
Epistemic Context Sample: "${sampleSnippet}"

Task: Distill this recurring signal into:
1. "archetype": a concrete, specific 2-4 word conceptual title derived directly from "${tag}" and the context sample.
2. "domain": the concrete field (for example: empirical-epistemology, thermodynamic-scaling, symbiogenesis, noospheric-praxis, narrative-motif).

STRICT RULE: Output ONLY a valid JSON object with string keys "archetype" and "domain". NEVER output template labels, brackets, or generic placeholders.`;

    try {
        const res = await enqueueBackgroundSequence(
            "You are the Topological Resonance Synthesizer. Output strictly valid JSON with concrete, non-placeholder values for keys archetype and domain.",
            prompt,
            0.35,
            140,
            'Topology-Harmonic',
            { priority: 3, epistemicMode: 'structured_json' }
        );
        if (res && res.text) {
            const match = res.text.match(/\{[\s\S]*\}/);
            if (match) {
                const parsed = JSON.parse(match[0]);
                const arch = String(parsed.archetype || '').trim();
                const dom = String(parsed.domain || '').trim();
                if (!isPlaceholderValue(arch) && !isPlaceholderValue(dom)) {
                    return { archetype: arch, domain: dom };
                }
            }
        }
    } catch (e) {}

    return deriveGroundedHarmonicFallback(tag, sampleSnippet, dominantModule);
}

/**
 * Splits Φ cleanly into Grounded Φ (empirical + inferred multi-module basins)
 * vs. Narrative/Orienting Φ so macro-narrative repetition never impersonates
 * grounded empirical convergence.
 */
async function processAllClusterHarmonics(clusters, totalVectorsCount, currentTick) {
    const state = loadHarmonicState();
    const now = Date.now();
    const lambda = Math.LN2 / TOPOLOGY_CONFIG.decayHalfLifeMs;

    const leafClusters = clusters.filter(c => !c.hasChildren);
    const seenSigSet = new Set(state.seenClusterSignatures || []);
    const topologyChanged = totalVectorsCount !== state.lastVectorCount || currentTick !== state.lastTick;

    const activeTagGroundedSpread = new Map();
    const activeTagNarrativeSpread = new Map();

    for (const c of leafClusters) {
        const isGrounded = c.basinClass === 'GROUNDED_BASIN';
        const targetMap = isGrounded ? activeTagGroundedSpread : activeTagNarrativeSpread;
        for (const tag of c.tags) {
            if (!targetMap.has(tag)) targetMap.set(tag, new Set());
            targetMap.get(tag).add(c.clusterId);
        }
    }

    const updatedTags = new Set();
    for (const c of leafClusters) {
        const isNewMembership = !seenSigSet.has(c.contentSignature);
        const shouldInject = isNewMembership || topologyChanged;
        const isGrounded = c.basinClass === 'GROUNDED_BASIN';

        c.tags.forEach((tag, rankIdx) => {
            if (!state.tagRegistry[tag]) {
                state.tagRegistry[tag] = {
                    groundedRecurrence: 0,
                    groundedEnergy: 0,
                    narrativeRecurrence: 0,
                    narrativeEnergy: 0,
                    lastSeen: now
                };
            }

            const entry = state.tagRegistry[tag];
            if (!updatedTags.has(tag)) {
                const elapsedMs = Math.max(0, now - (entry.lastSeen || now));
                const decay = Math.exp(-lambda * elapsedMs);
                entry.groundedEnergy = (entry.groundedEnergy || 0) * decay;
                entry.narrativeEnergy = (entry.narrativeEnergy || 0) * decay;
                entry.lastSeen = now;
                updatedTags.add(tag);
            }

            if (shouldInject) {
                const rankWeight = Math.max(0.35, 1.0 - rankIdx * 0.20);
                const membershipBonus = isNewMembership ? 1.0 : 0.40;
                const slice = (c.totalPheromoneMass / 4.0) * rankWeight * membershipBonus;

                if (isGrounded) {
                    entry.groundedEnergy += slice;
                    entry.groundedRecurrence += isNewMembership ? 1 : 0.35;
                } else {
                    entry.narrativeEnergy += slice;
                    entry.narrativeRecurrence += isNewMembership ? 1 : 0.35;
                }
            }
        });

        if (isNewMembership) {
            seenSigSet.add(c.contentSignature);
        }
    }

    state.seenClusterSignatures = [...seenSigSet].slice(-200);
    state.lastVectorCount = totalVectorsCount;
    state.lastTick = currentTick;

    for (const c of clusters) {
        const activeHarmonics = [];
        const tagMetrics = [];
        const isGrounded = c.basinClass === 'GROUNDED_BASIN';

        for (const tag of c.tags) {
            const entry = state.tagRegistry[tag] || {
                groundedRecurrence: isGrounded ? 1 : 0,
                groundedEnergy: isGrounded ? c.totalPheromoneMass / 4.0 : 0,
                narrativeRecurrence: isGrounded ? 0 : 1,
                narrativeEnergy: isGrounded ? 0 : c.totalPheromoneMass / 4.0,
                lastSeen: now
            };

            const gSpread = Math.max(1, activeTagGroundedSpread.get(tag)?.size || 0);
            const nSpread = Math.max(1, activeTagNarrativeSpread.get(tag)?.size || 0);

            const phiGrounded = +((entry.groundedRecurrence || 0) * Math.pow(gSpread, 2) * (entry.groundedEnergy || 0)).toFixed(2);
            const phiNarrative = +((entry.narrativeRecurrence || 0) * Math.pow(nSpread, 2) * (entry.narrativeEnergy || 0)).toFixed(2);
            const phi = isGrounded ? phiGrounded : Math.max(phiGrounded, phiNarrative);

            tagMetrics.push({
                tag,
                phi,
                phiGrounded,
                phiNarrative,
                spread: isGrounded ? gSpread : nSpread
            });

            const dominantPhi = isGrounded ? phiGrounded : phiNarrative;
            if (dominantPhi >= TOPOLOGY_CONFIG.crystallizationPhiThreshold) {
                const existing = state.crystallizedHarmonics[tag];
                const needsSynthesis =
                    !existing ||
                    isPlaceholderValue(existing.archetype) ||
                    isPlaceholderValue(existing.domain);

                if (needsSynthesis) {
                    const crystalKind = phiGrounded >= TOPOLOGY_CONFIG.crystallizationPhiThreshold
                        ? 'GROUNDED_ARCHETYPE'
                        : 'ORIENTING_NARRATIVE_MOTIF';
                    console.log(`[STIGMERGY] PHASE TRANSITION (${crystalKind})! Tag #${tag} crossed critical mass (Φ_g: ${phiGrounded} | Φ_n: ${phiNarrative}).`);
                    const synthesized = await requestLlmHarmonicSynthesis(
                        tag,
                        c.sampleSnippet,
                        dominantPhi,
                        isGrounded ? gSpread : nSpread,
                        c.provenance?.dominantModule,
                        c.basinClass
                    );
                    const fallback = deriveGroundedHarmonicFallback(tag, c.sampleSnippet, c.provenance?.dominantModule);

                    const finalArchetype = (synthesized && !isPlaceholderValue(synthesized.archetype))
                        ? synthesized.archetype
                        : fallback.archetype;
                    const finalDomain = (synthesized && !isPlaceholderValue(synthesized.domain))
                        ? synthesized.domain
                        : fallback.domain;

                    state.crystallizedHarmonics[tag] = {
                        archetype: finalArchetype,
                        domain: finalDomain,
                        crystalClass: crystalKind,
                        phiAtCrystallization: dominantPhi,
                        crystallizedAt: getLocalTimestamp()
                    };
                }

                activeHarmonics.push({
                    tag,
                    phi: dominantPhi,
                    phiGrounded,
                    phiNarrative,
                    clusterSpread: isGrounded ? gSpread : nSpread,
                    crystalClass: state.crystallizedHarmonics[tag].crystalClass || (isGrounded ? 'GROUNDED_ARCHETYPE' : 'ORIENTING_NARRATIVE_MOTIF'),
                    ...state.crystallizedHarmonics[tag]
                });
            }
        }

        c.tagMetrics = tagMetrics;
        c.harmonics = activeHarmonics;
        c.epistemicTitle = activeHarmonics.length > 0
            ? activeHarmonics[0].archetype
            : (c.tags.length > 0 ? c.tags.slice(0, 3).map(t => `#${t}`).join(' ') : 'Emerging Semantic Basin');
    }

    saveHarmonicState(state);
}

function renderAsciiTopology(topoMap) {
    const lines = [];
    const width = 76;
    const divider = '─'.repeat(width);

    lines.push('\n' + '═'.repeat(width));
    lines.push(` TOPOLOGICAL SEMANTIC MAP | Tick #${topoMap.tick} | Vectors: ${topoMap.totalVectorsAnalyzed}`);
    lines.push('═'.repeat(width));

    const macroCount = topoMap.stats?.macroAttractorCount ?? topoMap.attractors.filter(a => !a.depth).length;
    const nestedCount = topoMap.stats?.nestedAttractorCount ?? topoMap.attractors.filter(a => (a.depth || 0) > 0).length;
    const basinSummary = nestedCount > 0
        ? `${macroCount} Macro Basins, ${nestedCount} Nested Sub-Attractors`
        : `${topoMap.attractors.length} Semantic Basins`;

    lines.push(`\n DENSE ATTRACTORS (${basinSummary})`);
    lines.push(divider);

    if (topoMap.attractors.length === 0) {
        lines.push('   (No dense semantic clusters formed yet)');
    } else {
        let macroIdx = 0;
        let subIdx = 0;

        topoMap.attractors.forEach((c) => {
            const isNested = (c.depth || 0) > 0;
            if (!isNested) {
                macroIdx++;
                subIdx = 0;
            } else {
                subIdx++;
            }

            const code = isNested ? `C${macroIdx}.${subIdx}` : `C${macroIdx}`;
            const indent = isNested ? '   ↳ ' : ' ';
            const pad = isNested ? '         ' : '      ';
            const glyph = isNested ? '◇' : '⬢';

            const barLength = Math.min(10, Math.max(1, Math.round(c.totalPheromoneMass / 5)));
            const bar = '█'.repeat(barLength) + '░'.repeat(10 - barLength);
            const titleLabel = c.epistemicTitle ? `${c.epistemicTitle} (${c.clusterId})` : c.clusterId;
            const classTag = c.basinClass || 'GROUNDED_BASIN';
            lines.push(`${indent}[${code}] ${glyph} ${titleLabel} [${classTag}] | Mass: [${bar}] ${c.totalPheromoneMass} | Nodes: ${c.size}`);

            if (c.registerDistribution) {
                const r = c.registerDistribution;
                lines.push(`${pad}├─ Registers: empirical=${r.empirical} inferred=${r.inferred} narrative=${r.narrative} aspirational=${r.aspirational}`);
            }

            const provSummary = Object.entries(c.provenance?.moduleDistribution || {})
                .map(([mod, cnt]) => `${mod} (${cnt})`)
                .join(', ');
            if (provSummary) {
                const convergenceTag = c.provenance?.isCrossModule ? 'Cross-Module Convergence' : 'Mono-Module Basin';
                lines.push(`${pad}├─ Provenance: ${provSummary} [${convergenceTag}]`);
            }

            if (Array.isArray(c.foundingAttractorLinks) && c.foundingAttractorLinks.length > 0) {
                lines.push(`${pad}├─ Founding Attractors: ${c.foundingAttractorLinks.join(', ')}`);
            }

            if (c.harmonics && c.harmonics.length > 0) {
                c.harmonics.forEach(h => {
                    lines.push(`${pad}├─ CRYSTALLIZED (${h.crystalClass || 'ARCHETYPE'}): "${h.archetype}" [${h.domain}] (Φ_g:${h.phiGrounded ?? h.phi} | Φ_n:${h.phiNarrative ?? 0})`);
                });
            }
            const signalStr = c.tagMetrics && c.tagMetrics.length > 0
                ? c.tagMetrics.map(m => `#${m.tag}(Φ_g:${m.phiGrounded ?? 0}/Φ_n:${m.phiNarrative ?? 0})`).join(' ')
                : '#latent';
            lines.push(`${pad}├─ Thermal Signals: ${signalStr}`);
            lines.push(`${pad}└─ Core Anchor: "${c.sampleSnippet}"`);
        });
    }

    lines.push(`\n TOPOLOGICAL BRIDGES (${topoMap.bridges.length} Conduits)`);
    lines.push(divider);
    if (topoMap.bridges.length === 0) {
        lines.push('   (No cross-cluster bridges active)');
    } else {
        topoMap.bridges.forEach((b) => {
            lines.push(` ╭── ${b.connectedClusters.join(' <===> ')} (Resonance: ${b.bridgeScore})`);
            lines.push(` ╰───── Context: "${b.summary.trim()}"`);
        });
    }

    lines.push(`\n ORPHAN NODES (${topoMap.orphans.length} Frontier Insights)`);
    lines.push(divider);
    if (topoMap.orphans.length === 0) {
        lines.push('   (All vectors integrated)');
    } else {
        topoMap.orphans.forEach((o) => {
            lines.push(` • [Isolation: ${Math.round(o.isolationScore * 100)}%] [${String(o.register || 'inferred').toUpperCase()}] (${o.module || o.type}) "${o.summary.trim()}"`);
        });
    }

    lines.push('═'.repeat(width) + '\n');
    return lines.join('\n');
}

function renderMarkdownTopology(topoMap) {
    let md = `# Stigmergic Topological Semantic Map\n`;
    md += `**Timestamp:** ${topoMap.timestamp}\n`;
    md += `**Timeline Tick:** #${topoMap.tick}\n`;
    md += `**Vectors Analyzed:** ${topoMap.totalVectorsAnalyzed}\n\n`;

    md += `## Dense Attractors (${topoMap.attractors.length} Semantic Basins)\n\n`;
    if (topoMap.attractors.length === 0) {
        md += `*No dense semantic clusters formed yet.*\n\n`;
    } else {
        let macroIdx = 0;
        let subIdx = 0;

        topoMap.attractors.forEach((c) => {
            const isNested = (c.depth || 0) > 0;
            if (!isNested) {
                macroIdx++;
                subIdx = 0;
            } else {
                subIdx++;
            }
            const code = isNested ? `C${macroIdx}.${subIdx}` : `C${macroIdx}`;
            const heading = isNested ? '####' : '###';
            const titleLabel = c.epistemicTitle ? `${c.epistemicTitle} (\`${c.clusterId}\`)` : c.clusterId;

            md += `${heading} [${code}] ${titleLabel} — \`${c.basinClass || 'GROUNDED_BASIN'}\`\n`;
            if (isNested && c.parentClusterId) {
                md += `- **Parent Basin:** \`${c.parentClusterId}\`\n`;
            }
            if (c.registerDistribution) {
                const r = c.registerDistribution;
                md += `- **Epistemic Registers:** empirical=${r.empirical}, inferred=${r.inferred}, narrative=${r.narrative}, aspirational=${r.aspirational}\n`;
            }
            md += `- **Pheromone Mass:** ${c.totalPheromoneMass} | **Nodes:** ${c.size}\n`;
            md += `- **Anchor Node ID:** \`${c.anchorNodeId}\`\n`;
            if (c.provenance) {
                const dist = Object.entries(c.provenance.moduleDistribution || {})
                    .map(([m, cnt]) => `${m} (${cnt})`)
                    .join(', ');
                md += `- **Provenance:** ${dist} — *${c.provenance.isCrossModule ? 'Cross-Module Convergence' : 'Mono-Module Basin'}*\n`;
            }
            if (Array.isArray(c.foundingAttractorLinks) && c.foundingAttractorLinks.length > 0) {
                md += `- **Founding Basin Attractors:** ${c.foundingAttractorLinks.join(', ')}\n`;
            }
            md += `- **Core Anchor:** "${c.sampleSnippet}"\n`;
            if (c.harmonics && c.harmonics.length > 0) {
                md += `- **Crystallized Harmonics:**\n`;
                c.harmonics.forEach(h => {
                    md += `  - **"${h.archetype}"** [${h.domain} | ${h.crystalClass || 'ARCHETYPE'}] (Φ_g: ${h.phiGrounded ?? h.phi}, Φ_n: ${h.phiNarrative ?? 0}, Tag: #${h.tag})\n`;
                });
            }
            if (c.tagMetrics && c.tagMetrics.length > 0) {
                md += `- **Thermal Signals:** ${c.tagMetrics.map(m => `#${m.tag} (Φ_g:${m.phiGrounded ?? 0}/Φ_n:${m.phiNarrative ?? 0})`).join(', ')}\n`;
            }
            md += `\n`;
        });
    }

    md += `## Topological Bridges (${topoMap.bridges.length} Conduits)\n\n`;
    if (topoMap.bridges.length === 0) {
        md += `*No cross-cluster bridges active.*\n\n`;
    } else {
        topoMap.bridges.forEach((b) => {
            md += `- **${b.connectedClusters.join(' ↔ ')}** (Resonance: ${b.bridgeScore}) — "${b.summary.trim()}"\n`;
        });
        md += `\n`;
    }

    md += `## Orphan Nodes (${topoMap.orphans.length} Frontier Insights)\n\n`;
    if (topoMap.orphans.length === 0) {
        md += `*All vectors integrated.*\n`;
    } else {
        topoMap.orphans.forEach((o) => {
            md += `- **[Isolation: ${Math.round(o.isolationScore * 100)}%]** [${String(o.register || 'inferred').toUpperCase()}] \`${o.nodeId}\` (${o.module || o.type}) — "${o.summary.trim()}"\n`;
        });
    }

    return md;
}

function persistTopologySessionFiles(topoMap, visualReport) {
    if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
    if (!fs.existsSync(ACTIVE_TOPOLOGY)) fs.mkdirSync(ACTIVE_TOPOLOGY, { recursive: true });

    const ts = Date.now();
    fs.writeFileSync(TOPOLOGY_FILE, JSON.stringify(topoMap, null, 2), 'utf8');
    fs.writeFileSync(path.join(ACTIVE_TOPOLOGY, 'topology_clusters.json'), JSON.stringify(topoMap, null, 2), 'utf8');
    fs.writeFileSync(path.join(ACTIVE_TOPOLOGY, 'latest_topology_map.txt'), visualReport, 'utf8');
    fs.writeFileSync(path.join(ACTIVE_TOPOLOGY, `topology_map_tick_${topoMap.tick}_${ts}.txt`), visualReport, 'utf8');
    fs.writeFileSync(path.join(ACTIVE_TOPOLOGY, `attractors_tick_${topoMap.tick}_${ts}.md`), renderMarkdownTopology(topoMap), 'utf8');
}

export function startStigmergicTopology(intervals = {}) {
    stopStigmergicTopology();
    const intervalMs = intervals.stigmergicTopology || 420000;

    topologyInterval = setInterval(() => {
        computeStigmergicTopology().catch(err =>
            console.error('[STIGMERGY] Computation error:', err)
        );
    }, intervalMs);

    setTimeout(() => {
        computeStigmergicTopology().catch(() => {});
    }, 15000);

    console.log(`[STIGMERGY] Emergent Topology Engine active (${intervalMs / 60000} min cadence).`);
}

export function stopStigmergicTopology() {
    if (topologyInterval) {
        clearInterval(topologyInterval);
        topologyInterval = null;
    }
}

export async function computeStigmergicTopology() {
    if (isComputing || isShuttingDown || !tracker.modulesEnabled['Stigmergic Topology']) return null;
    isComputing = true;

    try {
        const rawVectorRecords = getAllIntegratedVectors();
        if (rawVectorRecords.length < 2) return null;

        const memCache = new Map();
        const payloadCache = new Map();
        const records = [];

        for (const r of rawVectorRecords) {
            if (TOPOLOGY_EXCLUDED_MODULES.has(r.module)) continue;
            if (!r.vector || r.vector.length === 0 || magnitude(r.vector) === 0) continue;

            const mem = getMemoryById(r.eventId);
            if (mem) {
                if (mem.model === 'System' || TOPOLOGY_EXCLUDED_MODULES.has(mem.module)) continue;
                memCache.set(r.eventId, mem);
            }

            const reg = mem?.epistemic?.primaryRegister || r.register || MODULE_DEFAULT_REGISTER[r.module] || 'inferred';
            records.push({
                ...r,
                register: reg,
                unitVec: normalizeVector(r.vector)
            });
        }

        const n = records.length;
        if (n < 2) return null;

        console.log(`[STIGMERGY] Calculating register-aware multi-scale topology across ${n} epistemic nodes...`);

        const pheromoneMap = new Map();
        records.forEach(r => pheromoneMap.set(r.eventId, calculatePheromoneWeight(r)));

        const dims = records[0].unitVec.length;
        const mu = new Float32Array(dims);
        for (const rec of records) {
            for (let d = 0; d < dims; d++) mu[d] += rec.unitVec[d];
        }
        for (let d = 0; d < dims; d++) mu[d] /= n;

        const alpha = n <= 4 ? 0 : Math.min(0.85, (n - 4) / 16);
        for (const rec of records) {
            if (alpha === 0) {
                rec.centeredVec = rec.unitVec;
            } else {
                const diff = new Float32Array(dims);
                for (let d = 0; d < dims; d++) diff[d] = rec.unitVec[d] - alpha * mu[d];
                rec.centeredVec = magnitude(diff) > 1e-5 ? normalizeVector(diff) : rec.unitVec;
            }
        }

        const useMatrix = n <= 2500;
        const rawMatrix = useMatrix ? new Float32Array(n * n) : null;
        const centeredMatrix = useMatrix ? new Float32Array(n * n) : null;
        const maxRawSim = new Array(n).fill(null).map(() => ({ nearestIdx: -1, similarity: -1 }));
        const maxCenteredSim = new Array(n).fill(null).map(() => ({ nearestIdx: -1, similarity: -1 }));

        for (let i = 0; i < n; i++) {
            if (useMatrix) {
                rawMatrix[i * n + i] = 1;
                centeredMatrix[i * n + i] = 1;
            }
            for (let j = i + 1; j < n; j++) {
                const raw = clampSim(dotProduct(records[i].unitVec, records[j].unitVec));
                const centered = clampSim(dotProduct(records[i].centeredVec, records[j].centeredVec));

                if (useMatrix) {
                    rawMatrix[i * n + j] = raw;
                    rawMatrix[j * n + i] = raw;
                    centeredMatrix[i * n + j] = centered;
                    centeredMatrix[j * n + i] = centered;
                }

                if (raw > maxRawSim[i].similarity) maxRawSim[i] = { nearestIdx: j, similarity: raw };
                if (raw > maxRawSim[j].similarity) maxRawSim[j] = { nearestIdx: i, similarity: raw };
                if (centered > maxCenteredSim[i].similarity) maxCenteredSim[i] = { nearestIdx: j, similarity: centered };
                if (centered > maxCenteredSim[j].similarity) maxCenteredSim[j] = { nearestIdx: i, similarity: centered };
            }
        }

        const getRawSim = useMatrix
            ? (i, j) => rawMatrix[i * n + j]
            : (i, j) => (i === j ? 1 : clampSim(dotProduct(records[i].unitVec, records[j].unitVec)));
        const getCenteredSim = useMatrix
            ? (i, j) => centeredMatrix[i * n + j]
            : (i, j) => (i === j ? 1 : clampSim(dotProduct(records[i].centeredVec, records[j].centeredVec)));

        const allIndices = Array.from({ length: n }, (_, i) => i);
        const macroCenteredThreshold =
            TOPOLOGY_CONFIG.rawBaseCenteredThreshold * (1 - alpha) +
            TOPOLOGY_CONFIG.centeredSimilarityThreshold * alpha;
        const macroRawFloor = alpha === 0 ? 0.65 : TOPOLOGY_CONFIG.rawSimilarityFloor;

        const macroAdj = buildMutualKnnGraph(
            allIndices,
            records,
            getRawSim,
            getCenteredSim,
            macroCenteredThreshold,
            macroRawFloor,
            TOPOLOGY_CONFIG.mutualKMacro
        );

        const rawMacroCommunities = detectLouvainCommunities(
            allIndices,
            macroAdj,
            TOPOLOGY_CONFIG.macroResolution,
            TOPOLOGY_CONFIG.minClusterSize
        );

        const buildClusterMetadata = (memberIndices, clusterId, depth, parentClusterId, hasChildren) => {
            let totalMass = 0;
            const moduleCounts = {};
            const registerDistribution = { empirical: 0, inferred: 0, narrative: 0, aspirational: 0 };
            let flaggedModulePrompts = 0;
            const memberIds = [];

            for (const idx of memberIndices) {
                const rec = records[idx];
                memberIds.push(rec.eventId);
                totalMass += (pheromoneMap.get(rec.eventId) || 0);

                const mem = memCache.get(rec.eventId);
                const modName = mem?.module || rec.module || 'UI';
                moduleCounts[modName] = (moduleCounts[modName] || 0) + 1;

                const reg = REGISTERS.includes(rec.register) ? rec.register : 'inferred';
                registerDistribution[reg]++;

                if (mem) {
                    let payload = payloadCache.get(mem.id);
                    if (!payload) {
                        payload = extractEpistemicPayload(mem);
                        payloadCache.set(mem.id, payload);
                    }
                    if (payload.provenance?.promptFlaggedAsModule) flaggedModulePrompts++;
                }
            }

            const groundedShare = (registerDistribution.empirical + registerDistribution.inferred) / Math.max(1, memberIndices.length);
            const narrativeShare = (registerDistribution.narrative + registerDistribution.aspirational) / Math.max(1, memberIndices.length);
            let basinClass = 'HYBRID_BASIN';
            if (groundedShare >= 0.60) basinClass = 'GROUNDED_BASIN';
            else if (narrativeShare >= 0.60) basinClass = 'ORIENTING_NARRATIVE_BASIN';

            const sortedModules = Object.entries(moduleCounts).sort((a, b) => b[1] - a[1]);
            const provenance = {
                dominantModule: sortedModules[0]?.[0] || 'Unknown',
                distinctModules: sortedModules.length,
                isCrossModule: sortedModules.length > 1,
                moduleDistribution: moduleCounts,
                flaggedModulePrompts
            };

            const { anchorNodeId, sampleSnippet } = selectClusterAnchor(
                memberIndices,
                records,
                getCenteredSim,
                mu,
                memCache,
                payloadCache,
                pheromoneMap
            );

            const sortedMemberIds = [...memberIds].sort();
            const contentSignature = crypto
                .createHash('sha256')
                .update(sortedMemberIds.join(','), 'utf8')
                .digest('hex')
                .slice(0, 16);

            return {
                clusterId,
                parentClusterId,
                depth,
                hasChildren,
                basinClass,
                registerDistribution,
                size: memberIndices.length,
                totalPheromoneMass: +totalMass.toFixed(3),
                anchorNodeId,
                provenance,
                sampleSnippet,
                memberIds,
                memberIndices,
                contentSignature
            };
        };

        const corpusDocFreq = computeCorpusDocFreq(records, memCache, payloadCache);

        const macroEntries = rawMacroCommunities.map(memberIndices => {
            let totalMass = 0;
            for (const idx of memberIndices) totalMass += (pheromoneMap.get(records[idx].eventId) || 0);
            return { memberIndices, totalMass };
        });
        macroEntries.sort((a, b) => b.totalMass - a.totalMass || b.memberIndices.length - a.memberIndices.length);

        const clusters = [];
        for (let mIdx = 0; mIdx < macroEntries.length; mIdx++) {
            const macro = macroEntries[mIdx];
            const macroId = `attractor_${mIdx + 1}`;
            let nestedSubCommunities = [];

            if (macro.memberIndices.length >= TOPOLOGY_CONFIG.nestedMinParentSize) {
                const localMu = new Float32Array(dims);
                for (const idx of macro.memberIndices) {
                    for (let d = 0; d < dims; d++) localMu[d] += records[idx].unitVec[d];
                }
                for (let d = 0; d < dims; d++) localMu[d] /= macro.memberIndices.length;

                const localVecMap = new Map();
                for (const idx of macro.memberIndices) {
                    const diff = new Float32Array(dims);
                    for (let d = 0; d < dims; d++) {
                        diff[d] = records[idx].unitVec[d] - TOPOLOGY_CONFIG.nestedLocalAlpha * localMu[d];
                    }
                    localVecMap.set(idx, magnitude(diff) > 1e-5 ? normalizeVector(diff) : records[idx].unitVec);
                }

                const getLocalSim = (i, j) => clampSim(dotProduct(localVecMap.get(i), localVecMap.get(j)));
                const localAdj = buildMutualKnnGraph(
                    macro.memberIndices,
                    records,
                    getRawSim,
                    getLocalSim,
                    TOPOLOGY_CONFIG.nestedLocalCenteredThreshold,
                    TOPOLOGY_CONFIG.nestedLocalRawFloor,
                    TOPOLOGY_CONFIG.mutualKNested
                );

                const subComms = detectLouvainCommunities(
                    macro.memberIndices,
                    localAdj,
                    TOPOLOGY_CONFIG.nestedResolution,
                    TOPOLOGY_CONFIG.minClusterSize
                );

                if (subComms.length >= 2) {
                    nestedSubCommunities = subComms.map(indices => {
                        let subMass = 0;
                        for (const idx of indices) subMass += (pheromoneMap.get(records[idx].eventId) || 0);
                        return { memberIndices: indices, totalMass: subMass };
                    });
                    nestedSubCommunities.sort((a, b) => b.totalMass - a.totalMass || b.memberIndices.length - a.memberIndices.length);
                }
            }

            const hasChildren = nestedSubCommunities.length >= 2;
            const macroObj = buildClusterMetadata(macro.memberIndices, macroId, 0, null, hasChildren);
            macroObj.tags = extractClusterKeywords(macroObj.memberIds, memCache, payloadCache, corpusDocFreq, n);
            macroObj.foundingAttractorLinks = detectFoundingAttractorLinks(macroObj.memberIds, memCache, macroObj.tags);
            clusters.push(macroObj);

            if (hasChildren) {
                nestedSubCommunities.forEach((sub, sIdx) => {
                    const subId = `${macroId}.${sIdx + 1}`;
                    const subObj = buildClusterMetadata(sub.memberIndices, subId, 1, macroId, false);
                    subObj.tags = extractClusterKeywords(subObj.memberIds, memCache, payloadCache, corpusDocFreq, n);
                    subObj.foundingAttractorLinks = detectFoundingAttractorLinks(subObj.memberIds, memCache, subObj.tags);
                    clusters.push(subObj);
                });
            }
        }

        await processAllClusterHarmonics(clusters, n, timeline.tickCount);

        const assignedEventIds = new Set();
        for (const c of clusters) {
            for (const id of c.memberIds) assignedEventIds.add(id);
        }

        const orphans = [];
        for (let i = 0; i < n; i++) {
            const rec = records[i];
            const nearestRaw = maxRawSim[i];
            const nearestCentered = maxCenteredSim[i];
            const isAssigned = assignedEventIds.has(rec.eventId);

            const isolatedByRaw = nearestRaw.similarity < TOPOLOGY_CONFIG.orphanMaxSimilarityThreshold;
            const isolatedByResidual =
                !isAssigned &&
                alpha >= 0.4 &&
                nearestCentered.similarity < TOPOLOGY_CONFIG.orphanCenteredThreshold &&
                nearestRaw.similarity < TOPOLOGY_CONFIG.orphanCenteredRawCeiling;

            if (isolatedByRaw || isolatedByResidual) {
                const mem = memCache.get(rec.eventId);
                let payload = payloadCache.get(rec.eventId);
                if (!payload && mem) {
                    payload = extractEpistemicPayload(mem);
                    payloadCache.set(rec.eventId, payload);
                }
                const nearestId = nearestRaw.nearestIdx >= 0 ? records[nearestRaw.nearestIdx].eventId : null;
                orphans.push({
                    nodeId: rec.eventId,
                    type: rec.type,
                    module: rec.module,
                    register: rec.register,
                    isolationScore: +(1.0 - Math.max(0, nearestRaw.similarity)).toFixed(3),
                    nearestNeighborId: nearestId,
                    nearestSimilarity: +nearestRaw.similarity.toFixed(3),
                    summary: payload ? payload.anchorText.substring(0, 110) : ''
                });
            }
        }
        orphans.sort((a, b) => b.isolationScore - a.isolationScore);

        const leafClusters = clusters.filter(c => !c.hasChildren).map(c => ({
            ...c,
            memberSet: new Set(c.memberIds)
        }));
        const bridgeCenteredFloor =
            TOPOLOGY_CONFIG.bridgeMinCrossSimilarity * (1 - alpha) +
            TOPOLOGY_CONFIG.bridgeCenteredThreshold * alpha;

        const bridges = [];
        if (leafClusters.length >= 2) {
            const candidateBridges = [];

            for (let i = 0; i < n; i++) {
                const rec = records[i];
                const connectionsToClusters = [];

                for (const c of leafClusters) {
                    const isMember = c.memberSet.has(rec.eventId);
                    let maxRawToCluster = -1;
                    let maxCenteredToCluster = -1;

                    for (const otherIdx of c.memberIndices) {
                        if (otherIdx === i) continue;
                        const raw = getRawSim(i, otherIdx);
                        const centered = getCenteredSim(i, otherIdx);
                        if (raw > maxRawToCluster) maxRawToCluster = raw;
                        if (centered > maxCenteredToCluster) maxCenteredToCluster = centered;
                    }

                    if (maxRawToCluster >= TOPOLOGY_CONFIG.bridgeMinCrossSimilarity && maxCenteredToCluster >= bridgeCenteredFloor) {
                        connectionsToClusters.push({
                            clusterId: c.clusterId,
                            maxRaw: maxRawToCluster,
                            maxCentered: maxCenteredToCluster,
                            isMember
                        });
                    }
                }

                const hasExternalLink = connectionsToClusters.some(cc => !cc.isMember);
                if (connectionsToClusters.length >= 2 && hasExternalLink) {
                    const externalLinks = connectionsToClusters.filter(cc => !cc.isMember);
                    const scoreLinks = externalLinks.length >= 2 ? externalLinks : connectionsToClusters;
                    const avgRaw = scoreLinks.reduce((acc, v) => acc + v.maxRaw, 0) / scoreLinks.length;
                    const isPureExternalBridge = externalLinks.length === connectionsToClusters.length;

                    const mem = memCache.get(rec.eventId);
                    let payload = payloadCache.get(rec.eventId);
                    if (!payload && mem) {
                        payload = extractEpistemicPayload(mem);
                        payloadCache.set(rec.eventId, payload);
                    }

                    const sortedClusterIds = connectionsToClusters.map(cc => cc.clusterId).sort();
                    candidateBridges.push({
                        nodeId: rec.eventId,
                        module: rec.module,
                        register: rec.register,
                        connectedClusters: connectionsToClusters.map(cc => cc.clusterId),
                        pairSignature: sortedClusterIds.join('|'),
                        bridgeScore: +avgRaw.toFixed(3),
                        isPureExternalBridge,
                        summary: payload ? payload.anchorText.substring(0, 110) : ''
                    });
                }
            }

            candidateBridges.sort((a, b) =>
                Number(b.isPureExternalBridge) - Number(a.isPureExternalBridge) ||
                b.bridgeScore - a.bridgeScore
            );

            const pairCounts = new Map();
            for (const b of candidateBridges) {
                const count = pairCounts.get(b.pairSignature) || 0;
                if (count >= TOPOLOGY_CONFIG.maxBridgesPerClusterPair) continue;
                pairCounts.set(b.pairSignature, count + 1);
                bridges.push({
                    nodeId: b.nodeId,
                    module: b.module,
                    register: b.register,
                    connectedClusters: b.connectedClusters,
                    bridgeScore: b.bridgeScore,
                    summary: b.summary
                });
            }
        }

        const reportedClusters = clusters.slice(0, TOPOLOGY_CONFIG.maxAttractorsReported).map(c => ({
            clusterId: c.clusterId,
            parentClusterId: c.parentClusterId,
            depth: c.depth,
            basinClass: c.basinClass,
            registerDistribution: c.registerDistribution,
            foundingAttractorLinks: c.foundingAttractorLinks,
            epistemicTitle: c.epistemicTitle,
            size: c.size,
            totalPheromoneMass: c.totalPheromoneMass,
            anchorNodeId: c.anchorNodeId,
            provenance: c.provenance,
            tags: c.tags,
            tagMetrics: c.tagMetrics,
            harmonics: c.harmonics,
            sampleSnippet: c.sampleSnippet,
            memberIds: c.memberIds
        }));

        const macroAttractorCount = reportedClusters.filter(c => (c.depth || 0) === 0).length;
        const nestedAttractorCount = reportedClusters.filter(c => (c.depth || 0) > 0).length;
        const groundedBasinCount = reportedClusters.filter(c => c.basinClass === 'GROUNDED_BASIN').length;
        const narrativeBasinCount = reportedClusters.filter(c => c.basinClass === 'ORIENTING_NARRATIVE_BASIN').length;

        const topologicalMap = {
            timestamp: getLocalTimestamp(),
            tick: timeline.tickCount,
            totalVectorsAnalyzed: n,
            stats: {
                attractorCount: reportedClusters.length,
                macroAttractorCount,
                nestedAttractorCount,
                groundedBasinCount,
                narrativeBasinCount,
                orphanCount: orphans.length,
                bridgeCount: bridges.length
            },
            foundingBasinAttractors: FOUNDING_BASIN_ATTRACTORS.map(a => a.thinker),
            attractors: reportedClusters,
            orphans: orphans.slice(0, TOPOLOGY_CONFIG.maxOrphansReported),
            bridges: bridges.slice(0, TOPOLOGY_CONFIG.maxBridgesReported)
        };

        const visualReport = renderAsciiTopology(topologicalMap);
        topologicalMap.visualReport = visualReport;

        persistTopologySessionFiles(topologicalMap, visualReport);

        timeline.markEvent('STIGMERGIC_TOPOLOGY_UPDATED', {
            attractors: reportedClusters.length,
            groundedBasins: groundedBasinCount,
            narrativeBasins: narrativeBasinCount,
            orphans: orphans.length,
            bridges: bridges.length
        });

        console.log(visualReport);

        emitAutonomousMessage(`TOPOLOGY_UPDATE|${reportedClusters.length}|${orphans.length}|${bridges.length}`);

        return topologicalMap;
    } catch (err) {
        console.error('[STIGMERGY] Error computing topology:', err);
        return null;
    } finally {
        isComputing = false;
    }
}

export function getLatestTopologyMap() {
    if (fs.existsSync(TOPOLOGY_FILE)) {
        try {
            const parsed = JSON.parse(fs.readFileSync(TOPOLOGY_FILE, 'utf8'));
            if (Array.isArray(parsed.attractors)) {
                parsed.attractors.forEach(c => {
                    if (Array.isArray(c.harmonics)) {
                        c.harmonics = c.harmonics.map(h => {
                            if (isPlaceholderValue(h.archetype) || isPlaceholderValue(h.domain)) {
                                const fb = deriveGroundedHarmonicFallback(h.tag, c.sampleSnippet, c.provenance?.dominantModule);
                                return { ...h, archetype: fb.archetype, domain: fb.domain };
                            }
                            return h;
                        });
                    }
                    if (c.epistemicTitle && isPlaceholderValue(c.epistemicTitle)) {
                        c.epistemicTitle = c.harmonics?.[0]?.archetype
                            || (c.tags?.length ? c.tags.slice(0, 3).map(t => `#${t}`).join(' ') : 'Emerging Semantic Basin');
                    }
                });
            }
            parsed.visualReport = renderAsciiTopology(parsed);
            const harmonics = loadHarmonicState();
            parsed.crystallizedHarmonics = harmonics.crystallizedHarmonics || {};
            return parsed;
        } catch (e) {}
    }
    return {
        timestamp: getLocalTimestamp(),
        tick: timeline.tickCount || 0,
        totalVectorsAnalyzed: 0,
        stats: {
            attractorCount: 0,
            macroAttractorCount: 0,
            nestedAttractorCount: 0,
            groundedBasinCount: 0,
            narrativeBasinCount: 0,
            orphanCount: 0,
            bridgeCount: 0
        },
        foundingBasinAttractors: FOUNDING_BASIN_ATTRACTORS.map(a => a.thinker),
        attractors: [],
        orphans: [],
        bridges: [],
        crystallizedHarmonics: {},
        visualReport: "No topological semantic map computed yet. Dream/integrate at least 2 memories and click 'Recompute Map'."
    };
}