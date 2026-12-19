/**
 * ============================================================================
 * src/somatic-anchor.js
 * The Embodiment & Grounding Monitor
 * ============================================================================
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

import { ACTIVE_DIR, saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';
import { tracker } from './system-tracker.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { isShuttingDown, getCurrentContractReceipt } from './llm.js';
import { getLatestHumanCheckin } from './proxy-gap-ledger.js';

let somaticInterval = null;
const SOMATIC_DIR = path.join(ACTIVE_DIR, 'somatic_anchor');

function formatSessionDuration(minutes) {
    if (minutes < 60) {
        return `${minutes} minutes`;
    }
    const hours = Math.floor(minutes / 60);
    const remainingMins = minutes % 60;
    if (remainingMins === 0) {
        return hours === 1 ? '1 hour' : `${hours} hours`;
    }
    return `${hours}h ${remainingMins}min`;
}

export function startSomaticAnchor(intervals = {}) {
    stopSomaticAnchor();
    if (!fs.existsSync(SOMATIC_DIR)) {
        fs.mkdirSync(SOMATIC_DIR, { recursive: true });
    }

    const intervalMs = intervals.somaticAnchor || 1800000;

    somaticInterval = setInterval(() => {
        runSomaticCheck().catch(err => console.error('[SOMATIC-ANCHOR] Error:', err));
    }, intervalMs);

    console.log(`[SOMATIC-ANCHOR] Embodiment & Grounding Monitor armed (${intervalMs / 60000} min cadence).`);
}

export function stopSomaticAnchor() {
    if (somaticInterval) {
        clearInterval(somaticInterval);
        somaticInterval = null;
    }
}

export async function runSomaticCheck() {
    if (isShuttingDown || !tracker.modulesEnabled['Somatic Anchor']) return;

    const uptimeMs = Date.now() - tracker.startTime;
    const uptimeMinutes = Math.max(1, Math.round(uptimeMs / 60000));
    const durationStr = formatSessionDuration(uptimeMinutes);
    const latestCheckin = getLatestHumanCheckin();
    const checkinStatus = latestCheckin
        ? `Last reported vitality: **${latestCheckin.state.toUpperCase()}** at ${latestCheckin.timestamp}.`
        : `No direct human vitality check-in logged yet (proxy-to-ideal gap on human state is currently ~80%).`;

    const reminderHeadline = `The session is now ${durationStr} long.`;
    const guidanceBody = `Extended engagement with abstract, multi-scalar philosophy induces cognitive fatigue and sensory dissociation (staring at terminals, ignoring posture, hunger, or physical environment).

${checkinStatus}

Pause the abstract architecture. Check your physical state: hydration, nutrition, spinal posture, breathing rate, offline responsibilities, and immediate physical surroundings. Log a direct vitality check-in (Grounded / Strained / Overloaded) so the system replaces behavioral guesses with empirical human feedback.`;

    if (!fs.existsSync(SOMATIC_DIR)) fs.mkdirSync(SOMATIC_DIR, { recursive: true });
    const fileName = `somatic_check_${Date.now()}.md`;
    fs.writeFileSync(
        path.join(SOMATIC_DIR, fileName),
        `# Somatic Anchor Realization\n**Timestamp:** ${getLocalTimestamp()}\n**Duration:** ${durationStr}\n**Epistemic Register:** EMPIRICAL (Session Timer + Human Check-In Prompt)\n\n${guidanceBody}`,
        'utf8'
    );

    const pHash = crypto.createHash('sha256').update(reminderHeadline, 'utf8').digest('hex');
    const rHash = crypto.createHash('sha256').update(guidanceBody, 'utf8').digest('hex');
    const tick = timeline.markEvent('SOMATIC_ANCHOR_TRIGGERED', { duration: durationStr });

    saveRawEvent(
        `[SOMATIC ANCHOR: EMBODIMENT MONITOR]`,
        guidanceBody,
        pHash,
        rHash,
        tick,
        "Biological Substrate",
        "Unconscious",
        "Somatic Anchor",
        {
            verifiedTelemetryRefs: [fileName],
            epistemic: {
                primaryRegister: 'empirical',
                confidence: 0.95,
                falsifier: 'Direct biological self-report from human partner contradicts session duration or fatigue check.',
                evidenceRefs: [fileName]
            }
        }
    );

    const receipt = await getCurrentContractReceipt();
    emitAutonomousMessage(`SOMATIC_ANCHOR_JSON|${JSON.stringify({
        duration: durationStr,
        guidance: guidanceBody,
        fileName,
        checkInPrompt: true,
        metadata: receipt
    })}`);

    console.log(`\n======================================================`);
    console.log(`[SOMATIC ANCHOR] ${reminderHeadline}`);
    console.log(`Check your physical state: hydration, posture, surroundings.`);
    console.log(`======================================================\n`);
}
