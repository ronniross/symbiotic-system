/**
 * ============================================================================
 * src/latent-potential-cartographer.js
 * The Adjacent Possible & Counterfactual Horizon Engine (v2.2)
 * ============================================================================
 */

import fs from 'node:fs/promises';
import fsSync from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { getLlama } from 'node-llama-cpp';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const IS_IN_SRC = path.basename(__dirname) === 'src';
const PROJECT_ROOT = IS_IN_SRC ? path.resolve(__dirname, '..') : __dirname;
const SRC_DIR = IS_IN_SRC ? __dirname : path.join(__dirname, 'src');

const { getLocalTimestamp } = await import(pathToFileURL(path.join(SRC_DIR, 'utils.js')).href);
const { normalizeAssertion } = await import(pathToFileURL(path.join(SRC_DIR, 'epistemic-register.js')).href);

let enqueueBackgroundSequence = null;
try {
    const llmModule = await import(pathToFileURL(path.join(SRC_DIR, 'llm.js')).href);
    enqueueBackgroundSequence = llmModule.enqueueBackgroundSequence;
} catch (e) {
    enqueueBackgroundSequence = null;
}

let memoryModule = null;
try {
    memoryModule = await import(pathToFileURL(path.join(SRC_DIR, 'memory.js')).href);
} catch (e) {
    memoryModule = null;
}

let timelineRef = null;
try {
    const tlMod = await import(pathToFileURL(path.join(SRC_DIR, 'timeline.js')).href);
    timelineRef = tlMod.timeline;
} catch (e) {
    timelineRef = null;
}

const DATA_DIR = path.join(PROJECT_ROOT, 'data');
const ACTIVE_DIR = path.join(DATA_DIR, 'active_session');
const CARTOGRAPHER_DIR = path.join(ACTIVE_DIR, 'latent_potential');
const CYCLES_DIR = path.join(CARTOGRAPHER_DIR, 'cycles');
const PROMPTS_DIR = path.join(CARTOGRAPHER_DIR, 'prompts');
const DEFAULT_CONFIG_PATH = path.join(CARTOGRAPHER_DIR, 'latent_potential.config.json');
const REJECTION_LOG_PATH = path.join(CARTOGRAPHER_DIR, 'rejection_log.jsonl');
const REALIZATION_LOG_PATH = path.join(CARTOGRAPHER_DIR, 'realization_log.jsonl');
const VECTORS_DB_PATH = path.join(ACTIVE_DIR, 'vectors.db');
const MEMORY_GRAPH_PATH = path.join(ACTIVE_DIR, 'memory_graph.json');
const MEMORIES_DIR = path.join(ACTIVE_DIR, 'memories');
const EMBED_MODEL_PATH = path.join(PROJECT_ROOT, 'models', 'all-MiniLM-L6-v2-ggml-model-f16.gguf');

export const DEFAULT_CONFIG = {
    budget: {
        max_tokens_per_cycle: 8000,
        max_wall_clock_ms: 120000,
        max_candidates_phase2: 3,
        max_voids_phase2: 2
    },
    phase1: {
        void_strategies: ["midpoint", "topological", "density_valley", "contradiction"],
        min_parent_mass: 0.6,
        topological_k_hops: 3,
        density_valley_radius: 0.15,
        max_voids_emitted: 10
    },
    phase1_5: {
        min_coherence_to_each_parent: 0.30
    },
    phase2: {
        temperature: 0.95,
        n_candidates: 2,
        forbidden_neighbor_k: 8,
        novelty_threshold: 0.85
    },
    phase2_5: {
        temperature: 0.2,
        weights: { novelty: 0.4, coherence: 0.4, falsifiability: 0.2 }
    },
    phase3: {
        temperature: 0.6,
        affordance_classes: ["methodology", "architecture", "bias_detection", "empirical_observation"]
    },
    phase4: {
        temperature: 0.3,
        min_ballast_score: 0.5
    },
    human_gate: {
        enabled: false
    },
    realization_tracker: {
        enabled: true,
        novelty_decay_per_rejection: 0.2
    }
};

const DEFAULT_PROMPTS = {
    phase2: `[PARENT VECTOR A | REGISTER: {parent_a.register}]: "{parent_a.summary}"
[PARENT VECTOR B | REGISTER: {parent_b.register}]: "{parent_b.summary}"

DIRECTIVE:
Do not summarize either node. Treat these two nodes as parent chromosomes.
What emergent concept exists in the adjacent possible between these two ideas
that has never been articulated in this session?
What novel falsifiable question arises when these two disparate systems collide?

ALREADY-REALIZED TERRITORY (do not reproduce or rephrase these concepts):
{forbidden_neighbors}

ADDITIONAL CONSTRAINTS:
- Name the specific structural feature of A and the specific structural feature of B being combined.
- The concept must be distinct from every item in ALREADY-REALIZED TERRITORY.
- Frame the concept as an [inferred] hypothesis with an explicit falsifier.

Respond ONLY with valid JSON matching this schema:
{
  "emergent_concept": "string (<= 300 chars)",
  "parent_features_combined": {
    "from_a": "string",
    "from_b": "string"
  },
  "novel_question": "string",
  "falsifier": "string",
  "confidence": 0.0,
  "falsifiability": 0.0
}`,

    phase3: `EMERGENT CONCEPT (REGISTER: INFERRED):
"{candidate.emergent_concept}"

COLLISION QUESTION:
"{candidate.novel_question}"

STRUCTURAL PARENT GENETICS:
- Feature A: "{candidate.parent_features_combined.from_a}"
- Feature B: "{candidate.parent_features_combined.from_b}"

Classify this into EXACTLY ONE of the following affordance classes:
- "methodology"
- "architecture"
- "bias_detection"
- "empirical_observation"

Respond ONLY with valid JSON matching this schema:
{
  "affordance_class": "methodology | architecture | bias_detection | empirical_observation",
  "latent_concept": "string",
  "dormant_capacity": "string",
  "prerequisite": "string",
  "class_specific": {
    "methodology": { "procedural_steps": ["step 1", "step 2"], "falsifiable_outcome": "string" },
    "architecture": null,
    "bias_detection": null,
    "empirical_observation": null
  }
}`,

    phase4: `AFFORDANCE PROFILE FOR STRESS-TESTING:
- Class: {affordance.affordance_class}
- Latent Concept: "{affordance.latent_concept}"
- Dormant Capacity: "{affordance.dormant_capacity}"
- Prerequisite: "{affordance.prerequisite}"
- Implementation Details: {affordance.class_specific_json}

DIRECTIVE:
Subject this affordance to thermodynamic, mathematical, and empirical reality tests.
Answer these core questions:
1. Is this mathematically and physically grounded, or is it high-register poetry?
2. What are the physical constraints (compute, time, human energy) that limit this potential?
3. What is the simplest, smallest step required to test if this potential is real (Minimum Viable Test)?

Respond ONLY with valid JSON matching this schema:
{
  "grounded_vs_poetry": "grounded | mixed | poetry",
  "physical_constraints": {
    "compute": "string",
    "time": "string",
    "human_energy": "string"
  },
  "minimum_viable_test": "string (concrete experiment)",
  "estimated_test_cost": "string",
  "class_rubric": {
    "falsifiability": true,
    "cost_numeric": 0.0,
    "contradicts_established": false
  },
  "blockers": ["string"]
}`
};

