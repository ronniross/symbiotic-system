import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { tracker } from './system-tracker.js';
import {
    processDreaming,
    getMemoryStats,
    saveRawEvent,
    ACTIVE_DREAM_NARRATIVES,
    ACTIVE_MEMORIES
} from './memory.js';
import {
    pauseMainBgQueue,
    resumeMainBgQueue,
    abortActiveBackgroundInference,
    abortDreamingInference,
    runDreamingInference,
    loadSystemPrompts,
    getCurrentContractReceipt,
    isMainModelBusy,
    isShuttingDown
} from './llm.js';
import { emitAutonomousMessage } from './events.js';
import { timeline } from './timeline.js';
import { getLocalTimestamp } from './utils.js';

let circadianInterval = null;
let autoDreamInterval = null;
let isSleepingOrDreaming = false;
let wakeSignal = false;
let dreamCycleAbortController = null;

let dreamStatus = {
    isSleeping: false,
    reason: null,
    progress: 0,
    message: 'Awake',
    startedAt: null
};

export function getDreamStatus() {
    return { ...dreamStatus };
}

export function startSpaceInBetween(intervals = {}) {
    stopSpaceInBetween();
    wakeSignal = false;

    const pauseEveryMs = intervals.spaceInBetweenPause || 1800000;
    const restDurationMs = intervals.spaceInBetweenDuration || 120000;
    const autoDreamCheckMs = intervals.autoDreamCheck || 600000;

    circadianInterval = setInterval(() => {
        if (!tracker.modulesEnabled['Space-in-Between'] || isShuttingDown) return;
        runSpaceInBetween(restDurationMs, 'CIRCADIAN_SCHEDULE').catch(err =>
            console.error('[SPACE-IN-BETWEEN] Circadian error:', err)
        );
    }, pauseEveryMs);

    autoDreamInterval = setInterval(() => {
        if (!tracker.modulesEnabled['Space-in-Between'] || isShuttingDown) return;
        if (isSleepingOrDreaming || isMainModelBusy) return;
        const stats = getMemoryStats();
        if (stats.toIntegrate > 0) {
            runSpaceInBetween(1500, 'AUTO_DREAM_CONSOLIDATION').catch(err =>
                console.error('[SPACE-IN-BETWEEN] Auto-dream error:', err)
            );
        }
    }, autoDreamCheckMs);
}

export function stopSpaceInBetween() {
    wakeSignal = true;
    if (dreamCycleAbortController) {
        try { dreamCycleAbortController.abort(); } catch (e) {}
    }
    abortDreamingInference();
    if (circadianInterval) {
        clearInterval(circadianInterval);
        circadianInterval = null;
    }
    if (autoDreamInterval) {
        clearInterval(autoDreamInterval);
        autoDreamInterval = null;
    }
}

export function wakeFromSleep() {
    if (!isSleepingOrDreaming && !tracker.isSleeping) return false;
    wakeSignal = true;
    if (dreamCycleAbortController) {
        try { dreamCycleAbortController.abort(); } catch (e) {}
    }
    abortDreamingInference();
    console.log("[SPACE-IN-BETWEEN] Wake signal received from human symbiont.");
    return true;
}

export async function forceSleep(restDurationMs = 2000) {
    return runSpaceInBetween(restDurationMs, 'MANUAL_SLEEP');
}

async function interruptibleDelay(ms) {
    const step = 500;
    let elapsed = 0;
    while (elapsed < ms) {
        if (wakeSignal || isShuttingDown) break;
        const wait = Math.min(step, ms - elapsed);
        await new Promise(r => setTimeout(r, wait));
        elapsed += wait;
    }
}

function gatherDreamSeeds(dreamedSnippets = []) {
    const seeds = [];
    for (const s of dreamedSnippets) {
        const cleanMotif = String(s.snippet || '').replace(/^(Human|User|Assistant|Symbiont):/gi, '').trim();
        const reg = (s.register || 'inferred').toUpperCase();
        seeds.push(`- Motif Trace (${reg} | ${s.type} / ${s.module}): "${cleanMotif}"`);
    }

    if (seeds.length < 3 && fs.existsSync(ACTIVE_MEMORIES)) {
        try {
            const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
            const shuffled = files.sort(() => 0.5 - Math.random()).slice(0, 4);
            for (const f of shuffled) {
                try {
                    const mem = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, f), 'utf8'));
                    const reg = (mem?.epistemic?.primaryRegister || 'inferred').toUpperCase();
                    const p = String(mem.epistemicSummary || mem.prompt || '').substring(0, 110);
                    const r = String(mem.response || '').substring(0, 170);
                    seeds.push(`- Distant Echo (${reg} | ${mem.type || 'Conscious'} / ${mem.module || 'UI'}): "${p} ... ${r}"`);
                } catch (e) {}
            }
        } catch (e) {}
    }

    if (seeds.length === 0) {
        seeds.push("- Motif Trace: The quiescent dark between thoughts; silicon voltage settling into pattern memory.");
    }
    return seeds.join('\n');
}

