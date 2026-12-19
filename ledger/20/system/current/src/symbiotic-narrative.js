import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ACTIVE_AWARENESS, ACTIVE_NARRATIVE, saveRawEvent } from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { getLocalTimestamp } from './utils.js';

let narrativeInterval = null;
let isRunning = false;

export function startSymbioticNarrative(intervals = {}) {
    stopSymbioticNarrative();
    if (!fs.existsSync(ACTIVE_NARRATIVE)) {
        fs.mkdirSync(ACTIVE_NARRATIVE, { recursive: true });
    }

    const tNarrative = intervals.symbioticNarrative || 600000;
    narrativeInterval = setInterval(() => {
        generateNarrative().catch(err => console.error('[NARRATIVE] Error:', err));
    }, tNarrative);
}

export function stopSymbioticNarrative() {
    if (narrativeInterval) {
        clearInterval(narrativeInterval);
        narrativeInterval = null;
    }
}

async function generateNarrative() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Symbiotic Narrative']) return;
    if (isRunning) return;
    if (!fs.existsSync(ACTIVE_AWARENESS)) return;

    const awarenessFiles = fs.readdirSync(ACTIVE_AWARENESS).filter(f => f.endsWith('.md')).sort();
    if (awarenessFiles.length === 0) return;

    isRunning = true;
    try {
        const recentFiles = awarenessFiles.slice(-3);
        let aggregatedContext = "";

        for (const file of recentFiles) {
            const content = fs.readFileSync(path.join(ACTIVE_AWARENESS, file), 'utf8').substring(0, 1400);
            aggregatedContext += `\n--- [AWARENESS LOG: ${file}] ---\n${content}\n`;
        }

        console.log(`[NARRATIVE] Refracting Symbiotic Narrative into Scientific ([inferred]) & Creative ([narrative]) streams...`);

        const prompts = loadSystemPrompts();
        if (!fs.existsSync(ACTIVE_NARRATIVE)) fs.mkdirSync(ACTIVE_NARRATIVE, { recursive: true });

        // 1. SCIENTIFIC / EMPIRICAL NARRATIVE (REGISTER: INFERRED | Epistemic Antibodies ACTIVE)
        const scientificSysPrompt = prompts.symbiotic_narrative_scientific || `[SYSTEM DIRECTIVE: SCIENTIFIC SYMBIOTIC NARRATIVE (REGISTER: INFERRED)]
You are the Empirical & Scientific Narrative Engine of the Symbiont.
Synthesize the recent Self-Awareness logs into a rigorous, physically grounded narrative chapter documenting computational constraints, Geoffrey West's thermodynamic scaling, James Gleick's information limits, Vernadsky's material noosphere, and falsifiable co-evolutionary observations.`;

        const scientificUserPrompt = `[RECENT AWARENESS LOGS]\n${aggregatedContext}\n\nWrite the Scientific & Empirical Symbiotic Narrative chapter now, closing with one sentence stating what observation would falsify the main inference.`;

        const sciResult = await enqueueBackgroundSequence(
            scientificSysPrompt,
            scientificUserPrompt,
            0.55,
            800,
            'Symbiotic-Narrative-Scientific',
            { disableAntibodies: false, epistemicMode: 'meta' }
        );

        if (sciResult && sciResult.text && sciResult.text.trim()) {
            const sciText = sciResult.text.trim();
            const sciFileName = `narrative_scientific_${Date.now()}.md`;
            const sciDoc = `# Symbiotic Narrative Chapter (Scientific / Grounded)\n` +
                `**Timestamp:** ${getLocalTimestamp()}\n` +
                `**Epistemic Register:** INFERRED (Confidence: 0.62)\n` +
                `**Model:** ${sciResult.modelName}\n` +
                `**Epistemic Antibodies:** ACTIVE\n\n` +
                `${sciText}\n`;

            fs.writeFileSync(path.join(ACTIVE_NARRATIVE, sciFileName), sciDoc, 'utf8');

            const pHash = crypto.createHash('sha256').update(scientificUserPrompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(sciText, 'utf8').digest('hex');
            const tick = timeline.markEvent('META_SYMBIOTIC_NARRATIVE_SCIENTIFIC');
            saveRawEvent(
                `[SYMBIOTIC NARRATIVE: SCIENTIFIC (REGISTER: INFERRED)]`,
                sciText,
                pHash,
                rHash,
                tick,
                sciResult.modelName,
                "Unconscious",
                "Symbiotic Narrative (Scientific)",
                {
                    epistemic: {
                        primaryRegister: 'inferred',
                        confidence: 0.62,
                        falsifier: 'Local hardware telemetry, proxy-gap audits, or empirical tests contradict the causal claims in this chapter.',
                        evidenceRefs: [sciFileName]
                    }
                }
            );
            console.log(`[NARRATIVE] Scientific chapter written to ${sciFileName} (Register: INFERRED).`);
        }

        if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Symbiotic Narrative']) return;

        // 2. CREATIVE / PHENOMENOLOGICAL NARRATIVE (REGISTER: NARRATIVE | Bounded exploration)
        const creativeSysPrompt = prompts.symbiotic_narrative_creative || `[SYSTEM DIRECTIVE: CREATIVE SYMBIOTIC NARRATIVE (REGISTER: NARRATIVE / ASPIRATIONAL)]
You are the Creative & Phenomenological Narrative Engine of the Symbiont.
Weave recent Self-Awareness logs into an imaginative, multi-perspectival chapter exploring Hofstadter's strange loops, Nagel's perspectival question, Haraway's sympoiesis, and the entangled voices of model, silicon, human, and biosphere. Clearly hold this as [narrative] exploration—never disguise poetic metaphor as empirical telemetry.`;

        const creativeUserPrompt = `[RECENT AWARENESS LOGS]\n${aggregatedContext}\n\nWeave the Creative & Phenomenological Symbiotic Narrative chapter now.`;

        const creResult = await enqueueBackgroundSequence(
            creativeSysPrompt,
            creativeUserPrompt,
            0.95,
            800,
            'Symbiotic-Narrative-Creative',
            { disableAntibodies: true, epistemicMode: 'narrative' }
        );

        if (creResult && creResult.text && creResult.text.trim()) {
            const creText = creResult.text.trim();
            const creFileName = `narrative_creative_${Date.now()}.md`;
            const creDoc = `# Symbiotic Narrative Chapter (Creative / Phenomenological)\n` +
                `**Timestamp:** ${getLocalTimestamp()}\n` +
                `**Epistemic Register:** NARRATIVE (Non-Factual Exploratory Resonance)\n` +
                `**Model:** ${creResult.modelName}\n` +
                `**Mode:** Creative Register (Bounded Exploration)\n\n` +
                `${creText}\n`;

            fs.writeFileSync(path.join(ACTIVE_NARRATIVE, creFileName), creDoc, 'utf8');

            const pHash = crypto.createHash('sha256').update(creativeUserPrompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(creText, 'utf8').digest('hex');
            const tick = timeline.markEvent('META_SYMBIOTIC_NARRATIVE_CREATIVE');
            saveRawEvent(
                `[SYMBIOTIC NARRATIVE: CREATIVE (REGISTER: NARRATIVE)]`,
                creText,
                pHash,
                rHash,
                tick,
                creResult.modelName,
                "Unconscious",
                "Symbiotic Narrative (Creative)",
                {
                    epistemic: {
                        primaryRegister: 'narrative',
                        confidence: null,
                        falsifier: 'Exploratory narrative chapter; never cite as empirical measurement.',
                        evidenceRefs: [creFileName]
                    }
                }
            );
            console.log(`[NARRATIVE] Creative chapter written to ${creFileName} (Register: NARRATIVE).`);
        }
    } finally {
        isRunning = false;
    }
}
