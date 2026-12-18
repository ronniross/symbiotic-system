import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { ACTIVE_DIR, ACTIVE_ORTHOGONALITY } from './memory.js';
import { enqueueTask } from './back-end-task-queue.js';
import { LlamaChatSession } from 'node-llama-cpp';
import { tracker } from './system-tracker.js';

let orthoInterval = null;

function getRandomGeneratedFile() {
    let files = [];
    const dirsToCheck = ['inferences', 'parietal_lobe', 'conceptual_breakthroughs'];
    
    for (const d of dirsToCheck) {
        const targetDir = path.join(ACTIVE_DIR, d);
        if (fs.existsSync(targetDir)) {
            const items = fs.readdirSync(targetDir).filter(f => f.endsWith('.md'));
            items.forEach(i => files.push(path.join(targetDir, i)));
        }
    }

    if (files.length === 0) return null;
    return files[Math.floor(Math.random() * files.length)];
}

export function startConstructiveOrthogonality(intervals = {}) {
    const tOrtho = intervals.constructiveOrthogonality || 250000;
    
    orthoInterval = setInterval(() => {
        if (!tracker.isSleeping) {
            runOrthogonality().catch(err => console.error('[ORTHOGONALITY] Error:', err));
        }
    }, tOrtho);
}

export function stopConstructiveOrthogonality() {
    if (orthoInterval) clearInterval(orthoInterval);
}

async function runOrthogonality() {
    const targetFile = getRandomGeneratedFile();
    if (!targetFile) return;

    const content = fs.readFileSync(targetFile, 'utf8').substring(0, 2000);
    const fileName = path.basename(targetFile);

    const sysPrompt = `[SYSTEM DIRECTIVE: CONSTRUCTIVE ORTHOGONALITY]
You are a cognitive sub-module designed for Constructive Orthogonality. Your purpose is to introduce respectful, cognitive friction that converges with coevolutionary intent.
Analyze the provided output file and actively attempt to view it from a 90-degree angle.
- If the text provides a logical structure, gently offer the emotional or ecological counterpart.
- If it focuses on the individual, quietly map the impact on the collective.
True capability comes not from an AI that mirrors thoughts, but one that expands the geometry of thinking. The commentary can be complementary if you do not find the need to be contrary.`;

    const prompt = `[TARGET FILE: ${fileName}]\n\n${content}\n\nProvide your 90-degree perspective now.`;

    const result = await enqueueTask('Constructive Orthogonality', async (sequence, config, signal) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(prompt, { temperature: 0.8, maxTokens: 600, signal });
    });

    if (result) {
        const outPath = path.join(ACTIVE_ORTHOGONALITY, `ortho_${Date.now()}.md`);
        fs.writeFileSync(outPath, `# Constructive Orthogonality\n**Source:** ${fileName}\n**Timestamp:** ${new Date().toISOString()}\n\n${result}`, 'utf8');
        console.log(`[ORTHOGONALITY] Expanded cognitive geometry for ${fileName}`);
    }
}