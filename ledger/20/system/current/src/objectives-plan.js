import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
    DATA_DIR,
    ACTIVE_CARTOGRAPHER,
    ACTIVE_OBJECTIVE_REPORTS,
    ACTIVE_OBJECTIVE_STEPS,
    saveRawEvent
} from './memory.js';
import {
    enqueueBackgroundSequence,
    isShuttingDown,
    getCurrentContractReceipt
} from './llm.js';
import { emitAutonomousMessage } from './events.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { getLocalTimestamp } from './utils.js';
import { normalizeAssertion } from './epistemic-register.js';

const OBJECTIVES_FILE = path.join(DATA_DIR, 'objectives.json');
const CUMULATIVE_REPORTS_DIR = path.join(DATA_DIR, 'objective_reports');
const PERSISTENT_REJECTED_ARCHIVE_DIR = path.join(CUMULATIVE_REPORTS_DIR, 'rejected_archive');
const ACTIVE_REJECTED_ARCHIVE_DIR = path.join(ACTIVE_OBJECTIVE_REPORTS, 'rejected_archive');

let objectivesInterval = null;
let isCycleRunning = false;

function ensureDirectories() {
    [
        DATA_DIR,
        ACTIVE_OBJECTIVE_REPORTS,
        ACTIVE_OBJECTIVE_STEPS,
        CUMULATIVE_REPORTS_DIR,
        PERSISTENT_REJECTED_ARCHIVE_DIR,
        ACTIVE_REJECTED_ARCHIVE_DIR
    ].forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });
}

export function loadObjectives() {
    ensureDirectories();
    if (fs.existsSync(OBJECTIVES_FILE)) {
        try {
            const list = JSON.parse(fs.readFileSync(OBJECTIVES_FILE, 'utf8'));
            if (Array.isArray(list)) {
                return list.map(o => ({
                    ...o,
                    register: o.register || 'inferred',
                    falsifier: o.falsifier || 'Objective steps fail to produce a verifiable artifact or measurable proxy movement.',
                    steps: Array.isArray(o.steps) ? o.steps : [],
                    historyOfEdits: Array.isArray(o.historyOfEdits) ? o.historyOfEdits : []
                }));
            }
        } catch (e) {
            return [];
        }
    }
    return [];
}

export function saveObjectives(objectives) {
    ensureDirectories();
    fs.writeFileSync(OBJECTIVES_FILE, JSON.stringify(objectives, null, 2), 'utf8');
}

function saveVisibleStep(objId, stepType, content, actorName) {
    ensureDirectories();
    const fileName = `${objId}_${stepType}_${Date.now()}.md`;
    const mdContent = `# Objective Execution Step\n**Objective ID:** ${objId}\n**Type:** ${stepType}\n**Timestamp:** ${getLocalTimestamp()}\n**Actor/Node:** ${actorName}\n\n${content}`;
    fs.writeFileSync(path.join(ACTIVE_OBJECTIVE_STEPS, fileName), mdContent, 'utf8');
}

function writeRejectedObjectiveArchive(obj) {
    ensureDirectories();
    const fileName = `${obj.id}_rejected.md`;
    let doc = `# Rejected Co-Evolutionary Objective Archive\n`;
    doc += `**Objective ID:** ${obj.id}\n`;
    doc += `**Proposer:** ${obj.proposer}\n`;
    doc += `**Status:** ${obj.status}\n`;
    doc += `**Created:** ${obj.timestamp}\n`;
    doc += `**Rejected By:** ${obj.rejectedBy || 'Human'}\n`;
    doc += `**Rejected At:** ${obj.rejectedAt || getLocalTimestamp()}\n`;
    doc += `**Reason:** ${obj.rejectionReason || 'Premise rejected.'}\n\n`;
    doc += `## Premise Description\n${obj.description}\n\n`;

    if (Array.isArray(obj.historyOfEdits) && obj.historyOfEdits.length > 0) {
        doc += `## Premise Edit History\n`;
        obj.historyOfEdits.forEach((h, i) => {
            doc += `- **Edit ${i + 1} (${h.entity} | ${h.timestamp}):** "${h.newDescription || h.previousDescription}" — ${h.comment || ''}\n`;
        });
        doc += `\n`;
    }

    if (Array.isArray(obj.steps) && obj.steps.length > 0) {
        doc += `## Steps Executed Prior to Rejection\n`;
        obj.steps.forEach((s, i) => {
            doc += `- **Step ${i + 1} [${s.model} | ${s.timestamp}]:** ${s.step}\n`;
        });
    }

    fs.writeFileSync(path.join(PERSISTENT_REJECTED_ARCHIVE_DIR, fileName), doc, 'utf8');
    fs.writeFileSync(path.join(ACTIVE_REJECTED_ARCHIVE_DIR, fileName), doc, 'utf8');
    return fileName;
}