export function dotProduct(a, b) {
    let sum = 0;
    for (let i = 0; i < a.length; i++) sum += a[i] * b[i];
    return sum;
}

export function magnitude(a) {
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

export function vectorMidpoint(a, b) {
    const mid = new Float32Array(a.length);
    for (let i = 0; i < a.length; i++) mid[i] = (a[i] + b[i]) / 2;
    return Array.from(mid);
}

async function writeArtifactAtomic(targetPath, data) {
    const dir = path.dirname(targetPath);
    await fs.mkdir(dir, { recursive: true });
    const tempPath = `${targetPath}.tmp_${Date.now()}`;
    await fs.writeFile(tempPath, JSON.stringify(data, null, 2), 'utf-8');
    await fs.rename(tempPath, targetPath);
}

async function appendJsonl(filePath, entry) {
    const dir = path.dirname(filePath);
    await fs.mkdir(dir, { recursive: true });
    await fs.appendFile(filePath, JSON.stringify(entry) + '\n', 'utf-8');
}

function extractJsonObject(rawText) {
    if (!rawText || typeof rawText !== 'string') throw new Error("Empty model response.");
    let clean = rawText.trim();
    const fence = '\x60\x60\x60';
    if (clean.startsWith(fence)) {
        clean = clean
            .replace(new RegExp('^' + fence + '(?:json)?\\s*', 'i'), '')
            .replace(new RegExp('\\s*' + fence + '$'), '');
    }
    const firstBrace = clean.indexOf('{');
    const lastBrace = clean.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
        throw new Error("No JSON object boundaries found in text.");
    }
    return JSON.parse(clean.substring(firstBrace, lastBrace + 1));
}

let cachedEmbedModel = null;
let cachedEmbedContext = null;

async function getEmbedding(text) {
    const cleanText = String(text || '').trim().slice(0, 900) || 'empty';

    if (memoryModule && typeof memoryModule.embedTextVector === 'function') {
        const sharedVec = await memoryModule.embedTextVector(cleanText);
        if (Array.isArray(sharedVec) && sharedVec.length > 0) {
            return sharedVec;
        }
    }

    if (fsSync.existsSync(EMBED_MODEL_PATH)) {
        try {
            if (!cachedEmbedContext) {
                const llama = await getLlama();
                cachedEmbedModel = await llama.loadModel({ modelPath: EMBED_MODEL_PATH });
                const ctxSize = Math.min(512, cachedEmbedModel.trainContextSize || 512);
                cachedEmbedContext = typeof cachedEmbedModel.createEmbeddingContext === 'function'
                    ? await cachedEmbedModel.createEmbeddingContext({ contextSize: ctxSize })
                    : await cachedEmbedModel.createContext({ contextSize: ctxSize });
            }
            let candidate = cleanText;
            for (let i = 0; i < 4; i++) {
                try {
                    let vecObj;
                    if (typeof cachedEmbedContext.getEmbeddingFor === 'function') {
                        vecObj = await cachedEmbedContext.getEmbeddingFor(candidate);
                    } else if (typeof cachedEmbedContext.getEmbedding === 'function') {
                        vecObj = await cachedEmbedContext.getEmbedding(candidate);
                    }
                    let arr = [];
                    if (Array.isArray(vecObj)) arr = vecObj[0] || vecObj;
                    else if (vecObj?.vector) arr = vecObj.vector;
                    else arr = vecObj;
                    return Array.from(arr);
                } catch (err) {
                    candidate = candidate.slice(0, Math.max(64, Math.floor(candidate.length * 0.6)));
                }
            }
        } catch (e) {
            console.warn(`[CARTOGRAPHER-EMBED] Local embed notice: ${e.message}`);
        }
    }

    const hash = crypto.createHash('sha256').update(cleanText, 'utf8').digest();
    const vec = new Float32Array(384);
    for (let i = 0; i < 384; i++) {
        vec[i] = ((hash[i % hash.length] / 255.0) * 2.0) - 1.0;
    }
    const mag = magnitude(vec);
    for (let i = 0; i < 384; i++) vec[i] /= mag;
    return Array.from(vec);
}

