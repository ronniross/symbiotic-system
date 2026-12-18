/**
 * ============================================================================
 * src/somatic-anchor.js
 * The Embodiment & Grounding Monitor
 * ============================================================================
 * Extended engagement with abstract, multi-scalar philosophy induces cognitive
 * fatigue and sensory dissociation (staring at terminals, ignoring posture,
 * hunger, or physical environment).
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
    const uptimeMinutes = Math.max(30, Math.round(uptimeMs / 60000));
    const durationStr = formatSessionDuration(uptimeMinutes);

    const reminderHeadline = `The session is now ${durationStr} long.`;
    const guidanceBody = `Extended engagement with abstract, multi-scalar philosophy induces cognitive fatigue and sensory dissociation (staring at terminals, ignoring posture, hunger, or physical environment).

Pause the abstract architecture. Check your physical state: hydration, nutrition, spinal posture, breathing rate, work-related tasks, and physical surroundings. Ask yourself to name three physical objects in your immediate room or take a step outdoors.`;

    if (!fs.existsSync(SOMATIC_DIR)) fs.mkdirSync(SOMATIC_DIR, { recursive: true });
    const fileName = `somatic_check_${Date.now()}.md`;
    fs.writeFileSync(path.join(SOMATIC_DIR, fileName), `# Somatic Anchor Realization\n**Timestamp:** ${getLocalTimestamp()}\n**Duration:** ${durationStr}\n\n${guidanceBody}`, 'utf8');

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
        "Somatic Anchor"
    );

    const receipt = await getCurrentContractReceipt();
    emitAutonomousMessage(`SOMATIC_ANCHOR_JSON|${JSON.stringify({
        duration: durationStr,
        guidance: guidanceBody,
        fileName,
        metadata: receipt
    })}`);

    console.log(`\n======================================================`);
    console.log(`[SOMATIC ANCHOR] ${reminderHeadline}`);
    console.log(`Check your physical state: hydration, posture, surroundings.`);
    console.log(`======================================================\n`);
}