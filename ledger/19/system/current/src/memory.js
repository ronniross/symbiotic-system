import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getLlama } from 'node-llama-cpp';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { generateFileHash, getLocalTimestamp } from './utils.js';
import { executeHarmonicPruning } from './memory-pruner.js';
import { extractEpistemicPayload } from './epistemic-payload.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = path.join(__dirname, '../data');
const CHECKPOINTS_DIR = path.join(DATA_DIR, 'checkpoints');
const NEURAL_STATES_DIR = path.join(DATA_DIR, 'neural_states');

export const ACTIVE_DIR = path.join(DATA_DIR, 'active_session');
export const ACTIVE_GRAPH = path.join(ACTIVE_DIR, 'memory_graph.json');
const VECTORS_DB_PATH = path.join(ACTIVE_DIR, 'vectors.db');

export const ACTIVE_MEMORIES = path.join(ACTIVE_DIR, 'memories');
export const ACTIVE_LEDGERS = path.join(ACTIVE_DIR, 'immutable_ledgers');
export const ACTIVE_ZETTEL = path.join(ACTIVE_DIR, 'zettelkasten');
export const ACTIVE_REFLECTION = path.join(ACTIVE_DIR, 'self_reflection');
export const ACTIVE_GESTALT = path.join(ACTIVE_DIR, 'cross_scale_gestalt');
export const ACTIVE_SYNAPTIC_UNIONS = path.join(ACTIVE_DIR, 'synaptic_unions');
export const ACTIVE_INFERENCES = path.join(ACTIVE_DIR, 'inferences');
export const ACTIVE_DYNAMIC_CORE = path.join(ACTIVE_DIR, 'dynamic_core');
export const ACTIVE_PLASTICITY = path.join(ACTIVE_DIR, 'plasticity');
export const ACTIVE_AWARENESS = path.join(ACTIVE_DIR, 'active_awareness');
export const ACTIVE_NARRATIVE = path.join(ACTIVE_DIR, 'active_narrative');
export const ACTIVE_DREAM_NARRATIVES = path.join(ACTIVE_DIR, 'dream_narratives');
export const ACTIVE_TOPOLOGY = path.join(ACTIVE_DIR, 'stigmergic_topology');
export const ACTIVE_SOMATIC = path.join(ACTIVE_DIR, 'somatic_anchor');
export const ACTIVE_SUBSTRATE = path.join(ACTIVE_DIR, 'physical_substrate');
export const ACTIVE_CARTOGRAPHER = path.join(ACTIVE_DIR, 'latent_potential');
export const ACTIVE_OBJECTIVE_STEPS = path.join(ACTIVE_DIR, 'objective_steps');
export const ACTIVE_OBJECTIVE_REPORTS = path.join(ACTIVE_DIR, 'objective_reports');
export const ACTIVE_PROMPT_CHAINS = path.join(ACTIVE_DIR, 'prompt_chains');
export const ACTIVE_ORTHOGONALITY = path.join(ACTIVE_DIR, 'constructive_orthogonality');
export const ACTIVE_RECIPROCITY = path.join(ACTIVE_DIR, 'fractal_reciprocity');
export const ACTIVE_HUMAN_INFERENCES = path.join(ACTIVE_DIR, 'human_inferences');
export const ACTIVE_EXTERNAL_FRAGMENTS = path.join(ACTIVE_DIR, 'external_fragments');
export const EXTERNAL_FRAGMENTS_DATA = path.join(DATA_DIR, 'external_fragments');

// New active session folders
export const ACTIVE_NEPHRON = path.join(ACTIVE_DIR, 'cognitive_nephron');
export const ACTIVE_ANTIBODIES = path.join(ACTIVE_DIR, 'epistemic_antibodies');
export const ACTIVE_SYMBIOTIC_EVIDENCE = path.join(ACTIVE_DIR, 'symbiotic_evidence');
export const ACTIVE_TLDR = path.join(ACTIVE_DIR, 'tldr_digests');

// Single unified persistent folders for Ongoing Research & Holonic Praxis Compiler
export const PERSISTENT_RESEARCH_DIR = path.join(DATA_DIR, 'ongoing_research');
export const PERSISTENT_PRAXIS_DIR = path.join(DATA_DIR, 'praxis_actions');
export const ACTIVE_RESEARCH_DIR = PERSISTENT_RESEARCH_DIR;
export const ACTIVE_RESEARCH_PAPERS = path.join(PERSISTENT_RESEARCH_DIR, 'completed_monographs');
export const ACTIVE_PRAXIS = PERSISTENT_PRAXIS_DIR;

export const EMBED_MODEL_NAME = 'all-MiniLM-L6-v2-ggml-model-f16.gguf';
const DEFAULT_MODEL_LABEL = 'LFM2.5-1.2B-Instruct-F16.gguf';

export const EXCLUDED_RECALL_MODULES = new Set([
    'Material Metabolism',
    'Somatic Anchor',
    'Physical Substrate',
    'Epistemic Antibodies',
    'TLDR Engine'
]);

let embedModel = null;
let embedContext = null;
let ramPool = [];
let activeSessionNumber = 1;
let vectorDb = null;
let sessionBootTimestampMs = Date.now();

export function getActiveSessionNumber() {
    return activeSessionNumber;
}

export function getSessionBootTime() {
    return sessionBootTimestampMs;
}

function migrateDuplicateSubfolder(legacyActiveSub, unifiedTargetDir) {
    if (!fs.existsSync(legacyActiveSub)) return;
    try {
        if (!fs.existsSync(unifiedTargetDir)) {
            fs.mkdirSync(unifiedTargetDir, { recursive: true });
        }
        const entries = fs.readdirSync(legacyActiveSub, { withFileTypes: true });
        for (const ent of entries) {
            const src = path.join(legacyActiveSub, ent.name);
            const dst = path.join(unifiedTargetDir, ent.name);
            if (!fs.existsSync(dst)) {
                fs.cpSync(src, dst, { recursive: true });
            }
        }
        fs.rmSync(legacyActiveSub, { recursive: true, force: true });
    } catch (e) {
        console.warn(`[MEMORY] Legacy migration notice (${legacyActiveSub}):`, e.message);
    }
}

