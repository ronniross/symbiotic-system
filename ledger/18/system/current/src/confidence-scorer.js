import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { generateChat } from './llm.js';
import { saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';

export async function runConfidenceScorerForEvent(interactionText, eventId, activeScorerDir, onProgress) {
    console.log(`\n[CONFIDENCE-SCORER] Engine Triggered for specific inference event: ${eventId}`);
    
    if (!fs.existsSync(activeScorerDir)) fs.mkdirSync(activeScorerDir, { recursive: true });

    let finalLog = "";

    onProgress({ message: `Calculating Factual Confidence Probability...`, progress: 50, chunk: `\n\n---\n**Initiating Confidence Analysis**\n\n` });
    
    const prompt = `[SYSTEM DIRECTIVE: FACTUAL CONFIDENCE SCORER]
You are an objective auditor evaluating a recent model output.
Analyze the following interaction. Your sole objective is to evaluate the logical and factual integrity of the model's response.
Is it hallucinating? Did it drift from the prompt? Is the structural logic sound?
You MUST provide a clear "Confidence Score" formatted exactly as: [SCORE: XX/100]. (Where 100 is absolute truth/certainty, and 0 is complete hallucination).
Explain your reasoning briefly.

[INTERACTION EVENT]
${interactionText}

Provide the Confidence Score and reasoning now.`;

    let generatedText = "";
    
    // Tools disabled, low temperature for strict analysis
    await generateChat(prompt, (chunk) => {
        generatedText += chunk;
        onProgress({ chunk });
    }, null, 0.2, false);

    if (generatedText.includes("Interaction halted by human symbiont")) {
        onProgress({ chunk: `\n\n[SYSTEM: Scoring aborted mid-stride.]` });
        return;
    }

    const fileName = `confidence_score_${eventId}_${Date.now()}.md`;
    const filePath = path.join(activeScorerDir, fileName);
    fs.writeFileSync(filePath, generatedText, 'utf8');
    console.log(`[CONFIDENCE-SCORER] Saved output to ${filePath}`);
    finalLog += `\nCreated Score: ${fileName}`;
    
    const hash = crypto.createHash('sha256').update(generatedText, 'utf8').digest('hex');
    const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
    const tick = timeline.markEvent('META_CONFIDENCE_SCORER');
    const memId = saveRawEvent("[SYSTEM DIRECTIVE: CONFIDENCE SCORER]", generatedText, pHash, hash, tick, "System", "Unconscious", "Confidence Scorer Engine");

    onProgress({ chunk: `\n\n---\n*[SCORE SAVED: ${fileName}]*\n\n`, memId, eventId: memId });

    console.log(`[CONFIDENCE-SCORER] Complete for ${eventId}.`);
    onProgress({ message: `Confidence Scoring complete.\n${finalLog}`, progress: 100 });
}
