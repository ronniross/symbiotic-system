import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
    EXTERNAL_FRAGMENTS_DATA,
    ACTIVE_EXTERNAL_FRAGMENTS,
    saveRawEvent
} from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { buildExogenousPrismaticRefractorPrompt } from './ongoing-research.js';

const LEDGER_PATH = path.join(EXTERNAL_FRAGMENTS_DATA, 'fragments_ledger.json');
let fragmentInterval = null;
let isScanning = false;

function loadLedger() {
    if (fs.existsSync(LEDGER_PATH)) {
        try {
            return JSON.parse(fs.readFileSync(LEDGER_PATH, 'utf8'));
        } catch (e) {
            return {};
        }
    }
    return {};
}

function saveLedger(ledger) {
    if (!fs.existsSync(EXTERNAL_FRAGMENTS_DATA)) {
        fs.mkdirSync(EXTERNAL_FRAGMENTS_DATA, { recursive: true });
    }
    fs.writeFileSync(LEDGER_PATH, JSON.stringify(ledger, null, 2), 'utf8');
}

function normalizeLedgerEntry(file, rawEntry) {
    const outFileName = `${file.replace(/\.[^/.]+$/, '')}_analyzed.md`;
    if (!rawEntry) {
        return {
            targetIterations: 1,
            currentIterations: 0,
            status: 'PENDING',
            outputFile: outFileName,
            iterations: [],
            processedAt: null,
            modelUsed: null
        };
    }

    if (rawEntry.processedAt && rawEntry.targetIterations === undefined) {
        return {
            targetIterations: 1,
            currentIterations: 1,
            status: 'COMPLETED',
            outputFile: rawEntry.outputFile || outFileName,
            iterations: [],
            processedAt: rawEntry.processedAt,
            modelUsed: rawEntry.modelUsed || null
        };
    }

    const target = Math.max(1, Math.min(50, parseInt(rawEntry.targetIterations, 10) || 1));
    const current = Math.max(0, parseInt(rawEntry.currentIterations, 10) || 0);
    return {
        targetIterations: target,
        currentIterations: current,
        status: current >= target ? 'COMPLETED' : (rawEntry.status || (current > 0 ? 'ACTIVE' : 'PENDING')),
        outputFile: rawEntry.outputFile || outFileName,
        iterations: Array.isArray(rawEntry.iterations) ? rawEntry.iterations : [],
        processedAt: rawEntry.processedAt || null,
        modelUsed: rawEntry.modelUsed || null
    };
}

export function registerExternalFragment(fileName, content, targetIterations = 1) {
    if (!fs.existsSync(EXTERNAL_FRAGMENTS_DATA)) {
        fs.mkdirSync(EXTERNAL_FRAGMENTS_DATA, { recursive: true });
    }
    if (!fs.existsSync(ACTIVE_EXTERNAL_FRAGMENTS)) {
        fs.mkdirSync(ACTIVE_EXTERNAL_FRAGMENTS, { recursive: true });
    }

    const safeName = path.basename(String(fileName || `fragment_${Date.now()}.txt`)).replace(/[^a-zA-Z0-9._-]/g, '_');
    const finalName = (safeName.endsWith('.txt') || safeName.endsWith('.md')) ? safeName : `${safeName}.txt`;
    fs.writeFileSync(path.join(EXTERNAL_FRAGMENTS_DATA, finalName), String(content || ''), 'utf8');

    const clamped = Math.max(1, Math.min(50, parseInt(targetIterations, 10) || 1));
    const outFileName = `${finalName.replace(/\.[^/.]+$/, '')}_analyzed.md`;

    const ledger = loadLedger();
    ledger[finalName] = {
        targetIterations: clamped,
        currentIterations: 0,
        status: 'PENDING',
        outputFile: outFileName,
        iterations: [],
        createdAt: getLocalTimestamp(),
        processedAt: null,
        modelUsed: null
    };
    saveLedger(ledger);

    return { fileName: finalName, entry: ledger[finalName] };
}

export function getExternalFragmentsList() {
    if (!fs.existsSync(EXTERNAL_FRAGMENTS_DATA)) return [];
    const ledger = loadLedger();
    const files = fs.readdirSync(EXTERNAL_FRAGMENTS_DATA).filter(f =>
        (f.endsWith('.txt') || f.endsWith('.md')) &&
        !f.endsWith('_analyzed.md') &&
        f !== 'fragments_ledger.json'
    );

    return files.map(f => {
        const entry = normalizeLedgerEntry(f, ledger[f]);
        return {
            name: f,
            analyzed: entry.status === 'COMPLETED',
            status: entry.status,
            currentIterations: entry.currentIterations,
            targetIterations: entry.targetIterations,
            processedAt: entry.processedAt,
            analysisFile: entry.outputFile
        };
    });
}

