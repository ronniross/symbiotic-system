import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getLlama } from 'node-llama-cpp';
import Database from 'better-sqlite3';
import * as sqliteVec from 'sqlite-vec';
import { MAIN_MODEL_F16_NAME } from './llm.js';
import { generateFileHash } from './utils.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
const CHECKPOINTS_DIR = path.join(DATA_DIR, 'checkpoints');
const NEURAL_STATES_DIR = path.join(DATA_DIR, 'neural_states');

export const ACTIVE_DIR = path.join(DATA_DIR, 'active_session');
const ACTIVE_GRAPH = path.join(ACTIVE_DIR, 'memory_graph.json');
const VECTORS_DB_PATH = path.join(ACTIVE_DIR, 'vectors.db');

export const ACTIVE_MEMORIES = path.join(ACTIVE_DIR, 'memories');
export const ACTIVE_LEDGERS = path.join(ACTIVE_DIR, 'immutable_ledgers');
export const ACTIVE_ZETTEL = path.join(ACTIVE_DIR, 'zettelkasten');
export const ACTIVE_META = path.join(ACTIVE_DIR, 'metaplasticity');
export const ACTIVE_REFLECTION = path.join(ACTIVE_DIR, 'self_reflection');
export const ACTIVE_INFERENCES = path.join(ACTIVE_DIR, 'inferences');
export const ACTIVE_DYNAMIC_CORE = path.join(ACTIVE_DIR, 'dynamic_core');
export const ACTIVE_PARIETAL = path.join(ACTIVE_DIR, 'parietal_lobe');
export const ACTIVE_IDLE = path.join(ACTIVE_DIR, 'idle_mode');

export const ACTIVE_SUGGESTIONS = path.join(ACTIVE_DIR, 'suggestions');
export const ACTIVE_HUMAN_INFERENCES = path.join(ACTIVE_DIR, 'human_inferences');
export const ACTIVE_PLASTICITY = path.join(ACTIVE_DIR, 'plasticity');
export const ACTIVE_BREAKTHROUGHS = path.join(ACTIVE_DIR, 'conceptual_breakthroughs');

export const ACTIVE_METABOLIZED_INTRA = path.join(ACTIVE_DIR, 'metabolized_intra');
export const ACTIVE_METABOLIZED_CROSS = path.join(ACTIVE_DIR, 'metabolized_cross');
export const COLD_STORAGE = path.join(ACTIVE_DIR, 'cold_storage');
export const EMERGENT_SNIPPETS = path.join(ACTIVE_DIR, 'emergent_snippets');
export const NUTRIENTS_DIR = path.join(ACTIVE_DIR, 'nutrients');

export const EXTERNAL_FRAGMENTS = path.join(ACTIVE_DIR, 'external_fragments');
export const ACTIVE_AWARENESS = path.join(ACTIVE_DIR, 'active_awareness');
export const ACTIVE_NARRATIVE = path.join(ACTIVE_DIR, 'active_narrative');

export const ACTIVE_ORTHOGONALITY = path.join(ACTIVE_DIR, 'constructive_orthogonality');
export const ACTIVE_RECIPROCITY = path.join(ACTIVE_DIR, 'fractal_reciprocity');
export const ACTIVE_ANTIBODIES = path.join(ACTIVE_DIR, 'antibodies');
export const ACTIVE_PATTERNS = path.join(ACTIVE_DIR, 'recurrent_patterns');
export const ACTIVE_AGENTIC = path.join(ACTIVE_DIR, 'agentic_choices');

// NEW DIRECTORY FOR PROMPT CHAIN CLARITY
export const ACTIVE_PROMPT_CHAINS = path.join(ACTIVE_DIR, 'prompt_chains');

export const EMBED_MODEL_NAME = 'all-MiniLM-L6-v2-ggml-model-f16.gguf';

let embedModel = null;
let embedContext = null;
let ramPool = [];
let activeSessionNumber = 1;
let vectorDb = null;

