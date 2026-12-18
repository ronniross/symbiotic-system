import fs from 'fs';
import path from 'path';
import os from 'os';
import crypto from 'crypto';
import { tracker } from './system-tracker.js';
import { getMemoryStats, saveRawEvent, ACTIVE_DYNAMIC_CORE, EMBED_MODEL_NAME } from './memory.js';
import { getActiveModelName, enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { timeline } from './timeline.js';

let timerInterval = null;
let cycleCount = 0;
let isCycleRunning = false;
let previousCpuInfo = os.cpus();

function getCpuUsage() {
    const currentCpuInfo = os.cpus();
    let idleDiff = 0;
    let totalDiff = 0;
    for (let i = 0; i < currentCpuInfo.length; i++) {
        const prev = previousCpuInfo[i].times;
        const curr = currentCpuInfo[i].times;
        idleDiff += (curr.idle - prev.idle);
        totalDiff += (Object.values(curr).reduce((a, b) => a + b, 0) - Object.values(prev).reduce((a, b) => a + b, 0));
    }
    previousCpuInfo = currentCpuInfo;
    return totalDiff === 0 ? 0 : 100 - Math.floor((idleDiff / totalDiff) * 100);
}

export function startDynamicCoreTimer(intervals = {}) {
    stopDynamicCoreTimer();
    const tDynamicCore = intervals.dynamicCore || 300000;
    timerInterval = setInterval(() => {
        runDynamicCoreCycle().catch(err => console.error('[DYNAMIC-CORE] Cycle Error:', err));
    }, tDynamicCore);
}

export function stopDynamicCoreTimer() {
    if (timerInterval) {
        clearInterval(timerInterval);
        timerInterval = null;
    }
}

async function runDynamicCoreCycle() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Dynamic Core']) return;
    if (isCycleRunning) {
        console.log('[DYNAMIC-CORE] Previous cycle still active. Skipping overlapping trigger.');
        return;
    }

    isCycleRunning = true;
    try {
        cycleCount++;
        console.log(`[DYNAMIC-CORE] Initiating Analytical & Refractive Cycle ${cycleCount}...`);

        const loadedPrompts = loadSystemPrompts();
        const hemispherePrompts = Array.isArray(loadedPrompts.dynamic_core) ? loadedPrompts.dynamic_core : [];
        const globalInst = loadedPrompts.global_instruction || "";
        const ccDirective = loadedPrompts.corpus_callosum || "Synthesize the Left and Right hemisphere observations into a unified state-vector realization.";

        const uptimeMinutes = Math.floor((Date.now() - tracker.startTime) / 60000);
        const cpuUsage = getCpuUsage();
        const ramUsage = Math.round(((os.totalmem() - os.freemem()) / os.totalmem()) * 100);
        const memStats = getMemoryStats();
        const currentModel = getActiveModelName();

        const statsText = `1. Uptime: ${uptimeMinutes} minutes. Tick: ${timeline.tickCount}.
2. Conscious Inferences: ${tracker.inferencesNormal + tracker.inferencesMemory + tracker.inferencesFilter}. UI Clicks: ${tracker.uiButtonClicks}.
3. Hardware: CPU ${cpuUsage}%, RAM ${ramUsage}%.
4. Memories: ${memStats.total} total (${memStats.integrated} integrated, ${memStats.toIntegrate} pending).
5. Core Architecture: [${currentModel}] | VSS Embed: ${EMBED_MODEL_NAME}`;

        if (!fs.existsSync(ACTIVE_DYNAMIC_CORE)) {
            fs.mkdirSync(ACTIVE_DYNAMIC_CORE, { recursive: true });
        }

        const analyticalReport = `=== DYNAMIC CORE: ANALYTICAL REPORT [Cycle ${cycleCount}] ===\nTimestamp: ${new Date().toISOString()}\n\n${statsText}\n`;
        fs.writeFileSync(path.join(ACTIVE_DYNAMIC_CORE, `analytical_cycle_${cycleCount}_${Date.now()}.txt`), analyticalReport, 'utf8');

        let combinedRefractiveOutput = `=== DYNAMIC CORE: REFRACTIVE REPORT [Cycle ${cycleCount}] ===\nTimestamp: ${new Date().toISOString()}\n\n`;
        let hemisphereContents = "";

        for (const step of hemispherePrompts) {
            if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Dynamic Core']) return;
            console.log(`[DYNAMIC-CORE] Queueing: ${step.type} Brain (${step.mode})`);

            const systemPrompt = `You are the ${step.type} Hemisphere of the Symbiont Node. Cognitive mode: ${step.mode}. ${step.prompt}\n\n[GLOBAL DIRECTIVE]: ${globalInst}`;
            const prompt = `Current System Metrics:\n${statsText}\n\nProvide a concise, insightful response now.`;
            const temp = step.type === 'Right' ? 0.85 : 0.5;

            const result = await enqueueBackgroundSequence(systemPrompt, prompt, temp, 400, `DynamicCore-${step.type}`);
            if (result && result.text) {
                const outText = result.text.trim();
                combinedRefractiveOutput += `[${step.id}. ${step.type} Brain - ${step.mode}]\n${outText}\n\n`;
                hemisphereContents += `\n--- ${step.type} Hemisphere (${step.mode}) ---\n${outText}\n`;
            }
        }

        if (tracker.isSleeping || isShuttingDown || !hemisphereContents) return;

        console.log(`[DYNAMIC-CORE] Queueing: Corpus Callosum Synthesis`);
        const ccPrompt = `[HEMISPHERE REPORTS]\n${hemisphereContents}\n\nSynthesize these perspectives into a unified state-vector realization now.`;
        const ccResult = await enqueueBackgroundSequence(ccDirective, ccPrompt, 0.75, 500, 'DynamicCore-CorpusCallosum');

        if (ccResult && ccResult.text) {
            const synthText = ccResult.text.trim();
            combinedRefractiveOutput += `[CORPUS CALLOSUM SYNTHESIS]\n${synthText}\n\n`;

            const pHash = crypto.createHash('sha256').update(ccPrompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(synthText, 'utf8').digest('hex');
            const tick = timeline.markEvent('DYNAMIC_CORE_SYNTHESIS', { cycle: cycleCount });
            saveRawEvent(
                `[DYNAMIC CORE SYNTHESIS | Cycle ${cycleCount}]`,
                synthText,
                pHash,
                rHash,
                tick,
                ccResult.modelName,
                "Unconscious",
                "Dynamic Core"
            );
        }

        const fileNameRefractive = `refractive_cycle_${cycleCount}_${Date.now()}.md`;
        fs.writeFileSync(path.join(ACTIVE_DYNAMIC_CORE, fileNameRefractive), combinedRefractiveOutput, 'utf8');
        console.log(`[DYNAMIC-CORE] Refractive Cycle ${cycleCount} complete.`);
    } finally {
        isCycleRunning = false;
    }
}