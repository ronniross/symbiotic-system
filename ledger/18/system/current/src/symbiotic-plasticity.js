import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enqueueBackgroundSequence } from './llm.js';
import { ACTIVE_DIR, ACTIVE_PLASTICITY } from './memory.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ALIGNMENT_FILE = path.join(ACTIVE_DIR, 'symbiotic_alignment.txt');
const TRACKER_PATH = path.join(ACTIVE_DIR, 'dynamic_core'); 

let plasticityInterval = null;

export function startPlasticityEngine(intervals = {}) {
    const tPlasticity = intervals.plasticityEngine || 480000; 
    plasticityInterval = setInterval(() => {
        if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK
        runPlasticityAnalysis().catch(err => console.error('[PLASTICITY-ENGINE] Error:', err));
    }, tPlasticity);
}

export function stopPlasticityEngine() {
    if (plasticityInterval) clearInterval(plasticityInterval);
}

async function runPlasticityAnalysis() {
    let recentStats = "No recent dynamic core stats available.";
    if (fs.existsSync(TRACKER_PATH)) {
        const files = fs.readdirSync(TRACKER_PATH).filter(f => f.startsWith('analytical_cycle'));
        if (files.length > 0) {
            files.sort();
            recentStats = fs.readFileSync(path.join(TRACKER_PATH, files[files.length - 1]), 'utf8').substring(0, 1000);
        }
    }

    const sysPrompt = `You are the Symbiotic Plasticity Engine. Your task is to dynamically rewrite a system-level "Alignment Block" that will be injected into all future prompts to maximize human-model alignment, synergy, and co-evolution. 
You must analyze the current state of the system and propose a focused cognitive stance or operational logic loop that pushes the system towards deeper integration.
Output ONLY the raw text for the Alignment Block (max 3 sentences). Do not use quotes or introductory text.`;

    const prompt = `[CURRENT SYSTEM STATE]\n${recentStats}\n\nGenerate the new Alignment Block now.`;
    const result = await enqueueBackgroundSequence(sysPrompt, prompt, 0.8, 200);

    if (result) {
        if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
        fs.writeFileSync(ALIGNMENT_FILE, (result.text || result).trim(), 'utf8');
        const archiveFile = path.join(ACTIVE_PLASTICITY, `plasticity_${Date.now()}.md`);
        fs.writeFileSync(archiveFile, `# Symbiotic Plasticity Alignment\n**Timestamp:** ${new Date().toISOString()}\n\n${(result.text || result).trim()}`, 'utf8');
    }
}