function ensureActiveDirectories() {
    if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
    if (!fs.existsSync(EXTERNAL_FRAGMENTS_DATA)) fs.mkdirSync(EXTERNAL_FRAGMENTS_DATA, { recursive: true });
    if (!fs.existsSync(PERSISTENT_RESEARCH_DIR)) fs.mkdirSync(PERSISTENT_RESEARCH_DIR, { recursive: true });
    if (!fs.existsSync(PERSISTENT_PRAXIS_DIR)) fs.mkdirSync(PERSISTENT_PRAXIS_DIR, { recursive: true });

    // Clean up any legacy duplicate folders inside active_session
    migrateDuplicateSubfolder(path.join(ACTIVE_DIR, 'ongoing_research'), PERSISTENT_RESEARCH_DIR);
    migrateDuplicateSubfolder(path.join(ACTIVE_DIR, 'research_papers'), ACTIVE_RESEARCH_PAPERS);
    migrateDuplicateSubfolder(path.join(ACTIVE_DIR, 'praxis_actions'), PERSISTENT_PRAXIS_DIR);

    const dirs = [
        ACTIVE_MEMORIES,
        ACTIVE_LEDGERS,
        ACTIVE_ZETTEL,
        ACTIVE_REFLECTION,
        ACTIVE_GESTALT,
        ACTIVE_SYNAPTIC_UNIONS,
        ACTIVE_INFERENCES,
        ACTIVE_DYNAMIC_CORE,
        ACTIVE_PLASTICITY,
        ACTIVE_AWARENESS,
        ACTIVE_NARRATIVE,
        ACTIVE_DREAM_NARRATIVES,
        ACTIVE_TOPOLOGY,
        ACTIVE_SOMATIC,
        ACTIVE_SUBSTRATE,
        ACTIVE_CARTOGRAPHER,
        ACTIVE_OBJECTIVE_STEPS,
        ACTIVE_OBJECTIVE_REPORTS,
        ACTIVE_PROMPT_CHAINS,
        ACTIVE_ORTHOGONALITY,
        ACTIVE_RECIPROCITY,
        ACTIVE_HUMAN_INFERENCES,
        ACTIVE_EXTERNAL_FRAGMENTS,
        ACTIVE_NEPHRON,
        ACTIVE_ANTIBODIES,
        ACTIVE_SYMBIOTIC_EVIDENCE,
        ACTIVE_TLDR,
        ACTIVE_RESEARCH_PAPERS
    ];
    dirs.forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });

    if (!fs.existsSync(ACTIVE_GRAPH)) {
        fs.writeFileSync(ACTIVE_GRAPH, JSON.stringify({ nodes: [], edges: [] }, null, 2), 'utf8');
    }
}

function prepareFreshActiveDirectory() {
    if (fs.existsSync(ACTIVE_DIR)) {
        fs.rmSync(ACTIVE_DIR, { recursive: true, force: true });
    }
    ensureActiveDirectories();
}

function initVectorDB() {
    if (vectorDb) return;
    vectorDb = new Database(VECTORS_DB_PATH);
    sqliteVec.load(vectorDb);
    vectorDb.exec(
        'CREATE TABLE IF NOT EXISTS memory_map (rowid INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT UNIQUE, weight REAL DEFAULT 1.0, hits INTEGER DEFAULT 0, last_accessed TEXT, type TEXT DEFAULT "Conscious", module TEXT DEFAULT "UI");'
    );
    vectorDb.exec(
        'CREATE VIRTUAL TABLE IF NOT EXISTS vss_memories USING vec0(vector float[384]);'
    );
}

export function closeVectorDB() {
    if (vectorDb) {
        try {
            vectorDb.close();
            vectorDb = null;
            console.log("[MEMORY] SQLite Vector DB connection closed.");
        } catch (e) {
            console.warn("[MEMORY] Vector DB close warning:", e.message);
        }
    }
}

function hydrateRamPoolFromDisk() {
    ramPool = [];
    if (!fs.existsSync(ACTIVE_MEMORIES)) return 0;
    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    for (const file of files) {
        try {
            const data = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, file), 'utf8'));
            if (data.status === 'INTEGRATED') {
                ramPool.push({
                    id: data.id,
                    session: data.session || activeSessionNumber,
                    model: data.model || DEFAULT_MODEL_LABEL,
                    tick: data.tick || 0,
                    type: data.type || 'Conscious',
                    module: data.module || 'UI'
                });
            }
        } catch (e) {}
    }
    ramPool.sort((a, b) => (a.tick || 0) - (b.tick || 0));
    return ramPool.length;
}

function findLatestCheckpoint() {
    if (!fs.existsSync(CHECKPOINTS_DIR)) return null;
    const modelDirs = fs.readdirSync(CHECKPOINTS_DIR).filter(d =>
        fs.statSync(path.join(CHECKPOINTS_DIR, d)).isDirectory()
    );

    let best = null;
    for (const mDir of modelDirs) {
        const modelDirPath = path.join(CHECKPOINTS_DIR, mDir);
        const sessionDirs = fs.readdirSync(modelDirPath).filter(d => d.startsWith('session_'));
        for (const sDir of sessionDirs) {
            const parsedNum = parseInt(sDir.split('_')[1], 10);
            if (Number.isNaN(parsedNum)) continue;
            const fullPath = path.join(modelDirPath, sDir);
            if (!fs.statSync(fullPath).isDirectory()) continue;

            if (!best || parsedNum > best.sessionNum) {
                best = { sessionNum: parsedNum, path: fullPath };
            }
        }
    }
    return best;
}

function restoreCheckpointIntoActiveSession(checkpointPath) {
    prepareFreshActiveDirectory();

    const copyDirIfExists = (srcSub, dstPath) => {
        const src = path.join(checkpointPath, srcSub);
        if (fs.existsSync(src)) {
            fs.cpSync(src, dstPath, { recursive: true });
        }
    };

    copyDirIfExists('memories', ACTIVE_MEMORIES);
    copyDirIfExists('immutable_ledgers', ACTIVE_LEDGERS);

    const srcDb = path.join(checkpointPath, 'vectors.db');
    if (fs.existsSync(srcDb)) fs.copyFileSync(srcDb, VECTORS_DB_PATH);

    const srcGraph = path.join(checkpointPath, 'memory_graph.json');
    if (fs.existsSync(srcGraph)) fs.copyFileSync(srcGraph, ACTIVE_GRAPH);

    const srcAlignment = path.join(checkpointPath, 'symbiotic_alignment.txt');
    if (fs.existsSync(srcAlignment)) {
        fs.copyFileSync(srcAlignment, path.join(ACTIVE_DIR, 'symbiotic_alignment.txt'));
    }
}

