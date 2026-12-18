export const tracker = {
    startTime: Date.now(),
    isSleeping: false, 
    inferencesNormal: 0,
    inferencesFilter: 0,
    inferencesTool: 0,
    inferencesMemory: 0,
    uiButtonClicks: 0,
    metaZettelkasten: 0,
    metaMetaplasticity: 0,
    metaReflection: 0,
    metaGestalt: 0,
    cacheCleans: 0,
    inferencesStopped: 0,
    
    spikes: 0,
    burstBonusSeconds: 0,
    creativeBurstActive: false,
    creativeBurstEndTime: 0,
    
    modulesEnabled: {
        "Parietal Lobe": true,
        "Idle Engine": true,
        "Dynamic Core": true,
        "Symbiotic Plasticity": true,
        "Relevance Detector": true,
        "Suggestion Engine": true,
        "Human-Inference": true,
        "Semantic Immune System": true,
        "Conceptual Breakthrough": true,
        "Deep Metabolizer": true,
        "Systemic Forgetting": true,
        "Emergent Code Engine": true,
        "External Fragments Scanner": true,
        "Self-Awareness Loop": true,
        "Symbiotic Narrative": true,
        "Agentic Module Manager": true,
        "Space-in-Between": true,
        "Constructive Orthogonality": true,
        "Fractal Reciprocity": true,
        "Recurrent Pattern Analyzer": true,
        "Emergent Java Injector": true
    }
};

export function emitSpike() {
    tracker.spikes++;
}

export function addInteractionBonus() {
    tracker.burstBonusSeconds += 30;
}