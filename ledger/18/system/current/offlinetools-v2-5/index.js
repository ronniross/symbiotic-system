/**
 * Offline Tools Toolbox Wrapper
 * Import this file into your main UI/Terminal to access all tools safely.
 */

import { calculate } from './calculator.js';
import { convertUnit } from './converter.js';
import { getCurrentDateTime, getDayOfWeek, addSubtractDays } from './datetime.js';
import { getElement } from './periodicTable.js';
import { lookupGeography } from './geography.js';
import { defineWord } from './dictionary.js';

class OfflineToolbox {
    constructor() {
        // State to handle UI Checkboxes (enabled/disabled tools)
        this.enabledTools = {
            calculator: true,
            converter: true,
            get_time: true,
            add_days: true,
            periodic_table: true,
            periodicTable: true, // Alias for your test.js
            geography: true,
            dictionary: true
        };
    }

    /**
     * Toggles a tool on/off from the UI checkbox
     */
    setToolState(toolName, isEnabled) {
        if (this.enabledTools.hasOwnProperty(toolName)) {
            this.enabledTools[toolName] = isEnabled;
        }
    }

    /**
     * Main Executor Function.
     * Route tool calls from the LLM to the respective offline JS modules.
     */
    execute(toolName, args) {
        if (this.enabledTools[toolName] === false) {
            return `System: The tool '${toolName}' is currently disabled in the UI Toolbox.`;
        }

        try {
            switch (toolName) {
                // Calculator (args: [expression])
                case 'calculator':
                    return calculate(args[0]);

                // Unit Converter (args: [value, fromUnit, toUnit])
                case 'converter':
                    return convertUnit(args[0], args[1], args[2]);

                // Date & Time
                case 'get_time':
                    return getCurrentDateTime();
                case 'get_day_of_week': // args: [dateString]
                    return getDayOfWeek(args[0]);
                case 'add_days': // args: [baseDateString, daysToAdd]
                    return addSubtractDays(args[0], args[1]);

                // Chemistry (args: [query])
                case 'periodic_table': // Matches agent_tools.json
                case 'periodicTable':  // Matches your test.js script
                    return getElement(args[0]);

                // Geography (args: [query])
                case 'geography':
                    return lookupGeography(args[0]);

                // Dictionary (args: [word, language])
                case 'dictionary':
                    return defineWord(args[0], args[1]);

                default:
                    return `Error: Unknown offline tool '${toolName}'.`;
            }
        } catch (error) {
            return `Tool Execution Error: ${error.message}`;
        }
    }
}

// Export a single ready-to-use instance
export const toolbox = new OfflineToolbox();