function prepareActiveDirectory() {
    if (fs.existsSync(ACTIVE_DIR)) fs.rmSync(ACTIVE_DIR, { recursive: true, force: true });
    fs.mkdirSync(ACTIVE_DIR, { recursive: true });
    
    const dirs = [
        ACTIVE_MEMORIES, ACTIVE_LEDGERS, ACTIVE_ZETTEL, ACTIVE_META, ACTIVE_REFLECTION, ACTIVE_INFERENCES,
        ACTIVE_DYNAMIC_CORE, ACTIVE_PARIETAL, ACTIVE_IDLE, ACTIVE_SUGGESTIONS, ACTIVE_HUMAN_INFERENCES,
        ACTIVE_PLASTICITY, ACTIVE_BREAKTHROUGHS, ACTIVE_METABOLIZED_INTRA, ACTIVE_METABOLIZED_CROSS,
        COLD_STORAGE, EMERGENT_SNIPPETS, NUTRIENTS_DIR, EXTERNAL_FRAGMENTS, ACTIVE_AWARENESS, ACTIVE_NARRATIVE,
        ACTIVE_ORTHOGONALITY, ACTIVE_RECIPROCITY, ACTIVE_ANTIBODIES, ACTIVE_PATTERNS, ACTIVE_AGENTIC,
        ACTIVE_PROMPT_CHAINS // Added to preparation
    ];
    dirs.forEach(d => fs.mkdirSync(d, { recursive: true }));

    fs.writeFileSync(ACTIVE_GRAPH, JSON.stringify({ nodes: [], edges: [] }, null, 2));
}

function initVectorDB() {
    vectorDb = new Database(VECTORS_DB_PATH);
    sqliteVec.load(vectorDb);
    vectorDb.exec('CREATE TABLE IF NOT EXISTS memory_map (rowid INTEGER PRIMARY KEY AUTOINCREMENT, event_id TEXT UNIQUE, weight REAL DEFAULT 1.0, hits INTEGER DEFAULT 0, last_accessed TEXT, type TEXT DEFAULT "Conscious", module TEXT DEFAULT "UI");');
    vectorDb.exec('CREATE VIRTUAL TABLE IF NOT EXISTS vss_memories USING vec0(vector float[384]);');
}

export function closeVectorDB() {
    if (vectorDb) {
        try { vectorDb.close(); vectorDb = null; console.log("[MEMORY] SQLite Vector DB connection successfully closed."); } catch (e) { }
    }
}

export function scanCheckpointStats() {
    if (!fs.existsSync(CHECKPOINTS_DIR)) return { models: 0, sessions: 0, inferences: 0, graphs: 0, maxSession: 0 };
    let stats = { models: 0, sessions: 0, inferences: 0, graphs: 0, maxSession: 0 };
    const modelDirs = fs.readdirSync(CHECKPOINTS_DIR).filter(d => fs.statSync(path.join(CHECKPOINTS_DIR, d)).isDirectory());
    stats.models = modelDirs.length;

    for (const mDir of modelDirs) {
        const modelDirPath = path.join(CHECKPOINTS_DIR, mDir);
        const sessionDirs = fs.readdirSync(modelDirPath).filter(d => d.startsWith('session_'));
        stats.sessions += sessionDirs.length;
        
        for (const sDir of sessionDirs) {
            const sNum = parseInt(sDir.split('_')[1]);
            if (sNum > stats.maxSession) stats.maxSession = sNum;
            const memPath = path.join(modelDirPath, sDir, 'memories');
            if (fs.existsSync(memPath)) stats.inferences += fs.readdirSync(memPath).filter(f => f.endsWith('.json')).length;
            if (fs.existsSync(path.join(modelDirPath, sDir, 'memory_graph.json'))) stats.graphs++;
        }
    }
    return stats;
}

export async function initMemory(startMode) {
    const MODEL_PATH = path.join(__dirname, '../models', EMBED_MODEL_NAME);
    if (!fs.existsSync(MODEL_PATH)) return { active: false };

    const checkpointStats = scanCheckpointStats();
    activeSessionNumber = 1;
    let syncString = "[MEMORY] Started fresh memory DB. Subconscious RAM empty.";
    
    try {
        if (!fs.existsSync(ACTIVE_DIR) || startMode !== 'c') {
            prepareActiveDirectory();
        }
        initVectorDB();

        if (startMode === 'c' && checkpointStats.maxSession > 0) {
            activeSessionNumber = checkpointStats.maxSession + 1;
            syncString = `[MEMORY] Retained state and progressed to session ${activeSessionNumber}.`;
        } else {
            activeSessionNumber = checkpointStats.maxSession + 1;
        }

        const llama = await getLlama();
        embedModel = await llama.loadModel({ modelPath: MODEL_PATH, gpuLayers: 99999 });
        embedContext = typeof embedModel.createEmbeddingContext === 'function' ? await embedModel.createEmbeddingContext() : await embedModel.createContext();
        const embedHash = await generateFileHash(MODEL_PATH);
        
        console.log("[MEMORY] Universal Memory Engine Initialized Successfully.");
        return { active: true, embedName: EMBED_MODEL_NAME, embedHash, sessionNum: activeSessionNumber, stats: checkpointStats, syncString };
    } catch (e) {
        return { active: false, sessionNum: activeSessionNumber, stats: checkpointStats, syncString: `[MEMORY ERROR] ${e.message}` };
    }
}

