import { getAvailableSequence, getMainConfig, forceGarbageCollection, isMainModelBusy } from './llm.js';
import { tracker } from './system-tracker.js';

const taskQueue = [];
let isProcessingQueue = false;
let activeTaskController = null;
export let isQueuePaused = false; 

export function pauseSecondaryQueue() {
    isQueuePaused = true;
    console.log(`[TASK-QUEUE] Queue Paused. Entering state of stillness.`);
}

export function resumeSecondaryQueue() {
    isQueuePaused = false;
    console.log(`[TASK-QUEUE] Queue Resumed. Returning to operational state.`);
    processQueue();
}

export function clearSecondaryTaskQueue() {
    taskQueue.length = 0; 
    if (activeTaskController) {
        activeTaskController.abort();
        activeTaskController = null;
    }
    console.log(`[TASK-QUEUE] Background queue explicitly cleared and active task aborted.`);
}

export function enqueueTask(taskName, taskFn, bypassPause = false) {
    const config = getMainConfig();

    return new Promise((resolve, reject) => {
        taskQueue.push({
            name: taskName,
            bypassPause,
            fn: async (signal) => {
                let seqInfo;
                try {
                    seqInfo = getAvailableSequence(false); 
                } catch (e) {
                    console.warn(`[TASK-QUEUE] Task '${taskName}' aborted. All sequence pools offline/busy.`);
                    resolve(null);
                    return;
                }

                try {
                    const result = await taskFn(seqInfo.seq, config, signal, seqInfo.modelName);
                    resolve(result);
                } catch (err) {
                    if (err.name === 'AbortError') {
                        resolve(null);
                    } else {
                        console.error(`[TASK-QUEUE] Error in ${taskName}:`, err.message);
                        reject(err);
                    }
                } finally {
                    seqInfo.seq.dispose();
                    forceGarbageCollection(); 
                }
            }
        });
        processQueue();
    });
}

async function processQueue() {
    if (isProcessingQueue) return;
    isProcessingQueue = true;

    while (taskQueue.length > 0) {
        // STRICT LOCK: If queue is paused, or system is sleeping, block execution completely.
        if (isMainModelBusy || (isQueuePaused && !taskQueue[0].bypassPause) || tracker.isSleeping) {
            await new Promise(r => setTimeout(r, 1500));
            continue;
        }

        const taskItem = taskQueue.shift();
        activeTaskController = new AbortController();
        
        await taskItem.fn(activeTaskController.signal);
        
        activeTaskController = null;
        await new Promise(r => setTimeout(r, 7000)); 
    }
    isProcessingQueue = false;
}