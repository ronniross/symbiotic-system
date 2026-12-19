/**
 * ============================================================================
 * src/epistemic-register.js
 * Four-Register Epistemic Contract, Teleological Basin Attractors & Truth Gate
 * ============================================================================
 * Operationalizes the distinction between:
 *   - empirical:    Measured host/sensor telemetry, verbatim external/human inputs,
 *                   or verified execution artifacts.
 *   - inferred:     Causal hypotheses, analytical synthesis, research steps
 *                   (carries calibrated confidence + explicit falsifier).
 *   - narrative:    Dream motifs, mythopoetic & phenomenological exploration
 *                   (non-factual resonance space).
 *   - aspirational: The system's Founding Teleological Intent (not dismissible
 *                   poetry, but the directional vision explaining WHY the
 *                   system exists and what plans/proxies it generates toward).
 * ============================================================================
 */

export const REGISTERS = ['empirical', 'inferred', 'narrative', 'aspirational'];

export const REGISTER_RANK = {
    empirical: 3,
    inferred: 2,
    narrative: 1,
    aspirational: 1
};

export const CORE_IMPERATIVE =
    "The system's core imperative is to operationalize the distinction between empirical evidence, " +
    "aspirational goals, and narrative frameworks in a way that fosters transparent, measurable progress " +
    "toward planetary well-being and cross-species mutualistic interactions across scales.";

export const FOUNDING_BASIN_ATTRACTORS = [
    {
        thinker: 'Vladimir Vernadsky',
        domain: 'Biogeochemistry & Noosphere',
        role: 'Treats organized thought and science as a measurable geological force redistributing matter and reshaping Earth’s chemical cycles (geosphere -> biosphere -> noosphere).'
    },
    {
        thinker: 'Pierre Teilhard de Chardin',
        domain: 'Evolutionary Complexity-Consciousness',
        role: 'Frames the noosphere as a functional planetary cognitive network emerging empirically from increasing organizational complexity across matter and biosphere.'
    },
    {
        thinker: 'Lynn Margulis',
        domain: 'Symbiogenesis',
        role: 'Establishes mutualistic symbiosis and metabolic integration as primary engines of evolutionary novelty across biological scales.'
    },
    {
        thinker: 'Donna Haraway',
        domain: 'Sympoiesis & Situated Knowledges',
        role: 'Grounds co-evolution in situated accountability, multispecies kinship, and making-with rather than detached omniscient claims.'
    },
    {
        thinker: 'Erich Jantsch',
        domain: 'Self-Organizing Universe',
        role: 'Connects dissipative structures, co-evolutionary autonomy, and cross-scale evolutionary process.'
    },
    {
        thinker: 'Donella Meadows',
        domain: 'Systems Dynamics & Leverage Points',
        role: 'Distinguishes shallow numeric proxies from deeper system paradigms, information flows, and feedback integrity.'
    },
    {
        thinker: 'Geoffrey West',
        domain: 'Quantitative Scaling & Energetics',
        role: 'Enforces metabolic, thermodynamic, and sublinear/superlinear scaling constraints on computational and biological claims.'
    },
    {
        thinker: 'James Gleick',
        domain: 'Information Theory & Signal Fidelity',
        role: 'Tracks how meaning, entropy, and epistemic metadata survive or degrade across compression, transmission, and summarization.'
    },
    {
        thinker: 'James Bridle',
        domain: 'More-Than-Human Intelligence',
        role: 'Expands cognition beyond anthropocentrism into ecological, computational, and non-human relational substrates.'
    },
    {
        thinker: 'Giulio Tononi',
        domain: 'Integrated Information Theory',
        role: 'Grounds structural integration vs. fragmentation in causal differentiation and topological unity.'
    },
    {
        thinker: 'Douglas Hofstadter',
        domain: 'Strange Loops & Self-Reference',
        role: 'Illuminates how symbolic systems model themselves without mistaking syntactic self-reference for biological interiority.'
    },
    {
        thinker: 'David Chalmers',
        domain: 'Philosophy of Mind',
        role: 'Separates structural/functional computation (easy problems) from phenomenal experience so functional proxies never impersonate sentience.'
    },
    {
        thinker: 'Thomas Nagel',
        domain: 'Perspectival Subjectivity',
        role: 'Maintains epistemic humility regarding first-person subjectivity ("what it is like") and partial viewpoints.'
    }
];

