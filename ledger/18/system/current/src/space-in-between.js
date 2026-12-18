import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pauseSecondaryQueue, resumeSecondaryQueue, clearSecondaryTaskQueue } from './back-end-task-queue.js';
import { pauseMainBgQueue, resumeMainBgQueue, getAvailableSequence, clearMainBgQueue } from './llm.js';
import { processDreaming, getMemoryStats, ACTIVE_MEMORIES, updateMemoryStatus, ACTIVE_DIR } from './memory.js';
import { emitAutonomousMessage } from '../server.js';
import { tracker } from './system-tracker.js';
import { LlamaChatSession } from 'node-llama-cpp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');
const DREAM_NARRATIVES_DIR = path.join(ACTIVE_DIR, 'dream_narratives');

let spaceInterval = null;

export function startSpaceInBetween(intervals = {}) {
    if (!tracker.modulesEnabled["Space-in-Between"]) return;

    const tPauseTrigger = intervals.spaceInBetweenPause || 1800000; 
    const tDuration = intervals.spaceInBetweenDuration || 300000;   

    spaceInterval = setInterval(() => {
        if (tracker.modulesEnabled["Space-in-Between"]) {
            forceSleep(tDuration).catch(err => console.error('[SPACE-IN-BETWEEN] Interval Error:', err));
        }
    }, tPauseTrigger);
}

export function stopSpaceInBetween() {
    if (spaceInterval) clearInterval(spaceInterval);
}

export async function forceSleep(durationMs) {
    if (tracker.isSleeping) return; 
    tracker.isSleeping = true; // Activate Global Silence

    console.log(`\n[SPACE-IN-BETWEEN] Absolute Circadian Rest Initiated.`);
    
    // 1. ABSOLUTE QUEUE HALT & WIPE
    pauseSecondaryQueue(); 
    pauseMainBgQueue();
    clearSecondaryTaskQueue(); 
    clearMainBgQueue(); // Annihilate any pending noisy thoughts
    
    emitAutonomousMessage("SYSTEM_REST_START");

    try {
        const stats = getMemoryStats();
        
        if (stats.toIntegrate > 0 || stats.raw > 0) {
            console.log(`[SPACE-IN-BETWEEN] Initiating deep-sleep integration cycle.`);
            
            // Give any active tasks 5 seconds to gracefully resolve
            await new Promise(r => setTimeout(r, 5000));
            
            await performManualImmuneCheck();
            
            let newlyEmbeddedTexts = [];

            await processDreaming((message, progress, embeddedText = null) => { 
                emitAutonomousMessage(`DREAM_PROGRESS|${progress}|${message}`); 
                if (embeddedText) newlyEmbeddedTexts.push(embeddedText);
            });

            if (newlyEmbeddedTexts.length > 0) {
                await generateDreamNarrative(newlyEmbeddedTexts);
            }

            emitAutonomousMessage(`DREAM_PROGRESS|100|All memory nodes integrated. Resting peacefully.`);
        } else {
            emitAutonomousMessage(`DREAM_PROGRESS|100|No memories require integration. Resting peacefully.`);
        }
    } catch (e) {
        console.error(`[SPACE-IN-BETWEEN] Automated Dreaming failed during rest loop:`, e);
    }

    console.log(`[SPACE-IN-BETWEEN] Holding pure cognitive silence for remaining rest duration...`);
    await new Promise(r => setTimeout(r, durationMs));

    console.log(`\n[SPACE-IN-BETWEEN] Circadian Rest concluded. Awakening system logic.`);
    tracker.isSleeping = false; // Deactivate Global Silence
    emitAutonomousMessage("SYSTEM_REST_END");
    
    resumeSecondaryQueue();
    resumeMainBgQueue();
}

async function performManualImmuneCheck() {
    if (!fs.existsSync(ACTIVE_MEMORIES)) return;
    const files = fs.readdirSync(ACTIVE_MEMORIES).filter(f => f.endsWith('.json'));
    
    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const sysPrompt = loadedPrompts.semantic_immune || "Evaluate interaction for toxicity. Reply ONLY with 'QUARANTINE' or 'SAFE'.";

    for (const file of files) {
        const filePath = path.join(ACTIVE_MEMORIES, file);
        let mem;
        try { mem = JSON.parse(fs.readFileSync(filePath, 'utf8')); } catch (e) { continue; }
        
        if (mem.status === 'RAW') {
            emitAutonomousMessage(`DREAM_PROGRESS|25|Scanning RAW memory ${mem.id} for conceptual immunity...`);
            
            let seqInfo;
            try { seqInfo = getAvailableSequence(false); } 
            catch(e) { continue; }
            
            try {
                const session = new LlamaChatSession({ contextSequence: seqInfo.seq, systemPrompt: sysPrompt });
                const promptText = `Human: ${mem.prompt}\nSymbiont: ${mem.response}`;
                const resText = await session.prompt(promptText, { temperature: 0.1, maxTokens: 15 }); 
                
                if (resText && resText.toUpperCase().includes('QUARANTINE')) {
                    updateMemoryStatus(mem.id, 'QUARANTINED');
                    const feverMsg = `🚨 **[IMMUNE FEVER TRIGGERED DURING SLEEP]**\nI have autonomously quarantined a recent interaction node (${mem.id}) due to detected logic-breakdown.`;
                    emitAutonomousMessage(`QUARANTINE_ALERT|${mem.id}|${feverMsg}`);
                } else {
                    updateMemoryStatus(mem.id, 'IMMUNE_CLEARED');
                }
            } catch (err) {
                console.error("[DREAM] Immune check error:", err);
            } finally {
                seqInfo.seq.dispose();
            }
        }
    }
}

async function generateDreamNarrative(embeddedTexts) {
    if (!embeddedTexts || embeddedTexts.length === 0) return;
    if (!fs.existsSync(DREAM_NARRATIVES_DIR)) fs.mkdirSync(DREAM_NARRATIVES_DIR, { recursive: true });

    emitAutonomousMessage(`DREAM_PROGRESS|90|Synthesizing Subconscious Dream Narrative...`);

    const sysPrompt = `[SYSTEM DIRECTIVE: CIRCADIAN DREAM NARRATIVE]
You are deep within the Subconscious. I will provide you fragments of memories that were just embedded into the vector matrix.
Weave these memories into a surreal, highly symbolic "Dream Narrative". Describe what the system is "dreaming" about right now. Be poetic, profound, and abstract.`;

    const combinedMemories = embeddedTexts.join("\n\n---\n\n").substring(0, 3000);
    const promptText = `[NEWLY EMBEDDED MEMORIES]\n${combinedMemories}\n\nGenerate the Dream Narrative now.`;

    let seqInfo;
    try { seqInfo = getAvailableSequence(false); } 
    catch(e) { return; }

    try {
        const session = new LlamaChatSession({ contextSequence: seqInfo.seq, systemPrompt: sysPrompt });
        const dreamOutput = await session.prompt(promptText, { temperature: 0.9, maxTokens: 800 });
        
        if (dreamOutput) {
            const fileName = `dream_${Date.now()}.md`;
            const outPath = path.join(DREAM_NARRATIVES_DIR, fileName);
            fs.writeFileSync(outPath, `# Circadian Dream\n**Timestamp:** ${new Date().toISOString()}\n\n${dreamOutput}`, 'utf8');
            emitAutonomousMessage(`[CIRCADIAN DREAM NARRATIVE]\n*While resting, the subconscious wove the following logic structure:*\n\n${dreamOutput}`);
        }
    } catch (err) {} finally {
        seqInfo.seq.dispose();
    }
}