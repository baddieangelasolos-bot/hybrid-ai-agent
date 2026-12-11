import { type TaskEvent } from '../types';

export class EventStore {
  private events: Map<string, TaskEvent[]> = new Map();

  addEvent(
    taskId: string,
    type: TaskEvent['type'],
    message: string,
    data?: Record<string, unknown>
  ): TaskEvent {
    const event: TaskEvent = {
      id: crypto.randomUUID(),
      taskId,
      type,
      message,
      data,
      timestamp: Date.now(),
    };
    const existing = this.events.get(taskId) ?? [];
    existing.push(event);
    this.events.set(taskId, existing);
    return event;
  }

  getEvents(taskId: string): TaskEvent[] {
    return this.events.get(taskId) ?? [];
  }

  clearEvents(taskId: string): void {
    this.events.delete(taskId);
  }

  getAllEvents(): Map<string, TaskEvent[]> {
    return new Map(this.events);
  }

  setEvents(events: Map<string, TaskEvent[]>): void {
    this.events = new Map(events);
  }
}

export const eventStore = new EventStore();