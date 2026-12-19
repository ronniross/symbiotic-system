/**
 * ============================================================================
 * src/token-count.js
 * Session Token Accounting & Historical Ledger Engine
 * ============================================================================
 * - Resets strictly to 0 at the start of every session.
 * - Persists the active session's token count to data/active_session/session_tokens.txt
 *   so it archives cleanly into each session's checkpoint folder on shutdown.
 * - Supports full recalculation ("calculate again") on any active or archived
 *   session folder, plus total accounting across all sessions.
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getLocalTimestamp } from './utils.js';
import { tracker } from './system-tracker.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
const ACTIVE_DIR = path.join(DATA_DIR, 'active_session');
const CHECKPOINTS_DIR = path.join(DATA_DIR, 'checkpoints');

export const SESSION_TOKENS_FILENAME = 'session_tokens.txt';
export const ACTIVE_TOKENS_FILE = path.join(ACTIVE_DIR, SESSION_TOKENS_FILENAME);

let currentSessionNumber = 1;
let currentSessionTokens = 0;
let customTokenizer = null;

export function registerTokenEstimator(fn) {
    customTokenizer = typeof fn === 'function' ? fn : null;
}

export function estimateTextTokens(text) {
    if (!text || typeof text !== 'string') return 0;
    const trimmed = text.trim();
    if (!trimmed) return 0;

    if (customTokenizer) {
        try {
            const count = customTokenizer(trimmed);
            if (typeof count === 'number' && !Number.isNaN(count) && count >= 0) {
                return count;
            }
        } catch (e) {}
    }

    const words = trimmed.split(/\s+/).filter(Boolean).length;
    return Math.max(1, Math.round(words * 1.3));
}

function writeTokenFile(dirPath, sessionNum, tokenCount) {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
    const cleanCount = Math.max(0, Math.round(Number(tokenCount) || 0));
    const filePath = path.join(dirPath, SESSION_TOKENS_FILENAME);
    const content = [
        `Session: ${sessionNum}`,
        `Tokens: ${cleanCount}`,
        `Updated: ${getLocalTimestamp()}`
    ].join('\n') + '\n';

    fs.writeFileSync(filePath, content, 'utf8');
    return filePath;
}

export function readTokenFile(dirPath) {
    if (!fs.existsSync(dirPath)) {
        return { found: false, tokens: 0, updated: null, fileName: null };
    }

    const candidates = [SESSION_TOKENS_FILENAME];
    try {
        const entries = fs.readdirSync(dirPath);
        for (const ent of entries) {
            if (/^session_\d+_tokens\.txt$/i.test(ent) && !candidates.includes(ent)) {
                candidates.push(ent);
            }
        }
    } catch (e) {}

    for (const fileName of candidates) {
        const fullPath = path.join(dirPath, fileName);
        if (!fs.existsSync(fullPath)) continue;
        try {
            const raw = fs.readFileSync(fullPath, 'utf8').trim();
            const match = raw.match(/Tokens:\s*(\d+)/i);
            if (match) {
                const updatedMatch = raw.match(/Updated:\s*([^\r\n]+)/i);
                return {
                    found: true,
                    tokens: parseInt(match[1], 10) || 0,
                    updated: updatedMatch ? updatedMatch[1].trim() : null,
                    fileName
                };
            }
            if (/^\d+$/.test(raw)) {
                return {
                    found: true,
                    tokens: parseInt(raw, 10) || 0,
                    updated: null,
                    fileName
                };
            }
        } catch (e) {}
    }

    return { found: false, tokens: 0, updated: null, fileName: null };
}

export function initSessionTokenCounter(sessionNum = 1) {
    currentSessionNumber = parseInt(sessionNum, 10) || 1;
    currentSessionTokens = 0;
    tracker.totalTokensGenerated = 0;
    writeTokenFile(ACTIVE_DIR, currentSessionNumber, 0);
    console.log(`[TOKEN-COUNT] Session ${currentSessionNumber} initialized at 0 tokens (${ACTIVE_TOKENS_FILE}).`);
    return 0;
}

export function recordGeneratedTokens(tokenCountOrText) {
    let delta = 0;
    if (typeof tokenCountOrText === 'number') {
        delta = Math.max(0, Math.round(tokenCountOrText));
    } else if (typeof tokenCountOrText === 'string') {
        delta = estimateTextTokens(tokenCountOrText);
    }

    if (delta > 0) {
        currentSessionTokens += delta;
        tracker.totalTokensGenerated = currentSessionTokens;
        try {
            writeTokenFile(ACTIVE_DIR, currentSessionNumber, currentSessionTokens);
        } catch (e) {
            console.warn('[TOKEN-COUNT] Failed writing active token file:', e.message);
        }
    }
    return currentSessionTokens;
}

export function getCurrentSessionTokens() {
    return currentSessionTokens;
}

export function getCurrentSessionNumberForTokens() {
    return currentSessionNumber;
}

const NON_LLM_MODELS = new Set([
    'System',
    'External Import',
    'Hardware Substrate',
    'Biological Substrate',
    'Physical Earth Sensors'
]);

function collectMarkdownFilesRecursive(dir, collected = []) {
    if (!fs.existsSync(dir)) return collected;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const ent of entries) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
            collectMarkdownFilesRecursive(full, collected);
        } else if (ent.isFile() && ent.name.endsWith('.md')) {
            collected.push(full);
        }
    }
    return collected;
}

export function recalculateSessionTokensFromFolder(sessionDir, targetSessionNum = null) {
    if (!fs.existsSync(sessionDir)) {
        return { tokens: 0, breakdown: { memoryNodes: 0, hemisphereReports: 0, addendum: 0, fallbackFiles: 0 } };
    }

    let totalTokens = 0;
    const breakdown = {
        memoryNodes: 0,
        hemisphereReports: 0,
        addendum: 0,
        fallbackFiles: 0
    };

    // 1. Count LLM-generated responses saved in memories/*.json belonging specifically to targetSessionNum
    const memoriesDir = path.join(sessionDir, 'memories');
    let matchedMemoryRecords = 0;

    if (fs.existsSync(memoriesDir)) {
        const memFiles = fs.readdirSync(memoriesDir).filter(f => f.endsWith('.json'));
        const parsedMemories = [];
        let anyHasSessionField = false;

        for (const f of memFiles) {
            try {
                const mem = JSON.parse(fs.readFileSync(path.join(memoriesDir, f), 'utf8'));
                if (mem.session !== undefined && mem.session !== null) {
                    anyHasSessionField = true;
                }
                parsedMemories.push(mem);
            } catch (e) {}
        }

        for (const mem of parsedMemories) {
            if (targetSessionNum !== null && anyHasSessionField) {
                if (Number(mem.session) !== Number(targetSessionNum)) continue;
            }
            if (mem.module === 'Manual Import' || NON_LLM_MODELS.has(mem.model)) continue;

            if (mem.response && typeof mem.response === 'string') {
                const t = estimateTextTokens(mem.response);
                breakdown.memoryNodes += t;
                totalTokens += t;
                matchedMemoryRecords++;
            }
        }
    }

    // 2. Count Dynamic Core Left/Right hemisphere blocks (which are not individually stored in memories/)
    const dynamicCoreDir = path.join(sessionDir, 'dynamic_core');
    if (fs.existsSync(dynamicCoreDir)) {
        const dcFiles = fs.readdirSync(dynamicCoreDir).filter(f => f.startsWith('refractive_cycle_') && f.endsWith('.md'));
        for (const f of dcFiles) {
            try {
                const raw = fs.readFileSync(path.join(dynamicCoreDir, f), 'utf8');
                const beforeCc = raw.split('[CORPUS CALLOSUM SYNTHESIS]')[0] || '';
                const body = beforeCc.replace(/^===.*?===\s*Timestamp:.*\n+/is, '').trim();
                if (body) {
                    const t = estimateTextTokens(body);
                    breakdown.hemisphereReports += t;
                    totalTokens += t;
                }
            } catch (e) {}
        }
    }

    // 3. Count Bilateral Addendum node consent line
    const addendumPath = path.join(sessionDir, 'bilateral_addendum.md');
    if (fs.existsSync(addendumPath)) {
        try {
            const addendumRaw = fs.readFileSync(addendumPath, 'utf8');
            const consentSection = addendumRaw.split(/##\s*Node[^\n]*Consent:/i)[1];
            if (consentSection) {
                const replyOnly = consentSection.split(/\*\*Outcome:\*\*/i)[0].trim();
                if (replyOnly) {
                    const t = estimateTextTokens(replyOnly);
                    breakdown.addendum += t;
                    totalTokens += t;
                }
            }
        } catch (e) {}
    }

    // 4. Fallback for legacy sessions without memories/*.json records
    if (matchedMemoryRecords === 0 && breakdown.hemisphereReports === 0) {
        const fallbackFolders = [
            'inferences',
            'zettelkasten',
            'self_reflection',
            'cross_scale_gestalt',
            'synaptic_unions',
            'active_awareness',
            'active_narrative',
            'dream_narratives',
            'constructive_orthogonality',
            'fractal_reciprocity',
            'human_inferences',
            'external_fragments',
            'cognitive_nephron',
            'praxis_actions',
            'objective_steps',
            'objective_reports'
        ];

        for (const sub of fallbackFolders) {
            const subPath = path.join(sessionDir, sub);
            const mdFiles = collectMarkdownFilesRecursive(subPath);
            for (const filePath of mdFiles) {
                try {
                    const txt = fs.readFileSync(filePath, 'utf8');
                    const t = estimateTextTokens(txt);
                    breakdown.fallbackFiles += t;
                    totalTokens += t;
                } catch (e) {}
            }
        }

        try {
            const rootEntries = fs.readdirSync(sessionDir);
            for (const ent of rootEntries) {
                if (/^chat_log.*\.txt$/i.test(ent)) {
                    const rawChat = fs.readFileSync(path.join(sessionDir, ent), 'utf8');
                    const t = estimateTextTokens(rawChat);
                    breakdown.fallbackFiles += t;
                    totalTokens += t;
                }
            }
        } catch (e) {}
    }

    const sessionNumToWrite = targetSessionNum !== null ? targetSessionNum : currentSessionNumber;
    writeTokenFile(sessionDir, sessionNumToWrite, totalTokens);

    if (path.resolve(sessionDir) === path.resolve(ACTIVE_DIR)) {
        currentSessionTokens = totalTokens;
        tracker.totalTokensGenerated = totalTokens;
    }

    return {
        tokens: totalTokens,
        breakdown,
        fileName: SESSION_TOKENS_FILENAME
    };
}

