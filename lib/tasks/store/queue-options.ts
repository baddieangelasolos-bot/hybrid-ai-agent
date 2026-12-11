import { type TaskQueueOptions, DEFAULT_QUEUE_OPTIONS } from '../types';

export { type TaskQueueOptions, DEFAULT_QUEUE_OPTIONS };

export function mergeQueueOptions(
  userOptions?: Partial<TaskQueueOptions>
): TaskQueueOptions {
  return { ...DEFAULT_QUEUE_OPTIONS, ...userOptions };
}