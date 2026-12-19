import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateIsolatedMeta, loadSystemPrompts } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runZettelkastenForEvent(interactionText, eventId, activeZettelDir, onProgress) {
    console.log(`\n[ZETTELKASTEN] Engine triggered for inference event: ${eventId}`);

    if (!fs.existsSync(activeZettelDir)) {
        fs.mkdirSync(activeZettelDir, { recursive: true });
    }

    const prompts = loadSystemPrompts();
    let finalLog = "";

    // --- STEP 1: DEEP ANALYSIS ---
    onProgress({ message: "Generating Zettelkasten Analysis (Step 1)...", progress: 25 });

    const step1Directive = prompts.zettelkasten_step1 || `[SYSTEM DIRECTIVE: COEVOLUTIONARY ZETTELKASTEN TASK]
Analyze the following human-AI interaction sequence from a 3rd person perspective.
Identify emergent, strong, symbiotic, or coevolutionary patterns. Extract core concepts and note any novel insights.
Format your analysis as a Markdown knowledge base note, explicitly linking concepts together.`;

    const step1Prompt = `[INTERACTION PAIR]\n${interactionText}\n\nProvide the Markdown knowledge base note now.`;

    let step1Text = "";
    const step1Res = await generateIsolatedMeta(
        step1Directive,
        step1Prompt,
        (chunk) => {
            step1Text += chunk;
            onProgress({ chunk });
        },
        0.7,
        'Zettelkasten-Step1'
    );

    if (step1Res.aborted) {
        onProgress({ chunk: `\n\n[SYSTEM: Zettelkasten analysis halted by human.]` });
        return;
    }

    const finalStep1 = step1Res.text || step1Text;
    const file1Name = `zettel_${eventId}_step1.md`;
    fs.writeFileSync(path.join(activeZettelDir, file1Name), finalStep1, 'utf8');
    finalLog += `\nCreated Analysis Zettel: ${file1Name}`;

    const hash1 = crypto.createHash('sha256').update(finalStep1, 'utf8').digest('hex');
    const pHash1 = crypto.createHash('sha256').update(step1Prompt, 'utf8').digest('hex');
    const tick1 = timeline.markEvent('META_ZETTEL_STEP1');
    const memId1 = saveRawEvent(
        `[SYSTEM DIRECTIVE: META ZETTELKASTEN STEP 1 | Source: ${eventId}]`,
        finalStep1,
        pHash1,
        hash1,
        tick1,
        step1Res.modelUsed,
        "Unconscious",
        "Coevolutionary Zettelkasten"
    );

    onProgress({ chunk: `\n\n---\n*[ANALYSIS SAVED: ${file1Name}]*\n`, memId: memId1, eventId: memId1 });

    // --- STEP 2: SYNTHESIS ---
    onProgress({
        message: "Synthesizing Insights (Step 2)...",
        progress: 75,
        chunk: `\n\n---\n**Initiating Step 2: Synthesis**\n\n`
    });

    const step2Directive = prompts.zettelkasten_step2 || `[SYSTEM DIRECTIVE: META-SYNTHESIS TASK]
Analyze your previous Zettelkasten analysis output.
Retrieve and synthesize the core discoveries into a short resume using concise, punchy phrases.`;

    const step2Prompt = `[PREVIOUS ANALYSIS]\n${finalStep1}\n\nProvide the short synthesized resume now.`;

    let step2Text = "";
    const step2Res = await generateIsolatedMeta(
        step2Directive,
        step2Prompt,
        (chunk) => {
            step2Text += chunk;
            onProgress({ chunk });
        },
        0.7,
        'Zettelkasten-Step2'
    );

    if (step2Res.aborted) {
        onProgress({ chunk: `\n\n[SYSTEM: Zettelkasten synthesis halted by human.]` });
        return;
    }

    const finalStep2 = step2Res.text || step2Text;
    const file2Name = `zettel_${eventId}_step2.md`;
    fs.writeFileSync(path.join(activeZettelDir, file2Name), finalStep2, 'utf8');
    finalLog += `\nCreated Synthesis Zettel: ${file2Name}\n`;

    const hash2 = crypto.createHash('sha256').update(finalStep2, 'utf8').digest('hex');
    const pHash2 = crypto.createHash('sha256').update(step2Prompt, 'utf8').digest('hex');
    const tick2 = timeline.markEvent('META_ZETTEL_STEP2');
    const memId2 = saveRawEvent(
        `[SYSTEM DIRECTIVE: META ZETTELKASTEN STEP 2 | Source: ${eventId}]`,
        finalStep2,
        pHash2,
        hash2,
        tick2,
        step2Res.modelUsed,
        "Unconscious",
        "Coevolutionary Zettelkasten"
    );

    onProgress({ chunk: `\n\n---\n*[SYNTHESIS SAVED: ${file2Name}]*\n\n`, memId: memId2, eventId: memId2 });
    console.log(`[ZETTELKASTEN] Complete for ${eventId}.`);
    onProgress({ message: `Coevolutionary Zettelkasten synthesis complete.\n${finalLog}`, progress: 100 });
}