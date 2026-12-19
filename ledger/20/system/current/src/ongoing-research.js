import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import {
    DATA_DIR,
    PERSISTENT_RESEARCH_DIR,
    ACTIVE_RESEARCH_PAPERS,
    saveRawEvent
} from './memory.js';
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
import { parseEpistemicTrailer, normalizeAssertion } from './epistemic-register.js';

export { PERSISTENT_RESEARCH_DIR };

const RESEARCH_FILE = path.join(DATA_DIR, 'research_projects.json');
const LEGACY_CUMULATIVE_PAPERS_DIR = path.join(DATA_DIR, 'research_papers');
export const ARCHIVED_REJECTED_RESEARCH_DIR = path.join(PERSISTENT_RESEARCH_DIR, 'archived_rejected');

export const ACTIVE_RESEARCH_DIR = PERSISTENT_RESEARCH_DIR;
export { ACTIVE_RESEARCH_PAPERS };

let researchInterval = null;
let isCycleRunning = false;

export const EXOGENOUS_PRISMATIC_REFRACTOR_HEADER = '### EXOGENOUS PRISMATIC REFRACTOR PROMPT';

export function buildExogenousPrismaticRefractorPrompt({
    researchTitle = '',
    activePremise = '',
    foreignFileName = '',
    foreignContent = ''
}) {
    const prompts = loadSystemPrompts();
    const template = prompts.exogenous_prismatic_refractor || `${EXOGENOUS_PRISMATIC_REFRACTOR_HEADER}
You are analyzing an exogenous information fragment (a foreign empirical framework, dataset, paper, or perspective) dropped directly into an active line of inquiry.
Do NOT merely summarize the foreign text. Instead, collide its reality against our active research premise and answer rigorously:
"Given this empirical reality and assumptions of the foreign framework, where does our premise bend, break, or reveal something unexpected?"
When deriving verification queries, generate concise, keyword-focused queries.

Format your extraction cleanly in Markdown under these headings:
1. **Foreign Empirical Reality & Core Assumptions** (tag source basis: empirical dataset vs. theoretical framework)
2. **Where Our Premise Bends or Breaks**
3. **Unexpected Revelations, Falsifier & Actionable Synthesis**`;

    const sysDirective = template.includes(EXOGENOUS_PRISMATIC_REFRACTOR_HEADER)
        ? template
        : `${EXOGENOUS_PRISMATIC_REFRACTOR_HEADER}\n${template}`;

    const userPrompt = `[ACTIVE RESEARCH PREMISE]: ${researchTitle}
[CURRENT MONOGRAPH CONTEXT]:
${activePremise || 'Initial inquiry stage — no paragraphs authored yet.'}

[EXOGENOUS FILE: ${foreignFileName}]
${String(foreignContent || '').substring(0, 4500)}

Execute the Exogenous Prismatic Refractor analysis and produce the exogenous-information-fragment now.`;

    return { sysDirective, userPrompt };
}

function ensureDirectories() {
    [
        DATA_DIR,
        PERSISTENT_RESEARCH_DIR,
        ACTIVE_RESEARCH_PAPERS,
        ARCHIVED_REJECTED_RESEARCH_DIR
    ].forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });
}

function migrateLegacyResearchPapers() {
    if (!fs.existsSync(LEGACY_CUMULATIVE_PAPERS_DIR)) return;
    try {
        for (const f of fs.readdirSync(LEGACY_CUMULATIVE_PAPERS_DIR)) {
            const src = path.join(LEGACY_CUMULATIVE_PAPERS_DIR, f);
            const dst = path.join(ACTIVE_RESEARCH_PAPERS, f);
            if (fs.statSync(src).isFile() && !fs.existsSync(dst)) {
                fs.copyFileSync(src, dst);
            }
        }
    } catch (e) {}
}

export function loadResearchProjects() {
    ensureDirectories();
    if (fs.existsSync(RESEARCH_FILE)) {
        try {
            const list = JSON.parse(fs.readFileSync(RESEARCH_FILE, 'utf8'));
            if (Array.isArray(list)) {
                return list.map(p => ({
                    ...p,
                    exogenousFragments: Array.isArray(p.exogenousFragments) ? p.exogenousFragments : [],
                    paragraphs: Array.isArray(p.paragraphs) ? p.paragraphs : [],
                    historyOfEdits: Array.isArray(p.historyOfEdits) ? p.historyOfEdits : []
                }));
            }
            return [];
        } catch (e) {
            return [];
        }
    }
    return [];
}

export function saveResearchProjects(projects) {
    ensureDirectories();
    fs.writeFileSync(RESEARCH_FILE, JSON.stringify(projects, null, 2), 'utf8');
}

