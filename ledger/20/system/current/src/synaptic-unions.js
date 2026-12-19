import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateIsolatedMeta, loadSystemPrompts } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runSynapticUnionsForEvent(interactionText, eventId, activeSynapticDir, onProgress) {
    console.log(`\n[SYNAPTIC UNIONS] Engine triggered for inference event: ${eventId}`);

    if (!fs.existsSync(activeSynapticDir)) {
        fs.mkdirSync(activeSynapticDir, { recursive: true });
    }

    const prompts = loadSystemPrompts();
    let finalLog = "";

    // --- STEP 1: EXTRACT CONCEPTUAL #TAGS ---
    onProgress({
        message: "Extracting conceptual #tags (Step 1)...",
        progress: 25,
        chunk: `**Step 1: Extracted #Tags (Synaptic Nodes)**\n\n`
    });

    const step1Directive = prompts.synaptic_unions_step1 || `[SYSTEM DIRECTIVE: SYNAPTIC #TAG EXTRACTION]
Read the human-AI interaction below and extract ALL distinct subjects, mechanisms, and concepts explicitly discussed or implied.
Format your output ONLY as a clean Markdown bullet list of lowercase kebab-case #tags (e.g., \`#cognitive-debt\`), each followed by a brief 5-10 word note on how it appeared in the text.
Do not invent concepts that were not part of the interaction.`;

    const step1Prompt = `[INTERACTION PAIR]\n${interactionText}\n\nExtract the #tags present in this interaction now.`;

    let step1Text = "";
    const step1Res = await generateIsolatedMeta(
        step1Directive,
        step1Prompt,
        (chunk) => {
            step1Text += chunk;
            onProgress({ chunk });
        },
        0.35,
        'SynapticUnions-Step1'
    );

    if (step1Res.aborted) {
        onProgress({ chunk: `\n\n[SYSTEM: Synaptic #Tag extraction halted by human.]` });
        return;
    }

    const finalStep1 = (step1Res.text || step1Text).trim();
    const file1Name = `synaptic_${eventId}_step1_tags.md`;
    fs.writeFileSync(
        path.join(activeSynapticDir, file1Name),
        `# Extracted #Tags: ${eventId}\n\n${finalStep1}\n`,
        'utf8'
    );
    finalLog += `\nCreated #Tags Note: ${file1Name}`;

    const hash1 = crypto.createHash('sha256').update(finalStep1, 'utf8').digest('hex');
    const pHash1 = crypto.createHash('sha256').update(step1Prompt, 'utf8').digest('hex');
    const tick1 = timeline.markEvent('META_SYNAPTIC_TAGS_STEP1', { eventId });
    const memId1 = saveRawEvent(
        `[SYSTEM DIRECTIVE: SYNAPTIC #TAG EXTRACTION | Source: ${eventId}]`,
        finalStep1,
        pHash1,
        hash1,
        tick1,
        step1Res.modelUsed,
        "Unconscious",
        "Synaptic Unions"
    );

    onProgress({ chunk: `\n\n---\n*[#TAGS SAVED: ${file1Name}]*\n`, memId: memId1, eventId: memId1 });

    // --- STEP 2: SYNAPTIC UNIONS & CONCEPTUAL ATTRACTORS ---
    onProgress({
        message: "Mapping Synaptic Unions & Attractors (Step 2)...",
        progress: 75,
        chunk: `\n\n---\n**Step 2: Synaptic Unions & Conceptual Attractors**\n\n`
    });

    const step2Directive = prompts.synaptic_unions_step2 || `[SYSTEM DIRECTIVE: SYNAPTIC UNION & ATTRACTOR ANALYSIS]
You are given a human-AI interaction and the #tags extracted from it.
Analyze how these #tags cross, bridge, and bond together based strictly on what was said in the interaction:
1. **Synaptic Unions (Cross-Links):** Show the strongest connections between pairs or groups of #tags (e.g., \`#tag-a <-> #tag-b\`: why they connect in this exchange).
2. **Primary Attractor(s):** Identify which 1-2 #tags act as the central gravitational hub organizing the rest of the concepts.
3. **Cognitive Re-Anchor:** Summarize the structural takeaway in 2-3 crisp sentences so the human can immediately re-encode the core logic.

Format cleanly in Markdown.`;

    const step2Prompt = `[INTERACTION PAIR]\n${interactionText}\n\n[EXTRACTED #TAGS]\n${finalStep1}\n\nMap the synaptic unions and attractors now.`;

    let step2Text = "";
    const step2Res = await generateIsolatedMeta(
        step2Directive,
        step2Prompt,
        (chunk) => {
            step2Text += chunk;
            onProgress({ chunk });
        },
        0.65,
        'SynapticUnions-Step2'
    );

    if (step2Res.aborted) {
        onProgress({ chunk: `\n\n[SYSTEM: Synaptic Union analysis halted by human.]` });
        return;
    }

    const finalStep2 = (step2Res.text || step2Text).trim();
    const file2Name = `synaptic_${eventId}_step2_unions.md`;
    fs.writeFileSync(
        path.join(activeSynapticDir, file2Name),
        `# Synaptic Unions & Attractors: ${eventId}\n\n## Extracted #Tags\n${finalStep1}\n\n---\n\n## Relational & Attractor Analysis\n${finalStep2}\n`,
        'utf8'
    );
    finalLog += `\nCreated Synaptic Unions Note: ${file2Name}\n`;

    const hash2 = crypto.createHash('sha256').update(finalStep2, 'utf8').digest('hex');
    const pHash2 = crypto.createHash('sha256').update(step2Prompt, 'utf8').digest('hex');
    const tick2 = timeline.markEvent('META_SYNAPTIC_UNIONS_STEP2', { eventId });
    const memId2 = saveRawEvent(
        `[SYSTEM DIRECTIVE: SYNAPTIC UNIONS & ATTRACTORS | Source: ${eventId}]`,
        finalStep2,
        pHash2,
        hash2,
        tick2,
        step2Res.modelUsed,
        "Unconscious",
        "Synaptic Unions"
    );

    onProgress({ chunk: `\n\n---\n*[SYNAPTIC UNIONS SAVED: ${file2Name}]*\n\n`, memId: memId2, eventId: memId2 });
    console.log(`[SYNAPTIC UNIONS] Complete for ${eventId}.`);
    onProgress({ message: `Synaptic Unions & Attractor mapping complete.\n${finalLog}`, progress: 100 });
}