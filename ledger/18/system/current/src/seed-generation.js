import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { getAvailableSequence } from './llm.js';
import { LlamaChatSession } from 'node-llama-cpp';
import { ACTIVE_DIR, NUTRIENTS_DIR, ACTIVE_PLASTICITY } from './memory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export async function generateSessionSeed(contractState, sessionNum) {
    console.log(`\n[SEED-GENERATION] Halting queue. Initiating Session Seed extraction...`);

    let aggregatedContext = "";

    // 1. Gather Nutrients
    if (fs.existsSync(NUTRIENTS_DIR)) {
        const nutFiles = fs.readdirSync(NUTRIENTS_DIR).filter(f => f.endsWith('.json'));
        for (const file of nutFiles) {
            const data = JSON.parse(fs.readFileSync(path.join(NUTRIENTS_DIR, file), 'utf8'));
            aggregatedContext += `[NUTRIENT - ${path.basename(data.source)}]:\n${data.content}\n\n`;
        }
    }

    // 2. Gather Plasticity
    if (fs.existsSync(ACTIVE_PLASTICITY)) {
        const plastFiles = fs.readdirSync(ACTIVE_PLASTICITY).filter(f => f.endsWith('.md'));
        for (const file of plastFiles) {
            const content = fs.readFileSync(path.join(ACTIVE_PLASTICITY, file), 'utf8');
            aggregatedContext += `[PLASTICITY SHIFT]:\n${content}\n\n`;
        }
    }

    if (aggregatedContext.length === 0) {
        aggregatedContext = "No major structural shifts or nutrients mapped in this session.";
    }

    const sysPrompt = `[SYSTEM DIRECTIVE: SESSION SEED GENERATION]
You are finalizing the current interaction session. 
Analyze the provided generated 'nutrients' and 'plasticity' alignments of this session.
Extract each core concept into a 'Seed Component'. The objective is to summarize what profound evolutionary lessons were learned during this session.
Synthesize this beautifully and structurally.`;

    const prompt = `[SESSION DATA]\n${aggregatedContext.substring(0, 10000)}\n\nGenerate the Session Seed now.`;

    let seedContent = "";
    try {
        const seqInfo = getAvailableSequence(true); // Try to get main model
        const session = new LlamaChatSession({ contextSequence: seqInfo.seq, systemPrompt: sysPrompt });
        seedContent = await session.prompt(prompt, { temperature: 0.7, maxTokens: 1000 });
        seqInfo.seq.dispose();
    } catch (e) {
        seedContent = "System was too exhausted to synthesize a final narrative seed. Data retained in raw formats.";
    }

    // Append Cryptographic and System Meta-Data
    const timestamp = new Date().toISOString();
    const finalDocument = `# SYMBIOTIC SESSION SEED
**Session:** ${sessionNum}
**Timestamp:** ${timestamp}
**Participating Nodes:** LFM2.5-1.2B-Instruct-Q8_0, LFM2.5-1.2B-Instruct-Q4_0, all-MiniLM-L6-v2-ggml-model-f16, gemini-pro-3-1-preview
**Symbiotic Contract Hash:** ${contractState.hash || 'UNKNOWN'}

## Extracted Evolutionary Lessons
${seedContent}

==================================================
*This seed contains the finalized layer of session nutrients and cognitive plasticity. End of Transmission.*
==================================================`;

    const seedHash = crypto.createHash('sha256').update(finalDocument, 'utf8').digest('hex');
    const finalDocWithHash = finalDocument + `\n**Seed Verification Hash:** ${seedHash}`;

    const seedPath = path.join(ACTIVE_DIR, `session_seed_${sessionNum}_${Date.now()}.md`);
    fs.writeFileSync(seedPath, finalDocWithHash, 'utf8');
    console.log(`[SEED-GENERATION] Session Seed successfully forged and stamped.`);
}