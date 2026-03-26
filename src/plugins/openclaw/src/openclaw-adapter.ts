import WebSocket from 'ws';
import { EventEmitter } from 'events';
import { OpenClawGatewayConfig, OpenClawTask, OpenClawResult, HealthStatus } from './types';

/**
 * OpenClaw Gateway Adapter
 * Responsible for WebSocket communication with OpenClaw gateway
 */
export class OpenClawAdapter extends EventEmitter {
  private ws: WebSocket | null = null;
  private connected = false;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private pendingRequests = new Map<string, {
    resolve: (value: any) => void;
    reject: (error: Error) => void;
    timeout: NodeJS.Timeout;
  }>();

  constructor(private config: OpenClawGatewayConfig) {
    super();
  }

  /**
   * Connect to OpenClaw gateway
   */
  async connect(): Promise<void> {
    if (this.connected) {
      return;
    }

    return new Promise((resolve, reject) => {
      try {
        const headers: Record<string, string> = {};
        if (this.config.apiKey) {
          headers['Authorization'] = `Bearer ${this.config.apiKey}`;
        }

        this.ws = new WebSocket(this.config.url, {
          headers,
          handshakeTimeout: 10000,
        });

        this.ws.on('open', () => {
          console.log(`Connected to OpenClaw gateway at ${this.config.url}`);
          this.connected = true;
          this.emit('connected');
          this.startHeartbeat();
          resolve();
        });

        this.ws.on('error', (error) => {
          console.error('OpenClaw gateway connection error:', error);
          this.emit('error', error);
          if (!this.connected) {
            reject(error);
          }
        });

        this.ws.on('message', (data) => {
          this.handleMessage(data.toString());
        });

        this.ws.on('close', (code, reason) => {
          console.log(`OpenClaw gateway connection closed: ${code} - ${reason}`);
          this.connected = false;
          this.stopHeartbeat();
          this.emit('disconnected', { code, reason });
          this.scheduleReconnect();
        });

        // Set connection timeout
        setTimeout(() => {
          if (!this.connected) {
            this.ws?.terminate();
            reject(new Error(`Connection timeout after ${this.config.timeout}ms`));
          }
        }, this.config.timeout);

      } catch (error) {
        reject(error);
      }
    });
  }

  /**
   * Disconnect from gateway
   */
  async disconnect(): Promise<void> {
    this.stopReconnect();
    this.stopHeartbeat();
    
    if (this.ws) {
      this.ws.close(1000, 'Normal closure');
      this.ws = null;
    }
    
    this.connected = false;
    this.emit('disconnected');
  }

  /**
   * Send message to OpenClaw gateway
   */
  async sendMessage(message: any): Promise<void> {
    if (!this.connected || !this.ws) {
      throw new Error('Not connected to OpenClaw gateway');
    }

    return new Promise((resolve, reject) => {
      this.ws!.send(JSON.stringify(message), (error) => {
        if (error) {
          reject(error);
        } else {
          resolve();
        }
      });
    });
  }

