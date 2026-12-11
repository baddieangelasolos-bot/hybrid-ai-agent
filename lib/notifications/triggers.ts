import { 
  NotificationTrigger, 
  TriggerEvent, 
  TriggerCondition, 
  TriggerAction,
  NotificationType,
  NotificationLevel,
  NOTIFICATION_TYPES,
  TRIGGER_EVENTS,
} from './types';
import { notificationStore } from './store';
import { pushNotification, pushNotificationToAll } from './push';

export interface TriggerContext {
  userId: string;
  taskId?: string;
  taskTitle?: string;
  taskType?: string;
  errorCode?: string;
  errorMessage?: string;
  mentionText?: string;
  approvalId?: string;
  deploymentId?: string;
  checkpointId?: string;
  metadata?: Record<string, unknown>;
}

export interface TriggerEvaluator {
  evaluate(trigger: NotificationTrigger, context: TriggerContext): boolean;
  execute(trigger: NotificationTrigger, context: TriggerContext): Promise<void>;
}

class DefaultTriggerEvaluator implements TriggerEvaluator {
  evaluate(trigger: NotificationTrigger, context: TriggerContext): boolean {
    if (!trigger.enabled) return false;
    
    for (const condition of trigger.conditions) {
      if (!this.evaluateCondition(condition, context)) {
        return false;
      }
    }
    return true;
  }

  private evaluateCondition(condition: TriggerCondition, context: TriggerContext): boolean {
    const value = this.getContextValue(condition.field, context);
    
    switch (condition.operator) {
      case 'equals':
        return value === condition.value;
      case 'not-equals':
        return value !== condition.value;
      case 'contains':
        return String(value).includes(String(condition.value));
      case 'not-contains':
        return !String(value).includes(String(condition.value));
      case 'greater-than':
        return Number(value) > Number(condition.value);
      case 'less-than':
        return Number(value) < Number(condition.value);
      case 'in':
        return Array.isArray(condition.value) && condition.value.includes(value);
      case 'not-in':
        return Array.isArray(condition.value) && !condition.value.includes(value);
      default:
        return false;
    }
  }

  private getContextValue(field: string, context: TriggerContext): unknown {
    const parts = field.split('.');
    let value: unknown = context;
    
    for (const part of parts) {
      if (value && typeof value === 'object' && part in value) {
        value = (value as Record<string, unknown>)[part];
      } else {
        return undefined;
      }
    }
    
    return value;
  }

  async execute(trigger: NotificationTrigger, context: TriggerContext): Promise<void> {
    for (const action of trigger.actions) {
      try {
        await this.executeAction(action, trigger, context);
      } catch (error) {
        console.error(`[triggers] Action ${action.type} failed:`, error);
      }
    }
  }

  private async executeAction(
    action: TriggerAction, 
    trigger: NotificationTrigger, 
    context: TriggerContext
  ): Promise<void> {
    switch (action.type) {
      case 'create-notification':
        await this.createNotification(action.config, trigger, context);
        break;
      case 'webhook':
        await this.callWebhook(action.config, trigger, context);
        break;
      case 'push':
        await this.sendPush(action.config, trigger, context);
        break;
      case 'email':
        await this.sendEmail(action.config, trigger, context);
        break;
    }
  }

  private async createNotification(
    config: Record<string, unknown>, 
    trigger: NotificationTrigger, 
    context: TriggerContext
  ): Promise<void> {
    const type = (config.type as NotificationType) || this.mapEventToNotificationType(trigger.event);
    const level = (config.level as NotificationLevel) || this.getDefaultLevel(type);
    const title = (config.title as string) || this.generateTitle(trigger, context);
    const message = (config.message as string) || this.generateMessage(trigger, context);
    const linkTo = config.linkTo as string | undefined;
    const actionLabel = config.actionLabel as string | undefined;

    await notificationStore.create({
      userId: context.userId,
      type,
      level,
      title,
      message,
      linkTo,
      actionLabel,
      taskId: context.taskId,
      metadata: {
        triggerId: trigger.id,
        triggerName: trigger.name,
        event: trigger.event,
        ...context.metadata,
      },
    });
  }