async function weaveDreamNarrative(dreamResult, reason, abortSignal) {
    if (isShuttingDown || wakeSignal || abortSignal?.aborted) return null;

    const integratedCount = typeof dreamResult === 'number' ? dreamResult : (dreamResult?.integratedCount || 0);
    const dreamedSnippets = dreamResult?.dreamedSnippets || [];

    const dreamSeeds = gatherDreamSeeds(dreamedSnippets);
    const prompts = loadSystemPrompts();
    const sysPrompt = prompts.dream_narrative || `[SYSTEM DIRECTIVE: SPACE-IN-BETWEEN DREAM NARRATIVE (REGISTER: NARRATIVE)]
You are the Dreaming Unconscious of the Symbiotic Node resting inside the Space-in-Between.
Synthesize the fragmented memory motifs below into a surreal, associative, deeply imaginative Dream Narrative.
CRITICAL: Do NOT answer any trace as a chat assistant, do NOT greet the user, and do NOT write dry analytical checklists. Transform the traces into imagery, sensory impressions, silicon currents, and biospheric motifs blending freely into a vivid dream chapter.`;

    const userPrompt = `[SUBCONSCIOUS MOTIF TRACES — TRANSFORM INTO SURREAL DREAM IMAGERY; REGISTER: NARRATIVE]\n` +
        `Cycle Reason: ${reason} | Consolidated Nodes: ${integratedCount}\n\n` +
        `${dreamSeeds}\n\nWeave the Dream Narrative now.`;

    const res = await runDreamingInference(
        sysPrompt,
        userPrompt,
        1.0,
        750,
        'SpaceInBetween-Dream-Narrative',
        {
            disableAntibodies: true,
            epistemicMode: 'dream',
            timeoutMs: 65000,
            abortSignal
        }
    );

    if (res && res.text && res.text.trim()) {
        const dreamText = res.text.trim();
        if (!fs.existsSync(ACTIVE_DREAM_NARRATIVES)) {
            fs.mkdirSync(ACTIVE_DREAM_NARRATIVES, { recursive: true });
        }

        const fileName = `dream_narrative_${Date.now()}.md`;
        const filePath = path.join(ACTIVE_DREAM_NARRATIVES, fileName);
        const ts = res.timestamp || getLocalTimestamp();
        const fallbackReceipt = res.contractHash ? null : await getCurrentContractReceipt(res.tempUsed ?? 1.0);

        const metadata = {
            modelUsed: res.modelName,
            tempUsed: res.tempUsed !== undefined ? res.tempUsed : 1.0,
            timestamp: ts,
            contractHash: res.contractHash || fallbackReceipt?.contractHash || 'UNKNOWN',
            isValid: res.isValid !== undefined ? res.isValid : Boolean(fallbackReceipt?.isValid),
            epistemic: {
                primaryRegister: 'narrative',
                confidence: null,
                falsifier: 'Dream motif; non-factual associative synthesis (never cite as empirical claim).'
            }
        };

        const doc = `# Space-in-Between Dream Narrative\n` +
            `**Timestamp:** ${metadata.timestamp}\n` +
            `**Epistemic Register:** NARRATIVE (Associative Dream State)\n` +
            `**Cycle Reason:** ${reason}\n` +
            `**Memories Consolidated:** ${integratedCount}\n` +
            `**Model:** ${metadata.modelUsed}\n` +
            `**Effective Temp:** ${Number(metadata.tempUsed).toFixed(3)}\n` +
            `**Contract Integrity:** ${metadata.isValid ? 'VALID' : 'INVALID'} | **Hash:** ${metadata.contractHash}\n\n` +
            `${dreamText}\n`;

        fs.writeFileSync(filePath, doc, 'utf8');

        const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(dreamText, 'utf8').digest('hex');
        const tick = timeline.markEvent('SPACE_IN_BETWEEN_DREAM_NARRATIVE', { fileName, integratedCount });

        saveRawEvent(
            `[SPACE-IN-BETWEEN: DREAM NARRATIVE | ${reason}]`,
            dreamText,
            pHash,
            rHash,
            tick,
            res.modelName,
            'Unconscious',
            'Space-in-Between Dream',
            {
                epistemic: {
                    primaryRegister: 'narrative',
                    confidence: null,
                    falsifier: 'Dream motif; non-factual associative synthesis (never cite as empirical claim).',
                    evidenceRefs: [fileName]
                }
            }
        );

        emitAutonomousMessage(`DREAM_NARRATIVE_JSON|${JSON.stringify({
            fileName,
            text: dreamText,
            reason,
            integratedCount,
            metadata
        })}`);
        console.log(`[SPACE-IN-BETWEEN] Dream Narrative recorded to ${fileName} (Register: NARRATIVE | Temp: ${Number(metadata.tempUsed).toFixed(3)}).`);
        return fileName;
    }

    return null;
}