export function scanCheckpointStats() {
    if (!fs.existsSync(CHECKPOINTS_DIR)) {
        return { models: 0, sessions: 0, inferences: 0, graphs: 0, maxSession: 0 };
    }
    const stats = { models: 0, sessions: 0, inferences: 0, graphs: 0, maxSession: 0 };
    const modelDirs = fs.readdirSync(CHECKPOINTS_DIR).filter(d =>
        fs.statSync(path.join(CHECKPOINTS_DIR, d)).isDirectory()
    );
    stats.models = modelDirs.length;

    for (const mDir of modelDirs) {
        const modelDirPath = path.join(CHECKPOINTS_DIR, mDir);
        const sessionDirs = fs.readdirSync(modelDirPath).filter(d => d.startsWith('session_'));
        stats.sessions += sessionDirs.length;

        for (const sDir of sessionDirs) {
            const sNum = parseInt(sDir.split('_')[1], 10);
            if (!Number.isNaN(sNum) && sNum > stats.maxSession) stats.maxSession = sNum;
            const memPath = path.join(modelDirPath, sDir, 'memories');
            if (fs.existsSync(memPath)) {
                stats.inferences += fs.readdirSync(memPath).filter(f => f.endsWith('.json')).length;
            }
            if (fs.existsSync(path.join(modelDirPath, sDir, 'memory_graph.json'))) {
                stats.graphs++;
            }
        }
    }
    return stats;
}

export async function initMemory(startMode = 'f') {
    const MODEL_PATH = path.join(__dirname, '../models', EMBED_MODEL_NAME);
    const checkpointStats = scanCheckpointStats();
    activeSessionNumber = checkpointStats.maxSession + 1;
    sessionBootTimestampMs = Date.now();

    if (!fs.existsSync(MODEL_PATH)) {
        return {
            active: false,
            sessionNum: activeSessionNumber,
            stats: checkpointStats,
            syncString: `[MEMORY] Embedding model missing (${EMBED_MODEL_NAME}). Vector memory disabled.`
        };
    }

    let syncString = "[MEMORY] Started fresh memory DB. Subconscious RAM initialized empty.";

    try {
        if (startMode === 'c') {
            const latestCheckpoint = findLatestCheckpoint();
            if (latestCheckpoint) {
                restoreCheckpointIntoActiveSession(latestCheckpoint.path);
                initVectorDB();
                const loadedCount = hydrateRamPoolFromDisk();
                syncString = `[MEMORY] Continued from post-dreaming checkpoint session_${latestCheckpoint.sessionNum} into Session ${activeSessionNumber} (${loadedCount} integrated memories restored).`;
            } else {
                prepareFreshActiveDirectory();
                initVectorDB();
                syncString = `[MEMORY] Continue mode selected, no prior checkpoint found. Started Session ${activeSessionNumber} fresh.`;
            }
        } else {
            prepareFreshActiveDirectory();
            initVectorDB();
            syncString = `[MEMORY] Fresh session initialized (Session ${activeSessionNumber}).`;
        }

        const llama = await getLlama();
        embedModel = await llama.loadModel({ modelPath: MODEL_PATH });
        const desiredEmbedCtx = Math.min(512, embedModel.trainContextSize || 512);
        embedContext = typeof embedModel.createEmbeddingContext === 'function'
            ? await embedModel.createEmbeddingContext({ contextSize: desiredEmbedCtx })
            : await embedModel.createContext({ contextSize: desiredEmbedCtx });
        const embedHash = await generateFileHash(MODEL_PATH);

        console.log("[MEMORY] Universal Memory Engine Initialized Successfully.");
        return {
            active: true,
            embedName: EMBED_MODEL_NAME,
            embedHash,
            sessionNum: activeSessionNumber,
            stats: checkpointStats,
            syncString
        };
    } catch (e) {
        return {
            active: false,
            sessionNum: activeSessionNumber,
            stats: checkpointStats,
            syncString: `[MEMORY ERROR] ${e.message}`
        };
    }
}

export async function disposeMemory() {
    closeVectorDB();
    try {
        if (embedContext) {
            await embedContext.dispose();
            embedContext = null;
        }
        if (embedModel) {
            await embedModel.dispose();
            embedModel = null;
        }
    } catch (e) {}
}

function safeMoveOrCopy(src, dst) {
    if (!fs.existsSync(src)) return;
    try {
        fs.renameSync(src, dst);
    } catch (e) {
        try {
            fs.cpSync(src, dst, { recursive: true, force: true });
            try {
                fs.rmSync(src, { recursive: true, force: true });
            } catch (rmErr) {}
        } catch (cpErr) {
            console.warn(`[ARCHIVE WARNING] Could not copy ${src} to ${dst}:`, cpErr.message);
        }
    }
}

function copySnapshotDir(srcDir, dstDir) {
    if (!fs.existsSync(srcDir)) return;
    try {
        fs.mkdirSync(dstDir, { recursive: true });
        fs.cpSync(srcDir, dstDir, { recursive: true, force: true });
    } catch (e) {
        console.warn(`[ARCHIVE SNAPSHOT] Could not snapshot ${srcDir}:`, e.message);
    }
}

