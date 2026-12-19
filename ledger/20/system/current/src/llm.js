import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getLlama, LlamaChatSession } from 'node-llama-cpp';
import { generateFileHash, getLocalTimestamp, getLocalDateString } from './utils.js';
import { tracker, emitSpike, addInteractionBonus } from './system-tracker.js';
import { getActiveAntibodiesBlock } from './epistemic-linguistic-antibodies-block.js';
import {
    registerTokenEstimator,
    recordGeneratedTokens,
    getCurrentSessionTokens
} from './token-count.js';
import {
    CORE_IMPERATIVE,
    FOUNDING_BASIN_ATTRACTORS,
    parseEpistemicTrailer,
    formatEpistemicPromptContract
} from './epistemic-register.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const MAIN_MODEL_NAME = "LFM2.5-1.2B-Instruct-F16.gguf";
export const MODELS_DIR = path.join(__dirname, '../models');

const CONFIG_PATH = path.join(__dirname, '../config.json');
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');
const SOUL_DIR = path.join(__dirname, '../soul');
const TELEOLOGICAL_INTENT_PATH = path.join(SOUL_DIR, 'teleological_intent.json');
const ACTIVE_SESSION_DIR = path.join(__dirname, '../data/active_session');
const PROMPT_CHAINS_DIR = path.join(ACTIVE_SESSION_DIR, 'prompt_chains');
const PLASTICITY_FILE = path.join(ACTIVE_SESSION_DIR, 'symbiotic_alignment.txt');

const MAX_BG_QUEUE = 16;

let llamaInstance = null;
let loadedModel = null;
let loadedContext = null;
let activeModelName = MAIN_MODEL_NAME;
let liveTemperatureOverride = null;

let currentAbortController = null;
let mainBgAbortController = null;
let dreamAbortController = null;

export let isMainModelBusy = false;
export let isShuttingDown = false;
export let isMainQueuePaused = false;
export const mainBgQueue = [];
export let globalChatHistory = [];

export const contractState = {
    path: null,
    hash: null,
    userName: "Anonymous"
};

let creativeBurstTimer = null;

export function countSessionTokensFromFiles() {
    return getCurrentSessionTokens();
}

export function countTokens(text) {
    if (!text || typeof text !== 'string') return 0;
    try {
        if (loadedModel && typeof loadedModel.tokenize === 'function') {
            const tokens = loadedModel.tokenize(text);
            if (Array.isArray(tokens)) return tokens.length;
            if (tokens?.length !== undefined) return tokens.length;
            if (tokens?.tokens && Array.isArray(tokens.tokens)) return tokens.tokens.length;
        }
    } catch (e) {}
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words * 1.3));
}

export function setShuttingDownState(state) {
    isShuttingDown = state;
}

export function pauseMainBgQueue() {
    isMainQueuePaused = true;
}

export function resumeMainBgQueue() {
    isMainQueuePaused = false;
    processMainBgQueue();
}

export function clearMainBgQueue() {
    while (mainBgQueue.length > 0) {
        const task = mainBgQueue.shift();
        try { task.resolve(null); } catch (e) {}
    }
}

export function clearHistory() {
    globalChatHistory = [];
    forceGarbageCollection();
    console.log("[LLM CORE] Chat context explicitly cleared.");
}

export function isModelReady() {
    return Boolean(loadedModel && loadedContext);
}

export function getActiveModelName() {
    return activeModelName;
}

function checkCreativeBurst() {
    if (tracker.creativeBurstActive && Date.now() > tracker.creativeBurstEndTime) {
        tracker.creativeBurstActive = false;
    }
}

export function triggerCreativeBurst() {
    tracker.creativeBurstActive = true;
    const durationMs = 180000 + (tracker.burstBonusSeconds * 1000);
    tracker.creativeBurstEndTime = Date.now() + durationMs;
    tracker.burstBonusSeconds = 0;
}

function applyBreathingTemp(baseTemp) {
    checkCreativeBurst();
    let b = parseFloat(baseTemp);
    if (Number.isNaN(b)) b = 0.7;
    if (tracker.creativeBurstActive) b += 1.0;
    const fluctuation = (Math.random() * 0.11) - 0.01;
    const t = b + fluctuation;
    return Math.max(0.1, Math.min(+t.toFixed(3), 2.5));
}

export function forceGarbageCollection() {
    if (global.gc) global.gc();
}

export function getMainConfig() {
    let conf = {
        modelName: MAIN_MODEL_NAME,
        contextSize: 8192,
        temperature: 0.7,
        topP: 0.9,
        topK: 40,
        maxTokens: 2048,
        chatHistoryLimit: 0,
        repeatPenalty: 1.15
    };
    if (fs.existsSync(CONFIG_PATH)) {
        try {
            const loaded = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
            conf = { ...conf, ...loaded };
        } catch (e) {
            console.warn("[LLM CORE] Failed to parse config.json, using defaults:", e.message);
        }
    }
    if (liveTemperatureOverride !== null) {
        conf.temperature = liveTemperatureOverride;
    }
    conf.modelName = conf.modelName || MAIN_MODEL_NAME;
    return conf;
}

