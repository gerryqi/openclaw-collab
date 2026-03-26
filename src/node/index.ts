import WebSocket from 'ws';
import { EventEmitter } from 'events';
import pino from 'pino';
// Don't import IdentityManager directly, import it dynamically when needed
import { Protocol } from '../protocol';
import { NodeIdentity, NodeInfo, Task, NodeConfig } from '../types';

/**
 * OpenClaw Collaboration Node
 */
export class CollaborationNode extends EventEmitter {
  private ws: WebSocket | null = null;
  private identity: NodeIdentity | null = null;
  private config: NodeConfig;
  private logger: pino.Logger;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private connectedNodes: Map<string, NodeInfo> = new Map();
  private tasks: Map<string, Task> = new Map();
  private discoveryOnly: boolean = false;

  constructor(config: NodeConfig, options?: { discoveryOnly?: boolean }) {
    super();
    this.config = config;
    this.discoveryOnly = options?.discoveryOnly || false;
    
    // Initialize logger
    this.logger = pino({
      level: config.logLevel || 'info',
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      },
    });
    
    this.logger.debug(`Node created with discoveryOnly: ${this.discoveryOnly}`);
  }

  /**
   * Initialize node identity
   */
  async initialize(): Promise<void> {
    try {
      // Dynamically import IdentityManager to ensure hash function is set
      const { IdentityManager } = await import('../identity');
      
      // Generate or load identity
      if (this.config.nodeId && this.config.privateKey) {
        // Load existing identity
        const publicKey = IdentityManager.publicKeyFromNodeId(this.config.nodeId);
        const privateKey = Buffer.from(this.config.privateKey, 'base64');
        
        this.identity = {
          nodeId: this.config.nodeId,
          publicKey,
          privateKey,
        };
        
        this.logger.info(`Loaded existing identity: ${this.config.nodeId}`);
      } else {
        // Generate new identity
        this.identity = await IdentityManager.generateNodeIdentity();
        this.logger.info(`Generated new identity: ${this.identity.nodeId}`);
      }

      this.emit('initialized', this.identity);
    } catch (error) {
      this.logger.error({ error }, 'Failed to initialize node');
      throw error;
    }
  }

  /**
   * Connect to relay server
   */
  async connect(): Promise<void> {
    if (!this.identity) {
      throw new Error('Node not initialized');
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.logger.warn('Already connected to relay');
      return;
    }

    return new Promise((resolve, reject) => {
      try {
        this.logger.info(`Connecting to relay: ${this.config.relayUrl}`);
        
        this.ws = new WebSocket(this.config.relayUrl);
        
        // Set up event handlers
        const onOpen = () => {
          cleanup();
          this.handleConnectionOpen();
          resolve();
        };
        
        const onError = (error: Error) => {
          cleanup();
          this.handleConnectionError(error);
          reject(error);
        };
        
        const onClose = () => {
          cleanup();
          this.handleConnectionClose();
        };
        
        const cleanup = () => {
          this.ws?.removeListener('open', onOpen);
          this.ws?.removeListener('error', onError);
          this.ws?.removeListener('close', onClose);
          clearTimeout(timeoutId);
        };
        
        // Set connection timeout
        const timeoutId = setTimeout(() => {
          cleanup();
          this.logger.error('Connection timeout');
          this.ws?.close();
          reject(new Error('Connection timeout'));
        }, 10000);
        
        this.ws.on('open', onOpen);
        this.ws.on('error', onError);
        this.ws.on('close', onClose);
        
        // Keep the original handlers for later use
        this.ws.on('message', (data) => this.handleMessage(data));
        
      } catch (error) {
        this.logger.error({ error }, 'Failed to connect to relay');
        this.scheduleReconnect();
        reject(error);
      }
    });
  }

  /**
   * Disconnect from relay server
   */
  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    
    this.logger.info('Disconnected from relay');
    this.emit('disconnected');
  }

  /**
   * Send a task to the network
   */
  async delegateTask(task: Omit<Task, 'id' | 'createdAt' | 'status'>): Promise<string> {
    if (!this.identity) {
      throw new Error('Node not initialized');
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to relay');
    }

    try {
      // Dynamically import IdentityManager to ensure hash function is set
      const { IdentityManager } = await import('../identity');
      
      // Create task object
      const fullTask: Task = {
        ...task,
        id: IdentityManager.generateTaskId(),
        createdAt: new Date(),
        status: 'pending',
      };

      // Create signed request
      const request = await Protocol.createSignedRequest(
        Protocol.Methods.TASK_DELEGATE,
        Protocol.createTaskDelegateRequest(fullTask),
        this.identity
      );

      // Send request
      this.sendRequest(request);

      // Store task
      this.tasks.set(fullTask.id, fullTask);

      this.logger.info(`Task delegated: ${fullTask.id}`);
      this.emit('taskDelegated', fullTask);

      return fullTask.id;
    } catch (error) {
      this.logger.error({ error }, 'Failed to delegate task');
      throw error;
    }
  }

  /**
   * Discover nodes with specific capabilities
   */
  async discoverNodes(capabilities?: string[], nodeIds?: string[], limit?: number): Promise<NodeInfo[]> {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to relay');
    }

    try {
      // For discovery requests, we can send unsigned requests
      // since the relay server allows unsigned discovery requests
      const request = Protocol.createRequest(
        Protocol.Methods.DISCOVERY_NODES,
        Protocol.createNodeDiscoveryRequest(capabilities, nodeIds, limit)
      );

      this.logger.debug({ requestId: request.id }, 'Sending discovery request');

      return new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          this.logger.error('Discovery timeout');
          reject(new Error('Discovery timeout'));
        }, 30000);

        const handler = (response: any) => {
          this.logger.debug({ responseId: response.id, requestId: request.id }, 'Received response');
          if (response.id === request.id) {
            clearTimeout(timeout);
            this.removeListener('response', handler);
            
            if (response.error) {
              this.logger.error({ error: response.error }, 'Discovery request failed');
              reject(new Error(response.error.message));
            } else {
              this.logger.debug({ nodeCount: response.result?.nodes?.length }, 'Discovery successful');
              const nodes = response.result?.nodes || [];
              
              // If in discovery-only mode, disconnect after successful discovery
              if (this.discoveryOnly) {
                this.disconnect();
              }
              
              resolve(nodes);
            }
          }
        };

        this.on('response', handler);
        this.sendRequest(request);
      });
    } catch (error) {
      this.logger.error({ error }, 'Failed to discover nodes');
      throw error;
    }
  }

  /**
   * Send direct message to another node
   */
  async sendMessage(nodeId: string, message: any): Promise<void> {
    if (!this.identity) {
      throw new Error('Node not initialized');
    }

    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('Not connected to relay');
    }

    try {
      const request = await Protocol.createSignedRequest(
        Protocol.Methods.MESSAGE_SEND,
        {
          targetNodeId: nodeId,
          message,
        },
        this.identity
      );

      this.sendRequest(request);
      this.logger.debug(`Message sent to ${nodeId}`);
    } catch (error) {
      this.logger.error({ error }, 'Failed to send message');
      throw error;
    }
  }

  /**
   * Get node information
   */
  getNodeInfo(): NodeInfo | null {
    if (!this.identity) {
      return null;
    }

    return {
      identity: this.identity,
      capabilities: this.config.capabilities,
      lastSeen: new Date(),
    };
  }

  /**
   * Get connected nodes
   */
  getConnectedNodes(): NodeInfo[] {
    return Array.from(this.connectedNodes.values());
  }

  /**
   * Get pending tasks
   */
  getPendingTasks(): Task[] {
    return Array.from(this.tasks.values()).filter(task => task.status === 'pending');
  }

  /**
   * Handle connection open
   */
  private handleConnectionOpen(): void {
    this.logger.info('Connected to relay');
    this.emit('connected');

    // If in discovery-only mode, skip registration and heartbeat
    if (!this.discoveryOnly) {
      this.logger.debug('Starting normal node operations (registration + heartbeat)');
      // Register node with relay
      this.registerNode();

      // Start heartbeat
      this.startHeartbeat();
    } else {
      this.logger.debug('Discovery-only mode: skipping registration and heartbeat');
    }

    // Clear reconnect timer
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  /**
   * Handle incoming message
   */
  private async handleMessage(data: WebSocket.Data): Promise<void> {
    try {
      const message = JSON.parse(data.toString());
      
      // First try to parse as JSON-RPC request
      const requestParseResult = Protocol.parseRequest(message);
      
      if (requestParseResult.valid) {
        // Handle JSON-RPC request
        if (requestParseResult.request.method) {
          await this.handleRpcRequest(requestParseResult.request);
        } else {
          // Handle JSON-RPC response (no method field)
          this.emit('response', message);
        }
        return;
      }
      
      // If not a valid request, try to parse as JSON-RPC response
      const responseParseResult = Protocol.parseResponse(message);
      
      if (responseParseResult.valid) {
        // Handle JSON-RPC response
        this.emit('response', message);
        return;
      }
      
      // If neither valid request nor response, log warning
      this.logger.warn({
        requestError: requestParseResult.error,
        responseError: responseParseResult.error,
      }, 'Invalid message received');
    } catch (error) {
      this.logger.error({ error }, 'Failed to handle message');
    }
  }

  /**
   * Handle JSON-RPC request
   */
  private async handleRpcRequest(request: any): Promise<void> {
    try {
      let response: any;

      switch (request.method) {
        case Protocol.Methods.PING:
          response = Protocol.createResponse(request.id, { pong: Date.now() });
          break;

        case Protocol.Methods.TASK_DELEGATE:
          response = await this.handleTaskDelegate(request);
          break;

        case Protocol.Methods.MESSAGE_SEND:
          response = await this.handleMessageReceive(request);
          break;

        default:
          response = Protocol.createResponse(
            request.id,
            null,
            { code: Protocol.ErrorCodes.METHOD_NOT_FOUND, message: 'Method not found' }
          );
      }

      if (response) {
        this.sendRequest(response);
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to handle RPC request');
      const errorResponse = Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INTERNAL_ERROR, message: 'Internal error' }
      );
      this.sendRequest(errorResponse);
    }
  }

  /**
   * Handle task delegation request
   */
  private async handleTaskDelegate(request: any): Promise<any> {
    const { params } = request;
    
    // Validate task
    const validation = Protocol.TaskDelegateRequestSchema.safeParse(params);
    if (!validation.success) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INVALID_PARAMS, message: 'Invalid task parameters' }
      );
    }

    const taskData = validation.data;
    
    // Check if we have the required capabilities
    const hasCapability = this.config.capabilities.list.includes(taskData.taskType);
    if (!hasCapability) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.CAPABILITY_MISMATCH, message: 'Capability mismatch' }
      );
    }

    // Dynamically import IdentityManager to ensure hash function is set
    const { IdentityManager } = await import('../identity');
    
    // Create task object
    const task: Task = {
      id: taskData.taskId || IdentityManager.generateTaskId(),
      requesterId: taskData.requesterId,
      taskType: taskData.taskType,
      input: taskData.input,
      callbackUrl: taskData.callbackUrl,
      budget: taskData.budget,
      deadline: taskData.deadline ? new Date(taskData.deadline) : undefined,
      createdAt: new Date(),
      status: 'pending',
    };

    // Store task
    this.tasks.set(task.id, task);

    // Emit event for task execution
    this.emit('taskReceived', task);

    return Protocol.createResponse(request.id, { taskId: task.id, accepted: true });
  }

  /**
   * Handle message receive
   */
  private async handleMessageReceive(request: any): Promise<any> {
    const { params } = request;
    
    // Emit message event
    this.emit('message', {
      from: params.nodeId,
      message: params.message,
      timestamp: new Date(),
    });

    return Protocol.createResponse(request.id, { received: true });
  }

  /**
   * Handle connection error
   */
  private handleConnectionError(error: Error): void {
    this.logger.error({ error }, 'Connection error');
    this.emit('error', error);
  }

  /**
   * Handle connection close
   */
  private handleConnectionClose(): void {
    this.logger.info('Connection closed');
    this.emit('disconnected');
    
    // Stop heartbeat
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    
    // Schedule reconnect
    this.scheduleReconnect();
  }

  /**
   * Register node with relay
   */
  private async registerNode(): Promise<void> {
    if (!this.identity || !this.ws) {
      return;
    }

    try {
      const request = await Protocol.createSignedRequest(
        Protocol.Methods.NODE_REGISTER,
        Protocol.createNodeRegisterRequest(
          this.identity.nodeId,
          this.config.capabilities
        ),
        this.identity
      );

      this.sendRequest(request);
      this.logger.info('Node registered with relay');
    } catch (error) {
      this.logger.error({ error }, 'Failed to register node');
    }
  }

  /**
   * Start heartbeat
   */
  private startHeartbeat(): void {
    if (!this.identity || !this.ws) {
      return;
    }

    this.heartbeatTimer = setInterval(async () => {
      try {
        const request = await Protocol.createSignedRequest(
          Protocol.Methods.NODE_HEARTBEAT,
          Protocol.createNodeHeartbeatRequest(this.identity!.nodeId),
          this.identity!
        );

        this.sendRequest(request);
      } catch (error) {
        this.logger.error({ error }, 'Failed to send heartbeat');
      }
    }, 30000); // Every 30 seconds
  }

  /**
   * Schedule reconnect
   */
  private scheduleReconnect(): void {
    if (this.reconnectTimer) {
      return;
    }

    this.reconnectTimer = setTimeout(() => {
      this.logger.info('Attempting to reconnect...');
      this.connect();
    }, this.config.reconnectInterval * 1000);
  }

  /**
   * Send request through WebSocket
   */
  private sendRequest(request: any): void {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      throw new Error('WebSocket not connected');
    }

    this.ws.send(JSON.stringify(request));
  }
}

export default CollaborationNode;