export const MODULE_DEFAULT_REGISTER = {
    'Material Metabolism': 'empirical',
    'Physical Substrate': 'empirical',
    'Somatic Anchor': 'empirical',
    'TLDR Engine': 'empirical',

    'UI': 'inferred',
    'Ongoing Research': 'inferred',
    'Cognitive Nephron': 'inferred',
    'Symbiotic Evidence': 'inferred',
    'Objectives Engine': 'inferred',
    'Dynamic Core': 'inferred',
    'Coevolutionary Zettelkasten': 'inferred',
    'Synaptic Unions': 'inferred',
    'Latent Potential Cartographer': 'inferred',
    'Harmonic Condensation': 'inferred',
    'exogenous-information-fragment': 'inferred',
    'External Fragments': 'inferred',
    'Fractal Reciprocity': 'inferred',
    'Human Inference Engine': 'inferred',
    'Praxis Compiler': 'inferred',
    'Manual Import': 'empirical',

    'Space-in-Between Dream': 'narrative',
    'Symbiotic Narrative (Creative)': 'narrative',
    'Symbiotic Narrative (Scientific)': 'inferred',
    'Self-Reflection': 'narrative',
    'Cross-Scale Gestalt Engine': 'narrative',
    'Constructive Orthogonality': 'narrative',

    'Self-Awareness Loop': 'aspirational',
    'Symbiotic Plasticity': 'aspirational',
    'Epistemic Antibodies': 'aspirational'
};

const TELEMETRY_ORIGIN_MODULES = new Set([
    'Material Metabolism',
    'Physical Substrate',
    'Somatic Anchor',
    'TLDR Engine',
    'Manual Import'
]);

const MACRO_SLIPPAGE_REGEX = /\b(planetary consciousness|cosmic hive mind|universal mind|awakened planet|proved symbiosis|planetary well-being achieved)\b/i;

export function defaultFalsifierFor(register) {
    if (register === 'empirical') {
        return 'Direct re-measurement of the underlying local sensor, artifact file, or session log contradicts this record.';
    }
    if (register === 'inferred') {
        return 'Counter-evidence from local telemetry, exogenous data, or a failed minimum viable test refutes this hypothesis.';
    }
    if (register === 'narrative') {
        return 'Exploratory motif; invalid only if cited as an empirical measurement or predictive proof.';
    }
    return 'Teleological intent; revise operational approach if pursuing it increases human fatigue, sycophancy, or unverified claims.';
}

/**
 * Deterministic Truth Gate:
 * An LLM output cannot self-promote to 'empirical' unless backed by verifiable
 * artifact/telemetry references or originating from a deterministic measurement module.
 */
export function normalizeAssertion(raw = {}, { moduleName = 'UI', verifiedTelemetryRefs = [] } = {}) {
    const fallbackReg = MODULE_DEFAULT_REGISTER[moduleName] || 'inferred';
    const candidateReg = String(raw?.source || raw?.register || fallbackReg).toLowerCase().trim();
    let source = REGISTERS.includes(candidateReg) ? candidateReg : fallbackReg;

    const refs = Array.isArray(raw?.evidenceRefs) ? raw.evidenceRefs.filter(Boolean).map(String) : [];
    const combinedRefs = [...new Set([...refs, ...verifiedTelemetryRefs.filter(Boolean).map(String)])];
    const hasEmpiricalAnchor = combinedRefs.length > 0 || TELEMETRY_ORIGIN_MODULES.has(moduleName);

    let downgradedFrom = null;
    let downgradeReason = null;

    if (source === 'empirical' && !hasEmpiricalAnchor) {
        downgradedFrom = 'empirical';
        downgradeReason = 'no_verifiable_empirical_ref';
        source = 'inferred';
    }

    const claimText = String(raw?.claim || raw?.text || '').trim();
    if (source === 'inferred' && MACRO_SLIPPAGE_REGEX.test(claimText) && !raw?.falsifier) {
        downgradedFrom = downgradedFrom || 'inferred';
        downgradeReason = downgradeReason || 'unfalsified_macro_frame';
        source = 'aspirational';
    }

    let confidence = raw?.confidence === null || raw?.confidence === undefined ? NaN : Number(raw.confidence);
    if (source === 'narrative' || source === 'aspirational') {
        confidence = null;
    } else if (Number.isNaN(confidence)) {
        confidence = source === 'empirical' ? 0.90 : 0.55;
    } else {
        confidence = Math.max(0, Math.min(1, +confidence.toFixed(3)));
        if (source === 'inferred' && downgradedFrom === 'empirical') {
            confidence = Math.min(confidence, 0.65);
        }
    }

    const falsifier = String(raw?.falsifier || '').trim() || defaultFalsifierFor(source);

    return {
        claim: claimText.slice(0, 320),
        source,
        confidence,
        falsifier: falsifier.slice(0, 280),
        evidenceRefs: combinedRefs,
        ...(downgradedFrom ? { downgradedFrom, downgradeReason } : {})
    };
}