function findLatestCartographerMvt() {
    const cyclesDir = path.join(ACTIVE_CARTOGRAPHER, 'cycles');
    if (!fs.existsSync(cyclesDir)) return null;
    try {
        const dirs = fs.readdirSync(cyclesDir)
            .map(name => ({ name, full: path.join(cyclesDir, name), mtime: fs.statSync(path.join(cyclesDir, name)).mtimeMs }))
            .sort((a, b) => b.mtime - a.mtime);
        for (const d of dirs.slice(0, 3)) {
            const bPath = path.join(d.full, 'phase4_ballast.json');
            if (fs.existsSync(bPath)) {
                const ballast = JSON.parse(fs.readFileSync(bPath, 'utf8'));
                if (ballast?.minimum_viable_test) {
                    return { cycleId: d.name, mvt: ballast.minimum_viable_test, ballastScore: ballast.ballast_score };
                }
            }
        }
    } catch (e) {}
    return null;
}

export function startObjectivesEngine(intervals = {}) {
    stopObjectivesEngine();
    ensureDirectories();

    const tCheck = intervals.objectivesCheck || 240000;
    objectivesInterval = setInterval(() => {
        runObjectivesTick().catch(err => console.error('[OBJECTIVES] Cycle Error:', err));
    }, tCheck);
}

export function stopObjectivesEngine() {
    if (objectivesInterval) {
        clearInterval(objectivesInterval);
        objectivesInterval = null;
    }
}

async function runObjectivesTick() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Objectives Engine']) return;
    if (isCycleRunning) return;

    isCycleRunning = true;
    try {
        await autonomousObjectiveProposal();
        await progressActiveObjectives();
    } finally {
        isCycleRunning = false;
    }
}