function buildResearchMarkdownContent(project) {
    let doc = `# Ongoing Research Monograph: ${project.currentTitle}\n`;
    doc += `**Project ID:** ${project.id}\n`;
    doc += `**Status:** ${project.status}\n`;
    doc += `**Target Iterations:** ${project.currentIterations} / ${project.targetIterations}\n`;
    doc += `**Bilateral Authors:** Human Symbiont & Model Symbiont (${project.finalizingNode || 'LFM2.5'})\n`;
    doc += `**Last Updated:** ${getLocalTimestamp()}\n`;

    if (project.status === 'REJECTED') {
        doc += `**Rejected By:** ${project.rejectedBy || 'Human'}\n`;
        doc += `**Rejected At:** ${project.rejectedAt || getLocalTimestamp()}\n`;
        doc += `**Rejection Reason:** ${project.rejectionReason || 'Premise rejected.'}\n`;
    }
    doc += `\n`;

    doc += `## Title Negotiation & Provenance\n`;
    (project.historyOfEdits || []).forEach((h, i) => {
        doc += `- *Revision ${i + 1} (${h.entity} | ${h.timestamp}):* "${h.suggestedTitle}" (${h.suggestedIterations} iterations). Reason: ${h.comment || 'N/A'}\n`;
    });

    const fragments = Array.isArray(project.exogenousFragments) ? project.exogenousFragments : [];
    if (fragments.length > 0) {
        doc += `\n---\n\n## Exogenous Information Fragments (\`exogenous-information-fragment\`)\n\n`;
        fragments.forEach((frag, idx) => {
            doc += `### Fragment ${idx + 1}: ${frag.fileName} [${frag.status}]\n`;
            doc += `**ID:** ${frag.id} | **Tag:** \`${frag.tag || 'exogenous-information-fragment'}\` | **Register:** ${(frag.register || 'inferred').toUpperCase()} | **Added:** ${frag.timestamp}\n\n`;
            if (frag.extractedText) {
                doc += `${frag.extractedText}\n\n`;
            } else {
                doc += `*Pending prismatic refraction...*\n\n`;
            }
        });
    }

    doc += `\n---\n\n## Cumulative Monograph\n\n`;

    if (!project.paragraphs || project.paragraphs.length === 0) {
        doc += `*Awaiting first paragraph synthesis...*\n`;
    } else {
        project.paragraphs.forEach(p => {
            const reg = (p.register || 'inferred').toUpperCase();
            const confStr = p.confidence !== null && p.confidence !== undefined ? ` | Conf: ${Number(p.confidence).toFixed(2)}` : '';
            const tempStr = p.tempUsed !== undefined ? ` | Temp: ${Number(p.tempUsed).toFixed(3)}` : '';
            const hashStr = p.contractHash ? ` | Contract: ${p.contractHash.slice(0, 12)}...` : '';
            doc += `### [Iteration ${p.iteration} of ${project.targetIterations} | REGISTER: ${reg}${confStr} | ${p.timestamp}${tempStr}${hashStr}]\n`;
            if (p.falsifier) {
                doc += `> **Falsifier:** ${p.falsifier}\n\n`;
            }
            doc += `${p.text}\n\n`;
        });
    }

    return doc;
}

function updateResearchMarkdownDocuments(project) {
    ensureDirectories();
    const fileName = `${project.id}.md`;
    const activePath = path.join(PERSISTENT_RESEARCH_DIR, fileName);
    const archivedPath = path.join(ARCHIVED_REJECTED_RESEARCH_DIR, fileName);
    const doc = buildResearchMarkdownContent(project);

    if (project.status === 'REJECTED') {
        fs.writeFileSync(archivedPath, doc, 'utf8');
        if (fs.existsSync(activePath)) {
            try { fs.rmSync(activePath, { force: true }); } catch (e) {}
        }
    } else {
        fs.writeFileSync(activePath, doc, 'utf8');
        if (fs.existsSync(archivedPath)) {
            try { fs.rmSync(archivedPath, { force: true }); } catch (e) {}
        }
    }
}

export function startResearchEngine(intervals = {}) {
    stopResearchEngine();
    ensureDirectories();
    migrateLegacyResearchPapers();

    const projects = loadResearchProjects();
    projects.forEach(p => updateResearchMarkdownDocuments(p));

    const cadenceMs = intervals.researchCadence || 300000;

    researchInterval = setInterval(() => {
        runResearchCycle().catch(err =>
            console.error('[RESEARCH] Cycle execution error:', err)
        );
    }, cadenceMs);

    setTimeout(() => {
        runResearchCycle().catch(() => {});
    }, 20000);

    console.log(`[RESEARCH] Ongoing Research Engine online (${cadenceMs / 60000} min cadence, unified folder: ${PERSISTENT_RESEARCH_DIR}).`);
}

export function stopResearchEngine() {
    if (researchInterval) {
        clearInterval(researchInterval);
        researchInterval = null;
    }
}

async function runResearchCycle() {
    if (isCycleRunning || tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Ongoing Research']) {
        return;
    }

    isCycleRunning = true;
    try {
        await processPendingExogenousFragments();
        await processActiveResearchStreams();
        await evaluatePendingNegotiations();
        await checkAutonomousProposal();
    } finally {
        isCycleRunning = false;
    }
}

