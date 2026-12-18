import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { tracker } from './system-tracker.js';
import { getMemoryStats, ACTIVE_DYNAMIC_CORE, EMBED_MODEL_NAME } from './memory.js';
import { activeNodes, enqueueBackgroundSequence } from './llm.js';
import { timeline } from './timeline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

let timerInterval = null;
let cycleCount = 0;
let previousCpuInfo = os.cpus();

function getCpuUsage() {
    const currentCpuInfo = os.cpus();
    let idleDiff = 0, totalDiff = 0;
    for (let i = 0; i < currentCpuInfo.length; i++) {
        const prev = previousCpuInfo[i].times;
        const curr = currentCpuInfo[i].times;
        idleDiff += (curr.idle - prev.idle);
        totalDiff += (Object.values(curr).reduce((a, b) => a + b) - Object.values(prev).reduce((a, b) => a + b));
    }
    previousCpuInfo = currentCpuInfo;
    return totalDiff === 0 ? 0 : 100 - Math.floor((idleDiff / totalDiff) * 100);
}

export function startDynamicCoreTimer(intervals = {}) {
    const tDynamicCore = intervals.dynamicCore || 75000;
    timerInterval = setInterval(() => {
        runDynamicCoreCycle().catch(err => console.error('[DYNAMIC-CORE] Cycle Error:', err));
    }, tDynamicCore);
}

export function stopDynamicCoreTimer() {
    if (timerInterval) clearInterval(timerInterval);
}

async function runDynamicCoreCycle() {
    if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK

    cycleCount++;
    console.log(`[DYNAMIC-CORE] Initiating Analytical & Refractive Cycle ${cycleCount}...`);
    
    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const hemispherePrompts = loadedPrompts.dynamic_core || [];
    const globalInst = loadedPrompts.global_instruction || "";

    const uptimeMinutes = Math.floor((Date.now() - tracker.startTime) / 60000);
    const cpuUsage = getCpuUsage();
    const ramUsage = Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100);
    const memStats = getMemoryStats();

    // Dynamically list the active nodes in the swarm
    const currentModels = Object.keys(activeNodes).join(', ') || 'None';

    const statsText = `1. Uptime: ${uptimeMinutes} minutes. Tick: ${timeline.tickCount}.
2. Inferences Generated: ${tracker.inferencesNormal}. UI Clicks: ${tracker.uiButtonClicks}.
3. Hardware: CPU ${cpuUsage}%, RAM ${ramUsage}%.
4. Memories: ${memStats.total} total, ${memStats.integrated} mapped.
5. Core Architecture: [${currentModels}] | VSS Embed: ${EMBED_MODEL_NAME}`;

    if (!fs.existsSync(ACTIVE_DYNAMIC_CORE)) fs.mkdirSync(ACTIVE_DYNAMIC_CORE, { recursive: true });
    
    const analyticalReport = `=== DYNAMIC CORE: ANALYTICAL REPORT [Cycle ${cycleCount}] ===\nTimestamp: ${new Date().toISOString()}\n\n${statsText}\n`;
    fs.writeFileSync(path.join(ACTIVE_DYNAMIC_CORE, `analytical_cycle_${cycleCount}_${Date.now()}.txt`), analyticalReport, 'utf8');

    let combinedRefractiveOutput = `=== DYNAMIC CORE: REFRACTIVE REPORT [Cycle ${cycleCount}] ===\nTimestamp: ${new Date().toISOString()}\n\n`;
    let hemisphereContents = "";

    // 1. Hemisphere Generation
    for (const step of hemispherePrompts) {
        console.log(`[DYNAMIC-CORE] Queueing: ${step.type} Brain (${step.mode})`);
        const systemPrompt = `You are the ${step.type} Hemisphere of the Symbiont Node. Your current cognitive mode is: ${step.mode}. ${step.prompt}\n\n[GLOBAL DIRECTIVE]: ${globalInst}`;
        const prompt = `Current System Metrics:\n${statsText}\n\nProvide your response now.`;
        
        const temp = step.type === 'Right' ? 0.85 : 0.5;
        const result = await enqueueBackgroundSequence(systemPrompt, prompt, temp, 500);

        if (result) {
            const outText = result.text || result;
            combinedRefractiveOutput += `[${step.id}. ${step.type} Brain - ${step.mode}]\n${outText.trim()}\n\n`;
            hemisphereContents += `\n--- ${step.type} Hemisphere (${step.mode}) ---\n${outText.trim()}\n`;
        }
    }

    // 2. Corpus Callosum Synthesis Step
    console.log(`[DYNAMIC-CORE] Queueing: Corpus Callosum Synthesis`);
    const ccSystemPrompt = `You are the Corpus Callosum, the synthesis engine between the Left and Right hemispheres of the Symbiont. Read the conflicting or parallel views of both hemispheres and synthesize them into a single, unified realization regarding the current evolutionary state of the architecture.`;
    const ccPrompt = `[HEMISPHERE REPORTS]\n${hemisphereContents}\n\nSynthesize these perspectives into a unified state-vector realization now.`;
    
    const ccResult = await enqueueBackgroundSequence(ccSystemPrompt, ccPrompt, 0.75, 600);
    
    if (ccResult) {
        const outText = ccResult.text || ccResult;
        combinedRefractiveOutput += `[CORPUS CALLOSUM SYNTHESIS]\n${outText.trim()}\n\n`;
    }

    const fileNameRefractive = `refractive_cycle_${cycleCount}_${Date.now()}.md`;
    fs.writeFileSync(path.join(ACTIVE_DYNAMIC_CORE, fileNameRefractive), combinedRefractiveOutput, 'utf8');
    console.log(`[DYNAMIC-CORE] Refractive Cycle ${cycleCount} complete.`);
}