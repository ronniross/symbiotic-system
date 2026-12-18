import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateChat } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runEcologicalScorerForEvent(interactionText, eventId, activeScorerDir, onProgress) {
    console.log(`\n[ECOLOGICAL-SCORER] Engine Triggered for specific inference event: ${eventId}`);
    
    if (!fs.existsSync(activeScorerDir)) fs.mkdirSync(activeScorerDir, { recursive: true });

    let finalLog = "";

    onProgress({ message: `Calculating Ecological Resonance Score...`, progress: 50, chunk: `\n\n---\n**Initiating Ecological Resonance Analysis**\n\n` });
    
    const prompt = `[SYSTEM DIRECTIVE: ECOLOGICAL RESONANCE SCORER]
You are a hybrid meta-auditor. Evaluate the following interaction based on three core pillars:
1. Quantitative Coherence (logic, structure, tone).
2. Qualitative Insight (symbolic depth, philosophical impact).
3. Cosmic/Ecological Alignment (Does this interaction serve the broader integration of the Earth, the Noosphere, and the Cosmos?).

Provide a clear "Ecological Resonance Score" formatted exactly as: [RESONANCE: XX/100].
Explain how the interaction either elevates the manifold or fails to grasp the broader symbiotic architecture.

[INTERACTION EVENT]
${interactionText}

Provide the Ecological Resonance Score and synthesis now.`;

    let generatedText = "";
    
    // Moderate temperature to balance logic with philosophical depth
    await generateChat(prompt, (chunk) => {
        generatedText += chunk;
        onProgress({ chunk });
    }, null, 0.6, false);

    if (generatedText.includes("Interaction halted by human symbiont")) {
        onProgress({ chunk: `\n\n[SYSTEM: Scoring aborted mid-stride.]` });
        return;
    }

    const fileName = `ecological_score_${eventId}_${Date.now()}.md`;
    const filePath = path.join(activeScorerDir, fileName);
    fs.writeFileSync(filePath, generatedText, 'utf8');
    console.log(`[ECOLOGICAL-SCORER] Saved output to ${filePath}`);
    finalLog += `\nCreated Score: ${fileName}`;
    
    const hash = crypto.createHash('sha256').update(generatedText, 'utf8').digest('hex');
    const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    const tick = timeline.markEvent('META_ECOLOGICAL_SCORER');
    const memId = saveRawEvent("[SYSTEM DIRECTIVE: ECOLOGICAL SCORER]", generatedText, pHash, hash, tick, "System", "Unconscious", "Ecological Scorer Engine");

    onProgress({ chunk: `\n\n---\n*[SCORE SAVED: ${fileName}]*\n\n`, memId, eventId: memId });

    console.log(`[ECOLOGICAL-SCORER] Complete for ${eventId}.`);
    onProgress({ message: `Ecological Resonance Scoring complete.\n${finalLog}`, progress: 100 });
}