  private async callWebhook(
    config: Record<string, unknown>, 
    trigger: NotificationTrigger, 
    context: TriggerContext
  ): Promise<void> {
    const url = config.url as string;
    if (!url) return;

    const payload = {
      trigger: {
        id: trigger.id,
        name: trigger.name,
        event: trigger.event,
      },
      context,
      timestamp: Date.now(),
    };

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(config.headers as Record<string, string> || {}),
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        console.error(`[triggers] Webhook failed: ${response.status} ${response.statusText}`);
      }
    } catch (error) {
      console.error('[triggers] Webhook error:', error);
    }
  }

  private async sendPush(
    config: Record<string, unknown>, 
    trigger: NotificationTrigger, 
    context: TriggerContext
  ): Promise<void> {
    const type = (config.type as NotificationType) || this.mapEventToNotificationType(trigger.event);
    const level = (config.level as NotificationLevel) || this.getDefaultLevel(type);
    const title = (config.title as string) || this.generateTitle(trigger, context);
    const message = (config.message as string) || this.generateMessage(trigger, context);

    const notification = await notificationStore.create({
      userId: context.userId,
      type,
      level,
      title,
      message,
      linkTo: config.linkTo as string | undefined,
      actionLabel: config.actionLabel as string | undefined,
      taskId: context.taskId,
      metadata: {
        triggerId: trigger.id,
        triggerName: trigger.name,
        event: trigger.event,
        ...context.metadata,
      },
    });

    pushNotification(context.userId, notification);
  }

  private async sendEmail(
    config: Record<string, unknown>, 
    trigger: NotificationTrigger, 
    context: TriggerContext
  ): Promise<void> {
    console.log('[triggers] Email action not implemented:', config);
  }

  private mapEventToNotificationType(event: TriggerEvent): NotificationType {
    const mapping: Record<TriggerEvent, NotificationType> = {
      'task:completed': 'task-completed',
      'task:failed': 'task-failed',
      'task:needs-approval': 'task-needs-approval',
      'task:started': 'system',
      'task:paused': 'task-paused-quota',
      'task:cancelled': 'system',
      'mention:created': 'mention',
      'error:occurred': 'error',
      'approval:requested': 'approval-requested',
      'approval:granted': 'approval-granted',
      'approval:denied': 'approval-denied',
      'system:startup': 'system',
      'system:shutdown': 'system',
      'deployment:completed': 'deployment-completed',
      'checkpoint:ready': 'checkpoint-ready',
    };
    return mapping[event] || 'custom';
  }

  private getDefaultLevel(type: NotificationType): NotificationLevel {
    const nt = NOTIFICATION_TYPES.find(t => t.value === type);
    return nt?.defaultLevel || 'info';
  }

  private generateTitle(trigger: NotificationTrigger, context: TriggerContext): string {
    const eventLabels: Record<TriggerEvent, string> = {
      'task:completed': 'Task Completed',
      'task:failed': 'Task Failed',
      'task:needs-approval': 'Approval Required',
      'task:started': 'Task Started',
      'task:paused': 'Task Paused',
      'task:cancelled': 'Task Cancelled',
      'mention:created': 'New Mention',
      'error:occurred': 'Error Occurred',
      'approval:requested': 'Approval Requested',
      'approval:granted': 'Approval Granted',
      'approval:denied': 'Approval Denied',
      'system:startup': 'System Started',
      'system:shutdown': 'System Shutdown',
      'deployment:completed': 'Deployment Completed',
      'checkpoint:ready': 'Checkpoint Ready',
    };
    return eventLabels[trigger.event] || 'Notification';
  }

  private generateMessage(trigger: NotificationTrigger, context: TriggerContext): string {
    switch (trigger.event) {
      case 'task:completed':
        return `Task "${context.taskTitle || context.taskId}" completed successfully`;
      case 'task:failed':
        return `Task "${context.taskTitle || context.taskId}" failed: ${context.errorMessage || context.errorCode || 'Unknown error'}`;
      case 'task:needs-approval':
        return `Task "${context.taskTitle || context.taskId}" requires your approval`;
      case 'task:started':
        return `Task "${context.taskTitle || context.taskId}" has started`;
      case 'task:paused':
        return `Task "${context.taskTitle || context.taskId}" has been paused`;
      case 'task:cancelled':
        return `Task "${context.taskTitle || context.taskId}" was cancelled`;
      case 'mention:created':
        return context.mentionText || 'You were mentioned';
      case 'error:occurred':
        return `Error: ${context.errorMessage || context.errorCode || 'Unknown error'}`;
      case 'approval:requested':
        return `Approval requested for "${context.taskTitle || context.taskId}"`;
      case 'approval:granted':
        return `Approval granted for "${context.taskTitle || context.taskId}"`;
      case 'approval:denied':
        return `Approval denied for "${context.taskTitle || context.taskId}"`;
      case 'deployment:completed':
        return `Deployment "${context.deploymentId}" completed`;
      case 'checkpoint:ready':
        return `Checkpoint "${context.checkpointId}" is ready`;
      default:
        return trigger.name;
    }
  }
}