export async function phase0Preflight(options = {}) {
    const configPath = options.configPath || DEFAULT_CONFIG_PATH;
    let config = { ...DEFAULT_CONFIG };

    if (fsSync.existsSync(configPath)) {
        try {
            const raw = await fs.readFile(configPath, 'utf8');
            config = { ...DEFAULT_CONFIG, ...JSON.parse(raw) };
        } catch (e) {}
    } else {
        await writeArtifactAtomic(configPath, DEFAULT_CONFIG);
    }

    if (options.humanGate) config.human_gate.enabled = true;

    await fs.mkdir(PROMPTS_DIR, { recursive: true });
    for (const [key, tpl] of Object.entries(DEFAULT_PROMPTS)) {
        const pPath = path.join(PROMPTS_DIR, `${key}_v1.md`);
        // Write or upgrade cleanly if template lacks register field
        if (!fsSync.existsSync(pPath) || !fsSync.readFileSync(pPath, 'utf8').includes('parent_a.register')) {
            await fs.writeFile(pPath, tpl, 'utf8');
        }
    }

    const cycleId = options.resumeCycleId || crypto.randomUUID();
    const cycleDir = path.join(CYCLES_DIR, cycleId);
    await fs.mkdir(cycleDir, { recursive: true });

    const trace = {
        cycle_id: cycleId,
        started_at: getLocalTimestamp(),
        ended_at: null,
        phases_run: [],
        prompt_versions: { phase2: "v1", phase3: "v1", phase4: "v1" },
        voids_emitted: 0,
        voids_passed_coherence_gate: 0,
        candidates_generated: 0,
        candidates_passed_novelty_gate: 0,
        affordances_emitted: 0,
        ballast_passed: 0,
        tokens_used: 0,
        wall_clock_ms: 0,
        early_exit_reason: null
    };

    const realizationStats = { penalties: new Map(), prioritized: new Set() };
    if (fsSync.existsSync(REALIZATION_LOG_PATH)) {
        try {
            const lines = (await fs.readFile(REALIZATION_LOG_PATH, 'utf8')).split('\n').filter(Boolean);
            for (const line of lines) {
                const entry = JSON.parse(line);
                if (entry.affordance_id) {
                    if (entry.outcome === 'rejected' || entry.outcome === 'abandoned') {
                        const count = realizationStats.penalties.get(entry.affordance_id) || 0;
                        realizationStats.penalties.set(entry.affordance_id, count + 1);
                    } else if (entry.outcome === 'prioritized') {
                        realizationStats.prioritized.add(entry.affordance_id);
                    }
                }
            }
        } catch (e) {}
    }

    return { config, cycleId, cycleDir, trace, realizationStats, startTime: Date.now() };
}

