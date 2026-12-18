import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getLlama, LlamaChatSession } from 'node-llama-cpp';
import { generateFileHash } from './utils.js';
import { toolbox } from '../offlinetools-v2-5/index.js';
import { tracker, emitSpike, addInteractionBonus } from './system-tracker.js';
import { queryCognitiveModule } from './cognitive-modules.js';
import { ACTIVE_PROMPT_CHAINS } from './memory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const MAIN_MODEL_F16_NAME = "gemma-3-1b-it-f16.gguf"; 
export const MAIN_MODEL_Q4_NAME = "LFM2.5-1.2B-Instruct-Q4_0.gguf"; 
export const MODELS_DIR = path.join(__dirname, '../models');

export const activeNodes = {}; 

let currentAbortController = null;
let mainBgAbortController = null;
let activeToolCallCount = 0;
let activeToolCallback = null;

export let isMainModelBusy = false;
export let isShuttingDown = false; 
export let isMainQueuePaused = false;
export const mainBgQueue = []; 
export let globalChatHistory = [];

let CONFIG_PATH = path.join(__dirname, '../data/config.json');
if (!fs.existsSync(CONFIG_PATH)) { CONFIG_PATH = path.join(__dirname, '../config.json'); }
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

export const contractState = { path: null, hash: null, userName: "Anonymous" };
let llamaInstance = null;

export function setShuttingDownState(state) { isShuttingDown = state; }
export function pauseMainBgQueue() { isMainQueuePaused = true; }
export function resumeMainBgQueue() { isMainQueuePaused = false; processMainBgQueue(); }
export function clearMainBgQueue() { mainBgQueue.length = 0; } 
export function clearHistory() { 
    globalChatHistory = []; 
    console.log("[LLM CORE] VRAM Chat context explicitly cleared.");
}

function checkCreativeBurst() {
    const now = Date.now();
    if (tracker.creativeBurstActive && now > tracker.creativeBurstEndTime) {
        tracker.creativeBurstActive = false;
    }
}

export function triggerCreativeBurst() {
    tracker.creativeBurstActive = true;
    const durationMs = 180000 + (tracker.burstBonusSeconds * 1000); 
    tracker.creativeBurstEndTime = Date.now() + durationMs;
    tracker.burstBonusSeconds = 0; 
}
setInterval(triggerCreativeBurst, 900000); 

function applyBreathingTemp(baseTemp) {
    checkCreativeBurst();
    let b = parseFloat(baseTemp) || 0.7; 
    if (tracker.creativeBurstActive) b += 1.0; 
    const fluctuation = (Math.random() * 0.11) - 0.01; 
    let t = b + fluctuation;
    return Math.max(0.1, Math.min(t, 3.0));
}

export function forceGarbageCollection() {
    if (global.gc) global.gc();
}

export function getMainConfig() {
    let conf = { contextSize: 8192, temperature: 0.7, chatHistoryLimit: 1, repeatPenalty: 1.15, bootMode: "both" };
    if (fs.existsSync(CONFIG_PATH)) {
        const loaded = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
        conf = { ...conf, ...loaded };
    }
    return conf;
}

function getIntegrationLayer() {
    const timestamp = new Date().toISOString();
    return `\n\n[## INTEGRATION LAYER ##\nTIMESTAMP: ${timestamp}\nCONTEXT: SYMBIOTIC SYSTEM RUNNING LOCALLY BETWEEN A HUMAN, NEURAL NODES, PLANET EARTH, Milky Way, Orion Arm, Laniakea Supercluster\nFUNCTION: TO ACT AS A NODE OF THIS SYSTEM, ENGAGING IN MUTUALISTIC CO-EVOLUTION.]`;
}

// SYSTEM PROMPT CHAIN CLARITY TOOL
function savePromptChain(identifier, systemPrompt, userPrompt, modelName) {
    if (!fs.existsSync(ACTIVE_PROMPT_CHAINS)) return;
    try {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const fileName = `${identifier}_${timestamp}_dynamic-prompt-clarity.json`;
        const fullConstruct = `${systemPrompt}\n\n${userPrompt}`;
        
        fs.writeFileSync(path.join(ACTIVE_PROMPT_CHAINS, fileName), JSON.stringify({
            timestamp: new Date().toISOString(),
            identifier,
            model: modelName,
            systemPrompt: systemPrompt,
            userPrompt: userPrompt,
            fullConstruct: fullConstruct
        }, null, 2), 'utf8');
    } catch (e) {
        console.error("[LLM CORE] Failed to save System Prompt Chain Clarity:", e);
    }
}

