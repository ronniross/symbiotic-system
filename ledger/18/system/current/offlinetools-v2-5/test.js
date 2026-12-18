import { toolbox } from './index.js';

console.log("--- STARTING OFFLINE TOOLBOX TEST ---\n");

// 1. Test Calculator
console.log("🧮 Calculator Test:");
const mathResult = toolbox.execute('calculator', ["(150 + 45) * 10 - 20%"]);
console.log("Expected: 1949.8 (or similar based on %), Got:", mathResult, "\n");

// 2. Test Converter
console.log("📏 Converter Test:");
const tempResult = toolbox.execute('converter', [100, "C", "F"]);
console.log("100C to F -> Expected: 212, Got:", tempResult, "\n");

// 3. Test Date & Time
console.log("🕒 Date & Time Test:");
const daysAdded = toolbox.execute('add_days', ["today", 7]);
console.log("7 days from today -> Got:", daysAdded, "\n");

// 4. Test Periodic Table
console.log("🧪 Chemistry Test:");
const element = toolbox.execute('periodicTable', ["Au"]);
console.log("Lookup 'Au' -> Got:", element, "\n");

// 5. Test Geography
console.log("🌍 Geography Test:");
const geo = toolbox.execute('geography', ["Japan"]);
console.log("Lookup 'Japan' -> Got:", geo, "\n");

// 6. Test Dictionary
console.log("📖 Dictionary Test:");
const word = toolbox.execute('dictionary', ["ephemeral"]);
console.log("Lookup 'ephemeral' -> Got:", word, "\n");

console.log("--- ALL TESTS COMPLETE ---");