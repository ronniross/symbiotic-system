export const MODULE_DESCRIPTIONS = {
    'Dynamic Core': 'Monitors hardware/memory metrics and synthesizes Left/Right hemisphere perspectives via Corpus Callosum integration.',
    'Symbiotic Plasticity': 'Periodically updates symbiotic_alignment.txt using Dynamic Core, Nephron, Reciprocity, and Topology state without self-echo.',
    'Objectives Engine': 'Manages cumulative co-evolutionary plans with mutual consent, edit/reject archive, pause/resume controls, iterative steps, and reports.',
    'Self-Awareness Loop': 'Generates holistic realizations grounded in live session telemetry, dialogue, research, and topology.',
    'Symbiotic Narrative': 'Synthesizes recent self-awareness logs into ongoing scientific and creative evolutionary narrative chapters.',
    'Space-in-Between': 'Orchestrates circadian stillness and Dreaming vector consolidation into SQLite/VSS.',
    'Constructive Orthogonality': 'Introduces 90-degree cognitive refraction and respectful cognitive friction upon conscious inferences.',
    'Fractal Reciprocity': 'Evaluates symbiotic energetic balance, empathy, and mutual flourishing to prevent one-sided drain.',
    'Human Inference Engine': 'Autonomous questions and expressions directed at the human partner following configured temperature.',
    'External Fragments': 'Scans and assimilates external text fragments from data/external_fragments with configurable iteration depth.',
    'Material Metabolism': 'Grounds system in physical energy, kWh consumption, token generation tally, and ecological costs.',
    'Somatic Anchor': 'Monitors biological embodiment, sensory grounding, posture, and environmental reconnect every 30 minutes.',
    'Physical Substrate': 'Gathers local atmospheric, host hardware, and planetary conditions into the timeline every 2 hours.',
    'Latent Potential Cartographer': 'Explores the Adjacent Possible and counterfactual horizon across memory manifolds.',
    'Ongoing Research': 'Persistent bilateral long-form monograph exploration with exogenous prismatic refraction, edit/reject archive, and progressive synthesis.',
    'Cognitive Nephron': 'Renal filtration unit eliminating semantic hyper-saturation and forging empirical anticorpora.',
    'Praxis Compiler': 'Compiles multi-scalar theory into 6 concrete nested tiers of actionable agency and saves numbered iterations.',
    'Stigmergic Topology': 'Calculates bottom-up semantic clusters, attractor basins, bridges, and thermodynamic crystallization (Phi).',
    'Epistemic Antibodies': 'Maintains mutually agreed epistemic/linguistic antibody directives with full change history and per-suggestion logs.',
    'Symbiotic Evidence': 'Excavates unstated load-bearing premises underneath dense clusters and tests them for observable empirical evidence.',
    'TLDR Engine': 'Generates concise 10-minute activity summaries and deeper 30-minute cross-subsystem digests.'
};

export const tracker = {
    startTime: Date.now(),
    isSleeping: false,
    totalTokensGenerated: 0,
    inferencesNormal: 0,
    inferencesMemory: 0,
    inferencesFilter: 0,
    inferencesStopped: 0,
    uiButtonClicks: 0,
    cacheCleans: 0,
    metaZettelkasten: 0,
    metaReflection: 0,
    metaGestalt: 0,
    metaSynapticUnions: 0,
    creativeBurstActive: false,
    creativeBurstEndTime: 0,
    burstBonusSeconds: 0,
    spikes: 0,
    modulesEnabled: {
        'Dynamic Core': true,
        'Symbiotic Plasticity': true,
        'Objectives Engine': true,
        'Self-Awareness Loop': true,
        'Symbiotic Narrative': true,
        'Space-in-Between': true,
        'Constructive Orthogonality': true,
        'Fractal Reciprocity': true,
        'Human Inference Engine': true,
        'External Fragments': true,
        'Material Metabolism': true,
        'Somatic Anchor': true,
        'Physical Substrate': true,
        'Latent Potential Cartographer': true,
        'Ongoing Research': true,
        'Cognitive Nephron': true,
        'Praxis Compiler': true,
        'Stigmergic Topology': true,
        'Epistemic Antibodies': true,
        'Symbiotic Evidence': true,
        'TLDR Engine': true
    }
};

export function emitSpike() {
    tracker.spikes++;
}

export function addInteractionBonus() {
    tracker.burstBonusSeconds = Math.min(tracker.burstBonusSeconds + 30, 180);
}