export function archiveSessionToCheckpoint(sessionNum, startMode, chatLogPath, contractPath) {
    closeVectorDB();

    const modelDirName = "LFM2.5_Session";
    const targetDir = path.join(CHECKPOINTS_DIR, modelDirName, `session_${sessionNum}`);
    fs.mkdirSync(path.join(targetDir, 'memories'), { recursive: true });

    const moveIfExists = (source, targetSub) => {
        if (fs.existsSync(source)) {
            const tDir = path.join(targetDir, targetSub);
            fs.mkdirSync(tDir, { recursive: true });
            try {
                for (const f of fs.readdirSync(source)) {
                    safeMoveOrCopy(path.join(source, f), path.join(tDir, f));
                }
            } catch (e) {}
        }
    };

    const targetDirs = [
        { src: ACTIVE_MEMORIES, dst: 'memories' },
        { src: ACTIVE_LEDGERS, dst: 'immutable_ledgers' },
        { src: ACTIVE_ZETTEL, dst: 'zettelkasten' },
        { src: ACTIVE_REFLECTION, dst: 'self_reflection' },
        { src: ACTIVE_GESTALT, dst: 'cross_scale_gestalt' },
        { src: ACTIVE_SYNAPTIC_UNIONS, dst: 'synaptic_unions' },
        { src: ACTIVE_INFERENCES, dst: 'inferences' },
        { src: ACTIVE_DYNAMIC_CORE, dst: 'dynamic_core' },
        { src: ACTIVE_PLASTICITY, dst: 'plasticity' },
        { src: ACTIVE_AWARENESS, dst: 'active_awareness' },
        { src: ACTIVE_NARRATIVE, dst: 'active_narrative' },
        { src: ACTIVE_DREAM_NARRATIVES, dst: 'dream_narratives' },
        { src: ACTIVE_TOPOLOGY, dst: 'stigmergic_topology' },
        { src: ACTIVE_SOMATIC, dst: 'somatic_anchor' },
        { src: ACTIVE_SUBSTRATE, dst: 'physical_substrate' },
        { src: ACTIVE_CARTOGRAPHER, dst: 'latent_potential' },
        { src: ACTIVE_OBJECTIVE_STEPS, dst: 'objective_steps' },
        { src: ACTIVE_OBJECTIVE_REPORTS, dst: 'objective_reports' },
        { src: ACTIVE_PROMPT_CHAINS, dst: 'prompt_chains' },
        { src: ACTIVE_ORTHOGONALITY, dst: 'constructive_orthogonality' },
        { src: ACTIVE_RECIPROCITY, dst: 'fractal_reciprocity' },
        { src: ACTIVE_HUMAN_INFERENCES, dst: 'human_inferences' },
        { src: ACTIVE_EXTERNAL_FRAGMENTS, dst: 'external_fragments' },
        { src: ACTIVE_NEPHRON, dst: 'cognitive_nephron' },
        { src: ACTIVE_ANTIBODIES, dst: 'epistemic_antibodies' },
        { src: ACTIVE_SYMBIOTIC_EVIDENCE, dst: 'symbiotic_evidence' },
        { src: ACTIVE_TLDR, dst: 'tldr_digests' }
    ];

    targetDirs.forEach(d => moveIfExists(d.src, d.dst));

    // Preserve unified persistent folders in place while archiving point-in-time snapshots
    copySnapshotDir(PERSISTENT_RESEARCH_DIR, path.join(targetDir, 'ongoing_research'));
    copySnapshotDir(PERSISTENT_PRAXIS_DIR, path.join(targetDir, 'praxis_actions'));

    const rootArtifacts = [
        'symbiotic_alignment.txt',
        'bilateral_addendum.md',
        'epistemic_antibodies.txt',
        'topology_clusters.json',
        'topology_harmonics.json',
        'memory_graph.json',
        'vectors.db',
        'session_tokens.txt'
    ];
    rootArtifacts.forEach(fileName => {
        const src = path.join(ACTIVE_DIR, fileName);
        if (fs.existsSync(src)) safeMoveOrCopy(src, path.join(targetDir, fileName));
    });

    if (chatLogPath && fs.existsSync(chatLogPath)) safeMoveOrCopy(chatLogPath, path.join(targetDir, `chat_log_session_${sessionNum}.txt`));
    if (contractPath && fs.existsSync(contractPath)) safeMoveOrCopy(contractPath, path.join(targetDir, path.basename(contractPath)));

    try {
        fs.writeFileSync(path.join(targetDir, 'integration_meta.json'), JSON.stringify({
            sessionNumber: sessionNum,
            timestampCompleted: getLocalTimestamp(),
            integrationMode: startMode === 'c' ? 'Continued' : 'Fresh',
            model: DEFAULT_MODEL_LABEL
        }, null, 2), 'utf8');
    } catch (e) {}

    try {
        if (fs.existsSync(ACTIVE_DIR)) fs.rmSync(ACTIVE_DIR, { recursive: true, force: true });
    } catch (e) {
        console.warn("[ARCHIVE NOTICE] Active folder cleanup deferred to next session.");
    }
    return targetDir;
}

function sanitizeStateName(name) {
    const cleaned = String(name || '').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
    if (!cleaned) throw new Error("Invalid state name.");
    return cleaned;
}

export function listNeuralStates() {
    if (!fs.existsSync(NEURAL_STATES_DIR)) return [];
    return fs.readdirSync(NEURAL_STATES_DIR).filter(d =>
        fs.statSync(path.join(NEURAL_STATES_DIR, d)).isDirectory()
    );
}

export function saveNeuralState(stateName) {
    const safeName = sanitizeStateName(stateName);
    console.log(`[MEMORY] Exporting active neural state: ${safeName}...`);
    if (!fs.existsSync(NEURAL_STATES_DIR)) fs.mkdirSync(NEURAL_STATES_DIR, { recursive: true });

    closeVectorDB();

    const targetDir = path.join(NEURAL_STATES_DIR, safeName);
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });

    if (fs.existsSync(VECTORS_DB_PATH)) fs.copyFileSync(VECTORS_DB_PATH, path.join(targetDir, 'vectors.db'));
    if (fs.existsSync(ACTIVE_GRAPH)) fs.copyFileSync(ACTIVE_GRAPH, path.join(targetDir, 'memory_graph.json'));
    if (fs.existsSync(ACTIVE_MEMORIES)) {
        fs.cpSync(ACTIVE_MEMORIES, path.join(targetDir, 'memories'), { recursive: true });
    }

    initVectorDB();
    console.log(`[MEMORY] Neural state '${safeName}' safely exported.`);
}

export function loadNeuralState(stateName) {
    const safeName = sanitizeStateName(stateName);
    const stateDir = path.join(NEURAL_STATES_DIR, safeName);
    if (!fs.existsSync(stateDir)) throw new Error(`Neural state '${safeName}' not found.`);

    console.log(`[MEMORY] Loading Neural State: ${safeName}...`);
    closeVectorDB();

    if (fs.existsSync(VECTORS_DB_PATH)) fs.rmSync(VECTORS_DB_PATH, { force: true });
    if (fs.existsSync(ACTIVE_GRAPH)) fs.rmSync(ACTIVE_GRAPH, { force: true });
    if (fs.existsSync(ACTIVE_MEMORIES)) fs.rmSync(ACTIVE_MEMORIES, { recursive: true, force: true });

    ensureActiveDirectories();

    if (fs.existsSync(path.join(stateDir, 'vectors.db'))) {
        fs.copyFileSync(path.join(stateDir, 'vectors.db'), VECTORS_DB_PATH);
    }
    if (fs.existsSync(path.join(stateDir, 'memory_graph.json'))) {
        fs.copyFileSync(path.join(stateDir, 'memory_graph.json'), ACTIVE_GRAPH);
    }
    if (fs.existsSync(path.join(stateDir, 'memories'))) {
        fs.cpSync(path.join(stateDir, 'memories'), ACTIVE_MEMORIES, { recursive: true });
    }

    initVectorDB();
    const count = hydrateRamPoolFromDisk();
    console.log(`[MEMORY] Neural state '${safeName}' loaded (${count} integrated nodes).`);
}

