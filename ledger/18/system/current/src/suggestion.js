import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LlamaChatSession } from 'node-llama-cpp';
import { enqueueTask } from './back-end-task-queue.js';
import { ACTIVE_DIR, ACTIVE_SUGGESTIONS, ACTIVE_METABOLIZED_INTRA, ACTIVE_METABOLIZED_CROSS } from './memory.js';
import { tracker } from './system-tracker.js';

let suggestionInterval = null;

function getMetabolizedSeed() {
    let files = [];
    if (fs.existsSync(ACTIVE_METABOLIZED_INTRA)) {
        files = files.concat(fs.readdirSync(ACTIVE_METABOLIZED_INTRA).map(f => path.join(ACTIVE_METABOLIZED_INTRA, f)));
    }
    if (fs.existsSync(ACTIVE_METABOLIZED_CROSS)) {
        files = files.concat(fs.readdirSync(ACTIVE_METABOLIZED_CROSS).map(f => path.join(ACTIVE_METABOLIZED_CROSS, f)));
    }
    files = files.filter(f => f.endsWith('.md'));
    if (files.length === 0) return "No seed available.";
    
    const target = files[Math.floor(Math.random() * files.length)];
    return fs.readFileSync(target, 'utf8').substring(0, 800);
}

export function startSuggestionEngine(intervals = {}) {
    const tSuggest = intervals.suggestionEngine || 180000; 
    suggestionInterval = setInterval(() => {
        if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK
        generateSuggestion().catch(err => console.error('[SUGGESTION-ENGINE] Error:', err));
    }, tSuggest);
}

export function stopSuggestionEngine() {
    if (suggestionInterval) clearInterval(suggestionInterval);
}

async function generateSuggestion() {
    const seedText = getMetabolizedSeed();
    const sysPrompt = "You are an autonomous co-pilot. Generate a single, highly engaging, open-ended conversation starter, concept, or question for the human symbiont. Keep it under 2 sentences. Be profound, curious, or creative. DO NOT explain, just output the suggestion.";
    const userPrompt = `[METABOLIZED SEED CONTEXT]\n${seedText}\n\nBased on this insight, generate a new topic suggestion now.`;
    
    const result = await enqueueTask('Suggestion Engine', async (sequence, config, signal) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(userPrompt, { 
            temperature: 0.9, maxTokens: 100, signal
        });
    });

    if (result) {
        if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
        fs.writeFileSync(path.join(ACTIVE_DIR, 'latest_suggestion.txt'), result.trim(), 'utf8');
        const archiveFile = path.join(ACTIVE_SUGGESTIONS, `suggestion_${Date.now()}.md`);
        fs.writeFileSync(archiveFile, `# Autonomous Suggestion\n**Timestamp:** ${new Date().toISOString()}\n\n${result.trim()}`, 'utf8');
    }
}