export async function proposeResearch(proposer, initialTitle, targetIterations = 50, receiptOverride = null) {
    const projects = loadResearchProjects();
    const clampedIterations = Math.max(10, Math.min(50, parseInt(targetIterations, 10) || 50));

    const newProject = {
        id: `research_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        timestamp: getLocalTimestamp(),
        status: 'NEGOTIATING',
        proposer,
        currentTitle: initialTitle.trim(),
        targetIterations: clampedIterations,
        currentIterations: 0,
        consent: {
            human: proposer === 'Human',
            model: proposer !== 'Human'
        },
        historyOfEdits: [
            {
                entity: proposer,
                suggestedTitle: initialTitle.trim(),
                suggestedIterations: clampedIterations,
                comment: 'Initial research proposal.',
                timestamp: getLocalTimestamp()
            }
        ],
        exogenousFragments: [],
        paragraphs: [],
        finalPaperPath: null,
        finalizingNode: null
    };

    projects.push(newProject);
    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(newProject);

    const receipt = receiptOverride || await getCurrentContractReceipt();
    const tick = timeline.markEvent('RESEARCH_PROPOSED', { id: newProject.id, title: newProject.currentTitle });
    const pHash = crypto.createHash('sha256').update(initialTitle, 'utf8').digest('hex');
    saveRawEvent(
        `[RESEARCH PROPOSAL: ${newProject.currentTitle}]`,
        `Initial proposal by ${proposer}. Target iterations: ${clampedIterations}`,
        pHash,
        pHash,
        tick,
        receipt.modelUsed || "System",
        "Unconscious",
        "Ongoing Research",
        {
            epistemic: {
                primaryRegister: 'inferred',
                confidence: 0.50,
                falsifier: `Inquiry "${newProject.currentTitle}" yields no testable hypotheses or exogenous grounding.`
            }
        }
    );

    emitAutonomousMessage(`RESEARCH_PROPOSAL_JSON|${JSON.stringify({
        projectId: newProject.id,
        title: newProject.currentTitle,
        proposer,
        targetIterations: clampedIterations,
        metadata: receipt
    })}`);

    if (proposer === 'Human') {
        evaluateHumanProposalOrEdit(newProject).catch(e => console.error('[RESEARCH] Model evaluation notice:', e));
    }

    return newProject;
}

export async function suggestResearchEdit(projectId, entity, revisedTitle, revisedIterations = null, comment = '') {
    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || proj.status === 'COMPLETED' || proj.status === 'REJECTED') return null;

    const cleanTitle = String(revisedTitle || '').trim();
    if (!cleanTitle) return null;

    const newIters = revisedIterations !== null && revisedIterations !== undefined
        ? Math.max(10, Math.min(50, parseInt(revisedIterations, 10) || proj.targetIterations))
        : proj.targetIterations;

    proj.currentTitle = cleanTitle;
    proj.targetIterations = newIters;
    proj.historyOfEdits.push({
        entity,
        suggestedTitle: cleanTitle,
        suggestedIterations: newIters,
        comment: String(comment || '').trim() || 'Title or scope revision.',
        timestamp: getLocalTimestamp()
    });

    proj.consent.human = (entity === 'Human');
    proj.consent.model = (entity !== 'Human');
    proj.status = 'NEGOTIATING';

    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(proj);

    const receipt = await getCurrentContractReceipt();
    timeline.markEvent('RESEARCH_REVISED', { id: proj.id, revisedBy: entity, title: cleanTitle });
    emitAutonomousMessage(`RESEARCH_REVISED_JSON|${JSON.stringify({
        projectId: proj.id,
        title: cleanTitle,
        revisedBy: entity,
        targetIterations: newIters,
        metadata: receipt
    })}`);

    if (entity === 'Human') {
        evaluateHumanProposalOrEdit(proj).catch(e => console.error('[RESEARCH] Model evaluation notice:', e));
    }

    return proj;
}

export async function rejectResearch(projectId, entity = 'Human', reason = '') {
    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || proj.status === 'COMPLETED') return null;

    const ts = getLocalTimestamp();
    const cleanReason = String(reason || '').trim() || 'Premise rejected by symbiont.';

    proj.status = 'REJECTED';
    proj.rejectedBy = entity;
    proj.rejectedAt = ts;
    proj.rejectionReason = cleanReason;
    proj.historyOfEdits.push({
        entity,
        suggestedTitle: proj.currentTitle,
        suggestedIterations: proj.targetIterations,
        comment: `REJECTED: ${cleanReason}`,
        timestamp: ts
    });

    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(proj);

    const receipt = await getCurrentContractReceipt();
    const tick = timeline.markEvent('RESEARCH_REJECTED', { id: proj.id, rejectedBy: entity });
    const pHash = crypto.createHash('sha256').update(proj.currentTitle, 'utf8').digest('hex');

    saveRawEvent(
        `[RESEARCH PREMISE REJECTED: ${proj.currentTitle}]`,
        `Rejected by ${entity}. Reason: ${cleanReason}`,
        pHash,
        pHash,
        tick,
        "System",
        "Unconscious",
        "Ongoing Research"
    );

    emitAutonomousMessage(`RESEARCH_REJECTED_JSON|${JSON.stringify({
        projectId: proj.id,
        title: proj.currentTitle,
        rejectedBy: entity,
        reason: cleanReason,
        metadata: receipt
    })}`);

    return proj;
}

export async function restoreResearch(projectId, entity = 'Human') {
    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || proj.status !== 'REJECTED') return null;

    const ts = getLocalTimestamp();
    proj.status = 'NEGOTIATING';
    proj.consent = {
        human: entity === 'Human',
        model: entity !== 'Human'
    };
    proj.historyOfEdits.push({
        entity,
        suggestedTitle: proj.currentTitle,
        suggestedIterations: proj.targetIterations,
        comment: `Restored from rejected archive by ${entity}.`,
        timestamp: ts
    });

    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(proj);

    timeline.markEvent('RESEARCH_RESTORED', { id: proj.id, restoredBy: entity });

    if (entity === 'Human') {
        evaluateHumanProposalOrEdit(proj).catch(e => console.error('[RESEARCH] Model evaluation notice:', e));
    }

    return proj;
}

export function consentResearch(projectId, entity) {
    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || proj.status === 'COMPLETED' || proj.status === 'REJECTED') return null;

    if (entity === 'Human') proj.consent.human = true;
    if (entity === 'Model') proj.consent.model = true;

    if (proj.consent.human && proj.consent.model) {
        proj.status = 'ACTIVE';
        timeline.markEvent('RESEARCH_ACTIVATED', { id: proj.id, title: proj.currentTitle });
        emitAutonomousMessage(`RESEARCH_ACTIVATED|${proj.id}|${proj.currentTitle}|${proj.targetIterations}`);

        saveRawEvent(
            `[RESEARCH ACTIVATED: ${proj.currentTitle}]`,
            `Bilateral consent granted. Research begins across ${proj.targetIterations} iterations.`,
            proj.id,
            proj.id,
            timeline.tickCount,
            "System",
            "Unconscious",
            "Ongoing Research"
        );
    }

    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(proj);
    return proj;
}

export function togglePauseResearch(projectId) {
    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || proj.status === 'COMPLETED' || proj.status === 'NEGOTIATING' || proj.status === 'REJECTED') return proj;

    if (proj.status === 'PAUSED') {
        proj.status = 'ACTIVE';
        emitAutonomousMessage(`RESEARCH_RESUMED|${proj.id}`);
    } else {
        proj.status = 'PAUSED';
        emitAutonomousMessage(`RESEARCH_PAUSED|${proj.id}`);
    }

    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(proj);
    return proj;
}

export async function addExogenousFileToResearch(projectId, fileName, content) {
    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj) throw new Error("Research project not found.");

    const cleanContent = String(content || '').trim();
    if (!cleanContent) throw new Error("Dropped file content is empty.");

    const safeFileName = path.basename(String(fileName || `exogenous_${Date.now()}.txt`)).replace(/[^a-zA-Z0-9._-]/g, '_');
    const projDir = path.join(PERSISTENT_RESEARCH_DIR, proj.id);
    const rawDir = path.join(projDir, 'exogenous_raw');
    const fragDir = path.join(projDir, 'exogenous_fragments');
    [projDir, rawDir, fragDir].forEach(d => {
        if (!fs.existsSync(d)) fs.mkdirSync(d, { recursive: true });
    });

    const rawFilePath = path.join(rawDir, safeFileName);
    fs.writeFileSync(rawFilePath, cleanContent, 'utf8');

    const fragId = `exo_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
    const fragEntry = {
        id: fragId,
        tag: 'exogenous-information-fragment',
        register: 'inferred',
        fileName: safeFileName,
        rawPath: rawFilePath,
        fragmentFile: null,
        status: 'PENDING',
        extractedText: null,
        timestamp: getLocalTimestamp()
    };

    if (!Array.isArray(proj.exogenousFragments)) proj.exogenousFragments = [];
    proj.exogenousFragments.push(fragEntry);

    saveResearchProjects(projects);
    updateResearchMarkdownDocuments(proj);

    processExogenousFragment(proj.id, fragId).catch(err =>
        console.error(`[RESEARCH-EXOGENOUS] Extraction error for ${fragId}:`, err)
    );

    return fragEntry;
}

export async function processExogenousFragment(projectId, fragmentId) {
    if (tracker.isSleeping || isShuttingDown) return null;

    const projects = loadResearchProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj || proj.status === 'REJECTED') return null;

    const frag = (proj.exogenousFragments || []).find(f => f.id === fragmentId);
    if (!frag || frag.status === 'EXTRACTED') return frag || null;

    if (!frag.rawPath || !fs.existsSync(frag.rawPath)) return null;
    const foreignContent = fs.readFileSync(frag.rawPath, 'utf8');

    const activePremise = (proj.paragraphs || [])
        .slice(-2)
        .map(p => `[Paragraph ${p.iteration} | ${(p.register || 'inferred').toUpperCase()}]: ${p.text}`)
        .join('\n\n');

    const { sysDirective, userPrompt } = buildExogenousPrismaticRefractorPrompt({
        researchTitle: proj.currentTitle,
        activePremise,
        foreignFileName: frag.fileName,
        foreignContent
    });

    console.log(`[RESEARCH-EXOGENOUS] Running Exogenous Prismatic Refractor for "${proj.currentTitle}" <- ${frag.fileName}...`);

    const result = await enqueueBackgroundSequence(
        sysDirective,
        userPrompt,
        0.45,
        950,
        `Exogenous-Refractor-${proj.id}`,
        { priority: 1, epistemicMode: 'meta' }
    );

    if (!result || !result.text || !result.text.trim()) return null;

    const extractedText = result.text.trim();
    const fragDir = path.join(PERSISTENT_RESEARCH_DIR, proj.id, 'exogenous_fragments');
    if (!fs.existsSync(fragDir)) fs.mkdirSync(fragDir, { recursive: true });

    const outName = `${frag.id}_exogenous-information-fragment.md`;
    const persistentFragPath = path.join(fragDir, outName);

    const falsifier = `Direct empirical check of "${frag.fileName}" or counter-data contradicts this prismatic synthesis.`;
    const fragDoc = `# Exogenous Information Fragment: ${frag.fileName}\n` +
        `**Tag:** \`exogenous-information-fragment\` | **Register:** INFERRED (Anchored to \`${frag.fileName}\`)\n` +
        `**Falsifier:** ${falsifier}\n` +
        `**Research Project:** ${proj.currentTitle} (\`${proj.id}\`)\n` +
        `**Timestamp:** ${result.timestamp || getLocalTimestamp()}\n` +
        `**Analyzing Node:** ${result.modelName}\n` +
        `**Effective Temp:** ${Number(result.tempUsed ?? 0.45).toFixed(3)}\n` +
        `**Contract Hash:** ${result.contractHash || 'UNKNOWN'}\n` +
        `**Prompt Used:** \`${EXOGENOUS_PRISMATIC_REFRACTOR_HEADER}\`\n\n` +
        `${extractedText}\n`;

    fs.writeFileSync(persistentFragPath, fragDoc, 'utf8');

    const freshList = loadResearchProjects();
    const freshProj = freshList.find(p => p.id === projectId);
    if (!freshProj) return null;

    const freshFrag = (freshProj.exogenousFragments || []).find(f => f.id === fragmentId);
    if (!freshFrag) return null;

    freshFrag.status = 'EXTRACTED';
    freshFrag.register = 'inferred';
    freshFrag.confidence = 0.72;
    freshFrag.falsifier = falsifier;
    freshFrag.extractedText = extractedText;
    freshFrag.fragmentFile = outName;
    freshFrag.model = result.modelName;
    freshFrag.tempUsed = result.tempUsed;
    freshFrag.contractHash = result.contractHash;
    freshFrag.extractedAt = result.timestamp || getLocalTimestamp();

    saveResearchProjects(freshList);
    updateResearchMarkdownDocuments(freshProj);

    const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(extractedText, 'utf8').digest('hex');
    const tick = timeline.markEvent('RESEARCH_EXOGENOUS_EXTRACTED', {
        projectId: freshProj.id,
        fragmentId: freshFrag.id,
        fileName: freshFrag.fileName
    });

    saveRawEvent(
        `[EXOGENOUS INFORMATION FRAGMENT | Research: ${freshProj.currentTitle} | File: ${freshFrag.fileName}]`,
        extractedText,
        pHash,
        rHash,
        tick,
        result.modelName,
        'Unconscious',
        'exogenous-information-fragment',
        {
            verifiedTelemetryRefs: [freshFrag.fileName],
            epistemic: {
                primaryRegister: 'inferred',
                confidence: 0.72,
                falsifier,
                evidenceRefs: [freshFrag.fileName, outName]
            }
        }
    );

    const metadata = {
        modelUsed: result.modelName,
        tempUsed: result.tempUsed,
        timestamp: result.timestamp || getLocalTimestamp(),
        contractHash: result.contractHash,
        isValid: result.isValid
    };

    emitAutonomousMessage(`RESEARCH_EXOGENOUS_JSON|${JSON.stringify({
        projectId: freshProj.id,
        title: freshProj.currentTitle,
        fragmentId: freshFrag.id,
        fileName: freshFrag.fileName,
        tag: 'exogenous-information-fragment',
        text: extractedText,
        metadata
    })}`);

    console.log(`[RESEARCH-EXOGENOUS] Extracted exogenous-information-fragment for ${freshFrag.fileName}.`);
    return freshFrag;
}

