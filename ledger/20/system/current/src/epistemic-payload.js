/**
 * ============================================================================
 * src/epistemic-payload.js
 * Shared Provenance Flagging & Epistemic Payload Extractor
 * ============================================================================
 * Decouples architectural module provenance (type, module, structural headers)
 * from genuine epistemic content for vector embeddings, cluster anchors,
 * keyword extraction, and harmonic condensation.
 * ============================================================================
 */

const KNOWN_MODULE_LABELS = new Set([
    'autonomous human inference',
    'dream narrative',
    'auto dream consolidation',
    'space in between',
    'space in between dream',
    'harmonic condensation',
    'harmonic memory condenser',
    'self reflection',
    'meta self reflection',
    'cross scale gestalt',
    'cross scale gestalt engine',
    'dynamic core',
    'dynamic core synthesis',
    'active awareness',
    'self awareness protocol',
    'self awareness loop',
    'active narrative',
    'symbiotic narrative',
    'symbiotic plasticity',
    'symbiotic plasticity alignment',
    'somatic anchor',
    'embodiment monitor',
    'physical substrate',
    'material metabolism',
    'material metabolism meter',
    'latent potential',
    'constructive orthogonality',
    'fractal reciprocity',
    'symbiotic health metric',
    'cognitive nephron',
    'reabsorbed empirical signal',
    'praxis actions',
    'holonic praxis protocol',
    'praxis compiler',
    'manual import',
    'system directive',
    'synaptic unions',
    'synaptic tag extraction',
    'synaptic unions attractors',
    'exogenous information fragment',
    'exogenous prismatic refractor',
    'external fragment assimilation',
    'external fragments',
    'ongoing research',
    'epistemic antibodies',
    'epistemic antibodies proposal',
    'plan proposal',
    'plan evaluation',
    'plan activated',
    'plan iteration',
    'finalized plan',
    'research proposal',
    'research activated',
    'finalized research monograph'
]);

export const STRUCTURAL_STOP_WORDS = new Set([
    'autonomous', 'inference', 'inferences', 'narrative', 'consolidation',
    'harmonic', 'condensation', 'memories', 'converged', 'source', 'nodes',
    'imported', 'file', 'event', 'tick', 'module', 'system', 'directive',
    'overarching', 'signal', 'consensus', 'core', 'nuance', 'matrix',
    'unconscious', 'conscious', 'generation', 'synthesis', 'cluster',
    'zettel', 'zettelkasten', 'gestalt', 'refraction', 'synaptic', 'attractors',
    'antibodies', 'active', 'disabled', 'proposal', 'evaluation', 'iteration',
    'exogenous', 'fragment', 'assimilation', 'monograph', 'protocol'
]);

function normalizeLabel(str) {
    return String(str || '')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, ' ')
        .trim();
}

function isModuleOrStructuralText(rawHeader, moduleOfOrigin) {
    const normHeader = normalizeLabel(rawHeader);
    if (!normHeader) return false;

    const normModule = normalizeLabel(moduleOfOrigin);
    if (normModule && (normHeader === normModule || normHeader.includes(normModule))) {
        return true;
    }

    for (const known of KNOWN_MODULE_LABELS) {
        if (normHeader === known || normHeader.includes(known)) {
            return true;
        }
    }
    return false;
}

export function extractEpistemicPayload(mem) {
    if (!mem) {
        return {
            provenance: {
                type: 'Unknown',
                module: 'Unknown',
                structuralHeader: null,
                promptFlaggedAsModule: false
            },
            anchorText: '',
            embedText: '',
            keywordText: ''
        };
    }

    const type = mem.type || 'Conscious';
    const moduleName = mem.module || 'UI';
    const rawPrompt = String(mem.prompt || '').trim();
    const rawResponse = String(mem.response || '').trim();

    let structuralHeader = null;
    let promptFlaggedAsModule = false;
    let cleanPrompt = rawPrompt;

    const isNonUiOrigin = (type !== 'Conscious' || moduleName !== 'UI');

    // 1. Detect leading bracketed structural headers (handling #tags, lowercase titles, filenames, pipes)
    const bracketMatch = cleanPrompt.match(/^\[([^\]]{3,260})\]\s*/);
    if (bracketMatch) {
        const headerBody = bracketMatch[1].trim();
        if (isNonUiOrigin || isModuleOrStructuralText(headerBody, moduleName)) {
            structuralHeader = headerBody;
            promptFlaggedAsModule = true;
            cleanPrompt = cleanPrompt.slice(bracketMatch[0].length).trim();
        }
    }

    // 2. Strip structural metadata lines appended inside prompt wrappers
    cleanPrompt = cleanPrompt
        .replace(/^Source Nodes:\s*.*$/gim, '')
        .replace(/^Imported File:\s*.*$/gim, '')
        .replace(/^Source File:\s*.*$/gim, '')
        .trim();

    if (!promptFlaggedAsModule && cleanPrompt) {
        const firstLine = cleanPrompt.split('\n')[0];
        if (isModuleOrStructuralText(firstLine, moduleName)) {
            structuralHeader = structuralHeader || firstLine.trim();
            promptFlaggedAsModule = true;
            if (normalizeLabel(cleanPrompt) === normalizeLabel(firstLine)) {
                cleanPrompt = '';
            } else {
                cleanPrompt = cleanPrompt.slice(firstLine.length).trim();
            }
        }
    }

    // 3. Clean Markdown template headings & event IDs from response for crisp anchoring & embedding
    let cleanResponse = rawResponse
        .replace(/^#{1,6}\s*(Overarching Signal(?:\s*\(Consensus Core\))?|Core Insight|Harmonic Nuance Matrix|Holistic State-Vector Realization|Tubular Reabsorption(?::\s*Empirical Filtrate)?|Excreted Metabolic Toxicity(?:\s*&\s*Anticorpus Ledger)?)\s*$/gim, '')
        .replace(/^\*\*Timestamp:\*\*.*$/gim, '')
        .replace(/^\*\*Model:\*\*.*$/gim, '')
        .replace(/^\*\*Node:\*\*.*$/gim, '')
        .replace(/event_\d+_\d+/g, '')
        .replace(/\s+/g, ' ')
        .trim();

    const flatPrompt = cleanPrompt.replace(/\s+/g, ' ').trim();
    const isAutonomousOrSystem = (isNonUiOrigin || promptFlaggedAsModule);

    let anchorText = '';
    let embedText = '';
    let keywordText = '';

    if (isAutonomousOrSystem) {
        anchorText = cleanResponse || flatPrompt || mem.id || '';
        embedText = cleanResponse || flatPrompt;
        keywordText = cleanResponse || flatPrompt;
    } else {
        const promptPart = flatPrompt.slice(0, 480);
        const responsePart = cleanResponse.slice(0, 720);

        embedText = [promptPart, responsePart].filter(Boolean).join('\n');
        keywordText = [flatPrompt, cleanResponse].filter(Boolean).join(' ');

        anchorText = flatPrompt.length >= 24
            ? (cleanResponse ? `${flatPrompt.slice(0, 55)} -> ${cleanResponse}` : flatPrompt)
            : (cleanResponse || flatPrompt);
    }

    return {
        provenance: {
            type,
            module: moduleName,
            structuralHeader,
            promptFlaggedAsModule
        },
        anchorText,
        embedText,
        keywordText
    };
}
