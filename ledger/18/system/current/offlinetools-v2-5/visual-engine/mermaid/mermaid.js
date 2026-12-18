// mermaid.js

// Import the official Mermaid library (adjust path if you are hosting it locally)
import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';

// Initialize Mermaid
mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    securityLevel: 'loose' 
});

/**
 * 1. THE PROMPT LOGIC
 * Send this to your LLM as a System Prompt or prepend it to the user's request.
 */
export const getMermaidPrompt = (userLogic) => {
    return `
    You are a visualization assistant. Convert the following logic into a Mermaid.js diagram.
    
    CRITICAL RULES:
    1. ONLY use the 'flowchart' or 'graph' method (e.g., flowchart TD, graph LR).
    2. Do NOT output any explanations, conversational text, or JSON.
    3. You MUST wrap the code in a markdown block exactly like this:
    \`\`\`mermaid
    graph TD;
        A-->B;
    \`\`\`
    
    Logic to convert: "${userLogic}"
    `;
};

/**
 * 2. THE EXTRACTION & VALIDATION LOGIC
 * Parses the LLM response to extract only the Mermaid syntax.
 */
export const extractMermaidCode = (llmResponse) => {
    // Regex to find content inside ```mermaid ... ``` blocks
    const regex = /```mermaid\s*([\s\S]*?)```/;
    const match = llmResponse.match(regex);

    if (match && match[1]) {
        return match[1].trim(); // Returns just the code
    }

    // Fallback: If the LLM forgot the markdown block but started with graph/flowchart
    const cleanResponse = llmResponse.trim();
    if (cleanResponse.startsWith('graph') || cleanResponse.startsWith('flowchart')) {
        return cleanResponse;
    }

    // Return null if the format is entirely wrong
    return null; 
};

/**
 * 3. THE RENDERING LOGIC
 * Takes the extracted code and safely injects it into your UI.
 */
export const renderToUI = async (containerId, llmResponse) => {
    const container = document.getElementById(containerId);
    if (!container) return;

    // Extract the code
    const mermaidCode = extractMermaidCode(llmResponse);

    if (!mermaidCode) {
        container.innerHTML = `<p style="color:red;">Error: The model did not return a valid Mermaid format.</p>`;
        return;
    }

    try {
        // Generate a unique ID for the SVG
        const uniqueId = `mermaid-svg-${Date.now()}`;
        
        // mermaid.render parses the code and creates an SVG string
        const { svg } = await mermaid.render(uniqueId, mermaidCode);
        
        // Display in UI
        container.innerHTML = svg;
        
    } catch (error) {
        console.error("Mermaid Syntax Error:", error);
        container.innerHTML = `<p style="color:red;">Failed to render graph. The model generated invalid syntax.</p><pre>${mermaidCode}</pre>`;
    }
};