export * from './types';
export * from './store';
export * from './push';
export * from './triggers';

import { notificationStore } from './store';
import { 
  handleNotificationWebSocketConnection,
  pushNotification,
  pushNotificationToAll,
  pushSystemMessage,
  getConnectedClientsCount,
  getAuthenticatedClientsCount,
  getClientsByUser,
} from './push';
import { 
  processTriggerEvent,
  setupDefaultTriggers,
  createTaskCompletedTrigger,
  createTaskFailedTrigger,
  createTaskNeedsApprovalTrigger,
  createErrorTrigger,
  createMentionTrigger,
  createApprovalRequestedTrigger,
  createApprovalGrantedTrigger,
  createApprovalDeniedTrigger,
  createDeploymentCompletedTrigger,
  createCheckpointReadyTrigger,
} from './triggers';

export const notifications = {
  store: notificationStore,
  push: {
    handleConnection: handleNotificationWebSocketConnection,
    pushNotification,
    pushNotificationToAll,
    pushSystemMessage,
    getConnectedClientsCount,
    getAuthenticatedClientsCount,
    getClientsByUser,
  },
  triggers: {
    processEvent: processTriggerEvent,
    setupDefaultTriggers,
    createTaskCompletedTrigger,
    createTaskFailedTrigger,
    createTaskNeedsApprovalTrigger,
    createErrorTrigger,
    createMentionTrigger,
    createApprovalRequestedTrigger,
    createApprovalGrantedTrigger,
    createApprovalDeniedTrigger,
    createDeploymentCompletedTrigger,
    createCheckpointReadyTrigger,
  },
};

export async function initializeNotifications(userId: string = 'default'): Promise<void> {
  await setupDefaultTriggers(userId);
}

export async function notifyTaskCompleted(
  userId: string,
  taskId: string,
  taskTitle: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('task:completed', {
    userId,
    taskId,
    taskTitle,
    metadata: { linkTo },
  });
}

export async function notifyTaskFailed(
  userId: string,
  taskId: string,
  taskTitle: string,
  errorCode: string,
  errorMessage: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('task:failed', {
    userId,
    taskId,
    taskTitle,
    errorCode,
    errorMessage,
    metadata: { linkTo },
  });
}

export async function notifyTaskNeedsApproval(
  userId: string,
  taskId: string,
  taskTitle: string,
  approvalId: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('task:needs-approval', {
    userId,
    taskId,
    taskTitle,
    approvalId,
    metadata: { linkTo },
  });
}

export async function notifyError(
  userId: string,
  errorCode: string,
  errorMessage: string,
  taskId?: string,
  taskTitle?: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('error:occurred', {
    userId,
    taskId,
    taskTitle,
    errorCode,
    errorMessage,
    metadata: { linkTo },
  });
}

export async function notifyMention(
  userId: string,
  mentionText: string,
  taskId?: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('mention:created', {
    userId,
    taskId,
    mentionText,
    metadata: { linkTo },
  });
}

export async function notifyApprovalRequested(
  userId: string,
  taskId: string,
  taskTitle: string,
  approvalId: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('approval:requested', {
    userId,
    taskId,
    taskTitle,
    approvalId,
    metadata: { linkTo },
  });
}

export async function notifyApprovalGranted(
  userId: string,
  taskId: string,
  taskTitle: string,
  approvalId: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('approval:granted', {
    userId,
    taskId,
    taskTitle,
    approvalId,
    metadata: { linkTo },
  });
}

export async function notifyApprovalDenied(
  userId: string,
  taskId: string,
  taskTitle: string,
  approvalId: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('approval:denied', {
    userId,
    taskId,
    taskTitle,
    approvalId,
    metadata: { linkTo },
  });
}

export async function notifyDeploymentCompleted(
  userId: string,
  deploymentId: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('deployment:completed', {
    userId,
    deploymentId,
    metadata: { linkTo },
  });
}

export async function notifyCheckpointReady(
  userId: string,
  checkpointId: string,
  taskId?: string,
  linkTo?: string
): Promise<void> {
  await processTriggerEvent('checkpoint:ready', {
    userId,
    taskId,
    checkpointId,
    metadata: { linkTo },
  });
}