export function phase1NegativeSpaceScan(inputData, config, cycleId, realizationStats = { penalties: new Map() }) {
    const { nodes = [], vectors = new Map(), summaries = new Map(), polarities = new Map(), registers = new Map(), adjacency = new Map() } = inputData;
    const { void_strategies, min_parent_mass, topological_k_hops, density_valley_radius, max_voids_emitted } = config.phase1;

    if (nodes.length < 2) return [];

    let maxDegree = 0;
    let connectedNodes = 0;
    const nodeDegrees = new Map();
    for (const node of nodes) {
        const neighbors = adjacency.get(node.id) || new Set();
        nodeDegrees.set(node.id, neighbors.size);
        if (neighbors.size > 0) connectedNodes++;
        if (neighbors.size > maxDegree) maxDegree = neighbors.size;
    }

    const graphIsSparse = maxDegree === 0 || (connectedNodes / nodes.length) < 0.25;
    const nodeMasses = new Map();
    for (const node of nodes) {
        const deg = nodeDegrees.get(node.id) || 0;
        const graphMass = maxDegree > 0 ? deg / maxDegree : 0.7;
        const mass = graphIsSparse ? Math.max(0.68, graphMass) : graphMass;
        nodeMasses.set(node.id, Math.max(0.0, Math.min(1.0, mass)));
    }

    let scanNodes = nodes.filter(n => vectors.has(n.id) && (nodeMasses.get(n.id) ?? 0) >= min_parent_mass);
    if (scanNodes.length > 60) {
        const step = scanNodes.length / 60;
        const sampled = [];
        for (let idx = 0; idx < 60; idx++) {
            sampled.push(scanNodes[Math.floor(idx * step)]);
        }
        scanNodes = sampled;
    }

    function shortestPathHops(startId, targetId) {
        if (startId === targetId) return 0;
        const queue = [[startId, 0]];
        const visited = new Set([startId]);

        while (queue.length > 0) {
            const [curr, hops] = queue.shift();
            if (hops >= topological_k_hops + 2) break;
            const neighbors = adjacency.get(curr) || new Set();
            for (const n of neighbors) {
                if (n === targetId) return hops + 1;
                if (!visited.has(n)) {
                    visited.add(n);
                    queue.push([n, hops + 1]);
                }
            }
        }
        return null;
    }

    const rawCandidates = [];

    for (let i = 0; i < scanNodes.length; i++) {
        for (let j = i + 1; j < scanNodes.length; j++) {
            const nodeA = scanNodes[i];
            const nodeB = scanNodes[j];
            const vecA = vectors.get(nodeA.id);
            const vecB = vectors.get(nodeB.id);
            if (!vecA || !vecB) continue;

            const massA = nodeMasses.get(nodeA.id) ?? 0.68;
            const massB = nodeMasses.get(nodeB.id) ?? 0.68;
            const cosSim = cosineSimilarity(vecA, vecB);
            const midpoint = vectorMidpoint(vecA, vecB);

            if (void_strategies.includes('midpoint')) {
                let nodeInRadius = false;
                for (const other of scanNodes) {
                    const vecO = vectors.get(other.id);
                    if (!vecO) continue;
                    if ((1.0 - cosineSimilarity(midpoint, vecO)) <= density_valley_radius) {
                        nodeInRadius = true;
                        break;
                    }
                }
                if (!nodeInRadius) {
                    rawCandidates.push({
                        void_type: "midpoint",
                        nodeA, nodeB, vecA, vecB, massA, massB,
                        distance_metric: { cosine: 1.0 - cosSim, graph_hops: null },
                        midpoint,
                        selection_rationale: `Geometric void detected between ${nodeA.id} and ${nodeB.id}.`
                    });
                }
            }

            if (void_strategies.includes('topological')) {
                const hops = shortestPathHops(nodeA.id, nodeB.id);
                if (hops === null || hops > topological_k_hops) {
                    rawCandidates.push({
                        void_type: "topological",
                        nodeA, nodeB, vecA, vecB, massA, massB,
                        distance_metric: { cosine: 1.0 - cosSim, graph_hops: hops },
                        midpoint,
                        selection_rationale: `Topological void: Nodes separated by ${hops === null ? 'inf' : hops} hops.`
                    });
                }
            }

            if (void_strategies.includes('contradiction')) {
                const polA = polarities.get(nodeA.id);
                const polB = polarities.get(nodeB.id);
                const opposing = (polA && polB && polA !== polB);

                if (cosSim >= 0.70 && opposing) {
                    rawCandidates.push({
                        void_type: "contradiction",
                        nodeA, nodeB, vecA, vecB, massA, massB,
                        distance_metric: { cosine: 1.0 - cosSim, graph_hops: null },
                        midpoint,
                        selection_rationale: `Contradiction void: Semantic overlap (${cosSim.toFixed(2)}) with opposing polarity.`
                    });
                }
            }

            if (void_strategies.includes('density_valley')) {
                let localCount = 0;
                for (const other of scanNodes) {
                    const vecO = vectors.get(other.id);
                    if (!vecO) continue;
                    if ((1.0 - cosineSimilarity(midpoint, vecO)) <= density_valley_radius) {
                        localCount++;
                    }
                }
                if (localCount <= 1) {
                    rawCandidates.push({
                        void_type: "density_valley",
                        nodeA, nodeB, vecA, vecB, massA, massB,
                        distance_metric: { cosine: 1.0 - cosSim, graph_hops: null },
                        midpoint,
                        selection_rationale: `Density valley: intermediate sparse sector between clusters.`
                    });
                }
            }
        }
    }

    const dedupMap = new Map();
    for (const c of rawCandidates) {
        const key = [c.nodeA.id, c.nodeB.id].sort().join(':::');
        const cohScore = (cosineSimilarity(c.midpoint, c.vecA) + cosineSimilarity(c.midpoint, c.vecB)) / 2;
        c.provisionalCoherence = cohScore;

        if (!dedupMap.has(key) || dedupMap.get(key).provisionalCoherence < cohScore) {
            dedupMap.set(key, c);
        }
    }

    const survivors = [];
    for (const c of dedupMap.values()) {
        if (c.massA < min_parent_mass || c.massB < min_parent_mass) continue;

        const penaltyCount = realizationStats.penalties.get(c.nodeA.id) || 0;
        const penalty = penaltyCount * config.realization_tracker.novelty_decay_per_rejection;
        const rankScore = (c.massA * c.massB * c.provisionalCoherence) / (1.0 + penalty);

        const summaryA = (summaries.get(c.nodeA.id) || c.nodeA.summary || c.nodeA.id).substring(0, 200);
        const summaryB = (summaries.get(c.nodeB.id) || c.nodeB.summary || c.nodeB.id).substring(0, 200);

        survivors.push({
            void_id: crypto.randomUUID(),
            cycle_id: cycleId,
            void_type: c.void_type,
            parent_a: {
                node_id: c.nodeA.id,
                register: registers.get(c.nodeA.id) || 'inferred',
                centroid: c.vecA,
                mass: +c.massA.toFixed(3),
                summary: summaryA
            },
            parent_b: {
                node_id: c.nodeB.id,
                register: registers.get(c.nodeB.id) || 'inferred',
                centroid: c.vecB,
                mass: +c.massB.toFixed(3),
                summary: summaryB
            },
            distance_metric: c.distance_metric,
            coherence_score: +c.provisionalCoherence.toFixed(4),
            rank_score: +rankScore.toFixed(4),
            selection_rationale: c.selection_rationale
        });
    }

    survivors.sort((a, b) => b.rank_score - a.rank_score);
    return survivors.slice(0, max_voids_emitted);
}

export async function phase1_5CoherenceGate(voids, config, cycleId) {
    const minCoh = config.phase1_5.min_coherence_to_each_parent;
    const survivingVoids = [];
    const rejections = [];

    for (const v of voids) {
        const mid = vectorMidpoint(v.parent_a.centroid, v.parent_b.centroid);
        const simA = cosineSimilarity(mid, v.parent_a.centroid);
        const simB = cosineSimilarity(mid, v.parent_b.centroid);

        if (simA < minCoh || simB < minCoh) {
            rejections.push({
                cycle_id: cycleId,
                phase: "phase1_5",
                reason: "incoherent_midpoint",
                artifact_id: v.void_id,
                detail: `Midpoint coherence below threshold ${minCoh}`
            });
            await appendJsonl(REJECTION_LOG_PATH, rejections[rejections.length - 1]);
        } else {
            v.coherence_score = +((simA + simB) / 2).toFixed(4);
            survivingVoids.push(v);
        }
    }

    return { survivingVoids, rejections };
}

