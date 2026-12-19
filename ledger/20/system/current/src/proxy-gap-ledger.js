/**
 * ============================================================================
 * src/proxy-gap-ledger.js
 * Honest Operational Proxies, Proxy-to-Ideal Gap Tracker & Calibration Engine
 * ============================================================================
 * Implements two core safeguards:
 *   1. Operational proxies must explicitly state WHAT they measure AND the
 *      unmeasured Proxy-to-Ideal Gap (so clicks/tokens never pretend to equal
 *      "planetary well-being" or "human flourishing").
 *   2. Two-axis drift calibration tracks both Macro-Inflation (over-claiming)
 *      and Technocratic Contraction (under-imagining).
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { getLocalTimestamp } from './utils.js';
import { getCurrentSessionTokens } from './token-count.js';
import { REGISTERS } from './epistemic-register.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '../data');
const ACTIVE_DIR = path.join(DATA_DIR, 'active_session');
const ACTIVE_MEMORIES = path.join(ACTIVE_DIR, 'memories');
const CHECKIN_FILE = path.join(ACTIVE_DIR, 'human_checkins.json');
const PROXY_GAP_FILE = path.join(ACTIVE_DIR, 'proxy_gap_ledger.json');

const VALID_CHECKIN_STATES = new Set(['grounded', 'strained', 'overloaded']);

function ensureDir(dir) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function readJsonSafe(filePath, fallback) {
    if (!fs.existsSync(filePath)) return fallback;
    try {
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (e) {
        return fallback;
    }
}

export function recordHumanVitalityCheckin(state = 'grounded', note = '') {
    ensureDir(ACTIVE_DIR);
    const cleanState = VALID_CHECKIN_STATES.has(String(state).toLowerCase())
        ? String(state).toLowerCase()
        : 'grounded';

    const list = readJsonSafe(CHECKIN_FILE, []);
    const entry = {
        id: `checkin_${Date.now()}`,
        state: cleanState,
        note: String(note || '').trim().slice(0, 240),
        timestamp: getLocalTimestamp(),
        tick: timeline.tickCount,
        register: 'empirical'
    };

    list.push(entry);
    fs.writeFileSync(CHECKIN_FILE, JSON.stringify(list.slice(-100), null, 2), 'utf8');
    timeline.markEvent('HUMAN_VITALITY_CHECKIN', { state: cleanState });

    const ledger = computeProxyGapReport();
    return { checkin: entry, ledger };
}

export function getLatestHumanCheckin() {
    const list = readJsonSafe(CHECKIN_FILE, []);
    return Array.isArray(list) && list.length > 0 ? list[list.length - 1] : null;
}

function scanActiveMemoriesMetadata() {
    const counts = {
        empirical: 0,
        inferred: 0,
        narrative: 0,
        aspirational: 0,
        total: 0
    };

    const recent20 = [];
    if (!fs.existsSync(ACTIVE_MEMORIES)) {
        return { counts, recent20 };
    }

    const files = fs.readdirSync(ACTIVE_MEMORIES)
        .filter(f => f.endsWith('.json'))
        .sort();

    for (let i = 0; i < files.length; i++) {
        try {
            const mem = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, files[i]), 'utf8'));
            if (String(mem.status || '').startsWith('PRUNED')) continue;

            const reg = REGISTERS.includes(mem?.epistemic?.primaryRegister)
                ? mem.epistemic.primaryRegister
                : (mem.type === 'Conscious' ? 'inferred' : 'narrative');

            counts[reg]++;
            counts.total++;

            if (i >= Math.max(0, files.length - 20)) {
                recent20.push(mem);
            }
        } catch (e) {}
    }

    return { counts, recent20 };
}

export function computeCalibrationMetrics() {
    const { counts, recent20 } = scanActiveMemoriesMetadata();

    let analyticalCount = 0;
    let downgradedOrMissingFalsifier = 0;
    let consciousOrResearchCount = 0;
    let telemetryOnlyCount = 0;

    for (const mem of recent20) {
        const reg = mem?.epistemic?.primaryRegister || 'inferred';
        const falsifier = mem?.epistemic?.falsifier || '';
        const downgraded = Boolean(mem?.epistemic?.downgradedFrom);

        if (reg === 'inferred' || mem.type === 'Conscious') {
            analyticalCount++;
            if (downgraded || !falsifier || falsifier.includes('UNSPECIFIED_FALSIFIER')) {
                downgradedOrMissingFalsifier++;
            }
        }

        if (mem.type === 'Conscious' || mem.module === 'Ongoing Research' || mem.module === 'Objectives Engine') {
            consciousOrResearchCount++;
            const combined = `${mem.prompt || ''} ${mem.response || ''}`.toLowerCase();
            const isPureSelfMetrics = /\b(cpu|ram|tokens|tick|memory stats|ui clicks|uptime)\b/.test(combined) &&
                !/\b(vernadsky|margulis|ecology|biosphere|species|hypothesis|society|human|climate|biology|energy cycle)\b/.test(combined);
            if (isPureSelfMetrics) telemetryOnlyCount++;
        }
    }

    // Check Cognitive Nephron slippage detections
    let nephronSlippageCount = 0;
    const antiLedger = readJsonSafe(path.join(ACTIVE_DIR, 'cognitive_nephron', 'anticorpus_ledger.json'), []);
    if (Array.isArray(antiLedger)) {
        nephronSlippageCount = antiLedger.slice(-10).filter(a =>
            String(a.patternName || a.rejectionHeuristic || '').toLowerCase().includes('slippage')
        ).length;
    }

    const rawInflation = analyticalCount > 0
        ? (downgradedOrMissingFalsifier + nephronSlippageCount * 0.5) / analyticalCount
        : 0;
    const macroInflationRatio = +Math.min(1, Math.max(0, rawInflation)).toFixed(3);

    const technocraticContractionRatio = consciousOrResearchCount > 0
        ? +(telemetryOnlyCount / consciousOrResearchCount).toFixed(3)
        : 0;

    let balanceDiagnosis = 'BALANCED';
    if (macroInflationRatio >= 0.45 && technocraticContractionRatio < 0.45) {
        balanceDiagnosis = 'MACRO_INFLATION_RISK';
    } else if (technocraticContractionRatio >= 0.55 && macroInflationRatio < 0.45) {
        balanceDiagnosis = 'TECHNOCRATIC_CONTRACTION_RISK';
    } else if (macroInflationRatio >= 0.45 && technocraticContractionRatio >= 0.55) {
        balanceDiagnosis = 'DUAL_DRIFT_TENSION';
    }

    return {
        registerCounts: counts,
        macroInflationRatio,
        technocraticContractionRatio,
        balanceDiagnosis,
        sampleSize: recent20.length
    };
}

export function computeProxyGapReport() {
    ensureDir(ACTIVE_DIR);

    const latestCheckin = getLatestHumanCheckin();
    const uptimeMin = Math.max(1, Math.round((Date.now() - tracker.startTime) / 60000));
    const tokens = getCurrentSessionTokens();

    // 1. Memory & Dialogue observables
    let autonomousThoughts = 0;
    let repliesToAutonomous = 0;
    let prunedCount = 0;
    let activeTotal = 0;
    if (fs.existsSync(ACTIVE_MEMORIES)) {
        for (const f of fs.readdirSync(ACTIVE_MEMORIES).filter(x => x.endsWith('.json'))) {
            try {
                const m = JSON.parse(fs.readFileSync(path.join(ACTIVE_MEMORIES, f), 'utf8'));
                if (String(m.status || '').startsWith('PRUNED')) {
                    prunedCount++;
                } else {
                    activeTotal++;
                }
                if (m.module === 'Human Inference Engine') autonomousThoughts++;
                if (m.isReplyToAutonomous) repliesToAutonomous++;
            } catch (e) {}
        }
    }

    const totalInferences = tracker.inferencesNormal + tracker.inferencesMemory + tracker.inferencesFilter;
    const stopRate = totalInferences > 0 ? +(tracker.inferencesStopped / totalInferences).toFixed(3) : 0;
    const replyRate = autonomousThoughts > 0 ? +(repliesToAutonomous / autonomousThoughts).toFixed(3) : 0;

    // 2. Metabolism & sensor provenance
    const metLedger = readJsonSafe(path.join(DATA_DIR, 'material-metabolism', 'metabolism_ledger.json'), null);
    const kwh = metLedger?.accumulatedKWh ?? 0;
    const watts = metLedger?.currentWatts ?? 0;
    const sensorSource = metLedger?.sensorSource || 'os_ram_heuristic_estimate';

    // 3. Epistemic Evidence & Objectives & Research
    const premises = readJsonSafe(path.join(ACTIVE_DIR, 'symbiotic_evidence', 'symbiotic_premises.json'), []);
    const testedPremises = Array.isArray(premises) ? premises.filter(p => p.status === 'TESTED').length : 0;

    const objectives = readJsonSafe(path.join(DATA_DIR, 'objectives.json'), []);
    const rejectedOrEditedObjs = Array.isArray(objectives)
        ? objectives.filter(o => o.status === 'REJECTED' || (o.historyOfEdits && o.historyOfEdits.length > 1)).length
        : 0;

    const research = readJsonSafe(path.join(DATA_DIR, 'research_projects.json'), []);
    const exogenousCount = Array.isArray(research)
        ? research.reduce((acc, p) => acc + (Array.isArray(p.exogenousFragments) ? p.exogenousFragments.length : 0), 0)
        : 0;

    const calibration = computeCalibrationMetrics();

    const dimensions = [
        {
            id: 'human_cognitive_vitality',
            ideal: 'Sustained human clarity, autonomy, and non-fatiguing cognitive synergy',
            proxies: {
                sessionUptimeMinutes: uptimeMin,
                autonomousReplyRate: replyRate,
                inferenceStopRate: stopRate,
                directHumanCheckin: latestCheckin ? `${latestCheckin.state} (${latestCheckin.timestamp})` : 'NONE_RECORDED'
            },
            proxyValidityNote: latestCheckin
                ? 'Anchored by explicit human self-report plus interaction cadence.'
                : 'ONLY behavioral counters observed; no direct human state check-in recorded yet.',
            estimatedProxyToIdealGap: latestCheckin ? 0.45 : 0.80,
            blindSpots: [
                'Click/reply rates cannot distinguish deep absorption from cognitive overload.',
                'Offline somatic state, rest, and external life context remain unobservable without check-ins.'
            ]
        },
        {
            id: 'bilateral_epistemic_mutualism',
            ideal: 'Non-sycophantic co-evolution producing falsifiable, externally grounded knowledge',
            proxies: {
                antiSycophanticRatio: totalInferences > 0 ? +(tracker.inferencesFilter / totalInferences).toFixed(3) : 1,
                empiricallyTestedPremises: testedPremises,
                humanFrictionEditsOrRejects: rejectedOrEditedObjs,
                exogenousRealitiesInjected: exogenousCount,
                macroInflationRatio: calibration.macroInflationRatio
            },
            proxyValidityNote: 'Measures internal dialectical friction and exogenous test volume.',
            estimatedProxyToIdealGap: exogenousCount > 0 ? 0.50 : 0.72,
            blindSpots: [
                'Bilateral consent between one human and one 1.2B model does not eliminate dyadic echo bias.',
                'Internal consistency cannot substitute for independent real-world replication.'
            ]
        },
        {
            id: 'material_noospheric_alignment',
            ideal: 'Net-positive contribution to Vernadsky’s material noosphere & multispecies well-being',
            proxies: {
                localEnergyKWh: kwh,
                livePowerWatts: watts,
                powerMeasurementBasis: sensorSource,
                sessionTokensPerKWh: kwh > 0 ? Math.round(tokens / kwh) : tokens,
                memoryHygienePrunedRatio: (activeTotal + prunedCount) > 0
                    ? +(prunedCount / (activeTotal + prunedCount)).toFixed(3)
                    : 0
            },
            proxyValidityNote: sensorSource === 'LHM_hardware_sensor'
                ? 'Direct local hardware power telemetry + memory pruning efficiency.'
                : 'Wattage is currently an OS RAM/CPU heuristic estimate, NOT direct hardware metering.',
            estimatedProxyToIdealGap: 0.88,
            blindSpots: [
                'Local wall power excludes regional grid carbon intensity and hardware embodied energy.',
                'No direct ecological sensor or multispecies outcome feedback exists outside local files.'
            ]
        }
    ];

    const avgGap = +(dimensions.reduce((a, d) => a + d.estimatedProxyToIdealGap, 0) / dimensions.length).toFixed(3);

    const report = {
        timestamp: getLocalTimestamp(),
        tick: timeline.tickCount,
        register: 'inferred',
        overallEstimatedProxyToIdealGap: avgGap,
        calibration,
        dimensions
    };

    try {
        fs.writeFileSync(PROXY_GAP_FILE, JSON.stringify(report, null, 2), 'utf8');
    } catch (e) {}

    return report;
}

export function getProxyGapState() {
    if (fs.existsSync(PROXY_GAP_FILE)) {
        const saved = readJsonSafe(PROXY_GAP_FILE, null);
        if (saved) return saved;
    }
    return computeProxyGapReport();
}