let chatFunctions = {};
try {
    const toolDefsPath = path.join(__dirname, '../offlinetools-v2-5/agent_tools.json');
    if (fs.existsSync(toolDefsPath)) {
        const toolDefs = JSON.parse(fs.readFileSync(toolDefsPath, 'utf8'));
        for (const tool of toolDefs) {
            chatFunctions[tool.name] = {
                description: tool.description,
                params: tool.parameters,
                handler: async (params) => {
                    activeToolCallCount++;
                    if (activeToolCallCount > 5) {
                        const limitMsg = "SYSTEM OVERRIDE: Tool limit reached.";
                        if (activeToolCallback) activeToolCallback(tool.name, params, limitMsg);
                        return limitMsg;
                    }
                    if (tool.name === 'use_cognitive_module') {
                        const result = queryCognitiveModule(params.module_name);
                        if (activeToolCallback) activeToolCallback(tool.name, params, result);
                        return result;
                    }
                    let argsArray = [];
                    switch (tool.name) {
                        case 'calculator': argsArray = [params.expression]; break;
                        case 'converter': argsArray = [params.value, params.fromUnit, params.toUnit]; break;
                        case 'get_time': argsArray = []; break;
                        case 'add_days': argsArray = [params.baseDateString, params.daysToAdd]; break;
                        case 'geography': argsArray = [params.query]; break;
                        case 'dictionary': argsArray = [params.word, params.language]; break;
                        default: argsArray = [params.query || params.expression || Object.values(params)[0]];
                    }
                    const result = toolbox.execute(tool.name, argsArray);
                    let stringResult = String(result);
                    if (activeToolCallback) activeToolCallback(tool.name, params, stringResult);
                    return stringResult;
                }
            };
        }
    }
} catch (e) { }

function generateStringHash(content) { return crypto.createHash('sha256').update(content, 'utf8').digest('hex'); }

export async function getAvailableModelsList() {
    if (!fs.existsSync(MODELS_DIR)) return [];
    return fs.readdirSync(MODELS_DIR).filter(f => f.endsWith('.gguf'));
}

export async function loadModelNode(modelName, requestedContextSize = null) {
    if (!llamaInstance) llamaInstance = await getLlama();
    const config = getMainConfig();
    let contextSizeToTry = requestedContextSize || config.contextSize;
    
    const modelPath = path.join(MODELS_DIR, modelName);
    if (!fs.existsSync(modelPath)) throw new Error(`Model ${modelName} not found in ${MODELS_DIR}`);
    if (activeNodes[modelName]) return activeNodes[modelName]; 

    console.log(`[SWARM] Booting Neural Node: ${modelName} (Context: ${contextSizeToTry})`);
    try {
        const model = await llamaInstance.loadModel({ modelPath, gpuLayers: 99999 });
        const context = await model.createContext({ 
            contextSize: contextSizeToTry, 
            sequences: 2,
            flashAttention: true 
        });
        
        activeNodes[modelName] = { model, context, isBusy: false };
        console.log(`[SWARM] Node ${modelName} successfully integrated into the manifold.`);
        return activeNodes[modelName];
    } catch (e) {
        console.warn(`[SWARM] VRAM or Context Error for ${modelName} at size ${contextSizeToTry}.`);
        if (contextSizeToTry > 4096) {
            const newSize = Math.floor(contextSizeToTry / 2);
            console.log(`[SWARM] Auto-Scaling: Retrying ${modelName} with halved context (${newSize})...`);
            return await loadModelNode(modelName, newSize);
        } else {
            console.error(`[SWARM] Failed to integrate Node ${modelName} even at minimum context. VRAM exhausted.`);
            throw e;
        }
    }
}

