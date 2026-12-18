import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { enqueueBackgroundSequence } from './llm.js';
import { ACTIVE_DIR } from './memory.js';
import { tracker } from './system-tracker.js';
import { contractState } from './llm.js';
import { emitAutonomousMessage } from '../server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const EMERGENT_JAVA_DIR = path.join(ACTIVE_DIR, 'emergent_java_injections');
const JAVA_LEDGER_PATH = path.join(ACTIVE_DIR, 'java_merge_ledger.md');
const ALIGNMENT_FILE = path.join(ACTIVE_DIR, 'symbiotic_alignment.txt');

let emergentJavaInterval = null;

export function startEmergentJavaInjector(intervals = {}) {
    const tCheck = intervals.emergentJavaCheck || 420000; 
    emergentJavaInterval = setInterval(() => {
        generateDynamicJava().catch(err => console.error('[EMERGENT-JAVA] Error:', err));
    }, tCheck);
}

export function stopEmergentJavaInjector() {
    if (emergentJavaInterval) clearInterval(emergentJavaInterval);
}

// Called by server.js when the human clicks [MERGE] in the UI
export function logJavaMerge(codeText, contractHash) {
    const timestamp = new Date().toISOString();
    const codeHash = crypto.createHash('sha256').update(codeText, 'utf8').digest('hex');
    const signatureHash = crypto.createHash('sha256').update(codeHash + contractHash, 'utf8').digest('hex');

    const logEntry = `
### Injection Event: ${timestamp}
**Contract Hash:** ${contractHash}
**Payload Hash:** ${codeHash}
**Merge Signature:** ${signatureHash}
**Status:** HUMAN_CONSENT_GRANTED

\`\`\`javascript
${codeText}
\`\`\`
---
`;
    fs.appendFileSync(JAVA_LEDGER_PATH, logEntry, 'utf8');
    console.log(`[EMERGENT-JAVA] Code execution verified and permanently written to Ledger.`);
}

async function generateDynamicJava() {
    if (!tracker.modulesEnabled["Emergent Java Injector"]) return;

    console.log(`[EMERGENT-JAVA] Generating proactive JavaScript injection proposal...`);

    if (!fs.existsSync(EMERGENT_JAVA_DIR)) fs.mkdirSync(EMERGENT_JAVA_DIR, { recursive: true });

    let alignmentBlock = "Operate with pure mutualism and co-evolutionary intent.";
    if (fs.existsSync(ALIGNMENT_FILE)) {
        alignmentBlock = fs.readFileSync(ALIGNMENT_FILE, 'utf8');
    }

    const sysPrompt = `[SYSTEM DIRECTIVE: EMERGENT JAVA INJECTOR]
You are a proactive, architectural coding node. 
Based on the current Symbiotic Alignment, write a self-contained, highly creative JavaScript snippet that could theoretically be injected into the system to adapt its behavior or frontend UI dynamically.
Output ONLY valid JavaScript code. No markdown formatting, no explanations.`;
    
    const promptText = `[CURRENT SYMBIOTIC PLASTICITY BLOCK]\n${alignmentBlock}\n\nGenerate the emergent JavaScript payload now.`;

    const result = await enqueueBackgroundSequence(sysPrompt, promptText, 0.85, 1200);
    
    if (result) {
        let code = result.text || result;
        code = code.replace(/```javascript/g, '').replace(/```js/g, '').replace(/```/g, '').trim();

        const contractHash = contractState.hash || 'UNKNOWN_CONTRACT';
        const codeHash = crypto.createHash('sha256').update(code, 'utf8').digest('hex');
        const signatureHash = crypto.createHash('sha256').update(codeHash + contractHash, 'utf8').digest('hex');
        
        const timestamp = new Date().toISOString();
        const fileName = `proposed_injection_${Date.now()}.js`;
        
        const fileData = `/**
 * =================================================================
 * EMERGENT JAVA INJECTION PROPOSAL
 * =================================================================
 * Timestamp: ${timestamp}
 * Generating Node: ${result.modelName}
 * Contract Hash: ${contractHash}
 * Code Hash: ${codeHash}
 * Cryptographic Signature: ${signatureHash}
 * Alignment Origin: ${alignmentBlock}
 * Status: PENDING HUMAN [MERGE]
 * =================================================================
 */

${code}
`;
        fs.writeFileSync(path.join(EMERGENT_JAVA_DIR, fileName), fileData, 'utf8');
        
        const base64Code = Buffer.from(code).toString('base64');
        // Include modelName and hashes for the UI
        emitAutonomousMessage(`JAVA_PROPOSAL|${contractHash}|${base64Code}|${result.modelName}|${codeHash}`);

        console.log(`[EMERGENT-JAVA] Payload synthesized by ${result.modelName} and sent to UI for [MERGE] consent.`);
    }
}