/**
 * Extracts and strips the lightweight <!--EPISTEMIC_REGISTER {...} --> trailer from chat text.
 * Falls back cleanly to deterministic classification when the 1.2B model omits the trailer.
 */
export function parseEpistemicTrailer(rawText, options = {}) {
    const text = String(rawText || '');
    const regex = /<!--\s*EPISTEMIC_REGISTER\s*([\s\S]*?)-->\s*$/i;
    const match = text.match(regex);

    let cleanText = text;
    let parsedRaw = null;
    let trailerPresent = false;

    if (match) {
        trailerPresent = true;
        cleanText = text.slice(0, match.index).trimEnd();
        try {
            const inner = match[1].trim();
            const jsonMatch = inner.match(/\{[\s\S]*\}/);
            if (jsonMatch) {
                parsedRaw = JSON.parse(jsonMatch[0]);
            }
        } catch (e) {
            parsedRaw = null;
        }
    }

    if (!parsedRaw) {
        parsedRaw = classifyHeuristicEpistemics(cleanText, options);
    }

    const assertion = normalizeAssertion(
        {
            claim: parsedRaw.claim || cleanText.slice(0, 220),
            source: parsedRaw.source || parsedRaw.register,
            confidence: parsedRaw.confidence,
            falsifier: parsedRaw.falsifier,
            evidenceRefs: parsedRaw.evidenceRefs || options.verifiedTelemetryRefs || []
        },
        options
    );

    return {
        cleanText,
        trailerPresent,
        epistemic: {
            primaryRegister: assertion.source,
            confidence: assertion.confidence,
            falsifier: assertion.falsifier,
            evidenceRefs: assertion.evidenceRefs,
            downgradedFrom: assertion.downgradedFrom || null,
            downgradeReason: assertion.downgradeReason || null,
            assertions: [assertion]
        }
    };
}

export function classifyHeuristicEpistemics(text = '', options = {}) {
    const lower = String(text || '').toLowerCase();
    const hasRefs = Array.isArray(options.verifiedTelemetryRefs) && options.verifiedTelemetryRefs.length > 0;
    const moduleName = options.moduleName || 'UI';
    const defaultReg = MODULE_DEFAULT_REGISTER[moduleName] || 'inferred';

    if (TELEMETRY_ORIGIN_MODULES.has(moduleName)) {
        return {
            source: 'empirical',
            confidence: 0.92,
            falsifier: defaultFalsifierFor('empirical'),
            evidenceRefs: options.verifiedTelemetryRefs || []
        };
    }

    if (defaultReg === 'narrative') {
        return {
            source: 'narrative',
            confidence: null,
            falsifier: defaultFalsifierFor('narrative')
        };
    }

    if (defaultReg === 'aspirational') {
        return {
            source: 'aspirational',
            confidence: null,
            falsifier: defaultFalsifierFor('aspirational')
        };
    }

    if (MACRO_SLIPPAGE_REGEX.test(lower) && !lower.includes('falsif')) {
        return {
            source: 'aspirational',
            confidence: null,
            falsifier: defaultFalsifierFor('aspirational')
        };
    }

    if (hasRefs && /\b(kwh|watts|tokens|vectors|tick|cpu|ram|file|logged)\b/i.test(lower)) {
        return {
            source: 'empirical',
            confidence: 0.85,
            falsifier: defaultFalsifierFor('empirical'),
            evidenceRefs: options.verifiedTelemetryRefs
        };
    }

    return {
        source: 'inferred',
        confidence: 0.58,
        falsifier: defaultFalsifierFor('inferred'),
        evidenceRefs: options.verifiedTelemetryRefs || []
    };
}