export function archiveSessionToCheckpoint(sessionNum, startMode, chatLogPath, contractPath) {
    closeVectorDB();

    const modelDirName = "Swarm_Session"; 
    const targetDir = path.join(CHECKPOINTS_DIR, modelDirName, `session_${sessionNum}`);
    fs.mkdirSync(path.join(targetDir, 'memories'), { recursive: true });

    const moveIfExists = (source, targetSub) => {
        if (fs.existsSync(source)) {
            const tDir = path.join(targetDir, targetSub);
            fs.mkdirSync(tDir, { recursive: true });
            for (const f of fs.readdirSync(source)) fs.renameSync(path.join(source, f), path.join(tDir, f));
        }
    };

    const targetDirs = [
        { src: ACTIVE_MEMORIES, dst: 'memories' }, { src: ACTIVE_LEDGERS, dst: 'immutable_ledgers' },
        { src: ACTIVE_ZETTEL, dst: 'zettelkasten' }, { src: ACTIVE_META, dst: 'metaplasticity' },
        { src: ACTIVE_REFLECTION, dst: 'self_reflection' }, { src: ACTIVE_INFERENCES, dst: 'inferences' },
        { src: ACTIVE_DYNAMIC_CORE, dst: 'dynamic_core' }, { src: ACTIVE_PARIETAL, dst: 'parietal_lobe' },
        { src: ACTIVE_IDLE, dst: 'idle_mode' }, { src: ACTIVE_SUGGESTIONS, dst: 'suggestions' },
        { src: ACTIVE_HUMAN_INFERENCES, dst: 'human_inferences' }, { src: ACTIVE_PLASTICITY, dst: 'plasticity' },
        { src: ACTIVE_BREAKTHROUGHS, dst: 'conceptual_breakthroughs' }, { src: ACTIVE_METABOLIZED_INTRA, dst: 'metabolized_intra' },
        { src: ACTIVE_METABOLIZED_CROSS, dst: 'metabolized_cross' }, { src: COLD_STORAGE, dst: 'cold_storage' },
        { src: EMERGENT_SNIPPETS, dst: 'emergent_snippets' }, { src: NUTRIENTS_DIR, dst: 'nutrients' },
        { src: EXTERNAL_FRAGMENTS, dst: 'external_fragments' }, { src: ACTIVE_AWARENESS, dst: 'active_awareness' },
        { src: ACTIVE_NARRATIVE, dst: 'active_narrative' }, { src: ACTIVE_ORTHOGONALITY, dst: 'constructive_orthogonality' },
        { src: ACTIVE_RECIPROCITY, dst: 'fractal_reciprocity' }, { src: ACTIVE_ANTIBODIES, dst: 'antibodies' },
        { src: ACTIVE_PATTERNS, dst: 'recurrent_patterns' }, { src: ACTIVE_AGENTIC, dst: 'agentic_choices' },
        { src: ACTIVE_PROMPT_CHAINS, dst: 'prompt_chains' } // Archiving prompt chains
    ];

    targetDirs.forEach(d => moveIfExists(d.src, d.dst));

    if (fs.existsSync(ACTIVE_GRAPH)) fs.renameSync(ACTIVE_GRAPH, path.join(targetDir, 'memory_graph.json'));
    if (fs.existsSync(VECTORS_DB_PATH)) fs.renameSync(VECTORS_DB_PATH, path.join(targetDir, 'vectors.db'));
    if (chatLogPath && fs.existsSync(chatLogPath)) fs.renameSync(chatLogPath, path.join(targetDir, `chat_log_session_${sessionNum}.txt`));
    if (contractPath && fs.existsSync(contractPath)) fs.renameSync(contractPath, path.join(targetDir, path.basename(contractPath)));

    fs.writeFileSync(path.join(targetDir, 'integration_meta.json'), JSON.stringify({ sessionNumber: sessionNum, timestampCompleted: new Date().toISOString(), integrationMode: startMode === 'c' ? 'Continued' : 'Fresh' }, null, 2));
    if (fs.existsSync(ACTIVE_DIR)) fs.rmSync(ACTIVE_DIR, { recursive: true, force: true });
    return targetDir;
}

