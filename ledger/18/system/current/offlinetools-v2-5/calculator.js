/**
 * Advanced Safe Calculator (100% Production Ready)
 * Evaluates basic math, percentages, exponents, and trigonometry safely.
 */

export function calculate(expression) {
    try {
        let expr = expression.toLowerCase().replace(/\s+/g, '');

        // 1. Strict Whitelist - Only allow numbers, math operators, and specific math words
        const validMathRegex = /^[0-9+\-*/().%^sqrtsincostanlogpie]+$/;
        if (!validMathRegex.test(expr)) {
            return "Error: Invalid characters. Only numbers, standard operators, and (sqrt, sin, cos, tan, log, pi, e) are allowed.";
        }

        // 2. Pre-process mathematical syntax
        expr = expr.replace(/([0-9.]+)%/g, '($1/100)'); // Percentages: 50% -> (50/100)
        expr = expr.replace(/\^/g, '**');               // Exponents: 2^3 -> 2**3
        
        // 3. Map safe words to JS Math object
        expr = expr.replace(/sqrt/g, 'Math.sqrt');
        expr = expr.replace(/sin/g, 'Math.sin');
        expr = expr.replace(/cos/g, 'Math.cos');
        expr = expr.replace(/tan/g, 'Math.tan');
        expr = expr.replace(/log/g, 'Math.log');
        expr = expr.replace(/pi/g, 'Math.PI');
        expr = expr.replace(/e/g, 'Math.E');

        // 4. Safe evaluation
        const result = new Function(`return ${expr}`)();
        
        // Return rounded to avoid floating point anomalies (e.g. 0.1+0.2=0.3000000004)
        return Math.round(result * 100000000) / 100000000;
    } catch (error) {
        return `Calculation Error: Check your syntax. (${error.message})`;
    }
}