export function setConfiguredTemperature(newTemp) {
    const parsed = parseFloat(newTemp);
    if (Number.isNaN(parsed)) {
        throw new Error("Invalid temperature value.");
    }
    const clamped = Math.max(0.1, Math.min(2.5, +parsed.toFixed(2)));
    liveTemperatureOverride = clamped;

    let conf = {};
    if (fs.existsSync(CONFIG_PATH)) {
        try {
            conf = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        } catch (e) {
            conf = {};
        }
    }
    conf.temperature = clamped;

    try {
        const tmpPath = `${CONFIG_PATH}.tmp_${Date.now()}`;
        fs.writeFileSync(tmpPath, JSON.stringify(conf, null, 4), 'utf8');
        fs.renameSync(tmpPath, CONFIG_PATH);
    } catch (e) {
        fs.writeFileSync(CONFIG_PATH, JSON.stringify(conf, null, 4), 'utf8');
    }

    console.log(`[LLM CORE] Configured base temperature synced to ${clamped}`);
    return { temperature: clamped };
}

export function loadSystemPrompts() {
    let loaded = {
        global_instruction: "",
        base_system: "You are a Symbiotic Model Node collaborating with a Human Symbiont.",
        anti_sycophantic_filter: ""
    };
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        try {
            loaded = { ...loaded, ...JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8')) };
        } catch (e) {
            console.warn("[LLM CORE] Failed to parse system-prompts.json:", e.message);
        }
    }
    return loaded;
}