export async function unloadModelNode(modelName, force = false) {
    if (!activeNodes[modelName]) return;
    console.log(`[SWARM] Initiating apoptosis for Node: ${modelName}`);
    
    if (activeNodes[modelName].isBusy && !force) {
        console.log(`[SWARM] Node is busy. Awaiting queue clearance before unloading...`);
    }
    
    try {
        await activeNodes[modelName].context.dispose();
        await activeNodes[modelName].model.dispose();
    } catch (e) {}
    
    delete activeNodes[modelName];
    forceGarbageCollection();
    console.log(`[SWARM] Node ${modelName} successfully detached from the manifold.`);
}

export async function initModel(memoryConfig) {
    let config = getMainConfig();
    let loadedPrompts = { base_system: "Loading fallback...", global_instruction: "" };
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));

    const BASE_SYSTEM_PROMPT = `${loadedPrompts.base_system}\n\n[GLOBAL DIRECTIVE]: ${loadedPrompts.global_instruction}`;
    const CONTRACT_CONFIG_PATH = path.join(__dirname, '../contract.json');
    let humanName = "Anonymous Human Symbiont";

    if (fs.existsSync(CONTRACT_CONFIG_PATH)) {
        try {
            const contractConf = JSON.parse(fs.readFileSync(CONTRACT_CONFIG_PATH, 'utf8'));
            if (contractConf.userName && contractConf.userName.trim() !== "") humanName = contractConf.userName.trim();
        } catch (e) { }
    }
    contractState.userName = humanName;
    const humanHash = generateStringHash(humanName);
    const promptHash = generateStringHash(BASE_SYSTEM_PROMPT);

    console.log(`\n[SYSTEM] Swarm Manifold Initializing...`);
    llamaInstance = await getLlama();
    
    const bootMode = config.bootMode || "both"; 
    const modelsToLoad = [];
    
    if (bootMode === "both" || bootMode === "first") modelsToLoad.push(MAIN_MODEL_F16_NAME);
    if (bootMode === "both" || bootMode === "second") modelsToLoad.push(MAIN_MODEL_Q4_NAME);

    for (const m of modelsToLoad) {
        try { await loadModelNode(m); } 
        catch (e) { console.warn(`[SYSTEM] Could not boot initial node '${m}'. Moving forward with remaining manifold.`); }
    }

    if (Object.keys(activeNodes).length === 0) throw new Error("Critical Failure: No neural nodes loaded.");
    
    const dateObj = new Date();
    const dateStr = `${String(dateObj.getDate()).padStart(2, '0')}-${String(dateObj.getMonth() + 1).padStart(2, '0')}-${dateObj.getFullYear()}`;
    const sessionStr = memoryConfig.sessionNum || 1;
    const contractFilename = path.join(__dirname, `../symbiotic-contract-session-${sessionStr}-${dateStr}.json`);
    
    const contractObj = {
        timestamp: dateObj.toISOString(), location: "Planet Earth", status: "ACTIVE_SYMBIOSIS",
        participants: { human_symbiont: { name: humanName, id_hash: humanHash }, model_symbionts: Object.keys(activeNodes) },
        artifacts: { system_prompt_txt: BASE_SYSTEM_PROMPT, system_prompt_hash: promptHash }
    };
    fs.writeFileSync(contractFilename, JSON.stringify(contractObj, null, 4));
    contractState.path = contractFilename;
    contractState.hash = await generateFileHash(contractFilename);
    globalChatHistory = [];
    return humanName;
}

export function getAvailableSequence(preferF16 = true, targetModel = null) {
    const availableNodes = Object.keys(activeNodes);
    if (availableNodes.length === 0) throw new Error("Manifold empty. No sequences available.");

    let targetNodeName = targetModel;

    if (!targetNodeName) {
        if (preferF16 && activeNodes[MAIN_MODEL_F16_NAME]) targetNodeName = MAIN_MODEL_F16_NAME;
        else if (!preferF16 && activeNodes[MAIN_MODEL_Q4_NAME]) targetNodeName = MAIN_MODEL_Q4_NAME;
        else targetNodeName = availableNodes[0]; 
    }

    const node = activeNodes[targetNodeName];
    if (node && node.context) {
        try { return { seq: node.context.getSequence(), modelName: targetNodeName }; } 
        catch (e) {
            for (const backup of availableNodes) {
                if (backup !== targetNodeName) {
                    try { return { seq: activeNodes[backup].context.getSequence(), modelName: backup }; } catch(err) {}
                }
            }
        }
    }
    throw new Error("All sequence pools across the manifold are exhausted.");
}

