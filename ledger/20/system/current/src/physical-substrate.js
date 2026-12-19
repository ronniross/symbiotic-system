import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

import { ACTIVE_DIR, DATA_DIR, saveRawEvent } from './memory.js';
import { timeline } from './timeline.js';
import { tracker } from './system-tracker.js';
import { emitAutonomousMessage } from './events.js';
import { getLocalTimestamp, formatBytes } from './utils.js';
import { isShuttingDown, getCurrentContractReceipt } from './llm.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SCRIPT_PATHS = [
    path.join(__dirname, 'physical-substrate', 'run_physical_substrate.py'),
    path.join(__dirname, 'physical-grounding', 'run_physical_substrate.py'),
    path.join(__dirname, '..', 'physical-substrate', 'run_physical_substrate.py'),
    path.join(__dirname, '..', 'physical-grounding', 'run_physical_substrate.py'),
    path.join(__dirname, '..', 'run_physical_substrate.py')
];

const DEFAULT_SUBSTRATE_LOG_DIR = path.join(DATA_DIR, 'physical-substrate-logs');

const LOG_DIRS = [
    path.join(__dirname, 'physical-grounding', 'logs'),
    path.join(__dirname, 'physical-substrate', 'logs'),
    path.join(__dirname, '..', 'physical-grounding', 'logs'),
    path.join(__dirname, '..', 'physical-substrate', 'logs'),
    DEFAULT_SUBSTRATE_LOG_DIR
];

let substrateInterval = null;
let isExecuting = false;

function findScript() {
    for (const p of SCRIPT_PATHS) {
        if (fs.existsSync(p)) return p;
    }
    return null;
}

function findLatestLog() {
    let bestFile = null;
    let bestMtime = 0;

    for (const logDir of LOG_DIRS) {
        if (fs.existsSync(logDir)) {
            const files = fs.readdirSync(logDir)
                .filter(f => f.startsWith('physical-substrate-') && f.endsWith('.txt'));
            for (const f of files) {
                const full = path.join(logDir, f);
                try {
                    const mtime = fs.statSync(full).mtimeMs;
                    if (mtime >= bestMtime) {
                        bestMtime = mtime;
                        bestFile = full;
                    }
                } catch (e) {}
            }
        }
    }
    return bestFile;
}

function buildLocalPhysicalSubstrateReport() {
    const now = new Date();
    const tzOffsetMin = -now.getTimezoneOffset();
    const sign = tzOffsetMin >= 0 ? '+' : '-';
    const absOff = Math.abs(tzOffsetMin);
    const utcOffsetStr = `UTC${sign}${String(Math.floor(absOff / 60)).padStart(2, '0')}:${String(absOff % 60).padStart(2, '0')}`;

    const cpus = os.cpus();
    const totalMem = os.totalmem();
    const freeMem = os.freemem();
    const usedMem = totalMem - freeMem;
    const loadAvg = os.loadavg();
    const memUsage = process.memoryUsage();
    const uptimeHours = (os.uptime() / 3600).toFixed(2);
    const hour = now.getHours();
    const solarPhase = hour >= 5 && hour < 12
        ? 'Morning / Solar Ascent'
        : hour >= 12 && hour < 18
            ? 'Afternoon / Peak Insolation'
            : hour >= 18 && hour < 22
                ? 'Evening / Twilight Cooling'
                : 'Night / Nocturnal Baseline';

    const nets = os.networkInterfaces();
    const activeInterfaces = Object.entries(nets)
        .filter(([, addrs]) => Array.isArray(addrs) && addrs.some(a => !a.internal))
        .map(([name]) => name);

    const lines = [
        `=== PHYSICAL SUBSTRATE TELEMETRY REPORT (REGISTER: EMPIRICAL) ===`,
        `Measurement Scope: Local Host OS & Clock Sensors (no external meteorological probes attached)`,
        `Local Timestamp:   ${getLocalTimestamp(now)}`,
        `Timezone Offset:   ${utcOffsetStr} (${Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local'})`,
        `Circadian Phase:   ${solarPhase}`,
        ``,
        `[HOST SILICON & HARDWARE]`,
        `Hostname / OS:     ${os.hostname()} | ${os.platform()} ${os.release()} (${os.arch()})`,
        `CPU Model:         ${cpus[0]?.model || 'Unknown CPU'} (${cpus.length} logical cores)`,
        `Load Average:      1m=${loadAvg[0].toFixed(2)}, 5m=${loadAvg[1].toFixed(2)}, 15m=${loadAvg[2].toFixed(2)}`,
        `Physical RAM:      ${formatBytes(usedMem)} used / ${formatBytes(totalMem)} total (${Math.round((usedMem / totalMem) * 100)}%)`,
        `Node Process Heap: ${formatBytes(memUsage.heapUsed)} / ${formatBytes(memUsage.rss)} RSS`,
        `Host Uptime:       ${uptimeHours} hours`,
        `Active Net Links:  ${activeInterfaces.length > 0 ? activeInterfaces.join(', ') : 'Offline / Loopback Only'}`,
        ``,
        `[SESSION GROUNDING]`,
        `Timeline Tick:     #${timeline.tickCount}`,
        `Session Uptime:    ${Math.floor((Date.now() - tracker.startTime) / 60000)} minutes`,
        `Data Root:         ${DATA_DIR}`,
        `===========================================`
    ];

    return lines.join('\n');
}

