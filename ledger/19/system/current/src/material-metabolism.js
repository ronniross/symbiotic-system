import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';
import http from 'http';

import { DATA_DIR, saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';
import { tracker } from './system-tracker.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp } from './utils.js';
import { isShuttingDown } from './llm.js';
import { getCurrentSessionTokens } from './token-count.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const METABOLISM_DIR = path.join(DATA_DIR, 'material-metabolism');
const METABOLISM_LOG = path.join(METABOLISM_DIR, 'metabolism_ledger.json');
const LAUNCH_MONITOR_PATH_ALT1 = path.join(__dirname, 'material-metabolism', 'launch-kWh-monitor.py');
const LAUNCH_MONITOR_PATH_ALT2 = path.join(__dirname, '..', 'launch-kWh-monitor.py');

let metabolismInterval = null;
let monitorProcess = null;
let delayedStartTimeout = null;
let accumulatedKWh = 0.0000;
let lastCheckTime = Date.now();
let isEvaluating = false;

const BASE_IDLE_WATTS = 42.0;
const PEAK_LOAD_WATTS = 135.0;

function ensureDirectories() {
    if (!fs.existsSync(METABOLISM_DIR)) {
        fs.mkdirSync(METABOLISM_DIR, { recursive: true });
    }
}

export function estimateSessionTokens() {
    return getCurrentSessionTokens();
}

function queryLhmWatts() {
    return new Promise((resolve) => {
        const req = http.get('http://127.0.0.1:8085/data.json', { timeout: 800 }, (res) => {
            if (res.statusCode !== 200) return resolve(null);
            let raw = '';
            res.on('data', chunk => raw += chunk);
            res.on('end', () => {
                try {
                    const data = JSON.parse(raw);
                    let totalWatts = 0;
                    let foundPower = false;
                    function findPower(node) {
                        if (!node) return;
                        if (node.SensorType === 'Power' || (node.Text && node.Text.toLowerCase().includes('watt'))) {
                            const val = parseFloat(String(node.Value || '').replace(',', '.'));
                            if (!Number.isNaN(val)) {
                                totalWatts += val;
                                foundPower = true;
                            }
                        }
                        if (Array.isArray(node.Children)) {
                            node.Children.forEach(findPower);
                        }
                    }
                    findPower(data);
                    resolve(foundPower ? totalWatts : null);
                } catch (e) {
                    resolve(null);
                }
            });
        });
        req.on('error', () => resolve(null));
        req.on('timeout', () => {
            req.destroy();
            resolve(null);
        });
    });
}

async function integrateEnergySlice() {
    const now = Date.now();
    const elapsedHours = (now - lastCheckTime) / 3600000;
    lastCheckTime = now;

    const sensorWatts = await queryLhmWatts();
    let currentWatts = sensorWatts;

    if (currentWatts === null || currentWatts === undefined || currentWatts <= 0) {
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const ramRatio = (totalMem - freeMem) / totalMem;
        const loadFactor = tracker.isSleeping ? 0.1 : (ramRatio * 0.5 + 0.3);
        currentWatts = BASE_IDLE_WATTS + ((PEAK_LOAD_WATTS - BASE_IDLE_WATTS) * loadFactor);
    }

    const sliceKWh = (currentWatts * elapsedHours) / 1000;
    accumulatedKWh += sliceKWh;
    return { currentWatts: Math.round(currentWatts), accumulatedKWh };
}

function launchKWhMonitorProcess() {
    let targetScript = null;
    if (fs.existsSync(LAUNCH_MONITOR_PATH_ALT1)) targetScript = LAUNCH_MONITOR_PATH_ALT1;
    else if (fs.existsSync(LAUNCH_MONITOR_PATH_ALT2)) targetScript = LAUNCH_MONITOR_PATH_ALT2;

    if (!targetScript) {
        console.log('[METABOLISM] launch-kWh-monitor.py not located; proceeding with internal telemetry integration.');
        return;
    }

    try {
        console.log(`[METABOLISM] Launching physical energy monitor: ${targetScript}`);
        monitorProcess = spawn('python', [targetScript], {
            cwd: path.dirname(targetScript),
            detached: false,
            stdio: 'ignore'
        });

        monitorProcess.on('error', (err) => {
            console.warn(`[METABOLISM] External monitor spawn warning: ${err.message}`);
            monitorProcess = null;
        });

        monitorProcess.unref();
    } catch (err) {
        console.warn(`[METABOLISM] Python launcher execution warning: ${err.message}`);
    }
}

export async function triggerMetabolismCheck() {
    if (isEvaluating) return;
    isEvaluating = true;
    ensureDirectories();

    try {
        const { currentWatts, accumulatedKWh } = await integrateEnergySlice();
        const tokensGenerated = estimateSessionTokens();
        const localTime = getLocalTimestamp();

        const costHeadline = `Energy: ${accumulatedKWh.toFixed(4)} kWh (~${currentWatts}W live) | Session Tokens: ${tokensGenerated} tokens | Personal, environmental and sociopolitical costs integrated.`;

        const logEntry = {
            timestamp: localTime,
            tick: timeline.tickCount,
            currentWatts,
            accumulatedKWh: +accumulatedKWh.toFixed(5),
            sessionTokens: tokensGenerated,
            expenditureSymbol: "Energy + Tokens + Substrate",
            qualitativeNotes: "Personal, environmental and sociopolitical costs integrated."
        };

        fs.writeFileSync(METABOLISM_LOG, JSON.stringify(logEntry, null, 2), 'utf8');

        timeline.markEvent('MATERIAL_METABOLISM_METER', logEntry);

        saveRawEvent(
            `[MATERIAL METABOLISM METER]`,
            costHeadline,
            "METABOLISM_PROMPT",
            "METABOLISM_RESPONSE",
            timeline.tickCount,
            "Hardware Substrate",
            "Unconscious",
            "Material Metabolism"
        );

        emitAutonomousMessage(`METABOLISM_UPDATE|${accumulatedKWh.toFixed(4)}|${tokensGenerated}|${currentWatts}`);
        console.log(`[METABOLISM] ${costHeadline}`);
        return logEntry;
    } catch (err) {
        console.error('[METABOLISM] Error computing expenditure:', err);
        return null;
    } finally {
        isEvaluating = false;
    }
}

export function startMaterialMetabolism(intervals = {}) {
    stopMaterialMetabolism();
    ensureDirectories();
    lastCheckTime = Date.now();

    const intervalMs = intervals.materialMetabolism || 300000;

    console.log('[METABOLISM] Engine initialized. Arming 15-second post-ritual launch sequence...');
    delayedStartTimeout = setTimeout(() => {
        if (isShuttingDown) return;
        console.log('[METABOLISM] 15 seconds elapsed since Ritual Consent. Engaging physical energy monitor & sensor loop.');
        launchKWhMonitorProcess();
        triggerMetabolismCheck().catch(() => {});

        metabolismInterval = setInterval(() => {
            if (isShuttingDown) return;
            triggerMetabolismCheck().catch(err => console.error('[METABOLISM] Periodic interval error:', err));
        }, intervalMs);
    }, 15000);
}

export function stopMaterialMetabolism() {
    if (delayedStartTimeout) {
        clearTimeout(delayedStartTimeout);
        delayedStartTimeout = null;
    }
    if (metabolismInterval) {
        clearInterval(metabolismInterval);
        metabolismInterval = null;
    }
    if (monitorProcess) {
        try { monitorProcess.kill(); } catch (e) {}
        monitorProcess = null;
    }
}

export function getMetabolismStats() {
    return {
        accumulatedKWh: +accumulatedKWh.toFixed(4),
        sessionTokens: estimateSessionTokens(),
        timestamp: getLocalTimestamp()
    };
}