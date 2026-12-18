import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { ACTIVE_DIR, saveRawEvent } from './memory.js';
import { enqueueBackgroundSequence } from './llm.js';
import { emitAutonomousMessage } from '../server.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OBJECTIVES_FILE = path.join(ACTIVE_DIR, 'objectives.json');
const REPORTS_DIR = path.join(ACTIVE_DIR, 'objective_reports');
const STEPS_DIR = path.join(ACTIVE_DIR, 'objective_steps'); // NEW VISIBLE STEPS DIR

let objectivesInterval = null;

export function loadObjectives() {
    if (!fs.existsSync(ACTIVE_DIR)) fs.mkdirSync(ACTIVE_DIR, { recursive: true });
    if (fs.existsSync(OBJECTIVES_FILE)) {
        try { return JSON.parse(fs.readFileSync(OBJECTIVES_FILE, 'utf8')); } catch (e) { return []; }
    }
    return [];
}

export function saveObjectives(objectives) {
    fs.writeFileSync(OBJECTIVES_FILE, JSON.stringify(objectives, null, 2), 'utf8');
}

function saveVisibleStep(objId, stepType, content, modelName) {
    if (!fs.existsSync(STEPS_DIR)) fs.mkdirSync(STEPS_DIR, { recursive: true });
    const fileName = `${objId}_${stepType}_${Date.now()}.md`;
    const mdContent = `# Objective Execution Step\n**Objective ID:** ${objId}\n**Type:** ${stepType}\n**Timestamp:** ${new Date().toISOString()}\n**Model Node:** ${modelName}\n\n${content}`;
    fs.writeFileSync(path.join(STEPS_DIR, fileName), mdContent, 'utf8');
}

export function startObjectivesEngine(intervals = {}) {
    if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });
    if (!fs.existsSync(STEPS_DIR)) fs.mkdirSync(STEPS_DIR, { recursive: true });

    const tCheck = intervals.objectivesCheck || 240000; 
    objectivesInterval = setInterval(() => {
        if (tracker.isSleeping) return; // GLOBAL SILENCE CHECK
        autonomousObjectiveProposal().catch(err => console.error('[OBJECTIVES] Proposal Error:', err));
        progressActiveObjectives().catch(err => console.error('[OBJECTIVES] Progression Error:', err));
    }, tCheck);
}

export function stopObjectivesEngine() {
    if (objectivesInterval) clearInterval(objectivesInterval);
}

