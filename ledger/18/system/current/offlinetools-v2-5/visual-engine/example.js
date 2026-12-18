const visualEngine = require('./engine.js');
const fs = require('fs');
const path = require('path');

async function runVisualizer() {
    // 1. Get the prompt to send to your AI model
    const systemPrompt = visualEngine.buildSystemPrompt();
    const userPrompt = "I have a budget of $10,000. $5000 goes to marketing, $3000 to development, and $2000 to operations. Show this nicely.";
    
    console.log("--> Sending request to LLM...");
    
    /* 
       =========================================================
       YOUR LLM CALL GOES HERE. 
       Example (using OpenAI SDK):
       const response = await openai.chat.completions.create({
           model: "gpt-4",
           messages: [
               { role: "system", content: systemPrompt },
               { role: "user", content: userPrompt }
           ]
       });
       let llmOutput = response.choices[0].message.content;
       =========================================================
    */

    // MOCK LLM OUTPUT (Simulating the AI choosing a Treemap and returning pure JSON)
    const mockLlmOutput = `{
        "title": { "text": "Budget Breakdown", "left": "center", "textStyle": {"color": "#fff"} },
        "tooltip": { "formatter": "{b}: ${c}" },
        "series": [{
            "type": "treemap",
            "data": [
                { "name": "Marketing", "value": 5000, "itemStyle": {"color": "#5470C6"} },
                { "name": "Development", "value": 3000, "itemStyle": {"color": "#91CC75"} },
                { "name": "Operations", "value": 2000, "itemStyle": {"color": "#FAC858"} }
            ],
            "label": { "show": true, "formatter": "{b}\\n${c}", "color": "#fff", "fontSize": 14 },
            "itemStyle": { "borderColor": "#333", "borderWidth": 2 }
        }]
    }`;

    try {
        // 2. Pass the LLM's JSON into the engine
        const finalUIHtml = visualEngine.generateFinalHtml(mockLlmOutput);
        
        // 3. Save it to a file so you can open it and test it (In production, send this string to your frontend iframe)
        const outputPath = path.join(__dirname, 'test-output.html');
        fs.writeFileSync(outputPath, finalUIHtml);
        
        console.log("✅ Success! The engine compiled the LLM's JSON into the HTML template.");
        console.log(`➡️ Open ${outputPath} in your browser to see the grey #333333 visualizer.`);
        
    } catch (error) {
        console.error("❌ Error generating visualizer:", error.message);
    }
}

runVisualizer();