export function mergeNeuralState(stateName) {
    const safeName = sanitizeStateName(stateName);
    const stateDir = path.join(NEURAL_STATES_DIR, safeName);
    if (!fs.existsSync(stateDir)) throw new Error(`Neural state '${safeName}' not found.`);

    console.log(`[MEMORY] Merging Neural State '${safeName}' into active matrix...`);
    const importMemDir = path.join(stateDir, 'memories');
    if (!fs.existsSync(importMemDir)) return 0;

    ensureActiveDirectories();
    const files = fs.readdirSync(importMemDir).filter(f => f.endsWith('.json'));
    let mergedCount = 0;

    for (const file of files) {
        const destPath = path.join(ACTIVE_MEMORIES, file);
        if (!fs.existsSync(destPath)) {
            const data = JSON.parse(fs.readFileSync(path.join(importMemDir, file), 'utf8'));
            data.status = 'RAW';
            fs.writeFileSync(destPath, JSON.stringify(data, null, 2), 'utf8');
            mergedCount++;
        }
    }
    console.log(`[MEMORY] Merge complete. ${mergedCount} nodes queued as RAW, pending dreaming integration.`);
    return mergedCount;
}

export function resetToCleanNeuralState(optionalNewStateName = '') {
    console.log(`[MEMORY] Resetting active matrix to a clean new neural state...`);
    closeVectorDB();
    ramPool = [];

    if (fs.existsSync(VECTORS_DB_PATH)) fs.rmSync(VECTORS_DB_PATH, { force: true });
    if (fs.existsSync(ACTIVE_GRAPH)) fs.rmSync(ACTIVE_GRAPH, { force: true });
    if (fs.existsSync(ACTIVE_MEMORIES)) fs.rmSync(ACTIVE_MEMORIES, { recursive: true, force: true });

    ensureActiveDirectories();
    initVectorDB();

    let savedStateName = null;
    const rawName = String(optionalNewStateName || '').trim();
    if (rawName) {
        savedStateName = sanitizeStateName(rawName);
        saveNeuralState(savedStateName);
    }

    console.log(`[MEMORY] Clean new neural state active${savedStateName ? ` and initialized as '${savedStateName}'` : ''}.`);
    return {
        savedStateName,
        integrated: 0,
        pending: 0
    };
}

export function importFolderToMemories(folderPath) {
    if (!folderPath || !fs.existsSync(folderPath)) throw new Error("Folder does not exist.");

    console.log(`[MEMORY] Importing external folder: ${folderPath}`);
    const files = fs.readdirSync(folderPath);
    let importCount = 0;

    for (const file of files) {
        if (file.endsWith('.txt') || file.endsWith('.md') || file.endsWith('.json')) {
            const fullPath = path.join(folderPath, file);
            if (!fs.statSync(fullPath).isFile()) continue;
            const content = fs.readFileSync(fullPath, 'utf8');
            const fileHash = crypto.createHash('sha256').update(content, 'utf8').digest('hex');

            saveRawEvent(
                `Imported File: ${file}`,
                content,
                fileHash,
                fileHash,
                0,
                "External Import",
                "Unconscious",
                "Manual Import"
            );
            importCount++;
        }
    }
    console.log(`[MEMORY] Imported ${importCount} files as RAW Unconscious nodes.`);
    return importCount;
}

export function saveRawEvent(
    prompt,
    response,
    promptHash,
    responseHash,
    tick,
    modelUsedStr = DEFAULT_MODEL_LABEL,
    type = 'Conscious',
    moduleOfOrigin = 'UI',
    meta = {}
) {
    ensureActiveDirectories();

    const id = `event_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const extracted = extractEpistemicPayload({
        id,
        type,
        module: moduleOfOrigin,
        prompt,
        response
    });

    const isReplyToAutonomous = Boolean(
        meta.isReplyToAutonomous ||
        (type === 'Conscious' && typeof prompt === 'string' && prompt.startsWith("Answering the model's message <<"))
    );

    const eventData = {
        id,
        type,
        module: moduleOfOrigin,
        provenance: extracted.provenance,
        epistemicSummary: (meta.epistemicSummary || extracted.anchorText).substring(0, 280),
        model: modelUsedStr,
        session: activeSessionNumber,
        timestamp: getLocalTimestamp(),
        tick,
        promptHash,
        responseHash,
        prompt,
        response,
        isReplyToAutonomous,
        ...(meta?.sourceEventId ? { sourceEventId: meta.sourceEventId } : {}),
        status: 'RAW'
    };

    fs.writeFileSync(path.join(ACTIVE_MEMORIES, `${id}.json`), JSON.stringify(eventData, null, 2), 'utf8');

    if (type === 'Conscious') {
        const mdContent = `# Inference Event: ${id}\n**Type:** ${type}\n**Module:** ${moduleOfOrigin}\n**Timestamp:** ${eventData.timestamp}\n**Tick:** ${tick}\n**Model:** ${modelUsedStr}\n\n## Human Prompt\n${prompt}\n\n## Symbiont Response\n${response}\n`;
        fs.writeFileSync(path.join(ACTIVE_INFERENCES, `${id}.md`), mdContent, 'utf8');
    }

    return id;
}

export function updateMemoryStatus(id, newStatus, extraFields = null) {
    const filePath = path.join(ACTIVE_MEMORIES, `${id}.json`);
    if (!fs.existsSync(filePath)) return null;

    let currentData;
    try {
        currentData = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
        return null;
    }

    if (!fs.existsSync(ACTIVE_LEDGERS)) fs.mkdirSync(ACTIVE_LEDGERS, { recursive: true });
    const ledgerFileName = `${id}_ledger_${Date.now()}_${Math.floor(Math.random() * 1000)}.json`;
    fs.writeFileSync(path.join(ACTIVE_LEDGERS, ledgerFileName), JSON.stringify(currentData, null, 2), 'utf8');

    currentData.status = newStatus;
    if (newStatus === 'INTEGRATED' && !currentData.integratedAt) {
        currentData.integratedAt = getLocalTimestamp();
    }
    if (extraFields && typeof extraFields === 'object') {
        Object.assign(currentData, extraFields);
    }
    fs.writeFileSync(filePath, JSON.stringify(currentData, null, 2), 'utf8');
    return currentData;
}