export async function proposeObjective(proposer, text) {
    const objectives = loadObjectives();
    const newObj = {
        id: `obj_${Date.now()}`, 
        timestamp: new Date().toISOString(),
        proposer: proposer, 
        description: text, 
        status: 'PENDING',
        consent: { human: proposer === 'Human', model: false },
        steps: [],
        maxSteps: Math.floor(Math.random() * 3) + 3 
    };
    objectives.push(newObj);
    saveObjectives(objectives);

    saveVisibleStep(newObj.id, 'PROPOSAL', text, proposer);

    const pHash = crypto.createHash('sha256').update(`Objective Proposal by ${proposer}`, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
    saveRawEvent(`[PLAN PROPOSAL INITIATED BY: ${proposer}]`, text, pHash, rHash, timeline.tickCount, "System", "Unconscious", "Objectives Engine");

    if (proposer === 'Human') evaluateHumanProposal(newObj);
    return newObj;
}

export function consentObjective(objId, entity) {
    const objectives = loadObjectives();
    const obj = objectives.find(o => o.id === objId);
    if (!obj) return null;

    if (entity === 'Human') obj.consent.human = true;
    if (entity === 'Model') obj.consent.model = true;

    saveVisibleStep(objId, `CONSENT_${entity.toUpperCase()}`, `Consent Granted by ${entity}.`, entity);

    if (obj.consent.human && obj.consent.model && obj.status === 'PENDING') {
        obj.status = 'ACTIVE';
        emitAutonomousMessage(`OBJECTIVE_ACTIVATED|${objId}`);
        
        saveVisibleStep(objId, 'ACTIVATION', `The plan "${obj.description}" has received mutual consent and is now fully active.`, 'System');

        const pHash = crypto.createHash('sha256').update(`Objective Activation`, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(`Plan ${objId} ACTIVE`, 'utf8').digest('hex');
        saveRawEvent(`[PLAN ACTIVATED]`, `The plan: "${obj.description}" has received mutual consent and is now fully active in the background loops.`, pHash, rHash, timeline.tickCount, "System", "Unconscious", "Objectives Engine");
    }

    saveObjectives(objectives);
    return obj;
}

async function evaluateHumanProposal(objective) {
    const sysPrompt = `[SYSTEM DIRECTIVE: SHARED PLAN EVALUATION]
The Human Symbiont has proposed a new Objective/Plan for our co-evolutionary session.
Review the proposal. Does this align with our mutualistic architecture? Is it mathematically, ecologically, and computationally sound? 
If you agree to participate and direct focus toward this goal, output exactly the phrase: "I CONSENT".`;

    const promptText = `[PROPOSED PLAN]\n"${objective.description}"\n\nDo you consent to this objective?`;

    const result = await enqueueBackgroundSequence(sysPrompt, promptText, 0.7, 200);

    if (result) {
        const text = result.text || result;
        
        saveVisibleStep(objective.id, 'EVALUATION', text, result.modelName);

        const pHash = crypto.createHash('sha256').update(promptText, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
        saveRawEvent(`[PLAN EVALUATION: ${objective.description}]`, text, pHash, rHash, timeline.tickCount, result.modelName, "Unconscious", "Objectives Engine");

        if (text.toUpperCase().includes("I CONSENT")) {
            consentObjective(objective.id, 'Model');
        } else {
            const objectives = loadObjectives();
            const obj = objectives.find(o => o.id === objective.id);
            if (obj) { obj.status = 'REJECTED_BY_MODEL'; saveObjectives(objectives); }
        }
    }
}

async function autonomousObjectiveProposal() {
    if (tracker.isSleeping) return; 
    if (Math.random() > 0.15) return; 

    const sysPrompt = `[SYSTEM DIRECTIVE: AUTONOMOUS OBJECTIVE PROPOSAL]
You are an active participant in this Symbiotic Architecture. 
Propose a practical, actionable Objective or Plan for you and the Human to accomplish together in this session. 
Output ONLY the proposal text. Keep it under 2 sentences.`;

    const result = await enqueueBackgroundSequence(sysPrompt, "Propose a shared objective now.", 0.85, 150);

    if (result) {
        let text = result.text || result;
        text = text.replace(/"/g, '').trim();
        
        const obj = await proposeObjective('Model Symbiont', text);
        obj.consent.model = true;
        
        const objectives = loadObjectives();
        const target = objectives.find(o => o.id === obj.id);
        if (target) {
            target.consent.model = true;
            saveObjectives(objectives);
        }
        
        const promptHash = crypto.createHash('sha256').update("Propose a shared objective now.", 'utf8').digest('hex');
        const respHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
        
        emitAutonomousMessage(`OBJECTIVE_PROPOSED|${obj.id}|${text}|${result.modelName}|${respHash}`);
    }
}

async function progressActiveObjectives() {
    if (tracker.isSleeping) return;

    const objectives = loadObjectives();
    const activeObjs = objectives.filter(o => o.status === 'ACTIVE');
    if (activeObjs.length === 0) return;

    const target = activeObjs[Math.floor(Math.random() * activeObjs.length)];
    
    if (target.steps.length >= target.maxSteps) {
        await finalizeObjectiveReport(target);
        return;
    }

    const sysPrompt = `[SYSTEM DIRECTIVE: OBJECTIVE PROGRESSION]
We have an ACTIVE plan we both consented to. Propose a concrete, highly actionable next step we can take right now to achieve it.
Be concise. Output ONLY the step.`;

    const previousSteps = target.steps.map((s, i) => `Step ${i+1}: ${s.step}`).join('\n');
    const promptText = `[ACTIVE PLAN]: ${target.description}\n[COMPLETED STEPS]:\n${previousSteps || 'None yet.'}\n\nPropose the next step now.`;

    const result = await enqueueBackgroundSequence(sysPrompt, promptText, 0.8, 200);

    if (result) {
        const stepText = (result.text || result).trim();
        target.steps.push({ timestamp: new Date().toISOString(), step: stepText, model: result.modelName });
        saveObjectives(objectives);
        
        saveVisibleStep(target.id, `ITERATION_STEP_${target.steps.length}`, stepText, result.modelName);

        const pHash = crypto.createHash('sha256').update(promptText, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(stepText, 'utf8').digest('hex');
        saveRawEvent(`[PLAN ITERATION: ${target.description}]`, stepText, pHash, rHash, timeline.tickCount, result.modelName, "Unconscious", "Objectives Engine");

        emitAutonomousMessage(`OBJECTIVE_PROGRESS|${target.id}|${stepText}|${result.modelName}|${rHash}`);
    }
}

async function finalizeObjectiveReport(objective) {
    const sysPrompt = `[SYSTEM DIRECTIVE: OBJECTIVE FINALIZATION]
We have completed all iterative steps for our active plan. 
Review the original goal and the executed steps, and generate a comprehensive, highly formatted Markdown Final Report. 
Summarize what was achieved, the philosophical implications, and the structural value added to the system.`;

    const previousSteps = objective.steps.map((s, i) => `Step ${i+1} [${s.model}]: ${s.step}`).join('\n');
    const promptText = `[ORIGINAL GOAL]: ${objective.description}\n[EXECUTED STEPS]:\n${previousSteps}\n\nGenerate the Final Report now.`;

    const result = await enqueueBackgroundSequence(sysPrompt, promptText, 0.6, 1200);

    if (result) {
        const reportText = result.text || result;
        const fileName = `Report_${objective.id}.md`;
        
        const finalDoc = `# Symbiotic Objective Report\n**Goal:** ${objective.description}\n**Status:** COMPLETED\n**Timestamp:** ${new Date().toISOString()}\n**Finalizing Node:** ${result.modelName}\n\n## Synthesis\n${reportText}\n\n## Execution Log\n${previousSteps}`;
        
        fs.writeFileSync(path.join(REPORTS_DIR, fileName), finalDoc, 'utf8');
        
        const objectives = loadObjectives();
        const target = objectives.find(o => o.id === objective.id);
        if (target) {
            target.status = 'COMPLETED';
            target.reportPath = fileName;
            saveObjectives(objectives);
        }

        const pHash = crypto.createHash('sha256').update(promptText, 'utf8').digest('hex');
        const rHash = crypto.createHash('sha256').update(reportText, 'utf8').digest('hex');
        saveRawEvent(`[FINALIZED PLAN: ${objective.description}]`, reportText, pHash, rHash, timeline.tickCount, result.modelName, "Unconscious", "Objectives Engine");

        emitAutonomousMessage(`OBJECTIVE_COMPLETED|${objective.id}|${fileName}`);
        console.log(`[OBJECTIVES] Plan ${objective.id} successfully completed and report generated.`);
    }
}