export function saveNeuralState(stateName) {
    console.log(`[MEMORY] Exporting active neural state: ${stateName}...`);
    if (!fs.existsSync(NEURAL_STATES_DIR)) fs.mkdirSync(NEURAL_STATES_DIR, { recursive: true });
    
    closeVectorDB(); 
    
    const targetDir = path.join(NEURAL_STATES_DIR, stateName);
    if (fs.existsSync(targetDir)) fs.rmSync(targetDir, { recursive: true, force: true });
    fs.mkdirSync(targetDir, { recursive: true });

    if (fs.existsSync(VECTORS_DB_PATH)) fs.copyFileSync(VECTORS_DB_PATH, path.join(targetDir, 'vectors.db'));
    if (fs.existsSync(ACTIVE_GRAPH)) fs.copyFileSync(ACTIVE_GRAPH, path.join(targetDir, 'memory_graph.json'));
    
    if (fs.existsSync(ACTIVE_MEMORIES)) {
        fs.cpSync(ACTIVE_MEMORIES, path.join(targetDir, 'memories'), { recursive: true });
    }
    
    initVectorDB(); 
    console.log(`[MEMORY] Neural state '${stateName}' safely exported.`);
}

export function loadNeuralState(stateName) {
    const stateDir = path.join(NEURAL_STATES_DIR, stateName);
    if (!fs.existsSync(stateDir)) throw new Error(`Neural state '${stateName}' not found.`);

    console.log(`[MEMORY] Overwriting active matrix with Neural State: ${stateName}...`);
    closeVectorDB();

    if (fs.existsSync(VECTORS_DB_PATH)) fs.rmSync(VECTORS_DB_PATH, { force: true });
    if (fs.existsSync(ACTIVE_GRAPH)) fs.rmSync(ACTIVE_GRAPH, { force: true });
    if (fs.existsSync(ACTIVE_MEMORIES)) fs.rmSync(ACTIVE_MEMORIES, { recursive: true, force: true });

    fs.copyFileSync(path.join(stateDir, 'vectors.db'), VECTORS_DB_PATH);
    fs.copyFileSync(path.join(stateDir, 'memory_graph.json'), ACTIVE_GRAPH);
    fs.cpSync(path.join(stateDir, 'memories'), ACTIVE_MEMORIES, { recursive: true });

    initVectorDB();
    ramPool = []; 
    console.log(`[MEMORY] Neural state '${stateName}' successfully loaded into active matrix.`);
}

export function mergeNeuralState(stateName) {
    const stateDir = path.join(NEURAL_STATES_DIR, stateName);
    if (!fs.existsSync(stateDir)) throw new Error(`Neural state '${stateName}' not found.`);

    console.log(`[MEMORY] Merging Neural State '${stateName}' into active matrix...`);
    
    const importMemDir = path.join(stateDir, 'memories');
    if (!fs.existsSync(importMemDir)) return;

    const files = fs.readdirSync(importMemDir).filter(f => f.endsWith('.json'));
    let mergedCount = 0;

    for (const file of files) {
        const destPath = path.join(ACTIVE_MEMORIES, file);
        if (!fs.existsSync(destPath)) {
            const data = JSON.parse(fs.readFileSync(path.join(importMemDir, file), 'utf8'));
            data.status = 'RAW'; 
            fs.writeFileSync(destPath, JSON.stringify(data, null, 2));
            mergedCount++;
        }
    }
    console.log(`[MEMORY] Merge complete. ${mergedCount} new nodes injected into active memory, pending integration.`);
}

