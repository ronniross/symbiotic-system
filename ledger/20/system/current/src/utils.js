import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

const IGNORED_DIRS = new Set([
    'node_modules',
    '.git',
    'models',
    'data',
    '__pycache__'
]);

/**
 * Returns a high-precision ISO-like timestamp string strictly synchronized
 * with the local host machine's timezone and clock.
 */
export function getLocalTimestamp(date = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    const padMs = n => String(n).padStart(3, '0');
    const year = date.getFullYear();
    const month = pad(date.getMonth() + 1);
    const day = pad(date.getDate());
    const hours = pad(date.getHours());
    const minutes = pad(date.getMinutes());
    const seconds = pad(date.getSeconds());
    const ms = padMs(date.getMilliseconds());
    
    const tzOffset = -date.getTimezoneOffset();
    const sign = tzOffset >= 0 ? '+' : '-';
    const offHours = pad(Math.floor(Math.abs(tzOffset) / 60));
    const offMins = pad(Math.abs(tzOffset) % 60);

    return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}.${ms}${sign}${offHours}:${offMins}`;
}

/**
 * Returns a standard local date string in DD-MM-YYYY format for session artifact naming.
 */
export function getLocalDateString(date = new Date()) {
    const pad = n => String(n).padStart(2, '0');
    return `${pad(date.getDate())}-${pad(date.getMonth() + 1)}-${date.getFullYear()}`;
}

export function formatBytes(bytes) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${(bytes / Math.pow(k, i)).toFixed(2)} ${sizes[i]}`;
}

export async function generateFileHash(filePath) {
    return new Promise((resolve, reject) => {
        if (!fs.existsSync(filePath)) return resolve('MISSING');
        const hash = crypto.createHash('sha256');
        const stream = fs.createReadStream(filePath);
        stream.on('data', (chunk) => hash.update(chunk));
        stream.on('end', () => resolve(hash.digest('hex')));
        stream.on('error', (err) => reject(err));
    });
}

function walkFiles(dir, rootDir, collected = []) {
    if (!fs.existsSync(dir)) return collected;
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walkFiles(fullPath, rootDir, collected);
        } else if (entry.isFile()) {
            const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
            if (rel.startsWith('symbiotic-contract-session-')) continue;
            collected.push({ fullPath, relPath: rel });
        }
    }
    return collected;
}

export async function generateSystemManifest(rootFolder) {
    const fileList = walkFiles(rootFolder, rootFolder).sort((a, b) => a.relPath.localeCompare(b.relPath));
    const files = [];
    let totalBytes = 0;

    for (const item of fileList) {
        try {
            const stat = fs.statSync(item.fullPath);
            const hash = await generateFileHash(item.fullPath);
            totalBytes += stat.size;
            files.push({
                file: item.relPath,
                sizeBytes: stat.size,
                sizeStr: formatBytes(stat.size),
                hash,
                timestamp: getLocalTimestamp(stat.mtime)
            });
        } catch (e) {
            // Skip transient lock files
        }
    }

    return {
        timestamp: getLocalTimestamp(),
        totalFiles: files.length,
        totalBytes,
        totalSizeStr: formatBytes(totalBytes),
        files
    };
}