async function processPendingExogenousFragments() {
    const projects = loadResearchProjects();
    for (const proj of projects) {
        if (isShuttingDown || tracker.isSleeping) break;
        if (proj.status === 'REJECTED') continue;
        const pending = (proj.exogenousFragments || []).filter(f => f.status === 'PENDING');
        for (const frag of pending) {
            if (isShuttingDown || tracker.isSleeping) break;
            await processExogenousFragment(proj.id, frag.id);
        }
    }
}

function extractJsonObject(rawText) {
    if (!rawText || typeof rawText !== 'string') throw new Error("Empty response.");
    let clean = rawText.trim();
    if (clean.startsWith('```')) {
        clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
    }
    const firstBrace = clean.indexOf('{');
    const lastBrace = clean.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1) throw new Error("No JSON found.");
    return JSON.parse(clean.substring(firstBrace, lastBrace + 1));
}

async function evaluateHumanProposalOrEdit(project) {
    if (tracker.isSleeping || isShuttingDown) return;

    const sysPrompt = `[SYSTEM DIRECTIVE: RESEARCH NEGOTIATION]
You are a collaborative research co-author negotiating the title, scope, and iteration count for an ongoing research monograph.
Review the human partner's suggested research topic: "${project.currentTitle}" (Target Iterations: ${project.targetIterations}).

DECISION RULES:
- If the title is clear, grounded, and testable: Output "decision": "AGREE".
- If the title has ambiguities, is too broad, or needs empirical focus: Output "decision": "REVISE", provide an improved "counter_title", suggested iteration count (10 to 50), and concise reasoning.

Respond ONLY with valid JSON:
{
  "decision": "AGREE | REVISE",
  "counter_title": "string",
  "counter_iterations": 50,
  "reasoning": "string"
}`;

    const prompt = `Human Suggestion: "${project.currentTitle}" with ${project.targetIterations} iterations.\nEvaluate and respond with your JSON decision now.`;

    const result = await enqueueBackgroundSequence(
        sysPrompt,
        prompt,
        0.4,
        300,
        'Research-Negotiation',
        { priority: 1, epistemicMode: 'structured_json' }
    );
    if (!result || !result.text) return;

    try {
        const parsed = extractJsonObject(result.text);

        if (parsed.decision === 'AGREE') {
            console.log(`[RESEARCH] Model agreed with human suggestion for: "${project.currentTitle}"`);
            consentResearch(project.id, 'Model');
        } else if (parsed.decision === 'REVISE' && parsed.counter_title) {
            console.log(`[RESEARCH] Model proposed counter-title: "${parsed.counter_title}"`);
            await suggestResearchEdit(
                project.id,
                'Model Symbiont',
                parsed.counter_title,
                parsed.counter_iterations || project.targetIterations,
                parsed.reasoning || 'Refining title for empirical focus.'
            );
        }
    } catch (e) {
        if (result.text.toUpperCase().includes('AGREE')) {
            consentResearch(project.id, 'Model');
        }
    }
}