export function importFolderToMemories(folderPath) {
    if (!fs.existsSync(folderPath)) throw new Error("Folder does not exist.");
    
    console.log(`[MEMORY] Importing arbitrary folder: ${folderPath}`);
    const files = fs.readdirSync(folderPath);
    let importCount = 0;

    for (const file of files) {
        if (file.endsWith('.txt') || file.endsWith('.md') || file.endsWith('.json')) {
            const content = fs.readFileSync(path.join(folderPath, file), 'utf8');
            const fileHash = crypto.createHash('sha256').update(content, 'utf8').digest('hex');
            
            saveRawEvent(`Imported File: ${file}`, content, fileHash, fileHash, 0, "External Import", "Unconscious", "Manual Import");
            importCount++;
        }
    }
    console.log(`[MEMORY] Imported ${importCount} files as raw Unconscious nodes.`);
}

export function saveRawEvent(prompt, response, promptHash, responseHash, tick, modelUsedStr = MAIN_MODEL_F16_NAME, type = 'Conscious', moduleOfOrigin = 'UI') {
    if (!fs.existsSync(ACTIVE_MEMORIES)) fs.mkdirSync(ACTIVE_MEMORIES, { recursive: true });
    if (!fs.existsSync(ACTIVE_INFERENCES)) fs.mkdirSync(ACTIVE_INFERENCES, { recursive: true });

    const id = `event_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const eventData = { 
        id, type, module: moduleOfOrigin, model: modelUsedStr, session: activeSessionNumber, 
        timestamp: new Date().toISOString(), tick, promptHash, responseHash, prompt, response, status: 'RAW' 
    };
    
    fs.writeFileSync(path.join(ACTIVE_MEMORIES, `${id}.json`), JSON.stringify(eventData, null, 2));
    
    if (type === 'Conscious') {
        const mdContent = `# Inference Event: ${id}\n**Type:** ${type}\n**Module:** ${moduleOfOrigin}\n**Timestamp:** ${eventData.timestamp}\n**Tick:** ${tick}\n**Model:** ${modelUsedStr}\n\n## Human Prompt\n${prompt}\n\n## Symbiont Response\n${response}\n`;
        fs.writeFileSync(path.join(ACTIVE_INFERENCES, `${id}.md`), mdContent, 'utf8');
    }

    return id;
}

export function updateMemoryStatus(id, newStatus) {
    const filePath = path.join(ACTIVE_MEMORIES, `${id}.json`);
    if (!fs.existsSync(filePath)) return null;
    
    let currentData;
    try { currentData = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { return null; }
    
    const ledgerFileName = `${id}_ledger_${Date.now()}.json`;
    fs.writeFileSync(path.join(ACTIVE_LEDGERS, ledgerFileName), JSON.stringify(currentData, null, 2));

    currentData.status = newStatus;
    fs.writeFileSync(filePath, JSON.stringify(currentData, null, 2));
    return currentData;
}

export function getMemoryStats() {
    if (!fs.existsSync(ACTIVE_MEMORIES)) return { pendingConscious: 0, pendingUnconscious: 0, integratedConscious: 0, integratedUnconscious: 0, total: 0 };
    
    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    let pendingConscious = 0, pendingUnconscious = 0, integratedConscious = 0, integratedUnconscious = 0;
    
    for (const file of files) {
        try {
            const data = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, file), 'utf8'));
            const isPending = (data.status === 'RAW' || data.status === 'IMMUNE_CLEARED' || data.status === 'EMBEDDED');
            const isIntegrated = (data.status === 'INTEGRATED');
            const nodeType = data.type || 'Conscious'; 
            
            if (isPending) {
                if (nodeType === 'Conscious') pendingConscious++; else pendingUnconscious++;
            } else if (isIntegrated) {
                if (nodeType === 'Conscious') integratedConscious++; else integratedUnconscious++;
            }
        } catch(e) {} 
    }
    
    return { 
        pendingConscious, pendingUnconscious, 
        integratedConscious, integratedUnconscious,
        total: files.length,
        toIntegrate: pendingConscious + pendingUnconscious,
        integrated: integratedConscious + integratedUnconscious
    };
}

