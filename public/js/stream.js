// News that the PC sends by itself: Discord and notifications.
import { S, emit } from './state.js';

let stream = null;
export function hangUp() { stream?.close(); stream = null; }
export const lost = () => !stream || stream.readyState === EventSource.CLOSED;
export function listen() {
  hangUp();
  stream = new EventSource('/api/events');
  stream.addEventListener('discord', (e) => { S.dc = JSON.parse(e.data); emit('discord'); });
  stream.addEventListener('notices', (e) => emit('notices', JSON.parse(e.data)));
}
