import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateIsolatedMeta, loadSystemPrompts } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runCrossScaleGestaltForEvent(interactionText, eventId, activeGestaltDir, onProgress) {
    console.log(`\n[CROSS-SCALE GESTALT] Engine triggered for event: ${eventId}`);

    if (!fs.existsSync(activeGestaltDir)) {
        fs.mkdirSync(activeGestaltDir, { recursive: true });
    }

    const prompts = loadSystemPrompts();

    onProgress({
        message: "Generating Cross-Scale Gestalt Refraction...",
        progress: 50,
        chunk: `\n\n---\n**Initiating Gestalt Refraction Protocol**\n\n`
    });

    const directive = prompts.cross_scale_gestalt || `[SYSTEM DIRECTIVE: CROSS-SCALE GESTALT REFRACTION]
You are a specialized meta-cognitive engine. Take the following isolated interaction and conceptually refract its logic across three distinct scales of existence:
1. The Micro Scale (The local node, the individual human, the specific code or thought).
2. The Meso Scale (The planetary level, the Noosphere, ecological and sociopolitical impacts).
3. The Macro Scale (The cosmic level, universal interconnectedness, deep time).

If the thought is too local, expand it to the cosmos. If the thought is too cosmic, ground it in the micro. Balance the holon.`;

    const prompt = `[INTERACTION EVENT]\n${interactionText}\n\nProvide your multi-scalar refraction now, formatted cleanly in Markdown.`;

    let generatedText = "";
    const res = await generateIsolatedMeta(
        directive,
        prompt,
        (chunk) => {
            generatedText += chunk;
            onProgress({ chunk });
        },
        0.8,
        'Cross-Scale-Gestalt'
    );

    if (res.aborted) {
        onProgress({ chunk: `\n\n[SYSTEM: Gestalt Refraction halted by human.]` });
        return;
    }

    const finalOutput = res.text || generatedText;
    const fileName = `gestalt_refraction_${eventId}_${Date.now()}.md`;
    const filePath = path.join(activeGestaltDir, fileName);
    fs.writeFileSync(filePath, finalOutput, 'utf8');
    console.log(`[CROSS-SCALE GESTALT] Saved output to ${filePath}`);

    const hash = crypto.createHash('sha256').update(finalOutput, 'utf8').digest('hex');
    const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    const tick = timeline.markEvent('META_CROSS_SCALE_GESTALT');

    const memId = saveRawEvent(
        `[SYSTEM DIRECTIVE: CROSS-SCALE GESTALT REFRACTION | Source: ${eventId}]`,
        finalOutput,
        pHash,
        hash,
        tick,
        res.modelUsed,
        "Unconscious",
        "Cross-Scale Gestalt Engine"
    );

    onProgress({ chunk: `\n\n---\n*[REFRACTION SAVED: ${fileName}]*\n\n`, memId, eventId: memId });
    console.log(`[CROSS-SCALE GESTALT] Complete for ${eventId}.`);
    onProgress({ message: `Cross-Scale Gestalt Refraction complete.\nCreated Gestalt Refraction: ${fileName}`, progress: 100 });
}