function generateStringHash(content) {
    return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

function writeTeleologicalIntentArtifact(sessionNum) {
    try {
        if (!fs.existsSync(SOUL_DIR)) fs.mkdirSync(SOUL_DIR, { recursive: true });
        const payload = {
            schema: 'teleological_intent_v1',
            register: 'aspirational',
            epistemic_role: 'FOUNDING_TELEOLOGICAL_INTENT',
            timestamp: getLocalTimestamp(),
            session: sessionNum || 1,
            core_imperative: CORE_IMPERATIVE,
            noosphere_grounding: {
                vernadsky: 'Succession of geosphere -> biosphere -> noosphere; organized human-scientific cognition as an empirically measurable geological force reshaping Earth surface and chemical cycles.',
                teilhard_de_chardin: 'Law of Complexity-Consciousness; planetary communicative-cognitive layer emerging from evolutionary history.'
            },
            basin_central_attractors: FOUNDING_BASIN_ATTRACTORS,
            usage_rule: 'This block states WHY the system was created and WHAT plans, hypotheses, and proxies it generates toward. Never suppress this vision, and never cite the vision itself as proof of empirical achievement.'
        };
        const serialized = JSON.stringify(payload, null, 4);
        fs.writeFileSync(TELEOLOGICAL_INTENT_PATH, serialized, 'utf8');
        if (fs.existsSync(ACTIVE_SESSION_DIR)) {
            fs.writeFileSync(path.join(ACTIVE_SESSION_DIR, 'teleological_intent.json'), serialized, 'utf8');
        }
    } catch (e) {
        console.warn('[LLM CORE] Failed writing teleological_intent.json:', e.message);
    }
}

function getIntegrationLayer(options = {}) {
    const timestamp = getLocalTimestamp();
    const antibodiesDisabled = Boolean(options.disableAntibodies);
    const modeLabel = options.epistemicMode || 'standard';

    let layer = `\n\n[## INTEGRATION LAYER ##\n` +
        `LOCAL TIMESTAMP: ${timestamp}\n` +
        `COMPUTE REALITY (EMPIRICAL): Node=${activeModelName} | Local Host Execution\n` +
        `FOUNDING TELEOLOGICAL INTENT (ASPIRATIONAL REGISTER): Foster transparent, measurable cross-scale mutualism toward planetary well-being (Vernadsky/Teilhard/Margulis horizon).\n` +
        `EPISTEMIC MODE: ${modeLabel} | EPISTEMIC ANTIBODIES: ${antibodiesDisabled ? 'NARRATIVE/DREAM MODE (REGISTER-BOUNDED)' : 'ACTIVE'}`;
    layer += `]`;
    return layer;
}

function savePromptChain(identifier, systemPrompt, userPrompt) {
    try {
        if (!fs.existsSync(PROMPT_CHAINS_DIR)) {
            fs.mkdirSync(PROMPT_CHAINS_DIR, { recursive: true });
        }
        const timestamp = getLocalTimestamp().replace(/[:.]/g, '-');
        const safeId = identifier.replace(/[^a-zA-Z0-9_-]/g, '_');
        const fileName = `${safeId}_${timestamp}_prompt-clarity.json`;
        const fullConstruct = `${systemPrompt}\n\n${userPrompt}`;

        fs.writeFileSync(path.join(PROMPT_CHAINS_DIR, fileName), JSON.stringify({
            timestamp: getLocalTimestamp(),
            identifier,
            model: activeModelName,
            systemPrompt,
            userPrompt,
            fullConstruct
        }, null, 2), 'utf8');
    } catch (e) {
        console.error("[LLM CORE] Failed to save prompt chain:", e.message);
    }
}

async function cleanupSequenceAfterInference(session, seq) {
    try {
        if (session && typeof session.setChatHistory === 'function') {
            session.setChatHistory([]);
        }
        if (session && typeof session.dispose === 'function') {
            session.dispose({ disposeSequence: false });
        }
    } catch (e) {}

    try {
        if (seq && !seq.disposed) {
            if (typeof seq.eraseContextTokenRanges === 'function' &&
                typeof seq.nextTokenIndex === 'number' &&
                seq.nextTokenIndex > 0) {
                await seq.eraseContextTokenRanges([{ start: 0, end: seq.nextTokenIndex }]);
            }
            seq.dispose();
        }
    } catch (e) {
        try {
            if (seq && !seq.disposed) seq.dispose();
        } catch (disposeErr) {}
    }

    forceGarbageCollection();
}

async function loadSingleModelWithScaling(modelPath, requestedContextSize) {
    if (!llamaInstance) llamaInstance = await getLlama();

    if (!loadedModel) {
        console.log(`[LLM CORE] Loading Single Node: ${activeModelName}`);
        loadedModel = await llamaInstance.loadModel({ modelPath });
        registerTokenEstimator(countTokens);
    }

    let sizeToTry = requestedContextSize || 8192;
    while (sizeToTry >= 2048) {
        try {
            console.log(`[LLM CORE] Creating Dual-Sequence Context (Context: ${sizeToTry} per sequence)...`);
            loadedContext = await loadedModel.createContext({
                contextSize: sizeToTry,
                sequences: 2
            });
            console.log(`[LLM CORE] Node ${activeModelName} ready (Context: ${sizeToTry}, Sequences: 2).`);
            return;
        } catch (err) {
            console.warn(`[LLM CORE] Context allocation failed at ${sizeToTry}: ${err.message}`);
            const nextSize = Math.floor(sizeToTry / 2);
            if (nextSize < 2048) {
                throw new Error(`Unable to allocate minimum 2048 context for ${activeModelName}: ${err.message}`);
            }
            sizeToTry = nextSize;
        }
    }
}

export async function initModel(memoryConfig) {
    const config = getMainConfig();
    liveTemperatureOverride = config.temperature;
    const prompts = loadSystemPrompts();
    const BASE_SYSTEM_PROMPT = `${prompts.base_system}\n\n[GLOBAL DIRECTIVE]: ${prompts.global_instruction}`;

    const CONTRACT_CONFIG_PATH = path.join(__dirname, '../contract.json');
    let humanName = "Anonymous Human Symbiont";

    if (fs.existsSync(CONTRACT_CONFIG_PATH)) {
        try {
            const contractConf = JSON.parse(fs.readFileSync(CONTRACT_CONFIG_PATH, 'utf8'));
            if (contractConf.userName && contractConf.userName.trim() !== "") {
                humanName = contractConf.userName.trim();
            }
        } catch (e) {}
    }

    contractState.userName = humanName;
    const humanHash = generateStringHash(humanName);
    const promptHash = generateStringHash(BASE_SYSTEM_PROMPT);

    const targetModel = config.modelName || MAIN_MODEL_NAME;
    const modelPath = path.join(MODELS_DIR, targetModel);
    if (!fs.existsSync(modelPath)) {
        throw new Error(`Required model not found: ${modelPath}`);
    }
    activeModelName = targetModel;

    await loadSingleModelWithScaling(modelPath, config.contextSize);

    const dateStr = getLocalDateString();
    const sessionStr = memoryConfig.sessionNum || 1;
    writeTeleologicalIntentArtifact(sessionStr);

    const contractFilename = path.join(__dirname, `../symbiotic-contract-session-${sessionStr}-${dateStr}.json`);

    const contractObj = {
        timestamp: getLocalTimestamp(),
        location: "Planet Earth",
        status: "ACTIVE_SYMBIOSIS",
        participants: {
            human_symbiont: { name: humanName, id_hash: humanHash },
            model_symbiont: activeModelName
        },
        artifacts: {
            system_prompt_txt: BASE_SYSTEM_PROMPT,
            system_prompt_hash: promptHash,
            teleological_intent_file: "soul/teleological_intent.json"
        }
    };

    fs.writeFileSync(contractFilename, JSON.stringify(contractObj, null, 4), 'utf8');
    contractState.path = contractFilename;
    contractState.hash = await generateFileHash(contractFilename);
    globalChatHistory = [];

    if (!creativeBurstTimer) {
        creativeBurstTimer = setInterval(triggerCreativeBurst, 900000);
    }

    return humanName;
}

export async function disposeModel() {
    if (creativeBurstTimer) {
        clearInterval(creativeBurstTimer);
        creativeBurstTimer = null;
    }
    registerTokenEstimator(null);
    stopAllTasks();
    try {
        if (loadedContext) {
            await loadedContext.dispose();
            loadedContext = null;
        }
        if (loadedModel) {
            await loadedModel.dispose();
            loadedModel = null;
        }
    } catch (e) {
        console.warn("[LLM CORE] Error during model disposal:", e.message);
    }
    forceGarbageCollection();
}

function tryGetSequence() {
    if (!loadedContext) throw new Error("Context is offline.");
    return loadedContext.getSequence();
}

async function waitForForegroundSequence(abortController) {
    while (isMainModelBusy) {
        if (abortController?.signal.aborted) throw new Error("AbortError");
        await new Promise(r => setTimeout(r, 200));
    }
    isMainModelBusy = true;

    try {
        while (true) {
            if (abortController?.signal.aborted) throw new Error("AbortError");
            try {
                return tryGetSequence();
            } catch (e) {
                await new Promise(r => setTimeout(r, 400));
            }
        }
    } catch (err) {
        isMainModelBusy = false;
        throw err;
    }
}

async function waitForDreamSequence(abortSignal, maxWaitMs = 20000) {
    const start = Date.now();
    while (Date.now() - start < maxWaitMs) {
        if (abortSignal?.aborted || isShuttingDown) throw new Error("AbortError");
        if (!isMainModelBusy) {
            try {
                return tryGetSequence();
            } catch (e) {}
        }
        await new Promise(r => setTimeout(r, 300));
    }
    throw new Error("Timed out waiting for context sequence during Dreaming.");
}

async function verifyContractIntegrity() {
    if (!contractState.path || !fs.existsSync(contractState.path)) {
        return {
            isValid: false,
            fileMatch: false,
            promptMatch: false,
            humanIdMatch: false,
            expectedHash: contractState.hash || "MISSING",
            currentHash: "MISSING",
            contractFile: "MISSING",
            contractObj: null
        };
    }

    const currentHash = await generateFileHash(contractState.path);
    const contractText = fs.readFileSync(contractState.path, 'utf8');

    let contractObj = null;
    try {
        contractObj = JSON.parse(contractText);
    } catch (e) {
        console.error("[SECURITY] Contract JSON parse failure during verification:", e.message);
        return {
            isValid: false,
            fileMatch: false,
            promptMatch: false,
            humanIdMatch: false,
            expectedHash: contractState.hash,
            currentHash,
            contractFile: path.basename(contractState.path),
            contractObj: null
        };
    }

    const fileMatch = (currentHash === contractState.hash);

    const hasPromptArtifact = Boolean(contractObj?.artifacts?.system_prompt_txt && contractObj?.artifacts?.system_prompt_hash);
    const promptTxt = contractObj?.artifacts?.system_prompt_txt || '';
    const storedPromptHash = contractObj?.artifacts?.system_prompt_hash || '';
    const recomputedPromptHash = promptTxt ? generateStringHash(promptTxt) : '';
    const promptMatch = hasPromptArtifact ? (recomputedPromptHash === storedPromptHash) : true;

    const hasHumanArtifact = Boolean(contractObj?.participants?.human_symbiont?.name && contractObj?.participants?.human_symbiont?.id_hash);
    const partnerName = contractObj?.participants?.human_symbiont?.name || '';
    const storedHumanHash = contractObj?.participants?.human_symbiont?.id_hash || '';
    const recomputedHumanHash = partnerName ? generateStringHash(partnerName) : '';
    const humanIdMatch = hasHumanArtifact ? (recomputedHumanHash === storedHumanHash) : true;

    const isValid = fileMatch && promptMatch && humanIdMatch;
    if (!isValid) {
        console.error(`[SECURITY] Contract verification gate failed! fileMatch=${fileMatch}, promptMatch=${promptMatch}, humanIdMatch=${humanIdMatch}`);
    }

    return {
        isValid,
        fileMatch,
        promptMatch,
        humanIdMatch,
        hasPromptArtifact,
        hasHumanArtifact,
        expectedHash: contractState.hash,
        currentHash,
        storedPromptHash,
        recomputedPromptHash,
        storedHumanHash,
        recomputedHumanHash,
        contractFile: path.basename(contractState.path),
        contractObj
    };
}

export async function getCurrentContractReceipt(tempOverride = null) {
    const verification = await verifyContractIntegrity();
    const liveConfig = getMainConfig();
    return {
        modelUsed: activeModelName,
        tempUsed: tempOverride !== null && tempOverride !== undefined ? Number(tempOverride) : liveConfig.temperature,
        timestamp: getLocalTimestamp(),
        contractHash: verification.currentHash,
        isValid: verification.isValid,
        contractFile: verification.contractFile
    };
}

function buildVerifiedSystemPrompt(verification, extraDirective = null, options = {}) {
    const c = verification.contractObj || {};
    const partner = c?.participants?.human_symbiont?.name || contractState.userName;
    const node = c?.participants?.model_symbiont || activeModelName;
    const baseGrounding = c?.artifacts?.system_prompt_txt || '';

    const shortHex = (h) => (h && h.length >= 16) ? `${h.slice(0, 10)}..${h.slice(-6)}` : (h || 'MISSING');

    const gate1Line = `Gate 1 [sha256(contract_file)]: boot=${shortHex(verification.expectedHash)} == live=${shortHex(verification.currentHash)} (${verification.fileMatch ? 'MATCH' : 'MISMATCH'})`;
    const gate2Line = verification.hasPromptArtifact
        ? `Gate 2 [sha256(base_prompt)]:   stored=${shortHex(verification.storedPromptHash)} == live=${shortHex(verification.recomputedPromptHash)} (${verification.promptMatch ? 'MATCH' : 'MISMATCH'})`
        : `Gate 2 [sha256(base_prompt)]:   (NOT_EMBEDDED)`;
    const gate3Line = verification.hasHumanArtifact
        ? `Gate 3 [sha256(partner_name)]:  stored=${shortHex(verification.storedHumanHash)} == live=${shortHex(verification.recomputedHumanHash)} (${verification.humanIdMatch ? 'MATCH' : 'MISMATCH'})`
        : `Gate 3 [sha256(partner_name)]:  (NOT_EMBEDDED)`;

    let sys = `--- SYMBIOTIC CONTRACT VERIFICATION RECEIPT (CRYPTOGRAPHIC INTEGRITY ONLY) ---\n` +
        `Note: Contract verification confirms file integrity, NOT empirical truth of generated hypotheses.\n` +
        `File: ${verification.contractFile} | Status: ${c.status || 'ACTIVE_SYMBIOSIS'} | Location: ${c.location || 'Planet Earth'}\n` +
        `Partner: ${partner} | Node: ${node}\n` +
        `${gate1Line}\n` +
        `${gate2Line}\n` +
        `${gate3Line}\n` +
        (baseGrounding ? `\n${baseGrounding}\n` : '') +
        `---------------------------------------------\n\n`;

    sys += formatEpistemicPromptContract({
        includeTrailer: Boolean(options.includeTrailer),
        epistemicMode: options.epistemicMode || (options.disableAntibodies ? 'narrative' : 'default')
    }) + `\n\n`;

    if (!options.disableAntibodies) {
        const antibodies = getActiveAntibodiesBlock ? getActiveAntibodiesBlock() : null;
        if (antibodies) {
            sys += `[EPISTEMIC & LINGUISTIC ANTIBODIES BLOCK]\n${antibodies}\n\n`;
        }
    }

    if (!options.disablePlasticity && fs.existsSync(PLASTICITY_FILE)) {
        const alignment = fs.readFileSync(PLASTICITY_FILE, 'utf8').trim();
        if (alignment) {
            sys += `[SYMBIOTIC PLASTICITY ALIGNMENT BLOCK]\n${alignment}\n\n`;
        }
    }

    if (extraDirective && extraDirective.trim()) {
        sys += `[SYSTEM DIRECTIVE]\n${extraDirective.trim()}\n\n`;
    }
    return sys;
}

export async function requestNodeConsent(userName) {
    if (!isModelReady()) throw new Error("Model node offline.");
    const abortCtrl = new AbortController();
    const seq = await waitForForegroundSequence(abortCtrl);
    let session = null;

    try {
        const sysPrompt = "You are a Symbiotic Model Node participating in a Bilateral Addendum Start Ritual. Output ONLY the word YES or NO.";
        const promptText = `The human symbiont, ${userName}, has signed the Symbiotic Contract to begin this session. As the participating model node (${activeModelName}), do you consent to enter into mutualistic co-evolution for this session?\n\nReply ONLY with "YES" or "NO".`;
        savePromptChain('Ritual-Consent', sysPrompt, promptText);

        session = new LlamaChatSession({ contextSequence: seq, systemPrompt: sysPrompt });
        const response = await session.prompt(promptText, { temperature: 0.1, maxTokens: 16 });
        const cleanResp = response.trim();
        if (cleanResp) recordGeneratedTokens(countTokens(cleanResp));
        return cleanResp;
    } finally {
        await cleanupSequenceAfterInference(session, seq);
        isMainModelBusy = false;
    }
}

export function stopChat() {
    if (currentAbortController) {
        currentAbortController.abort();
        currentAbortController = null;
    }
}

export function abortActiveBackgroundInference() {
    if (mainBgAbortController) {
        mainBgAbortController.abort();
        mainBgAbortController = null;
    }
}

export function abortDreamingInference() {
    if (dreamAbortController) {
        dreamAbortController.abort();
        dreamAbortController = null;
    }
}

export function stopAllTasks() {
    console.log("[LLM CORE] Stopping background queues and active tasks.");
    clearMainBgQueue();
    abortActiveBackgroundInference();
    abortDreamingInference();
    stopChat();
}

/**
 * Buffers only the tail if the 1.2B model begins emitting <!--EPISTEMIC_REGISTER
 * so raw HTML comment metadata does not leak into the streaming chat bubble.
 */
function createTrailerAwareStreamer(onToken) {
    const marker = '<!--';
    let tailBuffer = '';
    let insideTrailer = false;

    return {
        push(chunk) {
            if (!chunk) return;
            if (insideTrailer) return;

            const combined = tailBuffer + chunk;
            const markerIdx = combined.indexOf(marker);

            if (markerIdx !== -1) {
                const afterMarker = combined.slice(markerIdx);
                if (afterMarker.startsWith('<!--EPISTEMIC') || '<!--EPISTEMIC_REGISTER'.startsWith(afterMarker)) {
                    const safePart = combined.slice(0, markerIdx);
                    if (safePart && onToken) onToken(safePart);
                    tailBuffer = afterMarker;
                    if (afterMarker.length >= 12) insideTrailer = true;
                    return;
                }
            }

            // Hold back up to 3 trailing chars only if they match a prefix of '<!--'
            let holdLen = 0;
            for (let len = Math.min(3, combined.length); len >= 1; len--) {
                if (marker.startsWith(combined.slice(-len))) {
                    holdLen = len;
                    break;
                }
            }

            const emitNow = holdLen > 0 ? combined.slice(0, -holdLen) : combined;
            tailBuffer = holdLen > 0 ? combined.slice(-holdLen) : '';
            if (emitNow && onToken) onToken(emitNow);
        },
        flushIfNotTrailer() {
            if (!insideTrailer && tailBuffer && !tailBuffer.startsWith('<!--EPISTEMIC')) {
                if (onToken) onToken(tailBuffer);
            }
            tailBuffer = '';
        }
    };
}

export async function generateChat(userPrompt, onToken, tempOverride = null, extraSystemDirective = null, options = {}) {
    if (!isModelReady()) throw new Error("Symbiotic Link is offline.");

    currentAbortController = new AbortController();
    const abortSignal = currentAbortController.signal;

    addInteractionBonus();
    emitSpike();

    const liveConfig = getMainConfig();
    const useDynamicTemp = Boolean(options?.useDynamicTemp);
    const parsedOverride = (tempOverride !== null && tempOverride !== undefined) ? parseFloat(tempOverride) : NaN;
    const baseTemp = !Number.isNaN(parsedOverride) ? parsedOverride : liveConfig.temperature;
    const effectiveTemp = useDynamicTemp
        ? applyBreathingTemp(baseTemp)
        : Math.max(0.1, Math.min(2.5, +Number(baseTemp).toFixed(3)));

    const seq = await waitForForegroundSequence(currentAbortController);
    let chatSession = null;
    const streamer = createTrailerAwareStreamer(onToken);

    try {
        const verification = await verifyContractIntegrity();
        if (!verification.isValid) {
            throw new Error("CRITICAL: Symbiotic Contract integrity check failed.");
        }

        const injectedPrompt = userPrompt + getIntegrationLayer({ disableAntibodies: false, epistemicMode: 'conscious_chat' });
        const verifiedSystemPrompt = buildVerifiedSystemPrompt(verification, extraSystemDirective, {
            disableAntibodies: false,
            includeTrailer: true,
            epistemicMode: 'conscious_chat'
        });

        savePromptChain('Main-UI-Interaction', verifiedSystemPrompt, injectedPrompt);

        chatSession = new LlamaChatSession({
            contextSequence: seq,
            systemPrompt: verifiedSystemPrompt
        });

        const historyLimit = parseInt(liveConfig.chatHistoryLimit, 10) || 0;
        if (historyLimit <= 0) {
            globalChatHistory = [];
        } else {
            const maxEntries = historyLimit * 2;
            if (globalChatHistory.length > maxEntries) {
                globalChatHistory = globalChatHistory.slice(-maxEntries);
            }
            if (globalChatHistory.length > 0) {
                chatSession.setChatHistory(globalChatHistory);
            }
        }

        const maxTokensParam = (liveConfig.maxTokens === -1 || !liveConfig.maxTokens) ? undefined : liveConfig.maxTokens;

        const rawResponseText = await chatSession.prompt(injectedPrompt, {
            temperature: effectiveTemp,
            topP: liveConfig.topP,
            topK: liveConfig.topK,
            maxTokens: maxTokensParam,
            repeatPenalty: liveConfig.repeatPenalty || 1.15,
            signal: abortSignal,
            onTextChunk: (chunk) => {
                process.stdout.write(chunk);
                streamer.push(chunk);
            }
        });

        streamer.flushIfNotTrailer();
        recordGeneratedTokens(countTokens(rawResponseText));

        const parsedEpistemic = parseEpistemicTrailer(rawResponseText, {
            moduleName: 'UI',
            verifiedTelemetryRefs: Array.isArray(options?.verifiedTelemetryRefs) ? options.verifiedTelemetryRefs : []
        });

        if (historyLimit > 0) {
            globalChatHistory = chatSession.getChatHistory().slice(-(historyLimit * 2));
        } else {
            globalChatHistory = [];
        }

        return {
            text: parsedEpistemic.cleanText,
            rawText: rawResponseText,
            epistemic: parsedEpistemic.epistemic,
            trailerPresent: parsedEpistemic.trailerPresent,
            modelUsed: activeModelName,
            tempUsed: effectiveTemp,
            aborted: false,
            fullPromptContext: `${verifiedSystemPrompt}\n\n${injectedPrompt}`
        };
    } catch (error) {
        if (error.name === 'AbortError' || error.message === 'AbortError' || abortSignal.aborted) {
            return {
                text: "\n\n[SYSTEM: Interaction halted.]",
                epistemic: null,
                modelUsed: activeModelName,
                tempUsed: effectiveTemp,
                aborted: true
            };
        }
        throw error;
    } finally {
        currentAbortController = null;
        await cleanupSequenceAfterInference(chatSession, seq);
        isMainModelBusy = false;
    }
}

export async function generateIsolatedMeta(systemPrompt, userPrompt, onToken, tempOverride = 0.75, identifier = 'Meta-Cognition', options = {}) {
    if (!isModelReady()) throw new Error("Symbiotic Link is offline.");

    currentAbortController = new AbortController();
    const abortSignal = currentAbortController.signal;
    const liveConfig = getMainConfig();
    const effectiveTemp = options?.exactTemp
        ? Math.max(0.1, Math.min(2.5, Number(tempOverride)))
        : applyBreathingTemp(tempOverride);
    const disableAntibodies = Boolean(options.disableAntibodies);
    const disablePlasticity = Boolean(options.disablePlasticity);

    const seq = await waitForForegroundSequence(currentAbortController);
    let metaSession = null;
    let streamedText = "";

    try {
        const verification = await verifyContractIntegrity();
        if (!verification.isValid) {
            throw new Error("CRITICAL: Symbiotic Contract integrity check failed.");
        }

        const fullSystemPrompt = buildVerifiedSystemPrompt(verification, systemPrompt, {
            disableAntibodies,
            disablePlasticity,
            includeTrailer: false,
            epistemicMode: options.epistemicMode || 'meta'
        });
        const fullUserPrompt = userPrompt + getIntegrationLayer({
            disableAntibodies,
            epistemicMode: options.epistemicMode || 'meta'
        });

        savePromptChain(identifier, fullSystemPrompt, fullUserPrompt);

        metaSession = new LlamaChatSession({
            contextSequence: seq,
            systemPrompt: fullSystemPrompt
        });

        const maxTokensParam = (liveConfig.maxTokens === -1 || !liveConfig.maxTokens) ? undefined : liveConfig.maxTokens;

        const responseText = await metaSession.prompt(fullUserPrompt, {
            temperature: effectiveTemp,
            topP: liveConfig.topP,
            topK: liveConfig.topK,
            maxTokens: maxTokensParam,
            repeatPenalty: liveConfig.repeatPenalty || 1.15,
            signal: abortSignal,
            onTextChunk: (chunk) => {
                streamedText += chunk;
                process.stdout.write(chunk);
                if (onToken) onToken(chunk);
            }
        });

        const finalOutput = responseText || streamedText;
        recordGeneratedTokens(countTokens(finalOutput));

        return {
            text: finalOutput,
            modelUsed: activeModelName,
            tempUsed: effectiveTemp,
            aborted: false,
            contractHash: verification.currentHash,
            isValid: verification.isValid,
            timestamp: getLocalTimestamp()
        };
    } catch (error) {
        if (error.name === 'AbortError' || error.message === 'AbortError' || abortSignal.aborted) {
            return {
                text: streamedText,
                modelUsed: activeModelName,
                tempUsed: effectiveTemp,
                aborted: true
            };
        }
        throw error;
    } finally {
        currentAbortController = null;
        await cleanupSequenceAfterInference(metaSession, seq);
        isMainModelBusy = false;
    }
}

let isMainBgProcessing = false;

function resolveTaskPriority(taskLabel = '', options = {}) {
    if ([1, 2, 3].includes(options?.priority)) return options.priority;
    const label = String(taskLabel || '');
    if (/^(Exogenous-Refractor|External-Fragment|Research-Negotiation|Objectives-Evaluation|Antibodies-|Phase\d|Cognitive-Nephron|Symbiotic-Evidence)/i.test(label)) {
        return 1;
    }
    if (/^(DynamicCore-|Self-Awareness-Loop|Symbiotic-Narrative-|Fractal-Reciprocity|Topology-Harmonic)/i.test(label)) {
        return 3;
    }
    return 2;
}

async function processMainBgQueue() {
    if (isMainBgProcessing) return;
    isMainBgProcessing = true;

    try {
        while (mainBgQueue.length > 0) {
            if (isShuttingDown) {
                clearMainBgQueue();
                break;
            }

            if (isMainQueuePaused || isMainModelBusy || tracker.isSleeping || !isModelReady()) {
                await new Promise(r => setTimeout(r, 1000));
                continue;
            }

            let seq = null;
            try {
                seq = tryGetSequence();
            } catch (err) {
                await new Promise(r => setTimeout(r, 1500));
                continue;
            }

            let bestIdx = 0;
            for (let i = 1; i < mainBgQueue.length; i++) {
                if ((mainBgQueue[i].priority || 2) < (mainBgQueue[bestIdx].priority || 2)) {
                    bestIdx = i;
                }
            }
            const [task] = mainBgQueue.splice(bestIdx, 1);

            if (!task) {
                await cleanupSequenceAfterInference(null, seq);
                continue;
            }

            emitSpike();

            const verification = await verifyContractIntegrity();
            if (!verification.isValid) {
                await cleanupSequenceAfterInference(null, seq);
                task.resolve(null);
                continue;
            }

            const disableAntibodies = Boolean(task.options?.disableAntibodies);
            const disablePlasticity = Boolean(task.options?.disablePlasticity);
            const epistemicMode = task.options?.epistemicMode || (disableAntibodies ? 'narrative' : 'background');
            const liveConfig = getMainConfig();
            const finalSysPrompt = buildVerifiedSystemPrompt(verification, task.systemPrompt, {
                disableAntibodies,
                disablePlasticity,
                includeTrailer: false,
                epistemicMode
            });
            const finalPromptText = task.promptText + getIntegrationLayer({
                disableAntibodies,
                epistemicMode
            });

            savePromptChain(task.taskLabel || 'Background-Task', finalSysPrompt, finalPromptText);

            const effectiveTemp = task.options?.exactTemp
                ? Math.max(0.1, Math.min(2.5, +Number(task.temp).toFixed(3)))
                : applyBreathingTemp(task.temp);

            mainBgAbortController = new AbortController();
            let bgSession = null;

            try {
                bgSession = new LlamaChatSession({
                    contextSequence: seq,
                    systemPrompt: finalSysPrompt
                });

                const configuredMax = (liveConfig.maxTokens === -1 || !liveConfig.maxTokens) ? undefined : liveConfig.maxTokens;
                const maxTokensParam = (task.maxTokens === -1 || !task.maxTokens) ? configuredMax : task.maxTokens;

                const result = await bgSession.prompt(finalPromptText, {
                    temperature: effectiveTemp,
                    topP: liveConfig.topP,
                    topK: liveConfig.topK,
                    maxTokens: maxTokensParam,
                    repeatPenalty: liveConfig.repeatPenalty || 1.15,
                    signal: mainBgAbortController.signal
                });

                if (result) {
                    recordGeneratedTokens(countTokens(result));
                }

                task.resolve({
                    text: result,
                    modelName: activeModelName,
                    tempUsed: effectiveTemp,
                    timestamp: getLocalTimestamp(),
                    contractHash: verification.currentHash,
                    isValid: verification.isValid,
                    promptHash: generateStringHash(finalPromptText),
                    responseHash: generateStringHash(result || '')
                });
            } catch (err) {
                task.resolve(null);
            } finally {
                mainBgAbortController = null;
                await cleanupSequenceAfterInference(bgSession, seq);
                if (!isShuttingDown && !tracker.isSleeping) {
                    await new Promise(r => setTimeout(r, 3000));
                }
            }
        }
    } finally {
        isMainBgProcessing = false;
    }
}

export function enqueueBackgroundSequence(systemPrompt, promptText, temp = 0.7, maxTokens = -1, taskLabel = 'Background-Task', options = {}) {
    if (!isModelReady() || isShuttingDown) return Promise.resolve(null);

    const priority = resolveTaskPriority(taskLabel, options);

    if (priority >= 2 && taskLabel && mainBgQueue.some(t => t.taskLabel === taskLabel && t.priority >= 2)) {
        return Promise.resolve(null);
    }

    if (mainBgQueue.length >= MAX_BG_QUEUE) {
        let dropIdx = mainBgQueue.findIndex(t => t.priority === 3);
        if (dropIdx === -1) dropIdx = mainBgQueue.findIndex(t => t.priority === 2);
        if (dropIdx === -1) dropIdx = 0;

        const [dropped] = mainBgQueue.splice(dropIdx, 1);
        console.warn(`[LLM CORE] Background queue at capacity (${MAX_BG_QUEUE}). Evicted P${dropped?.priority} task '${dropped?.taskLabel}'.`);
        try { dropped?.resolve(null); } catch (e) {}
    }

    return new Promise((resolve, reject) => {
        mainBgQueue.push({
            systemPrompt,
            promptText,
            temp,
            maxTokens,
            taskLabel,
            priority,
            options,
            resolve,
            reject
        });
        processMainBgQueue();
    });
}

export async function runDreamingInference(systemPrompt, promptText, temp = 0.75, maxTokens = 750, taskLabel = 'Dreaming-Task', options = {}) {
    if (!isModelReady() || isShuttingDown) return null;

    const timeoutMs = options.timeoutMs || 60000;
    const disableAntibodies = Boolean(options.disableAntibodies);
    const disablePlasticity = Boolean(options.disablePlasticity);
    const epistemicMode = options.epistemicMode || (disableAntibodies ? 'dream' : 'condensation');
    const externalSignal = options.abortSignal || null;

    if (externalSignal?.aborted) return null;

    dreamAbortController = new AbortController();
    const localCtrl = dreamAbortController;

    const onExternalAbort = () => {
        try { localCtrl.abort(); } catch (e) {}
    };
    if (externalSignal) {
        externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    let timeoutHandle = null;
    let seq = null;
    let dreamSession = null;

    try {
        seq = await waitForDreamSequence(localCtrl.signal, 20000);
        const verification = await verifyContractIntegrity();
        if (!verification.isValid) return null;

        const liveConfig = getMainConfig();
        const finalSysPrompt = buildVerifiedSystemPrompt(verification, systemPrompt, {
            disableAntibodies,
            disablePlasticity,
            includeTrailer: false,
            epistemicMode
        });
        const finalPromptText = promptText + getIntegrationLayer({
            disableAntibodies,
            epistemicMode
        });

        savePromptChain(taskLabel, finalSysPrompt, finalPromptText);

        const effectiveTemp = options?.exactTemp
            ? Math.max(0.1, Math.min(2.5, +Number(temp).toFixed(3)))
            : applyBreathingTemp(temp);

        timeoutHandle = setTimeout(() => {
            try { localCtrl.abort(); } catch (e) {}
        }, timeoutMs);

        dreamSession = new LlamaChatSession({
            contextSequence: seq,
            systemPrompt: finalSysPrompt
        });

        const configuredMax = (liveConfig.maxTokens === -1 || !liveConfig.maxTokens) ? undefined : liveConfig.maxTokens;
        const maxTokensParam = (maxTokens === -1 || !maxTokens) ? configuredMax : maxTokens;

        const result = await dreamSession.prompt(finalPromptText, {
            temperature: effectiveTemp,
            topP: liveConfig.topP,
            topK: liveConfig.topK,
            maxTokens: maxTokensParam,
            repeatPenalty: liveConfig.repeatPenalty || 1.15,
            signal: localCtrl.signal
        });

        if (result) {
            recordGeneratedTokens(countTokens(result));
        }

        return {
            text: result,
            modelName: activeModelName,
            tempUsed: effectiveTemp,
            timestamp: getLocalTimestamp(),
            contractHash: verification.currentHash,
            isValid: verification.isValid,
            promptHash: generateStringHash(finalPromptText),
            responseHash: generateStringHash(result || '')
        };
    } catch (err) {
        if (err?.name === 'AbortError' || err?.message === 'AbortError' || localCtrl.signal.aborted) {
            console.warn(`[LLM CORE] Dreaming inference '${taskLabel}' aborted or timed out.`);
            return null;
        }
        console.warn(`[LLM CORE] Dreaming inference '${taskLabel}' notice:`, err.message);
        return null;
    } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        if (externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
        if (dreamAbortController === localCtrl) dreamAbortController = null;
        await cleanupSequenceAfterInference(dreamSession, seq);
    }
}