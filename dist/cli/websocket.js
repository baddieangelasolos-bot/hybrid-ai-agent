import WebSocket from 'ws';
export class WebSocketManager {
    ws = null;
    config;
    session = null;
    handlers;
    reconnectAttempts = 0;
    isConnected = false;
    isAuthenticated = false;
    messageQueue = [];
    authResolve = null;
    authReject = null;
    pendingResponse = null;
    constructor(config, session, handlers) {
        this.config = config;
        this.session = session;
        this.handlers = handlers;
    }
    setSession(session) {
        this.session = session;
    }
    getWebSocket() {
        return this.ws;
    }
    getIsConnected() {
        return this.isConnected;
    }
    async connect() {
        if (this.ws?.readyState === WebSocket.OPEN)
            return;
        const wsUrl = this.config.serverUrl.replace(/^http/, 'ws') + '/api/edith-cli/ws';
        this.ws = new WebSocket(wsUrl, {
            headers: {
                Cookie: this.session?.cookies || '',
                'x-app-password': this.config.password || '',
            },
        });
        // First wait for connection to open
        await new Promise((resolve, reject) => {
            const timeout = setTimeout(() => {
                reject(new Error('Connection timeout'));
            }, 10000);
            this.ws.on('open', () => {
                clearTimeout(timeout);
                this.isConnected = true;
                this.reconnectAttempts = 0;
                this.handlers.onOpen();
                this.flushQueue();
                // Set up message, close, and error handlers after connection opens
                this.ws.on('message', (data) => {
                    try {
                        const message = JSON.parse(data.toString());
                        this.handlers.onMessage(message);
                        // Check for auth success
                        if (message.type === 'auth' && message.success) {
                            this.isAuthenticated = true;
                            if (this.authResolve) {
                                this.authResolve();
                                this.authResolve = null;
                                this.authReject = null;
                            }
                        }
                        // Check for auth failure
                        if (message.type === 'auth' && !message.success) {
                            if (this.authReject) {
                                const errorMsg = typeof message.error === 'string' ? message.error : 'Authentication failed';
                                this.authReject(new Error(errorMsg));
                                this.authResolve = null;
                                this.authReject = null;
                            }
                        }
                        // Check for complete message to resolve pending response
                        if (message.type === 'complete' && this.pendingResponse) {
                            const response = typeof message.response === 'string' ? message.response : '';
                            this.pendingResponse.resolve(response);
                            this.pendingResponse = null;
                        }
                    }
                    catch (error) {
                        console.error('Failed to parse message:', error);
                    }
                });
                this.ws.on('close', () => {
                    this.isConnected = false;
                    this.isAuthenticated = false;
                    this.handlers.onClose();
                    this.scheduleReconnect();
                });
                this.ws.on('error', (error) => {
                    console.error('WebSocket error:', error.message);
                    this.handlers.onError(error);
                    if (this.authReject) {
                        this.authReject(error);
                        this.authResolve = null;
                        this.authReject = null;
                    }
                    this.scheduleReconnect();
                });
                resolve();
            });
            this.ws.on('error', (error) => {
                clearTimeout(timeout);
                console.error('WebSocket error:', error.message);
                this.handlers.onError(error);
                reject(error);
            });
        });
        // Then wait for authentication to complete
        await new Promise((resolve, reject) => {
            this.authResolve = resolve;
            this.authReject = reject;
            // Timeout for auth
            setTimeout(() => {
                if (!this.isAuthenticated) {
                    this.authResolve = null;
                    this.authReject = null;
                    reject(new Error('Authentication timeout'));
                }
            }, 10000);
        });
    }
    scheduleReconnect() {
        if (!this.config.autoReconnect)
            return;
        if (this.reconnectAttempts >= this.config.maxReconnectAttempts) {
            console.log('Max reconnect attempts reached');
            return;
        }
        this.reconnectAttempts++;
        console.log(`Reconnecting in ${this.config.reconnectInterval}ms (attempt ${this.reconnectAttempts})...`);
        setTimeout(() => this.connect(), this.config.reconnectInterval);
    }
    send(message) {
        const payload = JSON.stringify(message);
        if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(payload);
        }
        else {
            this.messageQueue.push(payload);
        }
    }
    flushQueue() {
        while (this.messageQueue.length > 0) {
            const msg = this.messageQueue.shift();
            if (msg && this.ws?.readyState === WebSocket.OPEN) {
                this.ws.send(msg);
            }
        }
    }
    async disconnect() {
        if (this.ws) {
            this.ws.close();
            this.ws = null;
        }
        this.isConnected = false;
    }
    setPendingResponse(resolve, reject) {
        this.pendingResponse = { resolve, reject };
    }
    async waitForComplete(timeoutMs = 60000) {
        return new Promise((resolve, reject) => {
            this.setPendingResponse(resolve, reject);
            setTimeout(() => {
                if (this.pendingResponse) {
                    this.pendingResponse = null;
                    reject(new Error('Response timeout'));
                }
            }, timeoutMs);
        });
    }
}