export function startPhysicalSubstrate(intervals = {}) {
    stopPhysicalSubstrate();
    const intervalMs = intervals.physicalSubstrate || 7200000;

    substrateInterval = setInterval(() => {
        executePhysicalSubstrate().catch(err => console.error('[PHYSICAL-SUBSTRATE] Error:', err));
    }, intervalMs);

    setTimeout(() => {
        executePhysicalSubstrate().catch(() => {});
    }, 25000);

    console.log(`[PHYSICAL-SUBSTRATE] Grounding engine online (${intervalMs / 3600000}h cadence).`);
}

export function stopPhysicalSubstrate() {
    if (substrateInterval) {
        clearInterval(substrateInterval);
        substrateInterval = null;
    }
}

export async function executePhysicalSubstrate() {
    if (isShuttingDown) return null;

    if (isExecuting) {
        const fallbackExisting = getLatestSubstrateReport();
        if (fallbackExisting.exists) {
            return { filename: fallbackExisting.filename, content: fallbackExisting.content };
        }
        const liveContent = buildLocalPhysicalSubstrateReport();
        return { filename: `physical-substrate-live-${Date.now()}.txt`, content: liveContent };
    }

    isExecuting = true;

    try {
        const scriptPath = findScript();
        let beforeMtime = 0;
        const preExisting = findLatestLog();
        if (preExisting) {
            try { beforeMtime = fs.statSync(preExisting).mtimeMs; } catch (e) {}
        }

        if (scriptPath) {
            console.log(`[PHYSICAL-SUBSTRATE] Running telemetry script: ${scriptPath}`);
            await new Promise((resolve) => {
                const py = spawn('python', [scriptPath], {
                    cwd: path.dirname(scriptPath),
                    env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' }
                });
                py.on('close', resolve);
                py.on('error', resolve);
                setTimeout(resolve, 25000);
            });
        }

        let latestLogPath = findLatestLog();
        let logMtime = 0;
        if (latestLogPath) {
            try { logMtime = fs.statSync(latestLogPath).mtimeMs; } catch (e) {}
        }

        if (!latestLogPath || (!scriptPath && Date.now() - logMtime > 10000) || (scriptPath && logMtime <= beforeMtime)) {
            if (!fs.existsSync(DEFAULT_SUBSTRATE_LOG_DIR)) {
                fs.mkdirSync(DEFAULT_SUBSTRATE_LOG_DIR, { recursive: true });
            }
            const generatedName = `physical-substrate-${Date.now()}.txt`;
            latestLogPath = path.join(DEFAULT_SUBSTRATE_LOG_DIR, generatedName);
            fs.writeFileSync(latestLogPath, buildLocalPhysicalSubstrateReport(), 'utf8');
        }

        const reportText = fs.readFileSync(latestLogPath, 'utf8');
        const summarySnippet = reportText.substring(0, 1500);

        const substrateDir = path.join(ACTIVE_DIR, 'physical_substrate');
        if (!fs.existsSync(substrateDir)) fs.mkdirSync(substrateDir, { recursive: true });

        const reportFileName = path.basename(latestLogPath);
        const activeCopy = path.join(substrateDir, reportFileName);
        fs.writeFileSync(activeCopy, reportText, 'utf8');

        const tick = timeline.markEvent('PHYSICAL_SUBSTRATE_REPORT', { file: reportFileName });

        saveRawEvent(
            `[PHYSICAL SUBSTRATE REPORT: ${reportFileName}]`,
            summarySnippet,
            "PHYSICAL_SUBSTRATE_PROMPT",
            "PHYSICAL_SUBSTRATE_TELEMETRY",
            tick,
            "Physical Earth Sensors",
            "Unconscious",
            "Physical Substrate",
            {
                verifiedTelemetryRefs: [reportFileName],
                epistemic: {
                    primaryRegister: 'empirical',
                    confidence: 0.96,
                    falsifier: 'Re-reading OS hardware sensors or substrate telemetry script contradicts these host measurements.',
                    evidenceRefs: [reportFileName]
                }
            }
        );

        const receipt = await getCurrentContractReceipt();
        emitAutonomousMessage(`PHYSICAL_SUBSTRATE_UPDATE_JSON|${JSON.stringify({
            filename: reportFileName,
            content: reportText,
            epistemic: { primaryRegister: 'empirical', confidence: 0.96 },
            metadata: receipt
        })}`);

        console.log(`[PHYSICAL-SUBSTRATE] Environmental & substrate report integrated: ${reportFileName}`);
        return {
            filename: reportFileName,
            content: reportText,
            epistemic: { primaryRegister: 'empirical', confidence: 0.96 },
            metadata: receipt
        };
    } catch (err) {
        console.error('[PHYSICAL-SUBSTRATE] Execution error:', err);
        const fallbackText = buildLocalPhysicalSubstrateReport();
        return {
            filename: `physical-substrate-fallback-${Date.now()}.txt`,
            content: fallbackText
        };
    } finally {
        isExecuting = false;
    }
}

export function getLatestSubstrateReport() {
    const latestLogPath = findLatestLog();
    if (!latestLogPath) {
        return {
            exists: true,
            filename: `physical-substrate-live.txt`,
            content: buildLocalPhysicalSubstrateReport(),
            timestamp: getLocalTimestamp()
        };
    }
    return {
        exists: true,
        filename: path.basename(latestLogPath),
        content: fs.readFileSync(latestLogPath, 'utf8'),
        timestamp: getLocalTimestamp()
    };
}