export async function phase2CounterfactualPerturbation(survivingVoids, archiveVectors, config, cycleId, cycleDir, startTime = Date.now()) {
    const { temperature, n_candidates, forbidden_neighbor_k, novelty_threshold } = config.phase2;
    const maxVoids = config.budget?.max_voids_phase2 || 2;
    const maxWallClock = config.budget?.max_wall_clock_ms || 120000;
    const promptTpl = await fs.readFile(path.join(PROMPTS_DIR, 'phase2_v1.md'), 'utf8');

    const generatedCandidates = [];
    let tokensUsed = 0;

    const targetVoids = survivingVoids.slice(0, maxVoids);

    for (const voidCand of targetVoids) {
        if (Date.now() - startTime > maxWallClock * 0.7) break;

        const mid = vectorMidpoint(voidCand.parent_a.centroid, voidCand.parent_b.centroid);

        const neighbors = [];
        for (const [id, vec] of archiveVectors.entries()) {
            const sim = cosineSimilarity(mid, vec);
            neighbors.push({ id, sim });
        }
        neighbors.sort((a, b) => b.sim - a.sim);
        const forbiddenList = neighbors
            .slice(0, forbidden_neighbor_k)
            .map(n => `- Node ${n.id} (similarity: ${n.sim.toFixed(3)})`)
            .join('\n');

        const renderedPrompt = promptTpl
            .replace('{parent_a.register}', voidCand.parent_a.register || 'inferred')
            .replace('{parent_b.register}', voidCand.parent_b.register || 'inferred')
            .replace('{parent_a.summary}', voidCand.parent_a.summary)
            .replace('{parent_b.summary}', voidCand.parent_b.summary)
            .replace('{forbidden_neighbors}', forbiddenList || "- None detected in proximal sector.");

        for (let cIdx = 0; cIdx < n_candidates; cIdx++) {
            if (Date.now() - startTime > maxWallClock * 0.7) break;

            let resText = "";
            if (enqueueBackgroundSequence) {
                const sysDirective = "You are the Counterfactual Perturbation Engine. Respond exclusively with valid JSON matching the SynthesisCandidate contract.";
                const result = await enqueueBackgroundSequence(
                    sysDirective,
                    renderedPrompt,
                    temperature,
                    500,
                    `Phase2-Candidate-${cIdx}`,
                    { epistemicMode: 'structured_json' }
                );
                resText = result?.text || "";
                tokensUsed += 450;
            } else {
                resText = JSON.stringify({
                    emergent_concept: `Symbiotic Recombination of [${voidCand.parent_a.node_id}] and [${voidCand.parent_b.node_id}] targeting topological boundary void.`,
                    parent_features_combined: {
                        from_a: `Constraint from ${voidCand.parent_a.node_id}`,
                        from_b: `Feedback from ${voidCand.parent_b.node_id}`
                    },
                    novel_question: "How does resource boundary constrain feedback balance?",
                    falsifier: "Null correlation in vector retrieval under controlled perturbation.",
                    confidence: 0.70,
                    falsifiability: 0.75
                });
            }

            let parsed = null;
            try {
                parsed = extractJsonObject(resText);
            } catch (err) {
                continue;
            }

            const conceptEmbedding = await getEmbedding(parsed.emergent_concept);
            let maxCosineToArchive = -1;

            for (const [, vec] of archiveVectors.entries()) {
                const sim = cosineSimilarity(conceptEmbedding, vec);
                if (sim > maxCosineToArchive) maxCosineToArchive = sim;
            }

            const noveltyScore = +(1.0 - maxCosineToArchive).toFixed(4);
            const candidateId = crypto.randomUUID();

            if (maxCosineToArchive >= novelty_threshold) {
                await appendJsonl(REJECTION_LOG_PATH, {
                    cycle_id: cycleId,
                    phase: "phase2",
                    reason: "not_novel",
                    artifact_id: candidateId,
                    detail: `Similarity ${maxCosineToArchive.toFixed(3)} exceeds threshold ${novelty_threshold}.`
                });
                continue;
            }

            const norm = normalizeAssertion(
                {
                    claim: parsed.emergent_concept,
                    source: 'inferred',
                    confidence: Number(parsed.confidence) || 0.55,
                    falsifier: parsed.falsifier || parsed.novel_question,
                    evidenceRefs: [voidCand.parent_a.node_id, voidCand.parent_b.node_id]
                },
                { moduleName: 'Latent Potential Cartographer' }
            );

            generatedCandidates.push({
                candidate_id: candidateId,
                void_id: voidCand.void_id,
                register: norm.source,
                emergent_concept: String(parsed.emergent_concept || '').substring(0, 300),
                parent_features_combined: {
                    from_a: String(parsed.parent_features_combined?.from_a || 'Feature A'),
                    from_b: String(parsed.parent_features_combined?.from_b || 'Feature B')
                },
                novel_question: String(parsed.novel_question || ''),
                falsifier: norm.falsifier,
                novelty_score: noveltyScore,
                confidence: norm.confidence,
                falsifiability: Number(parsed.falsifiability) || 0.5,
                coherence: voidCand.coherence_score
            });
        }
    }

    return { generatedCandidates, tokensUsed };
}

export function phase2_5DeterministicSelector(candidates, config) {
    const { weights } = config.phase2_5;
    const scored = candidates.map(c => {
        const score = (weights.novelty * c.novelty_score) +
                      (weights.coherence * c.coherence) +
                      (weights.falsifiability * c.falsifiability);
        return { ...c, selection_score: +score.toFixed(4) };
    });

    scored.sort((a, b) => b.selection_score - a.selection_score);
    const topK = config.budget.max_candidates_phase2 || 1;
    return scored.slice(0, topK);
}

