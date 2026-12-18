import { EventEmitter } from 'events';
import { getLocalTimestamp } from './utils.js';

class TimelineEngine extends EventEmitter {
    constructor() {
        super();
        this.setMaxListeners(0);
        this.tickCount = 0;
        this.sessionNumber = 1;
        this.startTime = null;
        this.interval = null;
        this.events = [];
    }

    start(sessionNum = 1) {
        this.stop();
        this.sessionNumber = sessionNum;
        this.tickCount = 0;
        this.startTime = Date.now();
        this.events = [];

        this.interval = setInterval(() => {
            this.tickCount++;
            this.emit('tick', {
                tick: this.tickCount,
                session: this.sessionNumber,
                timestamp: getLocalTimestamp()
            });
        }, 1000);

        console.log(`[TIMELINE] Session ${this.sessionNumber} clock started (${getLocalTimestamp()}).`);
    }

    markEvent(eventType, details = {}) {
        this.tickCount++;
        const entry = {
            tick: this.tickCount,
            type: eventType,
            timestamp: getLocalTimestamp(),
            details
        };
        this.events.push(entry);
        if (this.events.length > 500) this.events.shift();

        this.emit('tick', {
            tick: this.tickCount,
            session: this.sessionNumber,
            event: eventType,
            timestamp: entry.timestamp
        });

        return this.tickCount;
    }

    stop() {
        if (this.interval) {
            clearInterval(this.interval);
            this.interval = null;
        }
        const durationSec = this.startTime ? Math.round((Date.now() - this.startTime) / 1000) : 0;
        return {
            durationSec,
            ticks: this.tickCount,
            timestamp: getLocalTimestamp()
        };
    }
}

export const timeline = new TimelineEngine();