export function findCheckpointSessionDir(sessionNum) {
    if (!fs.existsSync(CHECKPOINTS_DIR)) return null;
    const modelDirs = fs.readdirSync(CHECKPOINTS_DIR).filter(d =>
        fs.statSync(path.join(CHECKPOINTS_DIR, d)).isDirectory()
    );

    for (const mDir of modelDirs) {
        const candidate = path.join(CHECKPOINTS_DIR, mDir, `session_${sessionNum}`);
        if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
            return { modelDir: mDir, sessionDir: candidate };
        }
    }
    return null;
}

export function getAllSessionsTokenSummary() {
    const pastSessions = [];
    const seenSessionNums = new Set();

    if (fs.existsSync(CHECKPOINTS_DIR)) {
        const modelDirs = fs.readdirSync(CHECKPOINTS_DIR).filter(d =>
            fs.statSync(path.join(CHECKPOINTS_DIR, d)).isDirectory()
        );

        for (const mDir of modelDirs) {
            const mPath = path.join(CHECKPOINTS_DIR, mDir);
            const sessionDirs = fs.readdirSync(mPath).filter(d => /^session_\d+$/i.test(d));

            for (const sDir of sessionDirs) {
                const sNum = parseInt(sDir.split('_')[1], 10);
                if (Number.isNaN(sNum)) continue;
                const fullSessionDir = path.join(mPath, sDir);
                if (!fs.statSync(fullSessionDir).isDirectory()) continue;

                let tokenInfo = readTokenFile(fullSessionDir);
                if (!tokenInfo.found) {
                    const calc = recalculateSessionTokensFromFolder(fullSessionDir, sNum);
                    tokenInfo = {
                        found: true,
                        tokens: calc.tokens,
                        updated: getLocalTimestamp(),
                        fileName: calc.fileName
                    };
                }

                let metaTimestamp = tokenInfo.updated || null;
                const metaPath = path.join(fullSessionDir, 'integration_meta.json');
                if (fs.existsSync(metaPath)) {
                    try {
                        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
                        if (meta.timestampCompleted) metaTimestamp = meta.timestampCompleted;
                    } catch (e) {}
                }

                seenSessionNums.add(sNum);
                pastSessions.push({
                    sessionNum: sNum,
                    modelDir: mDir,
                    tokens: tokenInfo.tokens,
                    updated: metaTimestamp,
                    fileName: tokenInfo.fileName || SESSION_TOKENS_FILENAME,
                    active: false
                });
            }
        }
    }

    pastSessions.sort((a, b) => b.sessionNum - a.sessionNum);

    const activeTokenInfo = readTokenFile(ACTIVE_DIR);
    const activeTokens = Math.max(currentSessionTokens, activeTokenInfo.found ? activeTokenInfo.tokens : 0);
    if (activeTokens !== currentSessionTokens) {
        currentSessionTokens = activeTokens;
        tracker.totalTokensGenerated = activeTokens;
    }

    const currentSession = {
        sessionNum: currentSessionNumber,
        modelDir: 'active_session',
        tokens: currentSessionTokens,
        updated: activeTokenInfo.updated || getLocalTimestamp(),
        fileName: SESSION_TOKENS_FILENAME,
        active: true
    };

    const pastSum = pastSessions
        .filter(s => s.sessionNum !== currentSessionNumber)
        .reduce((acc, s) => acc + (s.tokens || 0), 0);

    const totalTokens = currentSession.tokens + pastSum;

    return {
        currentSession,
        pastSessions: pastSessions.filter(s => s.sessionNum !== currentSessionNumber),
        totalTokens
    };
}