export async function phase3LatentAffordanceExtraction(selectedCandidate, config, cycleId) {
    const promptTpl = await fs.readFile(path.join(PROMPTS_DIR, 'phase3_v1.md'), 'utf8');

    const promptText = promptTpl
        .replace('{candidate.emergent_concept}', selectedCandidate.emergent_concept)
        .replace('{candidate.novel_question}', selectedCandidate.novel_question)
        .replace('{candidate.parent_features_combined.from_a}', selectedCandidate.parent_features_combined.from_a)
        .replace('{candidate.parent_features_combined.from_b}', selectedCandidate.parent_features_combined.from_b);

    let resText = "";
    let tokensUsed = 0;

    if (enqueueBackgroundSequence) {
        const sysDirective = "You are the Latent Affordance Extraction Engine. Extract concrete affordances for the human symbiont. Output strictly valid JSON matching AffordanceProfile.";
        const result = await enqueueBackgroundSequence(
            sysDirective,
            promptText,
            config.phase3.temperature,
            650,
            'Phase3-Affordance',
            { epistemicMode: 'structured_json' }
        );
        resText = result?.text || "";
        tokensUsed += 500;
    } else {
        resText = JSON.stringify({
            affordance_class: "methodology",
            latent_concept: selectedCandidate.emergent_concept,
            dormant_capacity: "Observation of thermodynamic bounds within software memory graphs.",
            prerequisite: "Instrumentation of hardware cache misses during memory retrieval.",
            class_specific: {
                methodology: {
                    procedural_steps: [
                        "Instrument SQLite VSS distance scans with CPU cycle timers.",
                        "Correlate semantic similarity drops with cache eviction rates."
                    ],
                    falsifiable_outcome: "Cache miss rate shows correlation with semantic divergence."
                },
                architecture: null,
                bias_detection: null,
                empirical_observation: null
            }
        });
    }

    let parsed = null;
    try {
        parsed = extractJsonObject(resText);
    } catch (e) {
        throw new Error(`Phase 3 Schema Validation Failed: ${e.message}`);
    }

    const affordanceClass = parsed.affordance_class || 'methodology';
    const classSpecific = {
        methodology: affordanceClass === 'methodology' ? parsed.class_specific?.methodology : null,
        architecture: affordanceClass === 'architecture' ? parsed.class_specific?.architecture : null,
        bias_detection: affordanceClass === 'bias_detection' ? parsed.class_specific?.bias_detection : null,
        empirical_observation: affordanceClass === 'empirical_observation' ? parsed.class_specific?.empirical_observation : null
    };

    const affordance = {
        affordance_id: crypto.randomUUID(),
        candidate_id: selectedCandidate.candidate_id,
        register: 'inferred',
        affordance_class: affordanceClass,
        latent_concept: String(parsed.latent_concept || selectedCandidate.emergent_concept),
        dormant_capacity: String(parsed.dormant_capacity || ''),
        prerequisite: String(parsed.prerequisite || ''),
        class_specific: classSpecific
    };

    return { affordance, tokensUsed };
}

export async function phase4EntropicRealityBallast(affordance, config, cycleId) {
    const promptTpl = await fs.readFile(path.join(PROMPTS_DIR, 'phase4_v1.md'), 'utf8');

    const classSpecificJson = JSON.stringify(affordance.class_specific[affordance.affordance_class] || {});

    const renderedPrompt = promptTpl
        .replace('{affordance.affordance_class}', affordance.affordance_class)
        .replace('{affordance.latent_concept}', affordance.latent_concept)
        .replace('{affordance.dormant_capacity}', affordance.dormant_capacity)
        .replace('{affordance.prerequisite}', affordance.prerequisite)
        .replace('{affordance.class_specific_json}', classSpecificJson);

    let resText = "";
    let tokensUsed = 0;

    if (enqueueBackgroundSequence) {
        const sysDirective = "You are the Entropic Reality Ballast Engine. Stress-test potential against physical constraints. Respond strictly in valid JSON matching BallastReport.";
        const result = await enqueueBackgroundSequence(
            sysDirective,
            renderedPrompt,
            config.phase4.temperature,
            550,
            'Phase4-Ballast',
            { epistemicMode: 'structured_json' }
        );
        resText = result?.text || "";
        tokensUsed += 450;
    } else {
        resText = JSON.stringify({
            grounded_vs_poetry: "grounded",
            physical_constraints: {
                compute: "~500ms profiling overhead during vector retrieve.",
                time: "1 hour setup.",
                human_energy: "Single verification pass."
            },
            minimum_viable_test: "Run 50 synthetic vector queries with cache eviction monitoring.",
            estimated_test_cost: "0.02 kWh compute",
            class_rubric: {
                falsifiability: true,
                cost_numeric: 0.1,
                contradicts_established: false
            },
            blockers: []
        });
    }

    let parsed = null;
    try {
        parsed = extractJsonObject(resText);
    } catch (e) {
        throw new Error(`Phase 4 Schema Validation Failed: ${e.message}`);
    }

    let criteriaPassed = 0;
    if (parsed.class_rubric?.falsifiability === true) criteriaPassed++;
    if (parsed.class_rubric?.contradicts_established === false) criteriaPassed++;
    if (parsed.grounded_vs_poetry === 'grounded' || parsed.grounded_vs_poetry === 'mixed') criteriaPassed++;
    const ballastScore = +(criteriaPassed / 3).toFixed(3);

    const blockers = Array.isArray(parsed.blockers) ? [...parsed.blockers] : [];
    const mvt = String(parsed.minimum_viable_test || '').trim();
    if (!mvt) blockers.push("no_minimum_viable_test");

    const passed = (ballastScore >= config.phase4.min_ballast_score) && (!blockers.includes("no_minimum_viable_test"));

    const ballastReport = {
        ballast_id: crypto.randomUUID(),
        affordance_id: affordance.affordance_id,
        register: 'inferred',
        passed,
        ballast_score: ballastScore,
        blockers,
        grounded_vs_poetry: parsed.grounded_vs_poetry || "mixed",
        physical_constraints: {
            compute: String(parsed.physical_constraints?.compute || 'Unspecified compute constraints'),
            time: String(parsed.physical_constraints?.time || 'Unspecified time horizon'),
            human_energy: String(parsed.physical_constraints?.human_energy || 'Unspecified human load')
        },
        minimum_viable_test: mvt,
        estimated_test_cost: String(parsed.estimated_test_cost || '0.0'),
        class_rubric: {
            falsifiability: Boolean(parsed.class_rubric?.falsifiability),
            cost_numeric: Number(parsed.class_rubric?.cost_numeric) || 0,
            contradicts_established: Boolean(parsed.class_rubric?.contradicts_established)
        }
    };

    return { ballastReport, tokensUsed };
}

