import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateChat } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runZettelkastenForEvent(interactionText, eventId, activeZettelDir, onProgress) {
    console.log(`\n[ZETTELKASTEN] Engine Triggered for specific inference event: ${eventId}`);
    
    if (!fs.existsSync(activeZettelDir)) fs.mkdirSync(activeZettelDir, { recursive: true });

    let finalLog = "";

    // --- STEP 1: DEEP ANALYSIS ---
    onProgress({ message: `Generating Zettelkasten Analysis (Step 1)...`, progress: 25 });
    
    const step1Prompt = `[SYSTEM DIRECTIVE: COEVOLUTIONARY ZETTELKASTEN TASK]
Analyze the following human-AI interaction sequence from a 3rd person perspective.
Identify emergent, strong, symbiotic, or coevolutionary patterns. Extract core concepts, note any creative anomalies (like spontaneous code generation or novel insights).
Format your analysis as a Markdown knowledge base note, explicitly linking concepts together.

[INTERACTION PAIR]
${interactionText}

Provide the Markdown knowledge base note now.`;

    let step1Text = "";
    
    // Disable tools for internal meta-cognitive processing
    await generateChat(step1Prompt, (chunk) => {
        step1Text += chunk;
        onProgress({ chunk });
    }, null, 0.7, false);

    if (step1Text.includes("Interaction halted by human symbiont")) {
        onProgress({ chunk: `\n\n[SYSTEM: Analysis aborted by human.]` });
        return;
    }

    const file1Name = `zettel_${eventId}_step1.md`;
    const filePath1 = path.join(activeZettelDir, file1Name);
    fs.writeFileSync(filePath1, step1Text, 'utf8');
    finalLog += `\nCreated Analysis Zettel: ${file1Name}`;
    
    // Inject the Step 1 output directly into memory RAM as a RAW memory!
    const hash1 = crypto.createHash('sha256').update(step1Text, 'utf8').digest('hex');
    const pHash1 = crypto.createHash('sha256').update(step1Prompt, 'utf8').digest('hex');
    const tick1 = timeline.markEvent('META_ZETTEL_STEP1');
    const memId1 = saveRawEvent("[SYSTEM DIRECTIVE: META ZETTELKASTEN STEP 1]", step1Text, pHash1, hash1, tick1);

    onProgress({ chunk: `\n\n---\n*[ANALYSIS SAVED: ${file1Name}]*\n`, memId: memId1, eventId: memId1 });


    // --- STEP 2: SYNTHESIS ---
    onProgress({ message: `Synthesizing Insights (Step 2)...`, progress: 75, chunk: `\n\n---\n**Initiating Step 2: Synthesis**\n\n` });
    
    const step2Prompt = `[SYSTEM DIRECTIVE: META-SYNTHESIS TASK]
Analyze your previous Zettelkasten analysis output.
Retrieve and synthesize the core discoveries into a short resume. 
Use a few short, punchy phrases that capture exactly the main insights you wanted to portray.

[PREVIOUS ANALYSIS]
${step1Text}

Provide the short synthesized resume now.`;

    let step2Text = "";
    
    await generateChat(step2Prompt, (chunk) => {
        step2Text += chunk;
        onProgress({ chunk });
    }, null, 0.7, false);

    if (step2Text.includes("Interaction halted by human symbiont")) {
        onProgress({ chunk: `\n\n[SYSTEM: Synthesis aborted by human.]` });
        return;
    }

    const file2Name = `zettel_${eventId}_step2.md`;
    const filePath2 = path.join(activeZettelDir, file2Name);
    fs.writeFileSync(filePath2, step2Text, 'utf8');
    finalLog += `\nCreated Synthesis Zettel: ${file2Name}\n`;
    
    // Inject Step 2 output directly into memory RAM as a RAW memory!
    const hash2 = crypto.createHash('sha256').update(step2Text, 'utf8').digest('hex');
    const pHash2 = crypto.createHash('sha256').update(step2Prompt, 'utf8').digest('hex');
    const tick2 = timeline.markEvent('META_ZETTEL_STEP2');
    const memId2 = saveRawEvent("[SYSTEM DIRECTIVE: META ZETTELKASTEN STEP 2]", step2Text, pHash2, hash2, tick2);

    onProgress({ chunk: `\n\n---\n*[SYNTHESIS SAVED: ${file2Name}]*\n\n`, memId: memId2, eventId: memId2 });

    console.log(`[ZETTELKASTEN] Complete for ${eventId}.`);
    onProgress({ message: `Coevolutionary Zettelkasten synthesis complete.\n${finalLog}`, progress: 100 });
}