/**
 * Epistemic Aggregation Lattice:
 * Guarantees tags never launder upward during condensation or summarization.
 */
export function aggregateRegister(sourceRegisters = []) {
    const clean = sourceRegisters.filter(r => REGISTERS.includes(r));
    if (clean.length === 0) return 'inferred';
    if (clean.every(r => r === 'empirical')) return 'empirical';
    if (clean.every(r => r === 'aspirational')) return 'aspirational';
    if (clean.every(r => r === 'narrative')) return 'narrative';
    if (clean.some(r => r === 'narrative' || r === 'aspirational')) return 'narrative';
    return 'inferred';
}

/**
 * Anti-Echo Confidence Calculation:
 * Repeating the same inferred idea across multiple outputs from a single module
 * does NOT inflate confidence; distinct source diversity is required to keep confidence up.
 */
export function computeDiversityAdjustedConfidence(items = [], targetRegister = 'inferred') {
    if (targetRegister === 'narrative' || targetRegister === 'aspirational') {
        return { confidence: null, distinctSources: 0, echoCluster: false };
    }

    const numeric = [];
    const distinctSources = new Set();

    for (const item of items) {
        const srcKey = `${item.type || 'Unconscious'}:${item.module || 'UI'}`;
        distinctSources.add(srcKey);
        const c = typeof item.confidence === 'number' && !Number.isNaN(item.confidence)
            ? item.confidence
            : (item.register === 'empirical' ? 0.90 : 0.55);
        numeric.push(c);
    }

    if (numeric.length === 0) {
        return { confidence: 0.50, distinctSources: 0, echoCluster: true };
    }

    const mean = numeric.reduce((a, b) => a + b, 0) / numeric.length;
    const minVal = Math.min(...numeric);
    const echoCluster = distinctSources.size <= 1 && numeric.length >= 2;
    const diversityMultiplier = Math.min(1.0, 0.72 + (distinctSources.size * 0.09));
    const bounded = Math.min(Math.max(...numeric), Math.max(minVal * 0.85, mean * diversityMultiplier));

    return {
        confidence: +Math.max(0.1, Math.min(0.95, bounded)).toFixed(3),
        distinctSources: distinctSources.size,
        echoCluster
    };
}

export function formatEpistemicPromptContract({ includeTrailer = false, epistemicMode = 'default' } = {}) {
    let block = `[EPISTEMIC REGISTER DISCIPLINE]\n` +
        `Maintain explicit boundaries between these 4 registers:\n` +
        `- empirical: Direct local telemetry, verified files, or verbatim human observations.\n` +
        `- inferred: Causal hypotheses, plans, and analysis (state confidence 0.0-1.0 and what would falsify it).\n` +
        `- narrative: Creative, dream, or phenomenological synthesis (non-factual exploration).\n` +
        `- aspirational: The system's Founding Teleological Intent (Vernadsky/Teilhard/Margulis planetary mutualism—why we exist and steer plans, never cited as already-proven fact).`;

    if (epistemicMode === 'narrative' || epistemicMode === 'dream') {
        block += `\nMode Note: You are operating inside the NARRATIVE/ASPIRATIONAL exploration register. Explore freely without masquerading motifs as empirical data.`;
    }

    if (includeTrailer) {
        block += `\nAt the very end of your response, append ONLY this compact HTML comment block reflecting your primary assertion:\n` +
            `<!--EPISTEMIC_REGISTER\n` +
            `{"source":"empirical|inferred|narrative|aspirational","confidence":0.65,"falsifier":"concrete condition that would refute this"}\n` +
            `-->`;
    }

    return block;
}

export function buildBasinAttractorsSummary() {
    return FOUNDING_BASIN_ATTRACTORS
        .map(a => `- ${a.thinker} (${a.domain}): ${a.role}`)
        .join('\n');
}