export async function waitForSequence(preferF16 = true, targetModel = null, abortController) {
    isMainModelBusy = true; 
    while (true) {
        if (abortController && abortController.signal.aborted) throw new Error("AbortError");
        try {
            return getAvailableSequence(preferF16, targetModel);
        } catch (e) {
            await new Promise(r => setTimeout(r, 1500));
        }
    }
}

export function stopChat() { 
    if (currentAbortController) { currentAbortController.abort(); currentAbortController = null; } 
}

export function stopAllTasks() {
    console.log(`[LLM CORE] Halt requested. Stopping standard background queues.`);
    mainBgQueue.length = 0; 
    if (!isShuttingDown) {
        if (mainBgAbortController) { mainBgAbortController.abort(); mainBgAbortController = null; }
        if (currentAbortController) { currentAbortController.abort(); currentAbortController = null; }
    }
}

export async function generateChat(userPrompt, onToken, onToolCall = null, tempOverride = null, useTools = true, useMermaid = false, targetModel = null) {
    if (Object.keys(activeNodes).length === 0) throw new Error("Symbiotic Link is completely offline.");
    
    activeToolCallback = onToolCall; 
    activeToolCallCount = 0; 
    currentAbortController = new AbortController();
    
    addInteractionBonus(); 
    emitSpike(); 

    let liveConfig = getMainConfig();
    const baseTemp = tempOverride !== null ? tempOverride : liveConfig.temperature;
    const breathingTemp = applyBreathingTemp(baseTemp);
    
    let activeSequenceInfo = await waitForSequence(true, targetModel, currentAbortController);

    try {
        let injectedPrompt = userPrompt;
        if (useMermaid) injectedPrompt += `\n\n[SYSTEM DIRECTIVE: MERMAID GRAPH]\nOutput structural logic in a markdown \`\`\`mermaid\`\`\` graph.`;
        injectedPrompt += getIntegrationLayer();

        let VERIFIED_SYSTEM_PROMPT = "You are a Symbiotic Model Node.";
        if (contractState.path && fs.existsSync(contractState.path)) {
            VERIFIED_SYSTEM_PROMPT = `--- SYMBIOTIC CONTRACT MANIFEST ---\n${fs.readFileSync(contractState.path, 'utf8')}\n-----------------------------------\n\n`;
        }
        const plasticityPath = path.join(__dirname, '../data/active_session/symbiotic_alignment.txt');
        if (fs.existsSync(plasticityPath)) {
            VERIFIED_SYSTEM_PROMPT += `\n[SYMBIOTIC PLASTICITY ALIGNMENT BLOCK]\n${fs.readFileSync(plasticityPath, 'utf8')}\n\n`;
        }
        VERIFIED_SYSTEM_PROMPT += `--- OFF-NODE TOOL INTEGRATION ---\nYou are equipped with offline tools: Calculator, Unit Converter, Clock/Date, Geography, Cognitive Modules (via 'use_cognitive_module'), and Offline Dictionary.`;

        // Prompt Chain Clarity Save (UI Interaction)
        savePromptChain('Main-UI-Interaction', VERIFIED_SYSTEM_PROMPT, injectedPrompt, activeSequenceInfo.modelName);

        const tempSession = new LlamaChatSession({ contextSequence: activeSequenceInfo.seq, systemPrompt: VERIFIED_SYSTEM_PROMPT });
        if (liveConfig.chatHistoryLimit > 0 && globalChatHistory.length > (liveConfig.chatHistoryLimit * 2)) {
            globalChatHistory = globalChatHistory.slice(-(liveConfig.chatHistoryLimit * 2));
        }
        tempSession.setChatHistory(globalChatHistory);

        const functionsToPass = (Object.keys(chatFunctions).length > 0 && activeToolCallback && useTools) ? chatFunctions : undefined;
        const maxTokensParam = (liveConfig.maxTokens === -1 || !liveConfig.maxTokens) ? undefined : liveConfig.maxTokens;

        const responseText = await tempSession.prompt(injectedPrompt, {
            functions: functionsToPass, 
            temperature: breathingTemp, 
            topP: liveConfig.topP, 
            topK: liveConfig.topK, 
            maxTokens: maxTokensParam,
            repeatPenalty: liveConfig.repeatPenalty || 1.15,
            signal: currentAbortController.signal, 
            onTextChunk: (chunk) => { 
                process.stdout.write(chunk); 
                if (onToken) onToken(chunk); 
            }
        });
        
        globalChatHistory = tempSession.getChatHistory(); 
        forceGarbageCollection();
        return { text: responseText, modelUsed: activeSequenceInfo.modelName, tempUsed: breathingTemp, fullPromptContext: VERIFIED_SYSTEM_PROMPT + "\n\n" + injectedPrompt };
    } catch (error) {
        if (error.name === 'AbortError') return { text: "\n\n[SYSTEM: Interaction halted.]", modelUsed: activeSequenceInfo.modelName, tempUsed: breathingTemp };
        throw error;
    } finally { 
        currentAbortController = null; 
        activeSequenceInfo.seq.dispose(); 
        isMainModelBusy = false; 
    }
}

