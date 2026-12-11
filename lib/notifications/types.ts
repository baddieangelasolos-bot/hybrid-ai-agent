export type NotificationLevel = 'info' | 'warning' | 'error' | 'success';

export type NotificationType = 
  | 'task-completed'
  | 'task-failed'
  | 'task-needs-approval'
  | 'task-paused-quota'
  | 'checkpoint-ready'
  | 'deployment-completed'
  | 'mention'
  | 'error'
  | 'approval-requested'
  | 'approval-granted'
  | 'approval-denied'
  | 'system'
  | 'custom';

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  level: NotificationLevel;
  title: string;
  message: string;
  read: boolean;
  createdAt: number;
  updatedAt: number;
  linkTo?: string;
  actionLabel?: string;
  taskId?: string;
  metadata?: Record<string, unknown>;
}

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  level?: NotificationLevel;
  title: string;
  message: string;
  linkTo?: string;
  actionLabel?: string;
  taskId?: string;
  metadata?: Record<string, unknown>;
}

export interface NotificationTrigger {
  id: string;
  name: string;
  description: string;
  event: TriggerEvent;
  conditions: TriggerCondition[];
  actions: TriggerAction[];
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
}

export type TriggerEvent = 
  | 'task:completed'
  | 'task:failed'
  | 'task:needs-approval'
  | 'task:started'
  | 'task:paused'
  | 'task:cancelled'
  | 'mention:created'
  | 'error:occurred'
  | 'approval:requested'
  | 'approval:granted'
  | 'approval:denied'
  | 'system:startup'
  | 'system:shutdown'
  | 'deployment:completed'
  | 'checkpoint:ready';

export interface TriggerCondition {
  field: string;
  operator: 'equals' | 'not-equals' | 'contains' | 'not-contains' | 'greater-than' | 'less-than' | 'in' | 'not-in';
  value: unknown;
}

export interface TriggerAction {
  type: 'create-notification' | 'webhook' | 'email' | 'push';
  config: Record<string, unknown>;
}

export interface NotificationPreferences {
  userId: string;
  enabled: boolean;
  channels: NotificationChannel[];
  types: Record<NotificationType, boolean>;
  quietHours?: {
    enabled: boolean;
    start: string;
    end: string;
    timezone: string;
  };
  updatedAt: number;
}

export type NotificationChannel = 'in-app' | 'websocket' | 'email' | 'push' | 'webhook';

export interface NotificationQuery {
  userId: string;
  unreadOnly?: boolean;
  type?: NotificationType;
  level?: NotificationLevel;
  limit?: number;
  offset?: number;
  since?: number;
  until?: number;
}

export interface NotificationStats {
  total: number;
  unread: number;
  byType: Record<NotificationType, number>;
  byLevel: Record<NotificationLevel, number>;
}

export const DEFAULT_NOTIFICATION_PREFERENCES: Omit<NotificationPreferences, 'userId' | 'updatedAt'> = {
  enabled: true,
  channels: ['in-app', 'websocket'],
  types: {
    'task-completed': true,
    'task-failed': true,
    'task-needs-approval': true,
    'task-paused-quota': true,
    'checkpoint-ready': true,
    'deployment-completed': true,
    'mention': true,
    'error': true,
    'approval-requested': true,
    'approval-granted': true,
    'approval-denied': true,
    'system': true,
    'custom': true,
  },
};

export function getNotificationLevel(type: NotificationType): NotificationLevel {
  switch (type) {
    case 'task-completed':
    case 'deployment-completed':
    case 'checkpoint-ready':
    case 'approval-granted':
      return 'success';
    case 'task-failed':
    case 'error':
    case 'approval-denied':
      return 'error';
    case 'task-needs-approval':
    case 'task-paused-quota':
    case 'approval-requested':
    case 'mention':
      return 'warning';
    default:
      return 'info';
  }
}

export const TRIGGER_EVENTS: { value: TriggerEvent; label: string; description: string }[] = [
  { value: 'task:completed', label: 'Task Completed', description: 'Triggered when a task finishes successfully' },
  { value: 'task:failed', label: 'Task Failed', description: 'Triggered when a task fails' },
  { value: 'task:needs-approval', label: 'Task Needs Approval', description: 'Triggered when a task requires user approval' },
  { value: 'task:started', label: 'Task Started', description: 'Triggered when a task begins execution' },
  { value: 'task:paused', label: 'Task Paused', description: 'Triggered when a task is paused' },
  { value: 'task:cancelled', label: 'Task Cancelled', description: 'Triggered when a task is cancelled' },
  { value: 'mention:created', label: 'Mention Created', description: 'Triggered when user is mentioned' },
  { value: 'error:occurred', label: 'Error Occurred', description: 'Triggered when an error occurs' },
  { value: 'approval:requested', label: 'Approval Requested', description: 'Triggered when approval is requested' },
  { value: 'approval:granted', label: 'Approval Granted', description: 'Triggered when approval is granted' },
  { value: 'approval:denied', label: 'Approval Denied', description: 'Triggered when approval is denied' },
  { value: 'system:startup', label: 'System Startup', description: 'Triggered on system startup' },
  { value: 'system:shutdown', label: 'System Shutdown', description: 'Triggered on system shutdown' },
  { value: 'deployment:completed', label: 'Deployment Completed', description: 'Triggered when deployment finishes' },
  { value: 'checkpoint:ready', label: 'Checkpoint Ready', description: 'Triggered when a checkpoint is ready' },
];

export const NOTIFICATION_TYPES: { value: NotificationType; label: string; defaultLevel: NotificationLevel }[] = [
  { value: 'task-completed', label: 'Task Completed', defaultLevel: 'success' },
  { value: 'task-failed', label: 'Task Failed', defaultLevel: 'error' },
  { value: 'task-needs-approval', label: 'Task Needs Approval', defaultLevel: 'warning' },
  { value: 'task-paused-quota', label: 'Task Paused (Quota)', defaultLevel: 'warning' },
  { value: 'checkpoint-ready', label: 'Checkpoint Ready', defaultLevel: 'success' },
  { value: 'deployment-completed', label: 'Deployment Completed', defaultLevel: 'success' },
  { value: 'mention', label: 'Mention', defaultLevel: 'warning' },
  { value: 'error', label: 'Error', defaultLevel: 'error' },
  { value: 'approval-requested', label: 'Approval Requested', defaultLevel: 'warning' },
  { value: 'approval-granted', label: 'Approval Granted', defaultLevel: 'success' },
  { value: 'approval-denied', label: 'Approval Denied', defaultLevel: 'error' },
  { value: 'system', label: 'System', defaultLevel: 'info' },
  { value: 'custom', label: 'Custom', defaultLevel: 'info' },
];