export function startExternalFragmentsScanner(intervals = {}) {
    stopExternalFragmentsScanner();

    if (!fs.existsSync(EXTERNAL_FRAGMENTS_DATA)) {
        fs.mkdirSync(EXTERNAL_FRAGMENTS_DATA, { recursive: true });
    }
    if (!fs.existsSync(ACTIVE_EXTERNAL_FRAGMENTS)) {
        fs.mkdirSync(ACTIVE_EXTERNAL_FRAGMENTS, { recursive: true });
    }

    const tScan = intervals.externalFragments || 180000;
    fragmentInterval = setInterval(() => {
        processNewFragments().catch(err => console.error('[FRAGMENTS] Scanner Error:', err));
    }, tScan);

    processNewFragments().catch(() => {});
    console.log(`[FRAGMENTS] External Fragments Scanner active. Checking folder every ${tScan / 1000}s.`);
}

export function stopExternalFragmentsScanner() {
    if (fragmentInterval) {
        clearInterval(fragmentInterval);
        fragmentInterval = null;
    }
}

export async function triggerExternalFragmentsPass() {
    return processNewFragments();
}

function getSliceForIteration(fullContent, iterIndex, totalIters) {
    const clean = String(fullContent || '');
    if (clean.length <= 4000 || totalIters <= 1) {
        return clean.substring(0, 4000);
    }
    const windowSize = 3600;
    const maxStart = Math.max(0, clean.length - windowSize);
    const startOffset = Math.floor((maxStart * iterIndex) / Math.max(1, totalIters - 1));
    return clean.substring(startOffset, startOffset + windowSize);
}

