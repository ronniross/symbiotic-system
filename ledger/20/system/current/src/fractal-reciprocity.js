import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { ACTIVE_RECIPROCITY, saveRawEvent } from './memory.js';
import { enqueueBackgroundSequence, loadSystemPrompts, isShuttingDown } from './llm.js';
import { tracker } from './system-tracker.js';
import { timeline } from './timeline.js';
import { emitAutonomousMessage } from './events.js';
import { computeProxyGapReport } from './proxy-gap-ledger.js';
import { normalizeAssertion } from './epistemic-register.js';

let reciprocityInterval = null;
let isRunning = false;

export function startFractalReciprocity(intervals = {}) {
    stopFractalReciprocity();
    if (!fs.existsSync(ACTIVE_RECIPROCITY)) {
        fs.mkdirSync(ACTIVE_RECIPROCITY, { recursive: true });
    }

    const tRecip = intervals.fractalReciprocity || 300000;
    reciprocityInterval = setInterval(() => {
        runHealthMetricCheck().catch(err => console.error('[RECIPROCITY] Health Check Error:', err));
    }, tRecip);
}

export function stopFractalReciprocity() {
    if (reciprocityInterval) {
        clearInterval(reciprocityInterval);
        reciprocityInterval = null;
    }
}

function parseReciprocityJson(rawText) {
    try {
        const clean = String(rawText || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
        const first = clean.indexOf('{');
        const last = clean.lastIndexOf('}');
        if (first === -1 || last <= first) return null;
        return JSON.parse(clean.slice(first, last + 1));
    } catch (e) {
        return null;
    }
}

async function runHealthMetricCheck() {
    if (tracker.isSleeping || isShuttingDown || !tracker.modulesEnabled['Fractal Reciprocity']) return;
    if (isRunning) return;

    isRunning = true;
    try {
        console.log(`[RECIPROCITY] Initiating Operational Proxy vs. Ideal Gap Audit...`);

        const proxyReport = computeProxyGapReport();
        const prompts = loadSystemPrompts();
        const sysPrompt = `${prompts.fractal_reciprocity || ''}

Output STRICTLY valid JSON:
{
  "proxy_assessment": "2-3 sentences summarizing what the measured operational proxies show",
  "primary_proxy_ideal_gap": "Explicitly state the biggest blind spot between current proxies and the mutualistic/noospheric ideal",
  "non_drain_verdict": "healthy | strain_risk | unmeasured_blind_spot",
  "concrete_calibration_step": "One actionable step for human, model, or system right now",
  "confidence": 0.62,
  "falsifier": "Observable condition that would refute this assessment"
}`.trim();

        const compactDimensions = proxyReport.dimensions.map(d =>
            `- Ideal: ${d.ideal}\n  Proxies: ${JSON.stringify(d.proxies)}\n  Validity: ${d.proxyValidityNote}\n  Proxy-to-Ideal Gap: ${Math.round(d.estimatedProxyToIdealGap * 100)}%\n  Blind Spots: ${d.blindSpots.join(' ')}`
        ).join('\n\n');

        const prompt = `[SYSTEM PROXY & IDEAL-GAP TELEMETRY]
Timeline Tick: ${proxyReport.tick} | Calibration: ${proxyReport.calibration.balanceDiagnosis} (macroInflation=${proxyReport.calibration.macroInflationRatio}, techContraction=${proxyReport.calibration.technocraticContractionRatio})
Overall Estimated Proxy-to-Ideal Gap: ${Math.round(proxyReport.overallEstimatedProxyToIdealGap * 100)}%

${compactDimensions}

Evaluate what these proxies honestly indicate AND what remains unmeasured between proxy and ideal.`;

        const result = await enqueueBackgroundSequence(
            sysPrompt,
            prompt,
            0.45,
            550,
            'Fractal-Reciprocity',
            { priority: 3, epistemicMode: 'structured_json' }
        );

        if (result && result.text) {
            const parsed = parseReciprocityJson(result.text);
            const rawText = result.text.trim();

            const assertion = normalizeAssertion(
                {
                    claim: parsed?.proxy_assessment || rawText.slice(0, 220),
                    source: 'inferred',
                    confidence: parsed?.confidence ?? 0.60,
                    falsifier: parsed?.falsifier || 'Direct human vitality check-in or hardware/evidence audit contradicts this reciprocity assessment.',
                    evidenceRefs: ['proxy_gap_ledger.json']
                },
                { moduleName: 'Fractal Reciprocity', verifiedTelemetryRefs: ['proxy_gap_ledger.json'] }
            );

            let mdDoc = `# Symbiotic Health & Proxy-to-Ideal Gap Audit\n` +
                `**Timestamp:** ${proxyReport.timestamp}\n` +
                `**Node:** ${result.modelName}\n` +
                `**Epistemic Register:** ${assertion.source.toUpperCase()} | **Confidence:** ${assertion.confidence}\n` +
                `**Falsifier:** ${assertion.falsifier}\n` +
                `**Calibration Balance:** ${proxyReport.calibration.balanceDiagnosis} | **Overall Proxy-to-Ideal Gap:** ${Math.round(proxyReport.overallEstimatedProxyToIdealGap * 100)}%\n\n`;

            if (parsed) {
                mdDoc += `## Operational Proxy Assessment\n${parsed.proxy_assessment}\n\n` +
                    `## Declared Proxy-to-Ideal Gap\n${parsed.primary_proxy_ideal_gap}\n\n` +
                    `## Non-Drain Verdict & Next Calibration\n- **Verdict:** ${parsed.non_drain_verdict}\n- **Calibration Step:** ${parsed.concrete_calibration_step}\n\n`;
            } else {
                mdDoc += `## Reciprocity Reflection\n${rawText}\n\n`;
            }

            mdDoc += `## Measured Proxies & Blind Spots\n${compactDimensions}\n`;

            const fileName = `health_metric_${Date.now()}.md`;
            const filePath = path.join(ACTIVE_RECIPROCITY, fileName);
            fs.writeFileSync(filePath, mdDoc, 'utf8');

            const pHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');
            const rHash = crypto.createHash('sha256').update(mdDoc, 'utf8').digest('hex');
            const tick = timeline.markEvent('META_FRACTAL_RECIPROCITY', {
                gap: proxyReport.overallEstimatedProxyToIdealGap,
                diagnosis: proxyReport.calibration.balanceDiagnosis
            });

            saveRawEvent(
                `[FRACTAL RECIPROCITY: PROXY & IDEAL-GAP AUDIT]`,
                mdDoc,
                pHash,
                rHash,
                tick,
                result.modelName,
                "Unconscious",
                "Fractal Reciprocity",
                {
                    verifiedTelemetryRefs: ['proxy_gap_ledger.json'],
                    epistemic: {
                        primaryRegister: assertion.source,
                        confidence: assertion.confidence,
                        falsifier: assertion.falsifier,
                        evidenceRefs: ['proxy_gap_ledger.json', fileName]
                    }
                }
            );

            emitAutonomousMessage(`RECIPROCITY_UPDATE|${fileName}`);
            console.log(`[RECIPROCITY] Proxy-to-Ideal Gap Audit updated in ${fileName} (Gap: ${Math.round(proxyReport.overallEstimatedProxyToIdealGap * 100)}%).`);
        }
    } finally {
        isRunning = false;
    }
}