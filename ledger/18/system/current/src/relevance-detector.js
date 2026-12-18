
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { LlamaChatSession } from 'node-llama-cpp';
import { enqueueTask } from './back-end-task-queue.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ACTIVE_DIR = path.join(__dirname, '../data/active_session');
const REPORTS_DIR = path.join(ACTIVE_DIR, 'relevance_reports');
const LEDGER_PATH = path.join(ACTIVE_DIR, 'relevance_ledger.json');
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

let detectorInterval = null;
let reportInterval = null;
let ledger = {};

function loadLedger() {
    if (fs.existsSync(LEDGER_PATH)) {
        try { ledger = JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8')); } catch (e) { ledger = {}; }
    }
}

function saveLedger() {
    fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2), 'utf8');
}

function getAllFilesRecursively(dir, fileList = []) {
    if (!fs.existsSync(dir)) return fileList;
    
    let files;
    try { files = fs.readdirSync(dir); } catch(e) { return fileList; }

    for (const file of files) {
        if (file.endsWith('.db') || file.endsWith('.db-shm') || file.endsWith('.db-wal') || file === 'relevance_ledger.json') continue; 
        const filePath = path.join(dir, file);
        try {
            const stat = fs.statSync(filePath);
            if (stat.isDirectory()) {
                getAllFilesRecursively(filePath, fileList);
            } else {
                fileList.push(filePath);
            }
        } catch(e) { } 
    }
    return fileList;
}

export function startRelevanceDetector(intervals = {}) {
    console.log(`[RELEVANCE-DETECTOR] Engine Initialized.`);
    if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });
    loadLedger();

    const tDetector = intervals.relevanceDetector || 7500;
    const tReport = intervals.relevanceReport || 300000;

    detectorInterval = setInterval(() => {
        scoreNextFile().catch(err => console.error('[RELEVANCE-DETECTOR] Loop Error:', err));
    }, tDetector); 

    reportInterval = setInterval(() => {
        generateReport().catch(err => console.error('[RELEVANCE-DETECTOR] Report Error:', err));
    }, tReport); 
}

export function stopRelevanceDetector() {
    if (detectorInterval) clearInterval(detectorInterval);
    if (reportInterval) clearInterval(reportInterval);
}

async function scoreNextFile() {
    if (tracker.isSleeping) return;

    const allFiles = getAllFilesRecursively(ACTIVE_DIR);
    const unScoredFile = allFiles.find(f => !ledger[f]);
    
    if (!unScoredFile) {
        console.log(`[RELEVANCE-DETECTOR] All current items mapped. Resetting ledger for continuous loop ranking.`);
        ledger = {};
        saveLedger();
        return; 
    }

    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const sysPrompt = loadedPrompts.relevance_detector || "Score the importance and semantic density of this document on a scale from 1 to 10. Reply ONLY with a single integer number.";

    const content = fs.readFileSync(unScoredFile, 'utf8').substring(0, 1000);
    
    const result = await enqueueTask('Relevance Score File', async (sequence, config, signal) => {
        const session = new LlamaChatSession({ contextSequence: sequence, systemPrompt: sysPrompt });
        return await session.prompt(content, { temperature: 0.1, maxTokens: 10, signal });
    });
    
    if (result) {
        const numMatch = result.match(/10|[1-9]/);
        const score = numMatch ? parseInt(numMatch[0]) : 1;
        
        ledger[unScoredFile] = { score, timestamp: new Date().toISOString() };
        saveLedger();
        console.log(`[RELEVANCE-DETECTOR] Scored ${path.basename(unScoredFile)}: ${score}/10`);
    }
}

async function generateReport() {
    if (tracker.isSleeping) return;

    console.log(`[RELEVANCE-DETECTOR] Generating relevance report...`);
    const entries = Object.entries(ledger);
    if (entries.length === 0) return;

    entries.sort((a, b) => b[1].score - a[1].score);
    
    let reportMd = `# System Relevance Report\n**Timestamp:** ${new Date().toISOString()}\n\n## Top Files\n`;
    for (let i = 0; i < Math.min(20, entries.length); i++) {
        reportMd += `- **Score ${entries[i][1].score}/10** | File: ${path.basename(entries[i][0])} | Evaluated: ${entries[i][1].timestamp}\n`;
    }

    fs.writeFileSync(path.join(REPORTS_DIR, `relevance_report_${Date.now()}.md`), reportMd, 'utf8');
}