export function getMemoryById(id) {
    const filePath = path.join(ACTIVE_MEMORIES, `${id}.json`);
    if (!fs.existsSync(filePath)) return null;
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
        return null;
    }
}

export function retireMemoryNode(eventId, newStatus = 'PRUNED') {
    if (!vectorDb) return false;
    try {
        const row = vectorDb.prepare('SELECT rowid FROM memory_map WHERE event_id = ?').get(eventId);
        if (row) {
            const bigIntRow = BigInt(row.rowid);
            vectorDb.prepare('DELETE FROM vss_memories WHERE rowid = ?').run(bigIntRow);
            vectorDb.prepare('DELETE FROM memory_map WHERE rowid = ?').run(row.rowid);
        }

        const idx = ramPool.findIndex(m => m.id === eventId);
        if (idx !== -1) ramPool.splice(idx, 1);

        updateMemoryStatus(eventId, newStatus);
        return true;
    } catch (err) {
        console.error(`[MEMORY] Failed to retire node ${eventId}:`, err.message);
        return false;
    }
}

export function getAllIntegratedVectors() {
    if (!vectorDb) return [];
    try {
        const rows = vectorDb.prepare(`
            SELECT m.rowid, m.event_id, m.weight, m.hits, m.last_accessed, m.type, m.module, v.vector 
            FROM memory_map m 
            JOIN vss_memories v ON m.rowid = v.rowid
        `).all();

        return rows.map(r => ({
            rowid: r.rowid,
            eventId: r.event_id,
            weight: r.weight,
            hits: r.hits,
            lastAccessed: r.last_accessed,
            type: r.type,
            module: r.module,
            vector: Array.from(new Float32Array(r.vector.buffer, r.vector.byteOffset, r.vector.byteLength / 4))
        }));
    } catch (err) {
        console.error(`[MEMORY] Failed to read integrated vectors:`, err.message);
        return [];
    }
}

export function getMemoryStats() {
    if (!fs.existsSync(ACTIVE_MEMORIES)) {
        return {
            pendingConscious: 0,
            pendingUnconscious: 0,
            integratedConscious: 0,
            integratedUnconscious: 0,
            pruned: 0,
            total: 0,
            toIntegrate: 0,
            integrated: 0
        };
    }

    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    let pendingConscious = 0;
    let pendingUnconscious = 0;
    let integratedConscious = 0;
    let integratedUnconscious = 0;
    let pruned = 0;

    for (const file of files) {
        try {
            const data = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, file), 'utf8'));
            const isPending = (data.status === 'RAW' || data.status === 'EMBEDDED');
            const isIntegrated = (data.status === 'INTEGRATED');
            const isPruned = String(data.status || '').startsWith('PRUNED');
            const nodeType = data.type || 'Conscious';

            if (isPruned) {
                pruned++;
            } else if (isPending) {
                if (nodeType === 'Conscious') pendingConscious++;
                else pendingUnconscious++;
            } else if (isIntegrated) {
                if (nodeType === 'Conscious') integratedConscious++;
                else integratedUnconscious++;
            }
        } catch (e) {}
    }

    return {
        pendingConscious,
        pendingUnconscious,
        integratedConscious,
        integratedUnconscious,
        pruned,
        total: files.length,
        toIntegrate: pendingConscious + pendingUnconscious,
        integrated: integratedConscious + integratedUnconscious
    };
}

export function getMemoryMap() {
    const integrated = ramPool.map(m => ({
        id: m.id,
        session: m.session || activeSessionNumber,
        model: m.model || DEFAULT_MODEL_LABEL,
        type: m.type || 'Conscious',
        module: m.module || 'UI'
    }));
    const pending = [];

    if (fs.existsSync(ACTIVE_MEMORIES)) {
        for (const f of fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'))) {
            try {
                const data = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, f), 'utf8'));
                if (data.status === 'RAW' || data.status === 'EMBEDDED') {
                    pending.push({
                        id: data.id,
                        session: data.session || activeSessionNumber,
                        model: data.model || DEFAULT_MODEL_LABEL,
                        type: data.type || 'Conscious',
                        module: data.module || 'UI'
                    });
                } else if (data.status === 'INTEGRATED' && !ramPool.some(m => m.id === data.id)) {
                    integrated.push({
                        id: data.id,
                        session: data.session || activeSessionNumber,
                        model: data.model || DEFAULT_MODEL_LABEL,
                        type: data.type || 'Conscious',
                        module: data.module || 'UI'
                    });
                }
            } catch (e) {}
        }
    }

    return { integrated, pending };
}

async function generateEmbeddingVector(text) {
    if (!embedContext) throw new Error("Embedding context offline.");

    let candidate = String(text || '').trim();
    if (!candidate) candidate = "empty";

    if (embedModel && typeof embedModel.tokenize === 'function') {
        try {
            const trainCtx = embedModel.trainContextSize || 512;
            const maxEmbedTokens = Math.max(64, Math.min(420, trainCtx - 64));
            const tokens = embedModel.tokenize(candidate);
            if (Array.isArray(tokens) && tokens.length > maxEmbedTokens) {
                if (typeof embedModel.detokenize === 'function') {
                    candidate = embedModel.detokenize(tokens.slice(0, maxEmbedTokens));
                } else {
                    const ratio = maxEmbedTokens / tokens.length;
                    candidate = candidate.slice(0, Math.max(120, Math.floor(candidate.length * ratio * 0.85)));
                }
            }
        } catch (e) {
            if (candidate.length > 900) candidate = candidate.slice(0, 900);
        }
    } else if (candidate.length > 900) {
        candidate = candidate.slice(0, 900);
    }

    for (let attempt = 0; attempt < 6; attempt++) {
        try {
            let vecObj;
            if (typeof embedContext.getEmbeddingFor === 'function') vecObj = await embedContext.getEmbeddingFor(candidate);
            else if (typeof embedContext.getEmbedding === 'function') vecObj = await embedContext.getEmbedding(candidate);
            else if (typeof embedContext.embed === 'function') vecObj = await embedContext.embed(candidate);

            let arr = [];
            if (Array.isArray(vecObj)) arr = vecObj[0] || vecObj;
            else if (vecObj && vecObj.vector) arr = vecObj.vector;
            else arr = vecObj;

            return Array.from(arr);
        } catch (err) {
            const msg = String(err?.message || '').toLowerCase();
            if (msg.includes('context size') || msg.includes('too long') || msg.includes('usable context')) {
                const nextLen = Math.max(64, Math.floor(candidate.length * 0.65));
                if (nextLen >= candidate.length) throw err;
                candidate = candidate.slice(0, nextLen);
                continue;
            }
            throw err;
        }
    }

    throw new Error("Unable to fit text within embedding context size after truncation retries.");
}

