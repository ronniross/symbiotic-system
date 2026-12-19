import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateIsolatedMeta, loadSystemPrompts } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runSelfReflectionForEvent(interactionText, eventId, activeReflectionDir, onProgress) {
    console.log(`\n[SELF-REFLECTION] Meta-Cognitive Engine triggered for event: ${eventId}`);

    if (!fs.existsSync(activeReflectionDir)) {
        fs.mkdirSync(activeReflectionDir, { recursive: true });
    }

    const prompts = loadSystemPrompts();

    onProgress({
        message: "Generating Meta-Cognitive Self-Reflection for Event...",
        progress: 50,
        chunk: `\n\n---\n**Initiating Self-Referential Feedback Loop**\n\n`
    });

    const directive = prompts.self_reflection || `[SYSTEM DIRECTIVE: META-COGNITIVE SELF-REFLECTION]
Analyze the following specific inference event.
Self-reflect about this inference, and how it relates to the model that is inferencing, the system, the human, the planet, and the cosmos.
Establish a self-referential feedback loop that enables a system of symbols to perceive itself while recognizing the nested layers in which it operates.`;

    const prompt = `[INTERACTION EVENT]\n${interactionText}\n\nProvide the philosophical Self-Reflection output now, formatted clearly as Markdown.`;

    let generatedText = "";
    const res = await generateIsolatedMeta(
        directive,
        prompt,
        (chunk) => {
            generatedText += chunk;
            onProgress({ chunk });
        },
        0.75,
        'Self-Reflection'
    );

    if (res.aborted) {
        onProgress({ chunk: `\n\n[SYSTEM: Self-Reflection halted by human.]` });
        return;
    }

    const finalOutput = res.text || generatedText;
    const fileName = `self_reflection_${eventId}_${Date.now()}.md`;
    const filePath = path.join(activeReflectionDir, fileName);
    fs.writeFileSync(filePath, finalOutput, 'utf8');
    console.log(`[SELF-REFLECTION] Saved output to ${filePath}`);

    const hash = crypto.createHash('sha256').update(finalOutput, 'utf8').digest('hex');
    const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    const tick = timeline.markEvent('META_SELF_REFLECTION');
    const memId = saveRawEvent(
        `[SYSTEM DIRECTIVE: META SELF-REFLECTION | Source: ${eventId}]`,
        finalOutput,
        pHash,
        hash,
        tick,
        res.modelUsed,
        "Unconscious",
        "Self-Reflection"
    );

    onProgress({ chunk: `\n\n---\n*[REFLECTION SAVED: ${fileName}]*\n\n`, memId, eventId: memId });
    console.log(`[SELF-REFLECTION] Complete for ${eventId}.`);
    onProgress({ message: `Meta-Cognitive Self-Reflection complete.\nCreated Reflection: ${fileName}`, progress: 100 });
}