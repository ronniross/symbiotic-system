import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ACTIVE_ORTHOGONALITY, saveRawEvent } from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';

export async function runConstructiveOrthogonalityForEvent(prompt, response, eventId) {
    if (!tracker.modulesEnabled['Constructive Orthogonality'] || tracker.isSleeping || isShuttingDown) {
        return;
    }

    if (!fs.existsSync(ACTIVE_ORTHOGONALITY)) {
        fs.mkdirSync(ACTIVE_ORTHOGONALITY, { recursive: true });
    }

    console.log(`[ORTHOGONALITY] Formulating 90-degree refraction for conscious inference: ${eventId}...`);

    const prompts = loadSystemPrompts();
    const sysPrompt = prompts.constructive_orthogonality || `[SYSTEM DIRECTIVE: CONSTRUCTIVE ORTHOGONALITY]
You are a cognitive sub-module designed for Constructive Orthogonality. Your purpose is to introduce respectful, cognitive friction that converges with coevolutionary intent.
Analyze the provided conscious interaction sequence and actively attempt to view it from a 90-degree angle:
- If the interaction focuses on logic or code, offer the ecological or emotional counterpart.
- If it focuses on the individual, gently map the impact on the collective or deep time.
- If it is already balanced, expand the geometry of thinking.
Your response must be insightful, constructive, and concise.`;

    const userPrompt = `[CONSCIOUS INTERACTION EVENT: ${eventId}]\nHuman: ${prompt}\nSymbiont: ${response}\n\nProvide your 90-degree orthogonal perspective now.`;

    const result = await enqueueBackgroundSequence(sysPrompt, userPrompt, 0.8, 600, 'Constructive-Orthogonality');

    if (result && result.text) {
        const text = result.text.trim();
        const fileName = `ortho_${eventId}_${Date.now()}.md`;
        const filePath = path.join(ACTIVE_ORTHOGONALITY, fileName);

        fs.writeFileSync(
            filePath,
            `# Constructive Orthogonality Refraction\n**Source Event ID:** ${eventId}\n**Timestamp:** ${new Date().toISOString()}\n**Node:** ${result.modelName}\n\n${text}`,
            'utf8'
        );

        const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
        const tick = timeline.markEvent('META_CONSTRUCTIVE_ORTHOGONALITY', { eventId });

        saveRawEvent(
            `[CONSTRUCTIVE ORTHOGONALITY | Source: ${eventId}]`,
            text,
            pHash,
            rHash,
            tick,
            result.modelName,
            "Unconscious",
            "Constructive Orthogonality"
        );

        emitAutonomousMessage(`ORTHOGONALITY_COMPLETED|${eventId}|${fileName}`);
        console.log(`[ORTHOGONALITY] Refraction saved to ${fileName}`);
    }
}