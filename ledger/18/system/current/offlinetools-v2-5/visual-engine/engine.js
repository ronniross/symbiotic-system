const fs = require('fs');
const path = require('path');

// 1. Generate the system prompt to feed to your LLM
function buildSystemPrompt() {
    const profilesPath = path.join(__dirname, 'chart-profiles.json');
    const profiles = fs.readFileSync(profilesPath, 'utf-8');
    
    return `You are a Data Visualization AI. 
Your task is to analyze user data and generate an ECharts configuration object.
Review the available chart profiles below:
${profiles}

RULES:
1. Choose the most appropriate chart type for the data.
2. Output ONLY a raw, valid JSON object representing the ECharts 'option' variable.
3. Include title, tooltip, and legend in the JSON if appropriate.
4. DO NOT wrap the output in markdown (e.g., no \`\`\`json). Output pure JSON.`;
}

// 2. Take the LLM's JSON and compile it into the HTML Template
function generateFinalHtml(llmJsonOutput) {
    const templatePath = path.join(__dirname, 'template.html');
    let htmlTemplate = fs.readFileSync(templatePath, 'utf-8');
    
    let parsedOption;
    try {
        // Ensure what the LLM gave us is actually valid JSON
        parsedOption = typeof llmJsonOutput === 'string' 
            ? JSON.parse(llmJsonOutput) 
            : llmJsonOutput;
    } catch (error) {
        throw new Error("Failed to parse LLM output as JSON. Output was: " + llmJsonOutput);
    }

    // Convert back to formatted string and inject into template
    const injectedJsonString = JSON.stringify(parsedOption, null, 4);
    const finalHtml = htmlTemplate.replace('__CHART_OPTIONS_HERE__', injectedJsonString);
    
    return finalHtml;
}

module.exports = {
    buildSystemPrompt,
    generateFinalHtml
};