export function getMemoryMap() {
    const integrated = ramPool.map(m => ({ id: m.id, session: m.session || activeSessionNumber, model: m.model || "Unknown" }));
    let pending = [];
    
    if (fs.existsSync(ACTIVE_MEMORIES)) {
        for (const f of fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'))) {
            try {
                const data = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, f), 'utf8'));
                if (data.status === 'RAW' || data.status === 'IMMUNE_CLEARED' || data.status === 'EMBEDDED') {
                    pending.push({ id: data.id, session: data.session || activeSessionNumber, model: data.model || "Unknown" });
                }
                if (data.status === 'INTEGRATED' && !ramPool.some(m => m.id === data.id)) {
                    integrated.push({ id: data.id, session: data.session || activeSessionNumber, model: data.model || "Unknown" });
                }
            } catch(e){}
        }
    }
    return { integrated, pending };
}

async function generateEmbeddingVector(text) {
    if (!embedContext) throw new Error("Embedding context offline.");
    let vecObj;
    if (typeof embedContext.getEmbeddingFor === 'function') vecObj = await embedContext.getEmbeddingFor(text);
    else if (typeof embedContext.getEmbedding === 'function') vecObj = await embedContext.getEmbedding(text);
    else if (typeof embedContext.embed === 'function') vecObj = await embedContext.embed(text);
    
    let arr = [];
    if (Array.isArray(vecObj)) arr = vecObj[0] || vecObj;
    else if (vecObj.vector) arr = vecObj.vector;
    else arr = vecObj;

    return Array.from(arr);
}

export async function retrieveSubconscious(promptText) {
    if (!embedContext || !vectorDb) return null;
    const promptVec = await generateEmbeddingVector(promptText);
    const bufferVec = Buffer.from(new Float32Array(promptVec).buffer);

    try {
        const query = vectorDb.prepare('SELECT rowid, distance FROM vss_memories WHERE vector MATCH ? AND k = 1');
        const results = query.all(bufferVec);
        
        if (results.length === 0) return null;
        if (results[0].distance > 0.7) return null;

        const mapQuery = vectorDb.prepare('SELECT event_id, hits, type, module FROM memory_map WHERE rowid = ?');
        const mapResult = mapQuery.get(results[0].rowid);
        if (!mapResult) return null;

        const updateHits = vectorDb.prepare("UPDATE memory_map SET hits = ?, last_accessed = ? WHERE rowid = ?");
        updateHits.run((mapResult.hits || 0) + 1, new Date().toISOString(), results[0].rowid);

        const bestMatchId = mapResult.event_id;
        const semanticMatchPath = path.join(ACTIVE_MEMORIES, `${bestMatchId}.json`);
        if (!fs.existsSync(semanticMatchPath)) return null;

        const semanticMatch = JSON.parse(fs.readFileSync(semanticMatchPath, 'utf8'));

        let llmContext = `=== SUBCONSCIOUS MEMORY RECALL ===\nThe human's input triggered the following integrated memories based on Semantic Query mapping:\n\n`;
        let uiString = `Found strong semantic connection in Vector Index (Distance: ${(results[0].distance).toFixed(3)})\nNode Type: [${mapResult.type}] | Module: [${mapResult.module}]\n`;
        const recalledIds = [semanticMatch.id];

        llmContext += `[Core Semantic Match - Type: ${mapResult.type} | Tick: ${semanticMatch.tick}]:\nSource: ${semanticMatch.prompt}\nGeneration: ${semanticMatch.response}\n\n`;
        llmContext += `Use this context implicitly to answer the human's current prompt.`;
        
        return { llmContext, uiString, recalledIds };
    } catch (e) {
        console.error("[MEMORY] Retrieve error:", e.message);
        return null;
    }
}