  /**
   * Execute OpenClaw task
   */
  async executeTask(task: OpenClawTask): Promise<OpenClawResult> {
    if (!this.connected) {
      throw new Error('Not connected to OpenClaw gateway');
    }

    const requestId = `req_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
    
    // Build OpenClaw request message
    const message = {
      type: 'agent_request',
      id: requestId,
      session: 'collaboration',
      message: task.prompt,
      model: task.model || this.config.defaultModel,
      thinking: task.thinkingLevel || 'medium',
      temperature: task.temperature || 0.7,
      max_tokens: task.maxTokens || 2000,
      tools: task.tools || [],
      parameters: task.parameters || {},
    };

    return new Promise((resolve, reject) => {
      // Set request timeout
      const timeout = setTimeout(() => {
        this.pendingRequests.delete(requestId);
        reject(new Error(`Task execution timeout after ${this.config.timeout}ms`));
      }, this.config.timeout);

      // Register response handler
      this.pendingRequests.set(requestId, {
        resolve: (response: any) => {
          clearTimeout(timeout);
          resolve(this.parseTaskResult(response));
        },
        reject: (error: Error) => {
          clearTimeout(timeout);
          reject(error);
        },
        timeout,
      });

      // Send request
      this.sendMessage(message).catch((error) => {
        this.pendingRequests.delete(requestId);
        clearTimeout(timeout);
        reject(error);
      });
    });
  }

  /**
   * Parse task result
   */
  private parseTaskResult(response: any): OpenClawResult {
    if (response.type === 'agent_response') {
      return {
        content: response.content || '',
        usage: {
          tokens: response.usage?.total_tokens || 0,
          promptTokens: response.usage?.prompt_tokens,
          completionTokens: response.usage?.completion_tokens,
          totalTokens: response.usage?.total_tokens,
        },
        model: response.model || this.config.defaultModel,
        metadata: {
          thinking: response.thinking,
          toolsUsed: response.tools_used,
          finishReason: response.finish_reason,
        },
      };
    } else if (response.type === 'error') {
      return {
        content: '',
        usage: { tokens: 0 },
        model: this.config.defaultModel,
        error: response.message || 'Unknown error',
        metadata: response.metadata,
      };
    } else {
      return {
        content: '',
        usage: { tokens: 0 },
        model: this.config.defaultModel,
        error: `Unexpected response type: ${response.type}`,
        metadata: response,
      };
    }
  }

  /**
   * Handle messages from gateway
   */
  private handleMessage(data: string): void {
    try {
      const message = JSON.parse(data);
      
      // Handle request responses
      if (message.id && this.pendingRequests.has(message.id)) {
        const handler = this.pendingRequests.get(message.id)!;
        this.pendingRequests.delete(message.id);
        
        if (message.type === 'error') {
          handler.reject(new Error(message.message || 'Unknown error'));
        } else {
          handler.resolve(message);
        }
        return;
      }

      // Handle other message types
      switch (message.type) {
        case 'heartbeat':
          this.emit('heartbeat', message);
          break;
        case 'gateway_status':
          this.emit('gatewayStatus', message);
          break;
        case 'session_update':
          this.emit('sessionUpdate', message);
          break;
        default:
          this.emit('message', message);
      }
    } catch (error) {
      console.error('Failed to parse OpenClaw gateway message:', error, data);
      this.emit('error', new Error(`Failed to parse message: ${error}`));
    }
  }

  /**
   * Start heartbeat detection
   */
  private startHeartbeat(): void {
    this.stopHeartbeat();
    
    this.heartbeatTimer = setInterval(() => {
      if (this.connected && this.ws) {
        this.sendMessage({ type: 'heartbeat', timestamp: Date.now() }).catch((error) => {
          console.warn('Heartbeat failed:', error);
        });
      }
    }, 30000); // Send heartbeat every 30 seconds
  }

  /**
   * Stop heartbeat detection
   */
  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  /**
   * Schedule reconnection
   */
  private scheduleReconnect(): void {
    this.stopReconnect();
    
    this.reconnectTimer = setTimeout(() => {
      console.log('Attempting to reconnect to OpenClaw gateway...');
      this.connect().catch((error) => {
        console.error('Reconnection failed:', error);
        this.scheduleReconnect();
      });
    }, this.config.reconnectInterval);
  }

  /**
   * Stop reconnection
   */
  private stopReconnect(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /**
   * Get health status
   */
  getHealthStatus(): HealthStatus {
    const now = Date.now();
    const lastHeartbeat = this.getLastHeartbeatTime();
    const heartbeatAge = lastHeartbeat ? now - lastHeartbeat.getTime() : Infinity;
    
    let status: 'healthy' | 'degraded' | 'unhealthy';
    if (!this.connected) {
      status = 'unhealthy';
    } else if (heartbeatAge > 60000) { // No heartbeat for over 60 seconds
      status = 'degraded';
    } else {
      status = 'healthy';
    }

    return {
      status,
      details: {
        gatewayConnected: this.connected,
        lastHeartbeat: lastHeartbeat || new Date(0),
        activeTasks: this.pendingRequests.size,
        errorRate: 0, // Need actual statistics
      },
    };
  }

  /**
   * Get last heartbeat time
   */
  private getLastHeartbeatTime(): Date | null {
    // This should be obtained from actual heartbeat events
    // Simplified implementation: return current time minus random offset
    return this.connected ? new Date(Date.now() - 10000) : null;
  }

  /**
   * Check connection status
   */
  isConnected(): boolean {
    return this.connected;
  }

  /**
   * Get configuration
   */
  getConfig(): OpenClawGatewayConfig {
    return { ...this.config };
  }
}