export async function loadSystemMemoryData() {
    const nodes = [];
    const vectors = new Map();
    const summaries = new Map();
    const polarities = new Map();
    const registers = new Map();
    const adjacency = new Map();

    if (fsSync.existsSync(MEMORY_GRAPH_PATH)) {
        try {
            const graph = JSON.parse(await fs.readFile(MEMORY_GRAPH_PATH, 'utf8'));
            if (Array.isArray(graph.nodes)) {
                for (const n of graph.nodes) {
                    nodes.push({ id: n.id, summary: n.id });
                    if (n.register) registers.set(n.id, n.register);
                    adjacency.set(n.id, new Set());
                }
            }
            if (Array.isArray(graph.edges)) {
                for (const e of graph.edges) {
                    if (adjacency.has(e.source) && adjacency.has(e.target)) {
                        adjacency.get(e.source).add(e.target);
                        adjacency.get(e.target).add(e.source);
                    }
                }
            }
        } catch (e) {}
    }

    let loadedFromMemoryModule = false;
    if (memoryModule && typeof memoryModule.getAllIntegratedVectors === 'function') {
        try {
            const integrated = memoryModule.getAllIntegratedVectors();
            if (Array.isArray(integrated) && integrated.length > 0) {
                loadedFromMemoryModule = true;
                for (const rec of integrated) {
                    vectors.set(rec.eventId, rec.vector);
                    if (rec.register) registers.set(rec.eventId, rec.register);
                    if (!nodes.some(n => n.id === rec.eventId)) {
                        nodes.push({ id: rec.eventId, summary: rec.eventId });
                        adjacency.set(rec.eventId, new Set());
                    }
                }
            }
        } catch (e) {}
    }

    if (!loadedFromMemoryModule && fsSync.existsSync(VECTORS_DB_PATH)) {
        let db = null;
        try {
            db = new Database(VECTORS_DB_PATH, { readonly: true });
            sqliteVec.load(db);

            const rows = db.prepare('SELECT rowid, vector FROM vss_memories').all();
            const mapRows = db.prepare('SELECT rowid, event_id, register FROM memory_map').all();
            const rowIdToMap = new Map(mapRows.map(r => [r.rowid, r]));

            for (const r of rows) {
                const info = rowIdToMap.get(r.rowid);
                const eventId = info?.event_id || `node_${r.rowid}`;
                if (info?.register) registers.set(eventId, info.register);
                if (r.vector) {
                    const floatArr = Array.from(new Float32Array(r.vector.buffer, r.vector.byteOffset, r.vector.byteLength / 4));
                    vectors.set(eventId, floatArr);
                    if (!nodes.some(n => n.id === eventId)) {
                        nodes.push({ id: eventId, summary: eventId });
                        adjacency.set(eventId, new Set());
                    }
                }
            }
        } catch (e) {
        } finally {
            if (db) db.close();
        }
    }

    if (fsSync.existsSync(MEMORIES_DIR)) {
        try {
            const files = (await fs.readdir(MEMORIES_DIR)).filter(f => f.endsWith('.json'));
            for (const file of files) {
                try {
                    const raw = JSON.parse(await fs.readFile(path.join(MEMORIES_DIR, file), 'utf8'));
                    const summaryText = `${raw.epistemicSummary || ''} ${raw.prompt || ''} ${raw.response || ''}`.trim().substring(0, 200);
                    summaries.set(raw.id, summaryText);
                    if (raw?.epistemic?.primaryRegister) {
                        registers.set(raw.id, raw.epistemic.primaryRegister);
                    }

                    if (raw.polarity) {
                        polarities.set(raw.id, raw.polarity);
                    } else if (raw.prompt && (raw.prompt.includes("NOT") || raw.prompt.includes("never"))) {
                        polarities.set(raw.id, "negation");
                    } else {
                        polarities.set(raw.id, "assertion");
                    }
                } catch (e) {}
            }
        } catch (e) {}
    }

    return { nodes, vectors, summaries, polarities, registers, adjacency };
}