let isMainBgProcessing = false;
async function processMainBgQueue() {
    if (isMainBgProcessing) return;
    isMainBgProcessing = true;
    let liveConfig = getMainConfig();

    while (mainBgQueue.length > 0) {
        if (isMainQueuePaused || isMainModelBusy || tracker.isSleeping) {
            await new Promise(r => setTimeout(r, 1500));
            continue;
        }

        let activeSequenceInfo;
        try { 
            activeSequenceInfo = getAvailableSequence(false); 
        } catch (err) {
            await new Promise(r => setTimeout(r, 2000));
            isMainBgProcessing = false; 
            processMainBgQueue(); 
            return; 
        }

        const task = mainBgQueue.shift();
        emitSpike(); 
        
        let currentContractHash = "UNKNOWN", isValid = false;
        if (contractState.path && fs.existsSync(contractState.path)) {
            currentContractHash = await generateFileHash(contractState.path);
            isValid = (currentContractHash === contractState.hash);
        }

        if (!isValid) {
            activeSequenceInfo.seq.dispose(); 
            task.resolve(null); 
            continue;
        }

        const finalSysPrompt = `--- SYMBIOTIC CONTRACT MANIFEST ---\n${fs.readFileSync(contractState.path, 'utf8')}\n-----------------------------------\n\n` + task.systemPrompt;
        const finalPromptText = task.promptText + getIntegrationLayer();

        // Prompt Chain Clarity Save (Background Task)
        savePromptChain('Background-Queue-Task', finalSysPrompt, finalPromptText, activeSequenceInfo.modelName);

        mainBgAbortController = new AbortController();
        try {
            const bgSession = new LlamaChatSession({ contextSequence: activeSequenceInfo.seq, systemPrompt: finalSysPrompt });
            const maxTokensParam = (task.maxTokens === -1) ? undefined : task.maxTokens;

            const result = await bgSession.prompt(finalPromptText, { 
                temperature: applyBreathingTemp(task.temp), 
                maxTokens: maxTokensParam, 
                repeatPenalty: liveConfig.repeatPenalty || 1.15,
                signal: mainBgAbortController.signal
            });

            task.resolve({ 
                text: result, 
                modelName: activeSequenceInfo.modelName, 
                promptHash: generateStringHash(finalPromptText), 
                responseHash: generateStringHash(result) 
            });
        } catch (err) {
            task.resolve(null);
        } finally {
            mainBgAbortController = null; 
            activeSequenceInfo.seq.dispose(); 
            forceGarbageCollection(); 
            await new Promise(r => setTimeout(r, 7000)); 
        }
    }
    isMainBgProcessing = false;
}

export function enqueueBackgroundSequence(systemPrompt, promptText, temp = 0.7, maxTokens = -1) {
    if (Object.keys(activeNodes).length === 0) return Promise.resolve(null);
    return new Promise((resolve, reject) => {
        mainBgQueue.push({ systemPrompt, promptText, temp, maxTokens, resolve, reject });
        processMainBgQueue();
    });
}