/**
 * Date and Time Calculator
 */

export function getCurrentDateTime() {
    const now = new Date();
    return now.toISOString(); // e.g., "2024-05-13T10:20:30.000Z"
}

export function getDayOfWeek(dateString) {
    try {
        const date = new Date(dateString);
        if (isNaN(date.getTime())) throw new Error("Invalid date");
        const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
        return days[date.getDay()];
    } catch (e) {
        return "Error: Use a valid date format like YYYY-MM-DD.";
    }
}

export function addSubtractDays(baseDateString, daysToAdd) {
    try {
        const date = baseDateString.toLowerCase() === "now" || baseDateString.toLowerCase() === "today" 
            ? new Date() 
            : new Date(baseDateString);
            
        if (isNaN(date.getTime())) throw new Error("Invalid date");
        
        date.setDate(date.getDate() + Number(daysToAdd));
        return date.toISOString().split('T')[0]; // Returns just the YYYY-MM-DD part
    } catch (e) {
        return "Error: Use a valid date format like YYYY-MM-DD and an integer for days.";
    }
}