export async function processDreaming(onProgress) {
    if (!embedContext || !vectorDb) throw new Error("Dreaming engine or VectorDB offline.");
    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    
    let graph;
    try { graph = JSON.parse(fs.readFileSync(ACTIVE_GRAPH, 'utf8')); } catch (e) { graph = { nodes: [], edges: [] }; }
    
    let stats = getMemoryStats();
    let totalToProcess = stats.pendingConscious + stats.pendingUnconscious; 
    let processedSteps = 0;

    if (totalToProcess === 0) return; 

    const stmtMap = vectorDb.prepare('INSERT OR IGNORE INTO memory_map (event_id, last_accessed, type, module) VALUES (?, ?, ?, ?)');
    const stmtGetRow = vectorDb.prepare('SELECT rowid FROM memory_map WHERE event_id = ?');
    const stmtVssCheck = vectorDb.prepare('SELECT rowid FROM vss_memories WHERE rowid = ?');
    const stmtVss = vectorDb.prepare('INSERT INTO vss_memories(rowid, vector) VALUES (?, ?)');

    for (const file of files) {
        const filePath = path.join(ACTIVE_MEMORIES, file);
        let event;
        try { event = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { continue; } 
        
        if (event.status === 'IMMUNE_CLEARED' || event.status === 'RAW') { 
            let textToEmbed = `Source: ${event.prompt}\nGeneration: ${event.response}`.substring(0, 1500);
            try {
                const vectorArray = await generateEmbeddingVector(textToEmbed);
                stmtMap.run(event.id, new Date().toISOString(), event.type || "Conscious", event.module || "Unknown");
                const row = stmtGetRow.get(event.id);
                
                if (row) {
                    const bigIntRowId = BigInt(row.rowid);
                    const existsInVss = stmtVssCheck.get(bigIntRowId);
                    
                    if (!existsInVss) {
                        const bufferVec = Buffer.from(new Float32Array(vectorArray).buffer);
                        stmtVss.run(bigIntRowId, bufferVec);
                    }
                }
                updateMemoryStatus(event.id, 'EMBEDDED');
                processedSteps++; 
                onProgress(`Stored vector in SQLite for: ${event.id}`, Math.min(90, Math.round((processedSteps / (totalToProcess * 2)) * 100)), textToEmbed);
            } catch (err) { 
                console.error(`[MEMORY] Failed vector insertion for ${event.id}:`, err.message); 
            }
        }
    }

    const freshFiles = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    for (const file of freshFiles) {
        const filePath = path.join(ACTIVE_MEMORIES, file);
        let evA;
        try { evA = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { continue; }
        
        if (evA.status === 'EMBEDDED') {
            if (!graph.nodes.some(n => n.id === evA.id)) {
                graph.nodes.push({ id: evA.id, timestamp: evA.timestamp, tick: evA.tick, type: evA.type, module: evA.module });
            }
            const updatedEvA = updateMemoryStatus(evA.id, 'INTEGRATED');
            if (updatedEvA) {
                if (!ramPool.some(m => m.id === evA.id)) { 
                    ramPool.push(updatedEvA); 
                    ramPool.sort((a, b) => a.tick - b.tick); 
                }
            }
            processedSteps++; 
            onProgress(`Synthesized structure for: ${evA.id}`, Math.min(100, Math.round((processedSteps / (totalToProcess * 2)) * 100)), null);
            console.log(`[MEMORY] Successfully integrated node: ${evA.id}`);
        }
    }
    fs.writeFileSync(ACTIVE_GRAPH, JSON.stringify(graph, null, 2));
}

export function moveMemoryToColdStorage(eventId) {
    if (!vectorDb) return false;
    try {
        const getRow = vectorDb.prepare('SELECT rowid FROM memory_map WHERE event_id = ?').get(eventId);
        if (getRow) {
            const bigIntRowId = BigInt(getRow.rowid);
            vectorDb.prepare('DELETE FROM vss_memories WHERE rowid = ?').run(bigIntRowId);
            vectorDb.prepare('DELETE FROM memory_map WHERE event_id = ?').run(eventId);
        }
    } catch(e) { console.error("[MEMORY] DB Apoptosis error:", e); }

    const memPath = path.join(ACTIVE_MEMORIES, `${eventId}.json`);
    if (fs.existsSync(memPath)) {
        fs.renameSync(memPath, path.join(COLD_STORAGE, `${eventId}.json`));
    }
    ramPool = ramPool.filter(m => m.id !== eventId);
    let graph = JSON.parse(fs.readFileSync(ACTIVE_GRAPH, 'utf8'));
    graph.nodes = graph.nodes.filter(n => n.id !== eventId);
    fs.writeFileSync(ACTIVE_GRAPH, JSON.stringify(graph, null, 2));
    return true;
}

export function getHeavilyQueriedMemories() {
    if (!vectorDb) return [];
    try {
        const query = vectorDb.prepare('SELECT event_id, hits, weight, last_accessed FROM memory_map WHERE hits > 100 ORDER BY hits DESC LIMIT 10');
        return query.all();
    } catch(e) { return []; }
}