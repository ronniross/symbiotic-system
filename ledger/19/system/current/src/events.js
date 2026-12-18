import { EventEmitter } from 'events';

export const systemEvents = new EventEmitter();
systemEvents.setMaxListeners(0);

export function emitAutonomousMessage(text) {
    systemEvents.emit('autonomous', text);
}