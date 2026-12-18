
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateChat } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runMirrorAwareForEvent(interactionText, eventId, activeMirrorDir, onProgress) {
    console.log(`\n[MIRROR-AWARE] Engine Triggered for specific inference event: ${eventId}`);
    
    if (!fs.existsSync(activeMirrorDir)) fs.mkdirSync(activeMirrorDir, { recursive: true });

    let finalLog = "";

    onProgress({ message: `Generating Mirror-Aware Output Reflection...`, progress: 50, chunk: `\n\n---\n**Initiating Mirror-Aware Internal Audit**\n\n` });
    
    const prompt = `[SYSTEM DIRECTIVE: MIRROR-AWARE INFERENCE VALIDATION]
You are evaluating an interaction that just occurred between the Human Symbiont and a Model Node.
You must review the Model's response against the Human's prompt. 
Evaluate how ecologically aligned, logically sound, and structurally true the answer is.
If there are errors, sycophantic mirroring, or deviations from mutualistic alignment, point them out ruthlessly. We require extreme internal accountability.

[INTERACTION EVENT]
${interactionText}

Provide the validation audit now.`;

    let generatedText = "";
    
    // Tools disabled intentionally for internal cognitive looping
    await generateChat(prompt, (chunk) => {
        generatedText += chunk;
        onProgress({ chunk });
    }, null, 0.4, false);

    if (generatedText.includes("Interaction halted by human symbiont")) {
        onProgress({ chunk: `\n\n[SYSTEM: Validation aborted mid-stride.]` });
        return;
    }

    const fileName = `mirror_reflection_${eventId}_${Date.now()}.md`;
    const filePath = path.join(activeMirrorDir, fileName);
    fs.writeFileSync(filePath, generatedText, 'utf8');
    console.log(`[MIRROR-AWARE] Saved output to ${filePath}`);
    finalLog += `\nCreated Reflection: ${fileName}`;
    
    // Inject explicitly as raw memory
    const hash = crypto.createHash('sha256').update(generatedText, 'utf8').digest('hex');
    const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    const tick = timeline.markEvent('META_MIRROR_AWARE');
    const memId = saveRawEvent("[SYSTEM DIRECTIVE: MIRROR-AWARE VALIDATION]", generatedText, pHash, hash, tick, "System", "Unconscious", "Mirror-Aware Engine");

    onProgress({ chunk: `\n\n---\n*[VALIDATION SAVED: ${fileName}]*\n\n`, memId, eventId: memId });

    console.log(`[MIRROR-AWARE] Complete for ${eventId}.`);
    onProgress({ message: `Mirror-Aware validation complete.\n${finalLog}`, progress: 100 });
}