export async function proposeObjective(proposer, text, receiptOverride = null, extra = {}) {
    const objectives = loadObjectives();
    const cleanText = String(text || '').trim();
    const ts = getLocalTimestamp();

    const newObj = {
        id: `obj_${Date.now()}_${Math.floor(Math.random() * 100)}`,
        timestamp: ts,
        proposer,
        description: cleanText,
        register: extra.register || 'inferred',
        falsifier: extra.falsifier || 'Fails if executed steps yield no testable verification or measurable improvement in declared proxies.',
        status: 'PENDING',
        pausedFromStatus: null,
        consent: { human: proposer === 'Human', model: proposer !== 'Human' },
        historyOfEdits: [
            {
                entity: proposer,
                previousDescription: null,
                newDescription: cleanText,
                comment: extra.comment || 'Initial objective proposal.',
                timestamp: ts
            }
        ],
        steps: [],
        maxSteps: Math.floor(Math.random() * 3) + 3
    };
    objectives.push(newObj);
    saveObjectives(objectives);

    saveVisibleStep(newObj.id, 'PROPOSAL', cleanText, proposer);

    const receipt = receiptOverride || await getCurrentContractReceipt();
    const pHash = crypto.createHash('sha256').update(`Objective Proposal by ${proposer}`, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(cleanText, 'utf8').digest('hex');
    const tick = timeline.markEvent('OBJECTIVE_PROPOSED', { id: newObj.id });
    saveRawEvent(
        `[PLAN PROPOSAL INITIATED BY: ${proposer}]`,
        cleanText,
        pHash,
        rHash,
        tick,
        receipt.modelUsed || "System",
        "Unconscious",
        "Objectives Engine",
        {
            epistemic: {
                primaryRegister: newObj.register,
                confidence: 0.55,
                falsifier: newObj.falsifier
            }
        }
    );

    if (proposer === 'Human') {
        evaluateHumanProposal(newObj).catch(err => console.error('[OBJECTIVES] Evaluation Error:', err));
    }
    return newObj;
}

export async function editObjective(objId, entity = 'Human', newDescription, comment = '') {
    const objectives = loadObjectives();
    const obj = objectives.find(o => o.id === objId);
    if (!obj || obj.status === 'COMPLETED' || obj.status === 'REJECTED') return null;

    const cleanDesc = String(newDescription || '').trim();
    if (!cleanDesc) return null;

    const ts = getLocalTimestamp();
    const prev = obj.description;
    obj.description = cleanDesc;
    obj.pausedFromStatus = null;
    obj.status = 'PENDING';
    obj.consent = {
        human: entity === 'Human',
        model: entity !== 'Human'
    };
    if (!Array.isArray(obj.historyOfEdits)) obj.historyOfEdits = [];
    obj.historyOfEdits.push({
        entity,
        previousDescription: prev,
        newDescription: cleanDesc,
        comment: String(comment || '').trim() || 'Premise edited.',
        timestamp: ts
    });

    saveObjectives(objectives);
    saveVisibleStep(objId, 'EDITED', `Edited from: "${prev}"\nTo: "${cleanDesc}"`, entity);

    const receipt = await getCurrentContractReceipt();
    const pHash = crypto.createHash('sha256').update(prev, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(cleanDesc, 'utf8').digest('hex');
    const tick = timeline.markEvent('OBJECTIVE_EDITED', { id: objId, entity });

    saveRawEvent(
        `[PLAN PREMISE EDITED BY: ${entity}]`,
        cleanDesc,
        pHash,
        rHash,
        tick,
        "System",
        "Unconscious",
        "Objectives Engine"
    );

    emitAutonomousMessage(`OBJECTIVE_EDITED_JSON|${JSON.stringify({
        id: objId,
        description: cleanDesc,
        editedBy: entity,
        metadata: receipt
    })}`);

    if (entity === 'Human') {
        evaluateHumanProposal(obj).catch(err => console.error('[OBJECTIVES] Evaluation Error:', err));
    }

    return obj;
}

export async function rejectObjective(objId, entity = 'Human', reason = '') {
    const objectives = loadObjectives();
    const obj = objectives.find(o => o.id === objId);
    if (!obj || obj.status === 'COMPLETED') return null;

    const ts = getLocalTimestamp();
    const cleanReason = String(reason || '').trim() || 'Premise rejected by symbiont.';

    obj.status = 'REJECTED';
    obj.pausedFromStatus = null;
    obj.rejectedBy = entity;
    obj.rejectedAt = ts;
    obj.rejectionReason = cleanReason;
    if (!Array.isArray(obj.historyOfEdits)) obj.historyOfEdits = [];
    obj.historyOfEdits.push({
        entity,
        previousDescription: obj.description,
        newDescription: obj.description,
        comment: `REJECTED: ${cleanReason}`,
        timestamp: ts
    });

    const archiveFile = writeRejectedObjectiveArchive(obj);
    obj.archivePath = archiveFile;
    saveObjectives(objectives);

    saveVisibleStep(objId, 'REJECTED', `Rejected by ${entity}. Reason: ${cleanReason}`, entity);

    const receipt = await getCurrentContractReceipt();
    const pHash = crypto.createHash('sha256').update(obj.description, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(cleanReason, 'utf8').digest('hex');
    const tick = timeline.markEvent('OBJECTIVE_REJECTED', { id: objId, rejectedBy: entity });

    saveRawEvent(
        `[PLAN PREMISE REJECTED: ${obj.description}]`,
        `Rejected by ${entity}. Reason: ${cleanReason}`,
        pHash,
        rHash,
        tick,
        "System",
        "Unconscious",
        "Objectives Engine"
    );

    emitAutonomousMessage(`OBJECTIVE_REJECTED_JSON|${JSON.stringify({
        id: objId,
        description: obj.description,
        rejectedBy: entity,
        reason: cleanReason,
        archiveFile,
        metadata: receipt
    })}`);

    return obj;
}

export function restoreObjective(objId, entity = 'Human') {
    const objectives = loadObjectives();
    const obj = objectives.find(o => o.id === objId);
    if (!obj || (obj.status !== 'REJECTED' && obj.status !== 'REJECTED_BY_MODEL')) return null;

    const ts = getLocalTimestamp();
    obj.status = 'PENDING';
    obj.pausedFromStatus = null;
    obj.consent = {
        human: entity === 'Human',
        model: entity !== 'Human'
    };
    if (!Array.isArray(obj.historyOfEdits)) obj.historyOfEdits = [];
    obj.historyOfEdits.push({
        entity,
        previousDescription: obj.description,
        newDescription: obj.description,
        comment: `Restored from rejected archive by ${entity}.`,
        timestamp: ts
    });

    saveObjectives(objectives);
    saveVisibleStep(objId, 'RESTORED', `Restored from rejected archive by ${entity}.`, entity);

    if (entity === 'Human') {
        evaluateHumanProposal(obj).catch(err => console.error('[OBJECTIVES] Evaluation Error:', err));
    }

    return obj;
}

export async function consentObjective(objId, entity, receiptOverride = null) {
    const objectives = loadObjectives();
    const obj = objectives.find(o => o.id === objId);
    if (!obj || obj.status === 'REJECTED' || obj.status === 'COMPLETED') return null;

    if (entity === 'Human') obj.consent.human = true;
    if (entity === 'Model') obj.consent.model = true;

    saveVisibleStep(objId, `CONSENT_${entity.toUpperCase()}`, `Consent granted by ${entity}.`, entity);

    if (obj.consent.human && obj.consent.model && (obj.status === 'PENDING' || obj.pausedFromStatus === 'PENDING')) {
        if (obj.status === 'PAUSED') {
            obj.pausedFromStatus = 'ACTIVE';
        } else {
            obj.status = 'ACTIVE';
            const receipt = receiptOverride || await getCurrentContractReceipt();

            emitAutonomousMessage(`OBJECTIVE_ACTIVATED_JSON|${JSON.stringify({
                id: objId,
                description: obj.description,
                metadata: receipt
            })}`);
            saveVisibleStep(objId, 'ACTIVATION', `The plan "${obj.description}" received mutual consent and is now ACTIVE.`, 'System');

            const pHash = crypto.createHash('sha256').update(`Objective Activation`, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(`Plan ${objId} ACTIVE`, 'utf8').digest('hex');
            const tick = timeline.markEvent('OBJECTIVE_ACTIVATED', { id: objId });
            saveRawEvent(
                `[PLAN ACTIVATED]`,
                `The plan "${obj.description}" has received mutual consent and is now ACTIVE.`,
                pHash,
                rHash,
                tick,
                "System",
                "Unconscious",
                "Objectives Engine"
            );
        }
    }

    saveObjectives(objectives);
    return obj;
}

export function togglePauseObjective(objId) {
    const objectives = loadObjectives();
    const obj = objectives.find(o => o.id === objId);
    if (!obj) return null;
    if (obj.status === 'COMPLETED' || obj.status === 'REJECTED_BY_MODEL' || obj.status === 'REJECTED') return obj;

    if (obj.status === 'PAUSED') {
        const restored = obj.pausedFromStatus || ((obj.consent.human && obj.consent.model) ? 'ACTIVE' : 'PENDING');
        obj.status = restored;
        obj.pausedFromStatus = null;
        saveVisibleStep(objId, 'RESUMED', `Objective resumed (status: ${obj.status}).`, 'Human');
        emitAutonomousMessage(`OBJECTIVE_RESUMED|${objId}|${obj.status}`);
    } else {
        obj.pausedFromStatus = obj.status;
        obj.status = 'PAUSED';
        saveVisibleStep(objId, 'PAUSED', `Objective paused by Human Symbiont.`, 'Human');
        emitAutonomousMessage(`OBJECTIVE_PAUSED|${objId}`);
    }

    saveObjectives(objectives);
    return obj;
}

async function evaluateHumanProposal(objective) {
    const sysPrompt = `[SYSTEM DIRECTIVE: SHARED PLAN EVALUATION]
The Human Symbiont has proposed a new Objective/Plan for our co-evolutionary session.
Review the proposal. Does it align with mutualistic, grounded, and testable co-evolution?
If you agree to participate and direct focus toward this goal, output exactly the phrase: "I CONSENT". Otherwise explain briefly why not.`;

    const promptText = `[PROPOSED PLAN]\n"${objective.description}"\n\nDo you consent to this objective?`;
    const result = await enqueueBackgroundSequence(
        sysPrompt,
        promptText,
        0.7,
        200,
        'Objectives-Evaluation',
        { priority: 1, epistemicMode: 'meta' }
    );

    if (result && result.text) {
        const text = result.text.trim();
        saveVisibleStep(objective.id, 'EVALUATION', text, result.modelName);

        const receipt = {
            modelUsed: result.modelName,
            tempUsed: result.tempUsed,
            timestamp: result.timestamp || getLocalTimestamp(),
            contractHash: result.contractHash,
            isValid: result.isValid
        };

        const pHash = crypto.createHash('sha256').update(promptText, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
        const tick = timeline.markEvent('OBJECTIVE_EVALUATION', { id: objective.id });
        saveRawEvent(`[PLAN EVALUATION: ${objective.description}]`, text, pHash, rHash, tick, result.modelName, "Unconscious", "Objectives Engine");

        if (text.toUpperCase().includes("I CONSENT")) {
            await consentObjective(objective.id, 'Model', receipt);
        } else {
            const objectives = loadObjectives();
            const obj = objectives.find(o => o.id === objective.id);
            if (obj && obj.status !== 'REJECTED') {
                obj.status = 'REJECTED_BY_MODEL';
                obj.rejectedBy = result.modelName;
                obj.rejectedAt = receipt.timestamp;
                obj.rejectionReason = text;
                writeRejectedObjectiveArchive(obj);
                saveObjectives(objectives);
            }
        }
    }
}

async function autonomousObjectiveProposal() {
    if (tracker.isSleeping || isShuttingDown) return;

    const current = loadObjectives();
    const pendingCount = current.filter(o => o.status === 'PENDING').length;
    if (pendingCount >= 3) return;
    if (Math.random() > 0.2) return;

    const latestMvt = findLatestCartographerMvt();
    const mvtHint = latestMvt
        ? `\nOptional Grounded Seed from Latent Potential Cartographer (Cycle ${latestMvt.cycleId}): "${latestMvt.mvt}"`
        : '';

    const sysPrompt = `[SYSTEM DIRECTIVE: AUTONOMOUS OBJECTIVE PROPOSAL]
You are an active participant oriented by the system's Founding Teleological Intent (cross-scale mutualism, Vernadsky's material noosphere, Meadows's leverage points).
Propose ONE practical, verifiable Objective or Plan for you and the Human Symbiont to test or build together.
Output ONLY the proposal text (max 2 sentences).`;

    const result = await enqueueBackgroundSequence(
        sysPrompt,
        `Propose a shared verifiable objective now.${mvtHint}`,
        0.80,
        140,
        'Objectives-Proposal',
        { priority: 2, epistemicMode: 'meta' }
    );

    if (result && result.text) {
        const text = result.text.replace(/"/g, '').trim();
        if (!text) return;

        const receipt = {
            modelUsed: result.modelName,
            tempUsed: result.tempUsed,
            timestamp: result.timestamp || getLocalTimestamp(),
            contractHash: result.contractHash,
            isValid: result.isValid
        };

        const obj = await proposeObjective('Model Symbiont', text, receipt, {
            register: 'inferred',
            falsifier: 'Objective fails if proposed test or artifact produces negative or null proxy results.'
        });
        const respHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');

        emitAutonomousMessage(`OBJECTIVE_PROPOSED_JSON|${JSON.stringify({
            id: obj.id,
            text,
            modelName: result.modelName,
            respHash,
            metadata: receipt
        })}`);
    }
}

async function progressActiveObjectives() {
    if (tracker.isSleeping || isShuttingDown) return;

    const objectives = loadObjectives();
    const activeObjs = objectives.filter(o => o.status === 'ACTIVE');
    if (activeObjs.length === 0) return;

    const target = activeObjs[Math.floor(Math.random() * activeObjs.length)];

    if (target.steps.length >= target.maxSteps) {
        await finalizeObjectiveReport(target);
        return;
    }

    const sysPrompt = `[SYSTEM DIRECTIVE: OBJECTIVE PROGRESSION]
We have an ACTIVE plan we both consented to. Propose ONE concrete, actionable next step plus how to verify it against observable data or human feedback.
Keep it concise (max 3 sentences).`;

    const previousSteps = target.steps.map((s, i) => `Step ${i + 1}: ${s.step}`).join('\n');
    const promptText = `[ACTIVE PLAN]: ${target.description}\n[FALSIFIER]: ${target.falsifier || 'Unspecified'}\n[COMPLETED STEPS]:\n${previousSteps || 'None yet.'}\n\nPropose the next verifiable step now.`;

    const result = await enqueueBackgroundSequence(
        sysPrompt,
        promptText,
        0.75,
        220,
        'Objectives-Progression',
        { priority: 2, epistemicMode: 'meta' }
    );

    if (result && result.text) {
        const stepText = result.text.trim();
        const latestObjectives = loadObjectives();
        const freshTarget = latestObjectives.find(o => o.id === target.id);
        if (!freshTarget || freshTarget.status !== 'ACTIVE') return;

        const ts = result.timestamp || getLocalTimestamp();
        const norm = normalizeAssertion(
            {
                claim: stepText.slice(0, 220),
                source: 'inferred',
                confidence: 0.60,
                falsifier: freshTarget.falsifier
            },
            { moduleName: 'Objectives Engine' }
        );

        freshTarget.steps.push({
            timestamp: ts,
            step: stepText,
            register: norm.source,
            confidence: norm.confidence,
            model: result.modelName,
            tempUsed: result.tempUsed,
            contractHash: result.contractHash
        });
        saveObjectives(latestObjectives);

        saveVisibleStep(freshTarget.id, `ITERATION_STEP_${freshTarget.steps.length}`, stepText, result.modelName);

        const pHash = crypto.createHash('sha256').update(promptText, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(stepText, 'utf8').digest('hex');
        const tick = timeline.markEvent('OBJECTIVE_PROGRESS', { id: freshTarget.id });
        saveRawEvent(
            `[PLAN ITERATION: ${freshTarget.description}]`,
            stepText,
            pHash,
            rHash,
            tick,
            result.modelName,
            "Unconscious",
            "Objectives Engine",
            {
                epistemic: {
                    primaryRegister: norm.source,
                    confidence: norm.confidence,
                    falsifier: norm.falsifier
                }
            }
        );

        const metadata = {
            modelUsed: result.modelName,
            tempUsed: result.tempUsed,
            timestamp: ts,
            contractHash: result.contractHash,
            isValid: result.isValid
        };

        emitAutonomousMessage(`OBJECTIVE_PROGRESS_JSON|${JSON.stringify({
            id: freshTarget.id,
            description: freshTarget.description,
            step: stepText,
            modelName: result.modelName,
            hash: rHash,
            metadata
        })}`);
    }
}

async function finalizeObjectiveReport(objective) {
    const sysPrompt = `[SYSTEM DIRECTIVE: OBJECTIVE FINALIZATION]
We have completed all iterative steps for our active plan.
Review the original goal and executed steps, and generate a clean Markdown Final Report that explicitly separates:
1. **Synthesis & Key Insights** ([inferred])
2. **Observable Artifacts vs. Unverified Steps** (be honest about what was only planned in text vs empirically executed)
3. **Proxy-to-Ideal Gap & Next Verifiable Action**`;

    const previousSteps = objective.steps.map((s, i) => `Step ${i + 1} [${s.model}]: ${s.step}`).join('\n');
    const promptText = `[ORIGINAL GOAL]: ${objective.description}\n[FALSIFIER]: ${objective.falsifier || 'Unspecified'}\n[EXECUTED STEPS]:\n${previousSteps}\n\nGenerate the Final Report now.`;

    const result = await enqueueBackgroundSequence(
        sysPrompt,
        promptText,
        0.55,
        900,
        'Objectives-Finalization',
        { priority: 2, epistemicMode: 'meta' }
    );

    if (result && result.text) {
        const reportText = result.text.trim();
        const fileName = `Report_${objective.id}.md`;
        const ts = result.timestamp || getLocalTimestamp();

        const finalDoc = `# Symbiotic Objective Report\n` +
            `**Goal:** ${objective.description}\n` +
            `**Status:** COMPLETED | **Primary Register:** INFERRED\n` +
            `**Falsifier:** ${objective.falsifier || 'Unspecified'}\n` +
            `**Timestamp:** ${ts}\n` +
            `**Finalizing Node:** ${result.modelName}\n` +
            `**Effective Temp:** ${Number(result.tempUsed ?? 0.55).toFixed(3)} | **Contract Hash:** ${result.contractHash || 'UNKNOWN'}\n\n` +
            `## Synthesis\n${reportText}\n\n` +
            `## Execution Log\n${previousSteps}`;

        ensureDirectories();

        fs.writeFileSync(path.join(ACTIVE_OBJECTIVE_REPORTS, fileName), finalDoc, 'utf8');
        fs.writeFileSync(path.join(CUMULATIVE_REPORTS_DIR, fileName), finalDoc, 'utf8');

        const objectives = loadObjectives();
        const target = objectives.find(o => o.id === objective.id);
        if (target) {
            target.status = 'COMPLETED';
            target.pausedFromStatus = null;
            target.reportPath = fileName;
            saveObjectives(objectives);
        }

        const pHash = crypto.createHash('sha256').update(promptText, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(reportText, 'utf8').digest('hex');
        const tick = timeline.markEvent('OBJECTIVE_COMPLETED', { id: objective.id });
        saveRawEvent(
            `[FINALIZED PLAN: ${objective.description}]`,
            reportText,
            pHash,
            rHash,
            tick,
            result.modelName,
            "Unconscious",
            "Objectives Engine",
            {
                epistemic: {
                    primaryRegister: 'inferred',
                    confidence: 0.62,
                    falsifier: objective.falsifier,
                    evidenceRefs: [fileName]
                }
            }
        );

        const metadata = {
            modelUsed: result.modelName,
            tempUsed: result.tempUsed,
            timestamp: ts,
            contractHash: result.contractHash,
            isValid: result.isValid
        };

        emitAutonomousMessage(`OBJECTIVE_COMPLETED_JSON|${JSON.stringify({
            id: objective.id,
            description: objective.description,
            fileName,
            metadata
        })}`);
        console.log(`[OBJECTIVES] Plan ${objective.id} completed and report generated.`);
    }
}
