import fs from 'fs';
import path from 'path';
import archiver from 'archiver';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
// Root directory points to C:\MLDAW\runs\symbiotic-system (or wherever the node is running)
const ROOT_DIR = path.join(__dirname, '../../'); 
const BACKUPS_DIR = path.join(__dirname, '../backups');

export async function createBackup(type, sessionNum) {
    console.log(`\n[BACKUPER] Initiating frictionless ${type} snapshot...`);

    if (!fs.existsSync(BACKUPS_DIR)) {
        fs.mkdirSync(BACKUPS_DIR, { recursive: true });
    }

    const sessionBackupDir = path.join(BACKUPS_DIR, `session_${sessionNum}`);
    if (!fs.existsSync(sessionBackupDir)) {
        fs.mkdirSync(sessionBackupDir, { recursive: true });
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const zipFileName = `${type}_${timestamp}.zip`;
    const logFileName = `${type}_${timestamp}_manifest.md`;
    const zipPath = path.join(sessionBackupDir, zipFileName);
    const logPath = path.join(sessionBackupDir, logFileName);

    return new Promise((resolve, reject) => {
        const output = fs.createWriteStream(zipPath);
        const archive = archiver('zip', { zlib: { level: 9 } });
        
        let fileLog = `# Backup Manifest: ${type.toUpperCase()}\n**Session:** ${sessionNum}\n**Timestamp:** ${timestamp}\n\n## Files Included in Snapshot:\n`;

        output.on('close', () => {
            fs.writeFileSync(logPath, fileLog, 'utf8');
            const megabytes = (archive.pointer() / 1024 / 1024).toFixed(2);
            console.log(`[BACKUPER] Snapshot complete. Compressed state saved to: ${zipFileName} (${megabytes} MB)`);
            resolve(zipPath);
        });

        archive.on('error', (err) => {
            console.error('[BACKUPER] Error creating backup:', err);
            reject(err);
        });

        archive.pipe(output);

        // Exclude heavy binaries and dependencies to keep the backup frictionless
        const ignoreDirs = ['models', 'node_modules', 'backups', '.git'];

        function appendDirectory(dirPath, zipPathPrefix) {
            let files;
            try {
                files = fs.readdirSync(dirPath);
            } catch (e) { return; }

            for (const file of files) {
                if (ignoreDirs.includes(file)) continue;

                const fullPath = path.join(dirPath, file);
                let stat;
                try { stat = fs.statSync(fullPath); } catch (e) { continue; }
                
                const relativePath = path.posix.join(zipPathPrefix, file);

                if (stat.isDirectory()) {
                    appendDirectory(fullPath, relativePath);
                } else {
                    archive.file(fullPath, { name: relativePath });
                    fileLog += `- \`${relativePath}\` (${(stat.size / 1024).toFixed(2)} KB)\n`;
                }
            }
        }

        // Target the src, data, soul, and root level config files dynamically
        appendDirectory(path.join(__dirname, '../'), '');
        archive.finalize();
    });
}