const evaluator = new DefaultTriggerEvaluator();

export async function processTriggerEvent(event: TriggerEvent, context: TriggerContext): Promise<void> {
  try {
    const triggers = await notificationStore.listTriggers(context.userId);
    
    for (const trigger of triggers) {
      if (trigger.event === event && evaluator.evaluate(trigger, context)) {
        await evaluator.execute(trigger, context);
      }
    }
  } catch (error) {
    console.error(`[triggers] Failed to process event ${event}:`, error);
  }
}

export function createTaskCompletedTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:task-completed`,
    description: 'Notify when a task completes successfully',
    event: 'task:completed',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'task-completed',
          level: 'success',
        },
      },
    ],
    enabled: true,
  };
}

export function createTaskFailedTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:task-failed`,
    description: 'Notify when a task fails',
    event: 'task:failed',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'task-failed',
          level: 'error',
        },
      },
    ],
    enabled: true,
  };
}

export function createTaskNeedsApprovalTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:task-needs-approval`,
    description: 'Notify when a task needs approval',
    event: 'task:needs-approval',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'task-needs-approval',
          level: 'warning',
        },
      },
    ],
    enabled: true,
  };
}

export function createErrorTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:error-occurred`,
    description: 'Notify when an error occurs',
    event: 'error:occurred',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'error',
          level: 'error',
        },
      },
    ],
    enabled: true,
  };
}

export function createMentionTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:mention-created`,
    description: 'Notify when user is mentioned',
    event: 'mention:created',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'mention',
          level: 'warning',
        },
      },
    ],
    enabled: true,
  };
}

export function createApprovalRequestedTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:approval-requested`,
    description: 'Notify when approval is requested',
    event: 'approval:requested',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'approval-requested',
          level: 'warning',
        },
      },
    ],
    enabled: true,
  };
}

export function createApprovalGrantedTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:approval-granted`,
    description: 'Notify when approval is granted',
    event: 'approval:granted',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'approval-granted',
          level: 'success',
        },
      },
    ],
    enabled: true,
  };
}

export function createApprovalDeniedTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:approval-denied`,
    description: 'Notify when approval is denied',
    event: 'approval:denied',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'approval-denied',
          level: 'error',
        },
      },
    ],
    enabled: true,
  };
}

export function createDeploymentCompletedTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:deployment-completed`,
    description: 'Notify when deployment completes',
    event: 'deployment:completed',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'deployment-completed',
          level: 'success',
        },
      },
    ],
    enabled: true,
  };
}

export function createCheckpointReadyTrigger(userId: string): Omit<NotificationTrigger, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    name: `${userId}:checkpoint-ready`,
    description: 'Notify when checkpoint is ready',
    event: 'checkpoint:ready',
    conditions: [],
    actions: [
      {
        type: 'create-notification',
        config: {
          type: 'checkpoint-ready',
          level: 'success',
        },
      },
    ],
    enabled: true,
  };
}

export async function setupDefaultTriggers(userId: string): Promise<void> {
  const triggers = [
    createTaskCompletedTrigger(userId),
    createTaskFailedTrigger(userId),
    createTaskNeedsApprovalTrigger(userId),
    createErrorTrigger(userId),
    createMentionTrigger(userId),
    createApprovalRequestedTrigger(userId),
    createApprovalGrantedTrigger(userId),
    createApprovalDeniedTrigger(userId),
    createDeploymentCompletedTrigger(userId),
    createCheckpointReadyTrigger(userId),
  ];

  for (const trigger of triggers) {
    try {
      await notificationStore.createTrigger(trigger);
    } catch (error) {
      console.error(`[triggers] Failed to create default trigger ${trigger.name}:`, error);
    }
  }
}

export const TRIGGER_EVENT_OPTIONS = TRIGGER_EVENTS;
export const NOTIFICATION_TYPE_OPTIONS = NOTIFICATION_TYPES;