async function processNewFragments() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['External Fragments']) return;
    if (isScanning) return;
    if (!fs.existsSync(EXTERNAL_FRAGMENTS_DATA)) return;

    isScanning = true;
    try {
        const files = fs.readdirSync(EXTERNAL_FRAGMENTS_DATA).filter(f =>
            (f.endsWith('.txt') || f.endsWith('.md')) &&
            !f.endsWith('_analyzed.md') &&
            f !== 'fragments_ledger.json'
        );

        if (files.length === 0) return;

        const ledger = loadLedger();
        const prompts = loadSystemPrompts();
        const baseSysPrompt = prompts.external_fragments ||
            `You are the Symbiotic External Assimilation Engine. Analyze this external text fragment provided by the human partner. Extract its core philosophy, empirical claims, or mechanics, and explain how it integrates into our mutualistic co-evolutionary growth.`;

        for (const file of files) {
            if (isShuttingDown || tracker.isSleeping) break;

            const entry = normalizeLedgerEntry(file, ledger[file]);
            if (entry.currentIterations >= entry.targetIterations || entry.status === 'COMPLETED') {
                ledger[file] = entry;
                continue;
            }

            const nextIter = entry.currentIterations + 1;
            console.log(`[FRAGMENTS] Assimilating "${file}" — Iteration ${nextIter} of ${entry.targetIterations}...`);

            const filePath = path.join(EXTERNAL_FRAGMENTS_DATA, file);
            const fullContent = fs.readFileSync(filePath, 'utf8');
            const excerpt = getSliceForIteration(fullContent, nextIter - 1, entry.targetIterations);

            const prevSummary = (entry.iterations || [])
                .slice(-2)
                .map(it => `[Previous Iteration ${it.iteration}]: ${it.excerpt}`)
                .join('\n\n');

            let sysPrompt = baseSysPrompt;
            let userPrompt = '';

            if (entry.targetIterations === 1) {
                userPrompt = `[EXTERNAL FRAGMENT: ${file}]\n\n${excerpt}\n\nAssimilate this data now into our symbiotic knowledge matrix.`;
            } else if (nextIter === 2) {
                const built = buildExogenousPrismaticRefractorPrompt({
                    researchTitle: `Multi-Iteration External Fragment Study: ${file}`,
                    activePremise: prevSummary || 'Initial structural reading of this exogenous text.',
                    foreignFileName: file,
                    foreignContent: excerpt
                });
                sysPrompt = built.sysDirective;
                userPrompt = built.userPrompt;
            } else {
                const phaseGoal = nextIter === entry.targetIterations
                    ? 'Final Cumulative Synthesis: integrate all previous discoveries from this document into concrete conclusions, unresolved tensions, and durable knowledge hooks.'
                    : `Deepening Iteration ${nextIter} of ${entry.targetIterations}: probe new mechanisms, hidden assumptions, empirical consequences, and unexplored angles NOT already covered in prior iterations.`;

                sysPrompt = `${baseSysPrompt}\n\nYou are executing Iteration ${nextIter} of ${entry.targetIterations} in an extended multi-step research study of an external document. ${phaseGoal}`;
                userPrompt = `[EXTERNAL DOCUMENT: ${file} | Window ${nextIter}/${entry.targetIterations}]\n${excerpt}\n\n[PRIOR ITERATIONS ALREADY COVERED]:\n${prevSummary || 'None yet.'}\n\nWrite Iteration ${nextIter} analysis now.`;
            }

            const result = await enqueueBackgroundSequence(
                sysPrompt,
                userPrompt,
                0.7,
                850,
                `External-Fragment-Iter-${nextIter}-${file}`,
                { priority: 1 }
            );

            if (result && result.text && result.text.trim()) {
                const text = result.text.trim();
                const outFileName = entry.outputFile;
                const dataOutPath = path.join(EXTERNAL_FRAGMENTS_DATA, outFileName);
                const activeOutPath = path.join(ACTIVE_EXTERNAL_FRAGMENTS, outFileName);
                const ts = result.timestamp || getLocalTimestamp();

                entry.currentIterations = nextIter;
                entry.modelUsed = result.modelName;
                entry.iterations.push({
                    iteration: nextIter,
                    timestamp: ts,
                    model: result.modelName,
                    tempUsed: result.tempUsed,
                    contractHash: result.contractHash,
                    excerpt: text.substring(0, 600),
                    fullText: text
                });

                if (nextIter >= entry.targetIterations) {
                    entry.status = 'COMPLETED';
                    entry.processedAt = ts;
                } else {
                    entry.status = 'ACTIVE';
                }

                let cumulativeDoc = `# External Assimilation: ${file}\n` +
                    `**Source:** ${file}\n` +
                    `**Progress:** ${entry.currentIterations} / ${entry.targetIterations} iterations (${entry.status})\n` +
                    `**Last Updated:** ${ts}\n` +
                    `**Node:** ${result.modelName}\n` +
                    `**Effective Temp:** ${Number(result.tempUsed ?? 0.7).toFixed(3)} | **Contract Hash:** ${result.contractHash || 'UNKNOWN'}\n\n`;

                entry.iterations.forEach(it => {
                    cumulativeDoc += `---\n\n## Iteration ${it.iteration} of ${entry.targetIterations} [${it.timestamp}]\n\n${it.fullText || it.excerpt}\n\n`;
                });

                fs.writeFileSync(dataOutPath, cumulativeDoc, 'utf8');
                fs.writeFileSync(activeOutPath, cumulativeDoc, 'utf8');

                ledger[file] = entry;
                saveLedger(ledger);

                const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
                const rHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
                const tick = timeline.markEvent('META_EXTERNAL_FRAGMENT_ASSIMILATED', {
                    file,
                    iteration: nextIter,
                    targetIterations: entry.targetIterations
                });

                saveRawEvent(
                    `[EXTERNAL FRAGMENT ASSIMILATION: ${file} (${nextIter}/${entry.targetIterations})]`,
                    text,
                    pHash,
                    rHash,
                    tick,
                    result.modelName,
                    "Unconscious",
                    "External Fragments"
                );

                const metadata = {
                    modelUsed: result.modelName,
                    tempUsed: result.tempUsed,
                    timestamp: ts,
                    contractHash: result.contractHash,
                    isValid: result.isValid
                };

                emitAutonomousMessage(`FRAGMENT_ASSIMILATED_JSON|${JSON.stringify({
                    file,
                    outputFile: outFileName,
                    currentIterations: entry.currentIterations,
                    targetIterations: entry.targetIterations,
                    status: entry.status,
                    text,
                    metadata
                })}`);
                console.log(`[FRAGMENTS] ${file}: Iteration ${nextIter}/${entry.targetIterations} complete.`);
            }
        }
    } finally {
        isScanning = false;
    }
}