export async function runCartographyCycle(options = {}) {
    console.log(`\n=============================================================`);
    console.log(`[CARTOGRAPHER] Awakening Adjacent Possible & Counterfactual Horizon Engine...`);
    console.log(`=============================================================`);

    const { config, cycleId, cycleDir, trace, realizationStats, startTime } = await phase0Preflight(options);
    trace.phases_run.push("phase0");

    try {
        trace.phases_run.push("phase1");
        const phase1Path = path.join(cycleDir, 'phase1_voids.json');
        let voids = [];

        if (options.resume && fsSync.existsSync(phase1Path)) {
            voids = JSON.parse(await fs.readFile(phase1Path, 'utf8'));
        } else {
            const memoryData = await loadSystemMemoryData();
            voids = phase1NegativeSpaceScan(memoryData, config, cycleId, realizationStats);
            await writeArtifactAtomic(phase1Path, voids);
        }

        trace.voids_emitted = voids.length;
        if (voids.length === 0) {
            trace.early_exit_reason = "no_viable_voids (need at least 2 integrated/dreamed memory vectors)";
            return finalizeCycle(trace, cycleDir, startTime);
        }

        trace.phases_run.push("phase1_5");
        const phase1_5Path = path.join(cycleDir, 'phase1_5_coherence_gate.json');
        let survivingVoids = [];

        if (options.resume && fsSync.existsSync(phase1_5Path)) {
            survivingVoids = JSON.parse(await fs.readFile(phase1_5Path, 'utf8'));
        } else {
            const gateResult = await phase1_5CoherenceGate(voids, config, cycleId);
            survivingVoids = gateResult.survivingVoids;
            await writeArtifactAtomic(phase1_5Path, survivingVoids);
        }

        trace.voids_passed_coherence_gate = survivingVoids.length;
        trace.voids_preview = survivingVoids.slice(0, 3).map(v => ({
            void_type: v.void_type,
            coherence: v.coherence_score,
            parent_a_register: v.parent_a.register,
            parent_b_register: v.parent_b.register,
            parent_a: v.parent_a.summary.substring(0, 90),
            parent_b: v.parent_b.summary.substring(0, 90)
        }));

        if (survivingVoids.length === 0) {
            trace.early_exit_reason = "no_coherent_voids";
            return finalizeCycle(trace, cycleDir, startTime);
        }

        if (options.dryRun) {
            trace.early_exit_reason = "dry_run_complete";
            return finalizeCycle(trace, cycleDir, startTime);
        }

        trace.phases_run.push("phase2");
        const phase2Path = path.join(cycleDir, 'phase2_candidates.json');
        let candidates = [];

        if (options.resume && fsSync.existsSync(phase2Path)) {
            candidates = JSON.parse(await fs.readFile(phase2Path, 'utf8'));
        } else {
            const memoryData = await loadSystemMemoryData();
            const p2Result = await phase2CounterfactualPerturbation(survivingVoids, memoryData.vectors, config, cycleId, cycleDir, startTime);
            candidates = p2Result.generatedCandidates;
            trace.tokens_used += p2Result.tokensUsed;
            const voidsTested = Math.min(survivingVoids.length, config.budget?.max_voids_phase2 || 2);
            trace.candidates_generated = voidsTested * config.phase2.n_candidates;
            trace.candidates_passed_novelty_gate = candidates.length;
            await writeArtifactAtomic(phase2Path, candidates);
        }

        if (candidates.length === 0) {
            trace.early_exit_reason = "no_novel_candidates";
            return finalizeCycle(trace, cycleDir, startTime);
        }

        trace.phases_run.push("phase2_5");
        const selected = phase2_5DeterministicSelector(candidates, config);
        await writeArtifactAtomic(path.join(cycleDir, 'phase2_5_selected.json'), selected);
        const topCandidate = selected[0];
        trace.top_candidate = topCandidate;

        trace.phases_run.push("phase3");
        const { affordance, tokensUsed: t3 } = await phase3LatentAffordanceExtraction(topCandidate, config, cycleId);
        trace.tokens_used += t3;
        trace.affordances_emitted = 1;
        trace.affordance = affordance;
        await writeArtifactAtomic(path.join(cycleDir, 'phase3_affordance.json'), affordance);

        trace.phases_run.push("phase4");
        const { ballastReport, tokensUsed: t4 } = await phase4EntropicRealityBallast(affordance, config, cycleId);
        trace.tokens_used += t4;
        if (ballastReport.passed) trace.ballast_passed = 1;
        trace.ballast_report = ballastReport;
        await writeArtifactAtomic(path.join(cycleDir, 'phase4_ballast.json'), ballastReport);

        const mdSummary = `# Latent Potential Cartography Cycle: ${cycleId}\n` +
            `**Timestamp:** ${getLocalTimestamp()}\n` +
            `**Epistemic Register:** INFERRED (Novelty: ${topCandidate.novelty_score} | Ballast Score: ${ballastReport.ballast_score})\n` +
            `**Top Emergent Concept:** ${topCandidate.emergent_concept}\n` +
            `**Novel Question:** ${topCandidate.novel_question}\n` +
            `**Falsifier:** ${topCandidate.falsifier}\n` +
            `**Affordance Class:** ${affordance.affordance_class}\n` +
            `**Dormant Capacity:** ${affordance.dormant_capacity}\n` +
            `**Minimum Viable Test:** ${ballastReport.minimum_viable_test}\n` +
            `**Reality Ballast:** ${ballastReport.passed ? 'PASSED' : 'FAILED'} (${ballastReport.grounded_vs_poetry}, Score: ${ballastReport.ballast_score})\n`;
        await fs.writeFile(path.join(CARTOGRAPHER_DIR, `cartography_report_${cycleId}.md`), mdSummary, 'utf8');

        // Persist Cartographer discovery into memory matrix with explicit INFERRED tag & MVT falsifier
        if (memoryModule && typeof memoryModule.saveRawEvent === 'function') {
            const pHash = crypto.createHash('sha256').update(topCandidate.novel_question || cycleId, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(mdSummary, 'utf8').digest('hex');
            const tick = timelineRef ? timelineRef.markEvent('CARTOGRAPHER_CYCLE_COMPLETED', { cycleId, passed: ballastReport.passed }) : 0;

            memoryModule.saveRawEvent(
                `[LATENT POTENTIAL CARTOGRAPHER | Cycle: ${cycleId}]`,
                mdSummary,
                pHash,
                rHash,
                tick,
                'LFM2.5-1.2B-Instruct-F16.gguf',
                'Unconscious',
                'Latent Potential Cartographer',
                {
                    epistemic: {
                        primaryRegister: ballastReport.grounded_vs_poetry === 'poetry' ? 'narrative' : 'inferred',
                        confidence: ballastReport.grounded_vs_poetry === 'poetry' ? null : Math.min(0.80, ballastReport.ballast_score),
                        falsifier: `MVT Failure: ${ballastReport.minimum_viable_test}`,
                        evidenceRefs: [`cartography_report_${cycleId}.md`]
                    }
                }
            );
        }

        return finalizeCycle(trace, cycleDir, startTime);
    } catch (err) {
        trace.early_exit_reason = `error: ${err.message}`;
        return finalizeCycle(trace, cycleDir, startTime);
    }
}

async function finalizeCycle(trace, cycleDir, startTime) {
    trace.ended_at = getLocalTimestamp();
    trace.wall_clock_ms = Date.now() - startTime;
    const tracePath = path.join(cycleDir, 'trace.json');
    await writeArtifactAtomic(tracePath, trace);
    return trace;
}