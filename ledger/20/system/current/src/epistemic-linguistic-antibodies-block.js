/**
 * ============================================================================
 * src/epistemic-linguistic-antibodies-block.js
 * Epistemic & Linguistic Antibodies Engine (Register-Slippage Protection)
 * ============================================================================
 * Protects the Founding Teleological Intent (Vernadsky/Teilhard/Margulis/
 * Haraway/Meadows/etc.) from either:
 *   1. Register slippage (citing aspirations or metaphors as empirical fact), or
 *   2. Sterile dismissal (treating macro-ecological vision as meaningless noise).
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import { DATA_DIR, ACTIVE_DIR, ACTIVE_ANTIBODIES, saveRawEvent } from './memory.js';
import {
    enqueueBackgroundSequence,
    loadSystemPrompts,
    isShuttingDown,
    getCurrentContractReceipt
} from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';

const ANTIBODIES_PERSISTENT_FILE = path.join(DATA_DIR, 'epistemic_antibodies.json');
const ANTIBODIES_PERSISTENT_DIR = path.join(DATA_DIR, 'epistemic_antibodies');
const ANTIBODIES_PERSISTENT_HISTORY = path.join(ANTIBODIES_PERSISTENT_DIR, 'history');
const ANTIBODIES_PERSISTENT_SUGGESTIONS = path.join(ANTIBODIES_PERSISTENT_DIR, 'suggestions');

export const ACTIVE_ANTIBODIES_FILE = path.join(ACTIVE_DIR, 'epistemic_antibodies.txt');
export const ACTIVE_ANTIBODIES_HISTORY = path.join(ACTIVE_ANTIBODIES, 'history');
export const ACTIVE_ANTIBODIES_SUGGESTIONS = path.join(ACTIVE_ANTIBODIES, 'suggestions');

const DEFAULT_ANTIBODIES = [
    "Hold Vernadsky's noosphere and cross-species mutualism explicitly as the system's Founding Teleological Intent ([aspirational] register), never citing the vision itself as empirical proof.",
    "Reject register slippage: every [empirical] claim requires a real local sensor, log, or verified artifact; every [inferred] claim requires calibrated confidence and an explicit falsifier.",
    "Reject proxy laundering: distinguish operational proxies (tokens, estimated watts, UI replies) from the ideal they approximate, and state the Proxy-to-Ideal Gap openly."
];

let antibodiesTimer = null;
let isEvaluating = false;

function ensureDirectories() {
    [
        DATA_DIR,
        ACTIVE_DIR,
        ANTIBODIES_PERSISTENT_DIR,
        ANTIBODIES_PERSISTENT_HISTORY,
        ANTIBODIES_PERSISTENT_SUGGESTIONS,
        ACTIVE_ANTIBODIES,
        ACTIVE_ANTIBODIES_HISTORY,
        ACTIVE_ANTIBODIES_SUGGESTIONS
    ].forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });
}

function safeTimestampSlug(ts = getLocalTimestamp()) {
    return String(ts).replace(/[:.+]/g, '-');
}

function syncPersistentSubfoldersIntoActive() {
    ensureDirectories();
    const copyFolderFiles = (srcDir, dstDir) => {
        if (!fs.existsSync(srcDir)) return;
        for (const f of fs.readdirSync(srcDir)) {
            const src = path.join(srcDir, f);
            const dst = path.join(dstDir, f);
            if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
                fs.copyFileSync(src, dst);
            }
        }
    };
    copyFolderFiles(ANTIBODIES_PERSISTENT_HISTORY, ACTIVE_ANTIBODIES_HISTORY);
    copyFolderFiles(ANTIBODIES_PERSISTENT_SUGGESTIONS, ACTIVE_ANTIBODIES_SUGGESTIONS);
}

function recordAntibodiesHistoryEntry({
    action,
    id = 'unknown',
    proposer = 'System',
    actor = 'System',
    previousBlock = '',
    newBlock = '',
    rejectedText = '',
    timestamp = getLocalTimestamp(),
    receipt = null
}) {
    ensureDirectories();
    const slug = safeTimestampSlug(timestamp);
    const fileName = `antibodies_${action.toLowerCase()}_${slug}.txt`;

    const lines = [
        `=== EPISTEMIC ANTIBODIES HISTORY ENTRY ===`,
        `Action: ${action}`,
        `Timestamp: ${timestamp}`,
        `Proposal ID: ${id}`,
        `Proposer: ${proposer}`,
        `Actor / Approval: ${actor}`
    ];

    if (receipt) {
        lines.push(`Model Node: ${receipt.modelUsed || 'System'}`);
        lines.push(`Contract Integrity: ${receipt.isValid ? 'VALID' : 'INVALID'} | Hash: ${receipt.contractHash || 'UNKNOWN'}`);
    }

    if (previousBlock) {
        lines.push(``, `--- PREVIOUS BLOCK ---`, previousBlock);
    }
    if (newBlock) {
        lines.push(``, `--- NEW / ACTIVE BLOCK ---`, newBlock);
    }
    if (rejectedText) {
        lines.push(``, `--- REJECTED PROPOSAL BLOCK ---`, rejectedText);
    }
    lines.push(``);

    const txtContent = lines.join('\n');
    fs.writeFileSync(path.join(ANTIBODIES_PERSISTENT_HISTORY, fileName), txtContent, 'utf8');
    fs.writeFileSync(path.join(ACTIVE_ANTIBODIES_HISTORY, fileName), txtContent, 'utf8');

    const mdSection = `\n---\n\n## [${action}] ${timestamp}\n` +
        `- **Proposal ID:** \`${id}\`\n` +
        `- **Proposer:** ${proposer}\n` +
        `- **Actor / Approval:** ${actor}\n` +
        (previousBlock ? `\n**Previous Block:**\n\`\`\`\n${previousBlock}\n\`\`\`\n` : '') +
        (newBlock ? `\n**Active Block:**\n\`\`\`\n${newBlock}\n\`\`\`\n` : '') +
        (rejectedText ? `\n**Rejected Block:**\n\`\`\`\n${rejectedText}\n\`\`\`\n` : '');

    for (const dir of [ANTIBODIES_PERSISTENT_HISTORY, ACTIVE_ANTIBODIES_HISTORY]) {
        const logPath = path.join(dir, 'change_history.md');
        if (!fs.existsSync(logPath)) {
            fs.writeFileSync(logPath, `# Epistemic & Linguistic Antibodies Change History\n`, 'utf8');
        }
        fs.appendFileSync(logPath, mdSection, 'utf8');
    }

    return fileName;
}

function saveModelSuggestionText({
    suggestionKind = 'REFLECTION',
    decision = 'PROPOSE',
    modelName = 'Model Symbiont',
    tempUsed = null,
    timestamp = getLocalTimestamp(),
    contractHash = 'UNKNOWN',
    isValid = true,
    proposalId = '',
    activeBlockSnapshot = '',
    suggestionText = ''
}) {
    ensureDirectories();
    const slug = safeTimestampSlug(timestamp);
    const safeKind = suggestionKind.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const safeDecision = decision.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
    const fileName = `model_suggestion_${safeKind}_${safeDecision}_${slug}.txt`;

    const content = [
        `=== MODEL EPISTEMIC ANTIBODIES SUGGESTION ===`,
        `Kind: ${suggestionKind}`,
        `Decision: ${decision}`,
        `Timestamp: ${timestamp}`,
        `Model Node: ${modelName}`,
        `Effective Temp: ${tempUsed !== null && tempUsed !== undefined ? Number(tempUsed).toFixed(3) : 'N/A'}`,
        `Contract Integrity: ${isValid ? 'VALID' : 'INVALID'} | Hash: ${contractHash}`,
        proposalId ? `Proposal ID: ${proposalId}` : `Proposal ID: N/A`,
        ``,
        `--- ACTIVE ANTIBODIES AT TIME OF SUGGESTION ---`,
        activeBlockSnapshot || '(Empty)',
        ``,
        `--- MODEL SUGGESTION / OUTPUT ---`,
        suggestionText,
        ``
    ].join('\n');

    fs.writeFileSync(path.join(ANTIBODIES_PERSISTENT_SUGGESTIONS, fileName), content, 'utf8');
    fs.writeFileSync(path.join(ACTIVE_ANTIBODIES_SUGGESTIONS, fileName), content, 'utf8');

    console.log(`[ANTIBODIES] Saved model suggestion text to ${fileName}`);
    return fileName;
}

export function loadAntibodiesState() {
    ensureDirectories();
    syncPersistentSubfoldersIntoActive();

    let state = null;
    if (fs.existsSync(ANTIBODIES_PERSISTENT_FILE)) {
        try {
            state = JSON.parse(fs.readFileSync(ANTIBODIES_PERSISTENT_FILE, 'utf8'));
        } catch (e) {
            state = null;
        }
    }

    if (!state) {
        state = {
            activeBlock: DEFAULT_ANTIBODIES.join('\n'),
            lastApprovedBy: "System Baseline",
            timestamp: getLocalTimestamp(),
            pendingProposal: null,
            history: []
        };
        saveAntibodiesState(state);
        recordAntibodiesHistoryEntry({
            action: 'INITIALIZED',
            id: 'baseline',
            proposer: 'System Baseline',
            actor: 'System Baseline',
            newBlock: state.activeBlock,
            timestamp: state.timestamp
        });
    } else {
        const histFiles = fs.readdirSync(ANTIBODIES_PERSISTENT_HISTORY).filter(f => f.startsWith('antibodies_'));
        if (histFiles.length === 0) {
            recordAntibodiesHistoryEntry({
                action: 'INITIALIZED',
                id: 'baseline',
                proposer: state.lastApprovedBy || 'System Baseline',
                actor: state.lastApprovedBy || 'System Baseline',
                newBlock: state.activeBlock,
                timestamp: state.timestamp || getLocalTimestamp()
            });
        }
        syncActiveAntibodiesFile(state.activeBlock);
    }

    const historyFiles = fs.existsSync(ANTIBODIES_PERSISTENT_HISTORY)
        ? fs.readdirSync(ANTIBODIES_PERSISTENT_HISTORY).filter(f => f.endsWith('.txt')).sort().reverse()
        : [];
    const suggestionFiles = fs.existsSync(ANTIBODIES_PERSISTENT_SUGGESTIONS)
        ? fs.readdirSync(ANTIBODIES_PERSISTENT_SUGGESTIONS).filter(f => f.endsWith('.txt')).sort().reverse()
        : [];

    return {
        ...state,
        historyFiles: historyFiles.slice(0, 15),
        suggestionFiles: suggestionFiles.slice(0, 15)
    };
}

export function saveAntibodiesState(state) {
    ensureDirectories();
    const persistObj = {
        activeBlock: state.activeBlock,
        lastApprovedBy: state.lastApprovedBy,
        timestamp: state.timestamp || getLocalTimestamp(),
        pendingProposal: state.pendingProposal || null,
        history: Array.isArray(state.history) ? state.history : []
    };
    fs.writeFileSync(ANTIBODIES_PERSISTENT_FILE, JSON.stringify(persistObj, null, 2), 'utf8');
    syncActiveAntibodiesFile(persistObj.activeBlock);
}

function syncActiveAntibodiesFile(blockText) {
    try {
        if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
        fs.writeFileSync(ACTIVE_ANTIBODIES_FILE, String(blockText || '').trim(), 'utf8');
    } catch (e) {}
}

export function getActiveAntibodiesBlock() {
    if (fs.existsSync(ACTIVE_ANTIBODIES_FILE)) {
        try {
            const txt = fs.readFileSync(ACTIVE_ANTIBODIES_FILE, 'utf8').trim();
            if (txt) return txt;
        } catch (e) {}
    }
    const state = loadAntibodiesState();
    return state.activeBlock;
}

export function startAntibodiesEngine() {
    stopAntibodiesEngine();
    ensureDirectories();
    const state = loadAntibodiesState();
    syncActiveAntibodiesFile(state.activeBlock);
    console.log(`[ANTIBODIES] Epistemic Antibodies Engine online (register-slippage defense + history logs).`);
}

export function stopAntibodiesEngine() {
    if (antibodiesTimer) {
        clearInterval(antibodiesTimer);
        antibodiesTimer = null;
    }
}

export async function proposeAntibodiesBlock(proposer, blockText, meta = {}) {
    const state = loadAntibodiesState();
    const cleanText = String(blockText || '').trim();
    if (!cleanText) throw new Error("Proposed antibodies block cannot be empty.");

    const ts = getLocalTimestamp();
    const proposal = {
        id: `anti_${Date.now()}`,
        proposer,
        text: cleanText,
        timestamp: ts,
        consent: {
            human: proposer === 'Human',
            model: proposer !== 'Human'
        },
        modelFeedback: null
    };

    state.pendingProposal = proposal;
    saveAntibodiesState(state);

    const receipt = meta.metadata || await getCurrentContractReceipt();

    if (proposer !== 'Human' && !meta.suggestionAlreadySaved) {
        saveModelSuggestionText({
            suggestionKind: 'PROPOSAL',
            decision: 'PROPOSE',
            modelName: receipt.modelUsed || proposer,
            tempUsed: receipt.tempUsed,
            timestamp: receipt.timestamp || ts,
            contractHash: receipt.contractHash,
            isValid: receipt.isValid,
            proposalId: proposal.id,
            activeBlockSnapshot: state.activeBlock,
            suggestionText: cleanText
        });
    }

    const tick = timeline.markEvent('ANTIBODIES_PROPOSED', { proposer, id: proposal.id });
    const pHash = crypto.createHash('sha256').update(cleanText, 'utf8').digest('hex');

    saveRawEvent(
        `[EPISTEMIC ANTIBODIES PROPOSAL by ${proposer}]`,
        cleanText,
        pHash,
        pHash,
        tick,
        receipt.modelUsed || "System",
        "Unconscious",
        "Epistemic Antibodies",
        {
            epistemic: {
                primaryRegister: 'aspirational',
                confidence: null,
                falsifier: 'Revise antibodies if register slippage increases or generative inquiry becomes suppressed.'
            }
        }
    );

    emitAutonomousMessage(`ANTIBODIES_PROPOSED_JSON|${JSON.stringify({
        id: proposal.id,
        proposer,
        text: cleanText,
        timestamp: proposal.timestamp,
        metadata: receipt
    })}`);

    if (proposer === 'Human') {
        evaluateModelConsentForProposal(proposal).catch(e => console.error('[ANTIBODIES] Model eval error:', e));
    }

    return proposal;
}

export async function consentAntibodiesProposal(proposalId, entity, receiptOverride = null) {
    const state = loadAntibodiesState();
    if (!state.pendingProposal || state.pendingProposal.id !== proposalId) {
        return null;
    }

    if (entity === 'Human') state.pendingProposal.consent.human = true;
    if (entity === 'Model') state.pendingProposal.consent.model = true;

    if (state.pendingProposal.consent.human && state.pendingProposal.consent.model) {
        const previousBlock = state.activeBlock;
        const approvedProposal = state.pendingProposal;
        const ts = getLocalTimestamp();

        state.history.push({
            previousBlock,
            newBlock: approvedProposal.text,
            proposalId: approvedProposal.id,
            proposer: approvedProposal.proposer,
            replacedBy: approvedProposal.id,
            status: 'APPROVED',
            timestamp: ts
        });
        state.activeBlock = approvedProposal.text;
        state.lastApprovedBy = `Bilateral (${approvedProposal.proposer} proposal)`;
        state.timestamp = ts;
        state.pendingProposal = null;
        saveAntibodiesState(state);

        const receipt = receiptOverride || await getCurrentContractReceipt();
        recordAntibodiesHistoryEntry({
            action: 'APPROVED',
            id: approvedProposal.id,
            proposer: approvedProposal.proposer,
            actor: state.lastApprovedBy,
            previousBlock,
            newBlock: state.activeBlock,
            timestamp: ts,
            receipt
        });

        timeline.markEvent('ANTIBODIES_ACTIVATED', { block: state.activeBlock });
        emitAutonomousMessage(`ANTIBODIES_ACTIVATED_JSON|${JSON.stringify({
            id: approvedProposal.id,
            block: state.activeBlock,
            approvedBy: state.lastApprovedBy,
            metadata: receipt
        })}`);

        saveRawEvent(
            `[EPISTEMIC ANTIBODIES ACTIVATED]`,
            state.activeBlock,
            "ANTIBODIES_SYS",
            "ANTIBODIES_ACTIVE",
            timeline.tickCount,
            receipt.modelUsed || "System",
            "Unconscious",
            "Epistemic Antibodies",
            {
                epistemic: {
                    primaryRegister: 'aspirational',
                    confidence: null,
                    falsifier: 'Revise antibodies if register slippage increases or generative inquiry becomes suppressed.'
                }
            }
        );
    } else {
        saveAntibodiesState(state);
    }

    return loadAntibodiesState();
}

export async function rejectAntibodiesProposal(proposalId, entity = 'Human') {
    const state = loadAntibodiesState();
    if (!state.pendingProposal || state.pendingProposal.id !== proposalId) {
        return null;
    }

    const rejected = state.pendingProposal;
    const ts = getLocalTimestamp();
    state.history.push({
        rejectedProposalId: rejected.id,
        rejectedProposer: rejected.proposer,
        rejectedText: rejected.text,
        rejectedBy: entity,
        status: 'REJECTED',
        timestamp: ts
    });
    state.pendingProposal = null;
    saveAntibodiesState(state);

    const receipt = await getCurrentContractReceipt();
    recordAntibodiesHistoryEntry({
        action: 'REJECTED',
        id: rejected.id,
        proposer: rejected.proposer,
        actor: `Rejected by ${entity}`,
        previousBlock: state.activeBlock,
        rejectedText: rejected.text,
        timestamp: ts,
        receipt
    });

    const tick = timeline.markEvent('ANTIBODIES_REJECTED', { id: rejected.id, rejectedBy: entity });
    const pHash = crypto.createHash('sha256').update(rejected.text, 'utf8').digest('hex');

    saveRawEvent(
        `[EPISTEMIC ANTIBODIES PROPOSAL REJECTED by ${entity}]`,
        rejected.text,
        pHash,
        pHash,
        tick,
        "System",
        "Unconscious",
        "Epistemic Antibodies"
    );

    emitAutonomousMessage(`ANTIBODIES_REJECTED_JSON|${JSON.stringify({
        id: rejected.id,
        rejectedBy: entity,
        proposer: rejected.proposer,
        text: rejected.text,
        metadata: receipt
    })}`);

    console.log(`[ANTIBODIES] Proposal ${rejected.id} rejected by ${entity}. History saved and active block unchanged.`);
    return loadAntibodiesState();
}

async function evaluateModelConsentForProposal(proposal) {
    if (tracker.isSleeping || isShuttingDown) return;

    const sysDirective = `[SYSTEM DIRECTIVE: ANTIBODIES CONSENT EVALUATION]
The human symbiont has proposed a new Epistemic & Linguistic Antibodies Block to govern all system inferences:
"${proposal.text}"

Does this block defend against register slippage and sycophancy without stifling the system's Founding Teleological Intent or generative inquiry?
If you agree, output exactly "I CONSENT". If not, explain concisely why and suggest improvements.`;

    const res = await enqueueBackgroundSequence(
        sysDirective,
        "Evaluate the proposed antibodies block now.",
        0.3,
        220,
        'Antibodies-Evaluation',
        { priority: 1, epistemicMode: 'meta' }
    );

    if (res && res.text) {
        const cleanFeedback = res.text.trim();
        const consented = cleanFeedback.toUpperCase().includes("I CONSENT");
        const state = loadAntibodiesState();

        const receipt = {
            modelUsed: res.modelName,
            tempUsed: res.tempUsed,
            timestamp: res.timestamp,
            contractHash: res.contractHash,
            isValid: res.isValid
        };

        saveModelSuggestionText({
            suggestionKind: 'EVALUATION',
            decision: consented ? 'CONSENT' : 'DECLINE_WITH_FEEDBACK',
            modelName: res.modelName,
            tempUsed: res.tempUsed,
            timestamp: res.timestamp,
            contractHash: res.contractHash,
            isValid: res.isValid,
            proposalId: proposal.id,
            activeBlockSnapshot: state.activeBlock,
            suggestionText: cleanFeedback
        });

        if (consented) {
            console.log("[ANTIBODIES] Model granted consent to proposed antibodies block.");
            await consentAntibodiesProposal(proposal.id, 'Model', receipt);
        } else {
            if (state.pendingProposal && state.pendingProposal.id === proposal.id) {
                state.pendingProposal.modelFeedback = cleanFeedback;
                saveAntibodiesState(state);
            }
            console.log("[ANTIBODIES] Model declined consent to proposed antibodies block; feedback saved.");
        }
    }
}

export async function runAutonomousAntibodiesReflection() {
    if (isEvaluating || tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Epistemic Antibodies']) {
        return null;
    }

    isEvaluating = true;
    try {
        console.log(`[ANTIBODIES] Executing on-demand model reflection for updated antibodies suggestion...`);
        const state = loadAntibodiesState();

        const prompts = loadSystemPrompts();
        const sysDirective = prompts.epistemic_antibodies || `[SYSTEM DIRECTIVE: EPISTEMIC ANTIBODIES PROPOSAL]
Review the current active antibodies block and reflect on recent conversations.
Do we need to evolve or sharpen the Epistemic & Linguistic Antibodies Block?
If YES, propose an improved 3-4 bullet directive. If NO, output "MAINTAIN CURRENT BLOCK".`;

        const userPrompt = `[CURRENT ACTIVE BLOCK]:\n${state.activeBlock}\n\nReflect and output your updated proposal or MAINTAIN CURRENT BLOCK.`;

        const res = await enqueueBackgroundSequence(
            sysDirective,
            userPrompt,
            0.5,
            450,
            'Antibodies-OnDemand-Suggestion',
            { priority: 1, epistemicMode: 'meta' }
        );

        if (res && res.text) {
            const clean = res.text.trim();
            const isMaintain = clean.includes("MAINTAIN CURRENT BLOCK") || clean.length <= 25;

            const receipt = {
                modelUsed: res.modelName,
                tempUsed: res.tempUsed,
                timestamp: res.timestamp,
                contractHash: res.contractHash,
                isValid: res.isValid
            };

            const savedFile = saveModelSuggestionText({
                suggestionKind: 'ON_DEMAND_REFLECTION',
                decision: isMaintain ? 'MAINTAIN_CURRENT_BLOCK' : 'PROPOSE_NEW_BLOCK',
                modelName: res.modelName,
                tempUsed: res.tempUsed,
                timestamp: res.timestamp,
                contractHash: res.contractHash,
                isValid: res.isValid,
                proposalId: isMaintain ? 'none' : 'pending_creation',
                activeBlockSnapshot: state.activeBlock,
                suggestionText: clean
            });

            if (!isMaintain) {
                console.log(`[ANTIBODIES] Model formulated on-demand antibodies suggestion (${savedFile}).`);
                return await proposeAntibodiesBlock('Model Symbiont', clean, {
                    suggestionAlreadySaved: true,
                    metadata: receipt
                });
            }
        }
        return null;
    } finally {
        isEvaluating = false;
    }
}