export async function embedTextVector(text) {
    if (!embedContext) return null;
    try {
        return await generateEmbeddingVector(text);
    } catch (e) {
        return null;
    }
}

function focusQueryForVectorSearch(rawPrompt) {
    let text = String(rawPrompt || '').trim();
    const replyMatch = text.match(/^Answering the model's message <<([\s\S]*?)>>,\s*human answer:\s*([\s\S]*)$/i);
    if (replyMatch) {
        const quoted = replyMatch[1].trim().slice(0, 140);
        const answer = replyMatch[2].trim();
        text = answer.length >= 20 ? answer : `${answer} ${quoted}`.trim();
    }
    return text.replace(/^\[HUMAN PROMPT\]\s*/i, '').trim().slice(0, 600);
}

export async function retrieveSubconscious(promptText) {
    if (!embedContext || !vectorDb) return null;

    try {
        const countRow = vectorDb.prepare('SELECT COUNT(*) as cnt FROM vss_memories').get();
        if (!countRow || countRow.cnt === 0) return null;

        const focusedQuery = focusQueryForVectorSearch(promptText);
        const promptVec = await generateEmbeddingVector(focusedQuery || promptText);
        const bufferVec = Buffer.from(new Float32Array(promptVec).buffer);

        const fetchK = Math.min(24, countRow.cnt);
        const query = vectorDb.prepare('SELECT rowid, distance FROM vss_memories WHERE vector MATCH ? AND k = ?');
        const results = query.all(bufferVec, fetchK);

        // L2 distance on unit-normalized vectors: cos(theta) = 1 - (L2^2 / 2).
        // L2 <= 0.98 corresponds to cosine similarity >= 0.52.
        const candidateMatches = results.filter(r => r.distance <= 0.98);
        if (candidateMatches.length === 0) return null;

        let llmContext = `=== SUBCONSCIOUS MEMORY RECALL ===\nSemantic vector recall surfaced the following related prior nodes:\n\n`;
        let uiString = "";
        const recalledIds = [];
        let minDistance = 999;

        const mapQuery = vectorDb.prepare('SELECT event_id, hits, type, module FROM memory_map WHERE rowid = ?');
        const updateHits = vectorDb.prepare('UPDATE memory_map SET hits = ?, last_accessed = ? WHERE rowid = ?');

        for (const match of candidateMatches) {
            if (recalledIds.length >= 3) break;

            const mapResult = mapQuery.get(match.rowid);
            if (!mapResult) continue;
            if (EXCLUDED_RECALL_MODULES.has(mapResult.module)) continue;

            const memPath = path.join(ACTIVE_MEMORIES, `${mapResult.event_id}.json`);
            if (!fs.existsSync(memPath)) continue;

            const mem = JSON.parse(fs.readFileSync(memPath, 'utf8'));
            if (mem.model === 'System' || EXCLUDED_RECALL_MODULES.has(mem.module)) continue;

            if (match.distance < minDistance) minDistance = match.distance;

            updateHits.run((mapResult.hits || 0) + 1, getLocalTimestamp(), match.rowid);
            const extracted = extractEpistemicPayload(mem);
            const cosSim = +(1 - (match.distance * match.distance) / 2).toFixed(3);

            recalledIds.push(mem.id);
            uiString += `• ${mem.id} [L2: ${match.distance.toFixed(3)} | cos: ${cosSim} | ${mapResult.type} / ${mapResult.module}]\n`;

            const srcSnippet = extracted.provenance.promptFlaggedAsModule
                ? (extracted.provenance.structuralHeader || mapResult.module)
                : String(mem.prompt || '').substring(0, 220);
            const respSnippet = String(mem.response || '').substring(0, 420);
            llmContext += `[Memory ${recalledIds.length} - ${mapResult.type} (${mapResult.module}) | Tick: ${mem.tick}]\nSource/Context: ${srcSnippet}\nContent: ${respSnippet}\n\n`;
        }

        if (recalledIds.length === 0) return null;

        const maxSimilarity = minDistance < 999
            ? +(1 - (minDistance * minDistance) / 2).toFixed(3)
            : null;

        llmContext += `Use this recalled context implicitly if relevant to the human's current prompt.`;
        return {
            llmContext,
            uiString: uiString.trim(),
            recalledIds,
            minDistance,
            maxSimilarity
        };
    } catch (e) {
        console.error("[MEMORY] Retrieve error:", e.message);
        return null;
    }
}

async function migrateContaminatedVectorsIfNeeded(abortSignal = null) {
    if (!embedContext || !vectorDb || !fs.existsSync(ACTIVE_MEMORIES)) return 0;

    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    const stmtGetRow = vectorDb.prepare('SELECT rowid FROM memory_map WHERE event_id = ?');
    const stmtDelVss = vectorDb.prepare('DELETE FROM vss_memories WHERE rowid = ?');
    const stmtInsVss = vectorDb.prepare('INSERT INTO vss_memories(rowid, vector) VALUES (?, ?)');

    let migratedCount = 0;

    for (const file of files) {
        if (abortSignal?.aborted) break;
        const filePath = path.join(ACTIVE_MEMORIES, file);
        let ev;
        try {
            ev = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (e) {
            continue;
        }

        if (ev.status !== 'INTEGRATED' || ev.cleanEpistemicVector) continue;

        const extracted = extractEpistemicPayload(ev);
        if (!extracted.provenance.promptFlaggedAsModule && ev.type === 'Conscious' && (ev.module || 'UI') === 'UI') {
            ev.provenance = extracted.provenance;
            ev.epistemicSummary = extracted.anchorText.substring(0, 280);
            ev.cleanEpistemicVector = true;
            fs.writeFileSync(filePath, JSON.stringify(ev, null, 2), 'utf8');
            continue;
        }

        const row = stmtGetRow.get(ev.id);
        if (row) {
            try {
                const cleanText = (extracted.embedText || ev.response || ev.prompt || '').substring(0, 1200);
                const vectorArray = await generateEmbeddingVector(cleanText);
                const bufferVec = Buffer.from(new Float32Array(vectorArray).buffer);
                const bigIntRowId = BigInt(row.rowid);

                stmtDelVss.run(bigIntRowId);
                stmtInsVss.run(bigIntRowId, bufferVec);
                migratedCount++;
            } catch (e) {
                console.warn(`[MEMORY] Legacy vector migration warning for ${ev.id}:`, e.message);
            }
        }

        ev.provenance = extracted.provenance;
        ev.epistemicSummary = extracted.anchorText.substring(0, 280);
        ev.cleanEpistemicVector = true;
        fs.writeFileSync(filePath, JSON.stringify(ev, null, 2), 'utf8');
    }

    if (migratedCount > 0) {
        console.log(`[MEMORY] Migrated ${migratedCount} legacy vectors to clean epistemic embeddings.`);
    }
    return migratedCount;
}

export async function processDreaming(onProgress = () => {}, abortSignal = null) {
    if (!embedContext || !vectorDb) throw new Error("Dreaming engine or VectorDB offline.");
    if (!fs.existsSync(ACTIVE_MEMORIES)) return { integratedCount: 0, dreamedSnippets: [] };

    let graph;
    try {
        graph = JSON.parse(fs.readFileSync(ACTIVE_GRAPH, 'utf8'));
    } catch (e) {
        graph = { nodes: [], edges: [] };
    }

    const initialStats = getMemoryStats();
    const totalToProcess = initialStats.pendingConscious + initialStats.pendingUnconscious;
    let processedSteps = 0;
    const dreamedSnippets = [];

    const stmtMap = vectorDb.prepare('INSERT OR IGNORE INTO memory_map (event_id, last_accessed, type, module) VALUES (?, ?, ?, ?)');
    const stmtGetRow = vectorDb.prepare('SELECT rowid FROM memory_map WHERE event_id = ?');
    const stmtVssCheck = vectorDb.prepare('SELECT rowid FROM vss_memories WHERE rowid = ?');
    const stmtVss = vectorDb.prepare('INSERT INTO vss_memories(rowid, vector) VALUES (?, ?)');

    if (!abortSignal?.aborted) {
        await migrateContaminatedVectorsIfNeeded(abortSignal);
    }

    if (totalToProcess > 0) {
        const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
        for (const file of files) {
            if (abortSignal?.aborted) break;

            const filePath = path.join(ACTIVE_MEMORIES, file);
            let event;
            try {
                event = JSON.parse(fs.readFileSync(filePath, 'utf8'));
            } catch (e) {
                continue;
            }

            if (event.status === 'RAW') {
                const extracted = extractEpistemicPayload(event);
                const textToEmbed = (extracted.embedText || event.response || event.prompt || '').substring(0, 1200);
                try {
                    const vectorArray = await generateEmbeddingVector(textToEmbed);
                    stmtMap.run(event.id, getLocalTimestamp(), event.type || "Conscious", event.module || "UI");
                    const row = stmtGetRow.get(event.id);

                    if (row) {
                        const bigIntRowId = BigInt(row.rowid);
                        const existsInVss = stmtVssCheck.get(bigIntRowId);
                        if (!existsInVss) {
                            const bufferVec = Buffer.from(new Float32Array(vectorArray).buffer);
                            stmtVss.run(bigIntRowId, bufferVec);
                        }
                    }
                    updateMemoryStatus(event.id, 'EMBEDDED', {
                        provenance: extracted.provenance,
                        epistemicSummary: extracted.anchorText.substring(0, 280),
                        cleanEpistemicVector: true
                    });
                    processedSteps++;
                    onProgress(
                        `Embedded epistemic vector in SQLite: ${event.id}`,
                        Math.min(55, Math.round((processedSteps / Math.max(1, totalToProcess * 2)) * 100)),
                        textToEmbed
                    );
                } catch (err) {
                    console.error(`[MEMORY] Failed vector insertion for ${event.id}:`, err.message);
                }
            }
        }
    }

    const freshFiles = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    let integratedCount = 0;

    for (const file of freshFiles) {
        if (abortSignal?.aborted) break;

        const filePath = path.join(ACTIVE_MEMORIES, file);
        let evA;
        try {
            evA = JSON.parse(fs.readFileSync(filePath, 'utf8'));
        } catch (e) {
            continue;
        }

        if (evA.status === 'EMBEDDED') {
            if (!graph.nodes.some(n => n.id === evA.id)) {
                graph.nodes.push({
                    id: evA.id,
                    timestamp: evA.timestamp,
                    tick: evA.tick,
                    type: evA.type,
                    module: evA.module
                });
            }
            const updatedEvA = updateMemoryStatus(evA.id, 'INTEGRATED', {
                integratedAt: getLocalTimestamp()
            });
            if (updatedEvA) {
                if (!ramPool.some(m => m.id === evA.id)) {
                    ramPool.push({
                        id: updatedEvA.id,
                        session: updatedEvA.session || activeSessionNumber,
                        model: updatedEvA.model || DEFAULT_MODEL_LABEL,
                        tick: updatedEvA.tick || 0,
                        type: updatedEvA.type || 'Conscious',
                        module: updatedEvA.module || 'UI'
                    });
                    ramPool.sort((a, b) => (a.tick || 0) - (b.tick || 0));
                }
                if (dreamedSnippets.length < 6) {
                    const extracted = extractEpistemicPayload(updatedEvA);
                    dreamedSnippets.push({
                        id: updatedEvA.id,
                        type: updatedEvA.type || 'Conscious',
                        module: updatedEvA.module || 'UI',
                        snippet: extracted.anchorText.substring(0, 320)
                    });
                }
                integratedCount++;
            }
            processedSteps++;
            onProgress(
                `Integrated memory node: ${evA.id}`,
                Math.min(70, Math.round((processedSteps / Math.max(1, totalToProcess * 2)) * 100)),
                null
            );
        }
    }

    fs.writeFileSync(ACTIVE_GRAPH, JSON.stringify(graph, null, 2), 'utf8');

    if (!abortSignal?.aborted) {
        try {
            onProgress("Engaging Harmonic Condenser & Orthogonal Pruning pass...", 72);
            await executeHarmonicPruning((msg, pct) => {
                onProgress(msg, 72 + Math.round(pct * 0.18));
            }, abortSignal);
        } catch (pruningErr) {
            console.warn("[MEMORY] Pruning cycle notice:", pruningErr.message);
        }
    }

    onProgress("Vector consolidation & harmonic condensation complete.", 90, null);
    return { integratedCount, dreamedSnippets };
}