async function evaluatePendingNegotiations() {
    const projects = loadResearchProjects();
    const pendingFromHuman = projects.filter(p => p.status === 'NEGOTIATING' && p.consent?.human && !p.consent?.model);
    for (const proj of pendingFromHuman) {
        if (isShuttingDown || tracker.isSleeping) break;
        await evaluateHumanProposalOrEdit(proj);
    }
}

async function checkAutonomousProposal() {
    if (tracker.isSleeping || isShuttingDown) return;
    const projects = loadResearchProjects();
    const activeOrNeg = projects.filter(p => p.status === 'ACTIVE' || p.status === 'NEGOTIATING');
    if (activeOrNeg.length >= 3) return;
    if (Math.random() > 0.15) return;

    const sysPrompt = `[SYSTEM DIRECTIVE: AUTONOMOUS RESEARCH PROPOSAL]
You are a symbiotic research node oriented by Vernadsky's material noosphere and Margulis's symbiogenesis. Propose an emergent, testable scientific/philosophical research theme for you and your human partner to investigate collaboratively.
Output ONLY the raw title. Maximum 15 words.`;

    const result = await enqueueBackgroundSequence(
        sysPrompt,
        "Propose an ongoing research title now.",
        0.8,
        80,
        'Research-Autonomous-Proposal',
        { priority: 2, epistemicMode: 'meta' }
    );
    if (result && result.text) {
        const cleanTitle = result.text.replace(/["\n]/g, '').trim();
        if (cleanTitle.length > 5) {
            const receipt = {
                modelUsed: result.modelName,
                tempUsed: result.tempUsed,
                timestamp: result.timestamp || getLocalTimestamp(),
                contractHash: result.contractHash,
                isValid: result.isValid
            };
            await proposeResearch('Model Symbiont', cleanTitle, 50, receipt);
        }
    }
}

async function processActiveResearchStreams() {
    const projects = loadResearchProjects();
    const activeProjects = projects.filter(p => p.status === 'ACTIVE');

    for (const project of activeProjects) {
        if (isShuttingDown || tracker.isSleeping) break;

        if (project.currentIterations >= project.targetIterations) {
            await finalizeResearchMonograph(project);
            continue;
        }

        await synthesizeNextParagraph(project);
    }
}

async function synthesizeNextParagraph(project) {
    console.log(`[RESEARCH] Synthesizing Paragraph ${project.currentIterations + 1} of ${project.targetIterations} for: "${project.currentTitle}"...`);

    const recentParagraphs = (project.paragraphs || []).slice(-3).map((p) => {
        const reg = (p.register || 'inferred').toUpperCase();
        const confStr = p.confidence !== null && p.confidence !== undefined ? ` | Conf: ${p.confidence}` : '';
        const falsStr = p.falsifier ? ` | Falsifier: ${p.falsifier}` : '';
        return `[Previous Paragraph ${p.iteration} | REGISTER: ${reg}${confStr}${falsStr}]:\n${p.text}`;
    }).join('\n\n');

    const extractedFragments = (project.exogenousFragments || [])
        .filter(f => f.status === 'EXTRACTED' && f.extractedText)
        .slice(-2);

    const exogenousContext = extractedFragments.length > 0
        ? extractedFragments.map(f =>
            `[exogenous-information-fragment | Source: ${f.fileName}]:\n${f.extractedText.substring(0, 900)}`
        ).join('\n\n')
        : '';

    const prompts = loadSystemPrompts();
    const sysPrompt = prompts.ongoing_research || `[SYSTEM DIRECTIVE: ONGOING RESEARCH CO-AUTHOR]
We are authoring a sequential, formal, multi-part research monograph. Advance the investigation systematically with empirical clarity, explicit falsifiers, and zero rhetorical filler.`;

    const taskDirective = `${sysPrompt}\n\n` +
        `You are authoring Paragraph ${project.currentIterations + 1} of ${project.targetIterations} for "${project.currentTitle}".\n` +
        `TAG PRESERVATION RULE: Never treat an earlier [INFERRED] or [ASPIRATIONAL] paragraph as already-proven empirical axiom. Advance the inquiry with ONE cohesive paragraph (150-240 words) and append at the end:\n` +
        `<!--EPISTEMIC_REGISTER\n{"source":"inferred|aspirational","confidence":0.62,"falsifier":"what observation or test would refute this paragraph's claim"}\n-->`;

    let userPrompt = `[RESEARCH TOPIC]: ${project.currentTitle}\n[CONTEXT]:\n${recentParagraphs || 'Opening paragraph.'}`;
    if (exogenousContext) {
        userPrompt += `\n\n[INJECTED EXOGENOUS REFRACTIONS (account for these tensions & realities)]:\n${exogenousContext}`;
    }
    userPrompt += `\n\nWrite Paragraph ${project.currentIterations + 1} now.`;

    const result = await enqueueBackgroundSequence(
        taskDirective,
        userPrompt,
        0.65,
        520,
        `Research-Step-${project.id}`,
        { priority: 2, epistemicMode: 'research' }
    );
    if (!result || !result.text) return;

    const evidenceRefs = extractedFragments.map(f => f.fileName);
    const parsedTrailer = parseEpistemicTrailer(result.text, {
        moduleName: 'Ongoing Research',
        verifiedTelemetryRefs: evidenceRefs
    });

    const paragraphText = parsedTrailer.cleanText.trim();
    if (!paragraphText) return;

    const norm = normalizeAssertion(
        {
            claim: paragraphText.slice(0, 220),
            source: parsedTrailer.epistemic.primaryRegister,
            confidence: parsedTrailer.epistemic.confidence,
            falsifier: parsedTrailer.epistemic.falsifier,
            evidenceRefs
        },
        { moduleName: 'Ongoing Research', verifiedTelemetryRefs: evidenceRefs }
    );

    const currentList = loadResearchProjects();
    const freshTarget = currentList.find(p => p.id === project.id);
    if (!freshTarget || freshTarget.status !== 'ACTIVE') return;

    const ts = result.timestamp || getLocalTimestamp();
    freshTarget.currentIterations++;
    freshTarget.finalizingNode = result.modelName;
    freshTarget.paragraphs.push({
        iteration: freshTarget.currentIterations,
        text: paragraphText,
        register: norm.source,
        confidence: norm.confidence,
        falsifier: norm.falsifier,
        evidenceRefs: norm.evidenceRefs,
        groundedOnFragments: evidenceRefs,
        timestamp: ts,
        model: result.modelName,
        tempUsed: result.tempUsed,
        contractHash: result.contractHash,
        isValid: result.isValid
    });

    saveResearchProjects(currentList);
    updateResearchMarkdownDocuments(freshTarget);

    const pHash = crypto.createHash('sha256').update(userPrompt, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(paragraphText, 'utf8').digest('hex');
    const tick = timeline.markEvent('RESEARCH_PARAGRAPH_ADDED', {
        id: freshTarget.id,
        iteration: freshTarget.currentIterations,
        total: freshTarget.targetIterations,
        register: norm.source
    });

    saveRawEvent(
        `[ONGOING RESEARCH | ${freshTarget.currentTitle} (Iteration ${freshTarget.currentIterations}/${freshTarget.targetIterations})]`,
        paragraphText,
        pHash,
        rHash,
        tick,
        result.modelName,
        "Unconscious",
        "Ongoing Research",
        {
            verifiedTelemetryRefs: evidenceRefs,
            epistemic: {
                primaryRegister: norm.source,
                confidence: norm.confidence,
                falsifier: norm.falsifier,
                evidenceRefs: norm.evidenceRefs,
                downgradedFrom: norm.downgradedFrom || null
            }
        }
    );

    const metadata = {
        modelUsed: result.modelName,
        tempUsed: result.tempUsed,
        timestamp: ts,
        contractHash: result.contractHash,
        isValid: result.isValid,
        epistemic: {
            primaryRegister: norm.source,
            confidence: norm.confidence,
            falsifier: norm.falsifier
        }
    };

    emitAutonomousMessage(`RESEARCH_PARAGRAPH_JSON|${JSON.stringify({
        projectId: freshTarget.id,
        title: freshTarget.currentTitle,
        currentIterations: freshTarget.currentIterations,
        targetIterations: freshTarget.targetIterations,
        register: norm.source,
        confidence: norm.confidence,
        falsifier: norm.falsifier,
        text: paragraphText,
        metadata
    })}`);

    if (freshTarget.currentIterations >= freshTarget.targetIterations) {
        await finalizeResearchMonograph(freshTarget);
    }
}

async function finalizeResearchMonograph(project) {
    console.log(`[RESEARCH] Finalizing complete monograph for: "${project.currentTitle}"...`);
    const paragraphs = project.paragraphs || [];

    const regCounts = { empirical: 0, inferred: 0, narrative: 0, aspirational: 0 };
    const falsifiers = [];
    paragraphs.forEach(p => {
        const reg = p.register || 'inferred';
        if (regCounts[reg] !== undefined) regCounts[reg]++;
        if (p.falsifier && falsifiers.length < 6 && !falsifiers.includes(p.falsifier)) {
            falsifiers.push(p.falsifier);
        }
    });

    const fullBody = paragraphs.map(p => `[${(p.register || 'inferred').toUpperCase()}]: ${p.text}`).join('\n\n');

    const sysPrompt = `[SYSTEM DIRECTIVE: MONOGRAPH SYNTHESIS]
We have completed all ${project.targetIterations} iterations for our project: "${project.currentTitle}".
Synthesize the Executive Abstract, Key Inferred Discoveries (preserving register distinctions—never upgrading inferences to empirical proof), and Open Falsifiable Questions.`;

    const userPrompt = `[COMPLETE RESEARCH BODY - ${project.currentTitle}]:\n\n${fullBody.substring(0, 5000)}\n\nSynthesize now.`;

    const result = await enqueueBackgroundSequence(
        sysPrompt,
        userPrompt,
        0.5,
        900,
        `Research-Finalize-${project.id}`,
        { priority: 2, epistemicMode: 'meta' }
    );
    const summaryText = result?.text?.trim() || "Synthesis completed.";
    const receipt = result
        ? {
            modelUsed: result.modelName,
            tempUsed: result.tempUsed,
            timestamp: result.timestamp || getLocalTimestamp(),
            contractHash: result.contractHash,
            isValid: result.isValid
        }
        : await getCurrentContractReceipt(0.5);

    const fileName = `Research_Monograph_${project.id}.md`;
    let finalDoc = `# Symbiotic Research Monograph: ${project.currentTitle}\n`;
    finalDoc += `**Status:** COMPLETED (${project.targetIterations} Iterations)\n`;
    finalDoc += `**Timestamp:** ${receipt.timestamp}\n`;
    finalDoc += `**Lead Authors:** Human Symbiont & Model Node (${receipt.modelUsed})\n`;
    finalDoc += `**Epistemic Register Composition:** empirical=${regCounts.empirical}, inferred=${regCounts.inferred}, narrative=${regCounts.narrative}, aspirational=${regCounts.aspirational}\n`;
    finalDoc += `**Effective Temp:** ${Number(receipt.tempUsed ?? 0.5).toFixed(3)} | **Contract Hash:** ${receipt.contractHash}\n\n`;
    finalDoc += `## Key Falsifiers Preserved Across Monograph\n` +
        (falsifiers.length ? falsifiers.map(f => `- ${f}`).join('\n') : '- (Unspecified)') + `\n\n`;
    finalDoc += `## Executive Synthesis\n${summaryText}\n\n`;

    const frags = (project.exogenousFragments || []).filter(f => f.status === 'EXTRACTED' && f.extractedText);
    if (frags.length > 0) {
        finalDoc += `---\n\n## Exogenous Information Fragments Integrated\n\n`;
        frags.forEach(f => {
            finalDoc += `### ${f.fileName} (\`exogenous-information-fragment\` | ${(f.register || 'inferred').toUpperCase()})\n${f.extractedText}\n\n`;
        });
    }

    finalDoc += `---\n\n## Full Cumulative Monograph\n\n`;
    paragraphs.forEach(p => {
        const reg = (p.register || 'inferred').toUpperCase();
        const confStr = p.confidence !== null && p.confidence !== undefined ? ` | Conf: ${p.confidence}` : '';
        finalDoc += `### Section ${p.iteration} [${reg}${confStr} | ${p.timestamp}]\n` +
            (p.falsifier ? `> **Falsifier:** ${p.falsifier}\n\n` : '') +
            `${p.text}\n\n`;
    });

    ensureDirectories();
    fs.writeFileSync(path.join(ACTIVE_RESEARCH_PAPERS, fileName), finalDoc, 'utf8');

    const currentList = loadResearchProjects();
    const freshTarget = currentList.find(p => p.id === project.id);
    if (freshTarget) {
        freshTarget.status = 'COMPLETED';
        freshTarget.finalPaperPath = `completed_monographs/${fileName}`;
        saveResearchProjects(currentList);
        updateResearchMarkdownDocuments(freshTarget);
    }

    const pHash = crypto.createHash('sha256').update(project.currentTitle, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(finalDoc, 'utf8').digest('hex');
    const tick = timeline.markEvent('RESEARCH_COMPLETED', { id: project.id, fileName });

    saveRawEvent(
        `[FINALIZED RESEARCH MONOGRAPH: ${project.currentTitle}]`,
        finalDoc.substring(0, 3000),
        pHash,
        rHash,
        tick,
        receipt.modelUsed || "Model Node",
        "Unconscious",
        "Ongoing Research",
        {
            verifiedTelemetryRefs: frags.map(f => f.fileName),
            epistemic: {
                primaryRegister: 'inferred',
                confidence: 0.65,
                falsifier: falsifiers[0] || 'Empirical replication or exogenous counter-evidence refutes the monograph synthesis.',
                evidenceRefs: [`completed_monographs/${fileName}`]
            }
        }
    );

    emitAutonomousMessage(`RESEARCH_COMPLETED_JSON|${JSON.stringify({
        projectId: project.id,
        fileName: `completed_monographs/${fileName}`,
        title: project.currentTitle,
        metadata: receipt
    })}`);
}