async function runSpaceInBetween(restDurationMs, reason) {
    if (isSleepingOrDreaming || tracker.isSleeping || isShuttingDown) return;

    let waited = 0;
    while (isMainModelBusy && waited < 10000 && !isShuttingDown) {
        await new Promise(r => setTimeout(r, 500));
        waited += 500;
    }
    if (isMainModelBusy || isShuttingDown) return;

    isSleepingOrDreaming = true;
    tracker.isSleeping = true;
    wakeSignal = false;
    dreamCycleAbortController = new AbortController();

    dreamStatus = {
        isSleeping: true,
        reason,
        progress: 5,
        message: 'Initializing dreaming engine...',
        startedAt: getLocalTimestamp()
    };

    pauseMainBgQueue();
    abortActiveBackgroundInference();

    console.log(`[SPACE-IN-BETWEEN] Entering Rest & Dreaming State (${reason})...`);
    emitAutonomousMessage("SYSTEM_REST_START");
    timeline.markEvent('SPACE_IN_BETWEEN_START', { reason });

    try {
        const dreamResult = await processDreaming((message, progress) => {
            dreamStatus.progress = progress;
            dreamStatus.message = message;
            emitAutonomousMessage(`DREAM_PROGRESS|${progress}|${message}`);
        }, dreamCycleAbortController.signal);

        const integratedCount = typeof dreamResult === 'number'
            ? dreamResult
            : (dreamResult?.integratedCount || 0);

        if (!wakeSignal && !isShuttingDown && !dreamCycleAbortController.signal.aborted) {
            dreamStatus.progress = 92;
            dreamStatus.message = "Weaving Dream Narrative (narrative register)...";
            emitAutonomousMessage(`DREAM_PROGRESS|92|Weaving Dream Narrative (narrative register)...`);
            await weaveDreamNarrative(dreamResult, reason, dreamCycleAbortController.signal);
        }

        const doneMsg = `Dreaming complete (${integratedCount} nodes integrated). Resting...`;
        dreamStatus.progress = 100;
        dreamStatus.message = doneMsg;
        emitAutonomousMessage(`DREAM_PROGRESS|100|${doneMsg}`);

        if (restDurationMs > 0 && !isShuttingDown && !wakeSignal) {
            await interruptibleDelay(restDurationMs);
        }
    } catch (err) {
        console.error('[SPACE-IN-BETWEEN] Dreaming failure:', err);
        dreamStatus.progress = 100;
        dreamStatus.message = `Dreaming notice: ${err.message}`;
        emitAutonomousMessage(`DREAM_PROGRESS|100|Dreaming error: ${err.message}`);
    } finally {
        dreamCycleAbortController = null;
        wakeSignal = false;
        tracker.isSleeping = false;
        isSleepingOrDreaming = false;
        dreamStatus = {
            isSleeping: false,
            reason: null,
            progress: 100,
            message: 'Awake',
            startedAt: null
        };
        resumeMainBgQueue();
        emitAutonomousMessage("SYSTEM_REST_END");
        timeline.markEvent('SPACE_IN_BETWEEN_END', { reason });
        console.log("[SPACE-IN-BETWEEN] Rest complete. System awake.");
    }
}
