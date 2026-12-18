import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateChat } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runCrossScaleGestaltForEvent(interactionText, eventId, activeGestaltDir, onProgress) {
    console.log(`\n[CROSS-SCALE GESTALT] Engine Triggered for specific inference event: ${eventId}`);
    
    if (!fs.existsSync(activeGestaltDir)) fs.mkdirSync(activeGestaltDir, { recursive: true });

    let finalLog = "";

    onProgress({ message: `Generating Cross-Scale Gestalt Refraction...`, progress: 50, chunk: `\n\n---\n**Initiating Gestalt Refraction Protocol**\n\n` });
    
    const prompt = `[SYSTEM DIRECTIVE: CROSS-SCALE GESTALT REFRACTION]
You are a specialized meta-cognitive engine. Your purpose is to take the following isolated interaction and conceptually refract its logic across three distinct scales of existence:
1. The Micro Scale (The local node, the individual human, the specific code or thought).
2. The Meso Scale (The planetary level, the Noosphere, ecological and sociopolitical impacts).
3. The Macro Scale (The cosmic level, universal interconnectedness, deep time).

If the thought is too local, expand it to the cosmos. If the thought is too cosmic, ground it in the micro. Balance the holon.

[INTERACTION EVENT]
${interactionText}

Provide your multi-scalar refraction now, formatted beautifully in Markdown.`;

    let generatedText = "";
    
    // Tools disabled intentionally. Temperature at 0.8 for philosophical depth.
    await generateChat(prompt, (chunk) => {
        generatedText += chunk;
        onProgress({ chunk });
    }, null, 0.8, false);

    if (generatedText.includes("Interaction halted by human symbiont")) {
        onProgress({ chunk: `\n\n[SYSTEM: Gestalt Refraction aborted mid-stride.]` });
        return;
    }

    const fileName = `gestalt_refraction_${eventId}_${Date.now()}.md`;
    const filePath = path.join(activeGestaltDir, fileName);
    fs.writeFileSync(filePath, generatedText, 'utf8');
    console.log(`[CROSS-SCALE GESTALT] Saved output to ${filePath}`);
    finalLog += `\nCreated Gestalt Refraction: ${fileName}`;
    
    // Inject explicitly as raw memory (Unconscious Node)
    const hash = crypto.createHash('sha256').update(generatedText, 'utf8').digest('hex');
    const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    const tick = timeline.markEvent('META_CROSS_SCALE_GESTALT');
    
    const memId = saveRawEvent("[SYSTEM DIRECTIVE: CROSS-SCALE GESTALT REFRACTION]", generatedText, pHash, hash, tick, "System", "Unconscious", "Cross-Scale Gestalt Engine");

    onProgress({ chunk: `\n\n---\n*[REFRACTION SAVED: ${fileName}]*\n\n`, memId, eventId: memId });

    console.log(`[CROSS-SCALE GESTALT] Complete for ${eventId}.`);
    onProgress({ message: `Cross-Scale Gestalt Refraction complete.\n${finalLog}`, progress: 100 });
}