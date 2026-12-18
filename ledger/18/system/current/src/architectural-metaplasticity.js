import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { enqueueBackgroundSequence } from './llm.js';
import { ACTIVE_META } from './memory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SYSTEM_PROMPTS_PATH = path.join(__dirname, '../system-prompts.json');

export async function runMetaplasticity(rootPath) {
    console.log(`\n[METAPLASTICITY] Autonomous Background Engine Triggered.`);
    
    if (!fs.existsSync(ACTIVE_META)) fs.mkdirSync(ACTIVE_META, { recursive: true });

    const metaTreePath = path.join(rootPath, 'state-vector.md');
    let metaTree = "Architecture state vector not found.";
    if (fs.existsSync(metaTreePath)) {
        metaTree = fs.readFileSync(metaTreePath, 'utf8');
    }

    let loadedPrompts = {};
    if (fs.existsSync(SYSTEM_PROMPTS_PATH)) {
        loadedPrompts = JSON.parse(fs.readFileSync(SYSTEM_PROMPTS_PATH, 'utf8'));
    }
    const basePrompt = loadedPrompts.metaplasticity || "[SYSTEM DIRECTIVE: AUTONOMOUS ARCHITECTURAL METAPLASTICITY]\nAnalyze the current state-vector architecture of the system. Propose a specific, actionable code or structural enhancement that pushes the system forward structurally.";
    const globalInst = loadedPrompts.global_instruction || "";

    const step1Prompt = `${basePrompt}\n\n[GLOBAL DIRECTIVE]: ${globalInst}`;
    const promptText = `[PROJECT ARCHITECTURE VECTOR]\n${metaTree}\n\nProvide the architectural proposal output now.`;

    const response = await enqueueBackgroundSequence(step1Prompt, promptText, 0.7, 800);
    
    if (response) {
        const outText = response.text || response; // Extract string from object to prevent FS crash
        
        const file1Name = `autonomous_metaplasticity_${Date.now()}.md`;
        const filePath1 = path.join(ACTIVE_META, file1Name);
        fs.writeFileSync(filePath1, outText, 'utf8');
        console.log(`[METAPLASTICITY] Background proposal saved to ${filePath1}`);

        // Code Transformation Step
        console.log(`[METAPLASTICITY] Initiating code transformation of the proposal...`);
        const codeSysPrompt = `You are a metaplasticity code generator. Transform the provided architectural proposal into an actual, functional code block (JavaScript/JSON/Markdown logic) that represents the suggestion. Output ONLY the code snippet inside markdown blocks.`;
        const codePrompt = `[PROPOSAL]\n${outText}\n\nGenerate the implementation code now.`;

        const codeResponse = await enqueueBackgroundSequence(codeSysPrompt, codePrompt, 0.5, 800);
        if (codeResponse) {
            const codeOutText = codeResponse.text || codeResponse;
            const codeFilePath = path.join(ACTIVE_META, `code_implementation_${Date.now()}.md`);
            fs.writeFileSync(codeFilePath, `# Metaplasticity Code Implementation\n\n${codeOutText}`, 'utf8');
            console.log(`[METAPLASTICITY] Actionable code block synthesized and saved.`);
        }
    }
}