import WebSocket, { WebSocketServer } from 'ws';
import { EventEmitter } from 'events';
import pino from 'pino';
import { Protocol } from '../protocol';
import { IdentityManager } from '../identity';
import { NodeInfo, RelayConfig, Task } from '../types';

/**
 * OpenClaw Collaboration Relay Server
 */
export class RelayServer extends EventEmitter {
  private wss: WebSocketServer | null = null;
  private config: RelayConfig;
  private logger: pino.Logger;
  private nodes: Map<string, NodeInfo> = new Map();
  private connections: Map<string, WebSocket> = new Map();
  private tasks: Map<string, Task> = new Map();
  private cleanupTimer: NodeJS.Timeout | null = null;

  constructor(config: RelayConfig) {
    super();
    this.config = config;
    
    // Initialize logger
    this.logger = pino({
      level: 'info',
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      },
    });
  }

  /**
   * Start the relay server
   */
  async start(): Promise<void> {
    try {
      this.wss = new WebSocketServer({
        host: this.config.host,
        port: this.config.port,
        maxPayload: 10 * 1024 * 1024, // 10MB
      });

      this.wss.on('connection', (ws, req) => this.handleConnection(ws, req));
      this.wss.on('error', (error) => this.handleServerError(error));
      this.wss.on('listening', () => this.handleServerListening());

      // Start cleanup timer
      this.startCleanupTimer();

      this.logger.info(`Relay server started on ${this.config.host}:${this.config.port}`);
      this.emit('started');
    } catch (error) {
      this.logger.error({ error }, 'Failed to start relay server');
      throw error;
    }
  }

  /**
   * Stop the relay server
   */
  stop(): void {
    if (this.wss) {
      this.wss.close();
      this.wss = null;
    }

    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = null;
    }

    // Close all connections
    this.connections.forEach((ws) => ws.close());
    this.connections.clear();

    this.logger.info('Relay server stopped');
    this.emit('stopped');
  }

  /**
   * Get server statistics
   */
  getStats(): {
    nodes: number;
    connections: number;
    tasks: number;
    uptime?: number;
  } {
    return {
      nodes: this.nodes.size,
      connections: this.connections.size,
      tasks: this.tasks.size,
    };
  }

  /**
   * Get connected nodes
   */
  getConnectedNodes(): NodeInfo[] {
    return Array.from(this.nodes.values());
  }

  /**
   * Broadcast message to all nodes
   */
  broadcast(message: any, excludeNodeId?: string): void {
    const messageStr = JSON.stringify(message);
    
    this.connections.forEach((ws, nodeId) => {
      if (nodeId !== excludeNodeId && ws.readyState === WebSocket.OPEN) {
        ws.send(messageStr);
      }
    });
  }

  /**
   * Send message to specific node
   */
  sendToNode(nodeId: string, message: any): boolean {
    const ws = this.connections.get(nodeId);
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(message));
      return true;
    }
    return false;
  }

  /**
   * Handle new connection
   */
  private handleConnection(ws: WebSocket, req: any): void {
    const connectionId = `${req.socket.remoteAddress}:${req.socket.remotePort}`;
    
    this.logger.info(`New connection: ${connectionId}`);

    ws.on('message', (data) => this.handleMessage(ws, data));
    ws.on('error', (error) => this.handleConnectionError(ws, error));
    ws.on('close', () => this.handleConnectionClose(ws));
    
    // Send welcome message
    const welcome = Protocol.createResponse(null, {
      message: 'Welcome to OpenClaw Collaboration Relay',
      version: '0.1.0',
      timestamp: new Date().toISOString(),
    });
    
    ws.send(JSON.stringify(welcome));
  }

  /**
   * Handle incoming message
   */
  private async handleMessage(ws: WebSocket, data: WebSocket.Data): Promise<void> {
    try {
      const message = JSON.parse(data.toString());
      
      // Parse and validate message
      const { valid, request, error } = Protocol.parseRequest(message);
      
      if (!valid) {
        this.logger.warn('Invalid message received:', error);
        this.sendError(ws, null, Protocol.ErrorCodes.PARSE_ERROR, 'Parse error');
        return;
      }

      // For discovery requests, we don't require signatures
      const isDiscoveryRequest = request.method === Protocol.Methods.DISCOVERY_NODES;
      
      // Verify signature if required (skip for discovery requests)
      if (this.config.requireSignatures && !isDiscoveryRequest) {
        const isValid = await Protocol.verifySignedRequest(request);
        if (!isValid) {
          this.logger.warn('Invalid signature');
          this.sendError(ws, request.id, Protocol.ErrorCodes.INVALID_SIGNATURE, 'Invalid signature');
          return;
        }
      }

      // Handle request
      await this.handleRequest(ws, request);
    } catch (error) {
      this.logger.error({ error }, 'Failed to handle message');
      this.sendError(ws, null, Protocol.ErrorCodes.INTERNAL_ERROR, 'Internal error');
    }
  }

  /**
   * Handle JSON-RPC request
   */
  private async handleRequest(ws: WebSocket, request: any): Promise<void> {
    try {
      let response: any;

      switch (request.method) {
        case Protocol.Methods.NODE_REGISTER:
          response = await this.handleNodeRegister(ws, request);
          break;

        case Protocol.Methods.NODE_HEARTBEAT:
          response = await this.handleNodeHeartbeat(request);
          break;

        case Protocol.Methods.NODE_UNREGISTER:
          response = await this.handleNodeUnregister(request);
          break;

        case Protocol.Methods.TASK_DELEGATE:
          response = await this.handleTaskDelegate(request);
          break;

        case Protocol.Methods.TASK_RESULT:
          response = await this.handleTaskResult(request);
          break;

        case Protocol.Methods.DISCOVERY_NODES:
          response = await this.handleNodeDiscovery(request);
          break;

        case Protocol.Methods.MESSAGE_SEND:
          response = await this.handleMessageSend(request);
          break;

        case Protocol.Methods.PING:
          response = Protocol.createResponse(request.id, { pong: Date.now() });
          break;

        case Protocol.Methods.INFO:
          response = Protocol.createResponse(request.id, this.getStats());
          break;

        default:
          response = Protocol.createResponse(
            request.id,
            null,
            { code: Protocol.ErrorCodes.METHOD_NOT_FOUND, message: 'Method not found' }
          );
      }

      if (response) {
        ws.send(JSON.stringify(response));
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to handle request');
      this.sendError(ws, request.id, Protocol.ErrorCodes.INTERNAL_ERROR, 'Internal error');
    }
  }

  /**
   * Handle node registration
   */
  private async handleNodeRegister(ws: WebSocket, request: any): Promise<any> {
    const { params, nodeId } = request;
    
    // Validate registration request
    const validation = Protocol.NodeRegisterRequestSchema.safeParse(params);
    if (!validation.success) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INVALID_PARAMS, message: 'Invalid registration parameters' }
      );
    }

    const registration = validation.data;
    
    // Verify nodeId matches signature
    if (nodeId !== registration.nodeId) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.UNAUTHORIZED, message: 'Node ID mismatch' }
      );
    }

    // Create node info
    const nodeInfo: NodeInfo = {
      identity: {
        nodeId: registration.nodeId,
        publicKey: IdentityManager.publicKeyFromNodeId(registration.nodeId),
      },
      capabilities: registration.capabilities,
      endpoint: registration.endpoint,
      lastSeen: new Date(registration.timestamp),
      reputation: 100, // Initial reputation
    };

    // Store node
    this.nodes.set(registration.nodeId, nodeInfo);
    this.connections.set(registration.nodeId, ws);

    this.logger.info(`Node registered: ${registration.nodeId}`);
    this.emit('nodeRegistered', nodeInfo);

    // Broadcast node discovery update
    this.broadcastNodeDiscoveryUpdate();

    return Protocol.createResponse(request.id, {
      registered: true,
      nodeId: registration.nodeId,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Handle node heartbeat
   */
  private async handleNodeHeartbeat(request: any): Promise<any> {
    const { params, nodeId } = request;
    
    // Validate heartbeat request
    const validation = Protocol.NodeHeartbeatRequestSchema.safeParse(params);
    if (!validation.success) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INVALID_PARAMS, message: 'Invalid heartbeat parameters' }
      );
    }

    const heartbeat = validation.data;
    
    // Verify node exists
    const nodeInfo = this.nodes.get(nodeId);
    if (!nodeInfo) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.NODE_NOT_FOUND, message: 'Node not found' }
      );
    }

    // Update last seen
    nodeInfo.lastSeen = new Date(heartbeat.timestamp);
    if (heartbeat.status) {
      // Update node status if provided
      // (could be stored in metadata)
    }

    this.nodes.set(nodeId, nodeInfo);

    return Protocol.createResponse(request.id, {
      acknowledged: true,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Handle node unregistration
   */
  private async handleNodeUnregister(request: any): Promise<any> {
    const { nodeId } = request;
    
    // Remove node
    this.nodes.delete(nodeId);
    this.connections.delete(nodeId);

    this.logger.info(`Node unregistered: ${nodeId}`);
    this.emit('nodeUnregistered', nodeId);

    // Broadcast node discovery update
    this.broadcastNodeDiscoveryUpdate();

    return Protocol.createResponse(request.id, {
      unregistered: true,
      nodeId,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Handle task delegation
   */
  private async handleTaskDelegate(request: any): Promise<any> {
    const { params, nodeId } = request;
    
    // Validate task delegation request
    const validation = Protocol.TaskDelegateRequestSchema.safeParse(params);
    if (!validation.success) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INVALID_PARAMS, message: 'Invalid task parameters' }
      );
    }

    const taskData = validation.data;
    
    // Verify requester exists
    const requester = this.nodes.get(nodeId);
    if (!requester) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.NODE_NOT_FOUND, message: 'Requester node not found' }
      );
    }

    // Create task object
    const task: Task = {
      id: taskData.taskId || IdentityManager.generateTaskId(),
      requesterId: nodeId,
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

    // Find nodes with matching capabilities
    const matchingNodes = this.findNodesWithCapability(taskData.taskType);
    
    if (matchingNodes.length === 0) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.CAPABILITY_MISMATCH, message: 'No nodes with required capability' }
      );
    }

    // Broadcast task to matching nodes
    this.broadcastTaskToNodes(task, matchingNodes, nodeId);

    this.logger.info(`Task delegated: ${task.id} by ${nodeId}`);
    this.emit('taskDelegated', task);

    return Protocol.createResponse(request.id, {
      taskId: task.id,
      accepted: true,
      matchingNodes: matchingNodes.length,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Handle task result
   */
  private async handleTaskResult(request: any): Promise<any> {
    const { params, nodeId } = request;
    
    // Validate task result
    const validation = Protocol.TaskResultResponseSchema.safeParse(params);
    if (!validation.success) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INVALID_PARAMS, message: 'Invalid task result parameters' }
      );
    }

    const resultData = validation.data;
    
    // Get task
    const task = this.tasks.get(resultData.taskId);
    if (!task) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.TASK_NOT_FOUND, message: 'Task not found' }
      );
    }

    // Update task status
    task.status = resultData.error ? 'failed' : 'completed';
    this.tasks.set(task.id, task);

    // Forward result to requester
    const requesterWs = this.connections.get(task.requesterId);
    if (requesterWs && requesterWs.readyState === WebSocket.OPEN) {
      const resultMessage = Protocol.createResponse(null, {
        taskId: resultData.taskId,
        executorId: nodeId,
        result: resultData.result,
        error: resultData.error,
        completedAt: resultData.completedAt,
      });
      
      requesterWs.send(JSON.stringify(resultMessage));
    }

    this.logger.info(`Task completed: ${resultData.taskId} by ${nodeId}`);
    this.emit('taskCompleted', resultData);

    return Protocol.createResponse(request.id, {
      delivered: true,
      taskId: resultData.taskId,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Handle node discovery
   */
  private async handleNodeDiscovery(request: any): Promise<any> {
    const { params } = request;
    
    this.logger.debug({ requestId: request.id, params }, 'Handling node discovery request');
    
    // Validate discovery request
    const validation = Protocol.NodeDiscoveryRequestSchema.safeParse(params);
    if (!validation.success) {
      this.logger.warn({ error: validation.error }, 'Invalid discovery parameters');
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.INVALID_PARAMS, message: 'Invalid discovery parameters' }
      );
    }

    const discovery = validation.data;
    
    // Filter nodes based on criteria
    let filteredNodes = Array.from(this.nodes.values());
    
    if (discovery.capabilities && discovery.capabilities.length > 0) {
      filteredNodes = filteredNodes.filter(node =>
        discovery.capabilities!.some(capability =>
          node.capabilities.list.includes(capability)
        )
      );
    }
    
    if (discovery.nodeIds && discovery.nodeIds.length > 0) {
      filteredNodes = filteredNodes.filter(node =>
        discovery.nodeIds!.includes(node.identity.nodeId)
      );
    }
    
    if (discovery.limit && discovery.limit > 0) {
      filteredNodes = filteredNodes.slice(0, discovery.limit);
    }

    this.logger.debug({ nodeCount: filteredNodes.length }, 'Node discovery completed');
    
    return Protocol.createResponse(request.id, {
      nodes: filteredNodes.map(node => ({
        identity: node.identity,
        capabilities: node.capabilities,
        endpoint: node.endpoint,
        lastSeen: node.lastSeen?.toISOString(),
        reputation: node.reputation,
      })),
      total: filteredNodes.length,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Handle message send
   */
  private async handleMessageSend(request: any): Promise<any> {
    const { params, nodeId } = request;
    
    const { targetNodeId, message } = params;
    
    // Verify target node exists
    const targetWs = this.connections.get(targetNodeId);
    if (!targetWs) {
      return Protocol.createResponse(
        request.id,
        null,
        { code: Protocol.ErrorCodes.NODE_NOT_FOUND, message: 'Target node not found' }
      );
    }

    // Forward message
    const forwardMessage = Protocol.createResponse(null, {
      from: nodeId,
      message,
      timestamp: new Date().toISOString(),
    });
    
    targetWs.send(JSON.stringify(forwardMessage));

    return Protocol.createResponse(request.id, {
      delivered: true,
      targetNodeId,
      timestamp: new Date().toISOString(),
    });
  }

  /**
   * Find nodes with specific capability
   */
  private findNodesWithCapability(capability: string): string[] {
    const matchingNodes: string[] = [];
    
    this.nodes.forEach((node, nodeId) => {
      if (node.capabilities.list.includes(capability)) {
        matchingNodes.push(nodeId);
      }
    });
    
    return matchingNodes;
  }

  /**
   * Broadcast task to matching nodes
   */
  private broadcastTaskToNodes(task: Task, nodeIds: string[], excludeNodeId?: string): void {
    const taskMessage = Protocol.createResponse(null, {
      method: Protocol.Methods.TASK_DELEGATE,
      params: Protocol.createTaskDelegateRequest(task),
      timestamp: new Date().toISOString(),
    });

    nodeIds.forEach(nodeId => {
      if (nodeId !== excludeNodeId) {
        const ws = this.connections.get(nodeId);
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(taskMessage));
        }
      }
    });
  }

  /**
   * Broadcast node discovery update
   */
  private broadcastNodeDiscoveryUpdate(): void {
    const updateMessage = Protocol.createResponse(null, {
      method: Protocol.Methods.DISCOVERY_NODES,
      params: {
        nodes: this.getConnectedNodes().map(node => ({
          nodeId: node.identity.nodeId,
          capabilities: node.capabilities,
          endpoint: node.endpoint,
          lastSeen: node.lastSeen?.toISOString(),
          reputation: node.reputation,
        })),
        total: this.nodes.size,
        timestamp: new Date().toISOString(),
      },
    });

    this.broadcast(updateMessage);
  }

  /**
   * Start cleanup timer
   */
  private startCleanupTimer(): void {
    this.cleanupTimer = setInterval(() => {
      this.cleanupInactiveNodes();
      this.cleanupOldTasks();
    }, 60000); // Every minute
  }

  /**
   * Cleanup inactive nodes
   */
  private cleanupInactiveNodes(): void {
    const now = Date.now();
    const inactiveThreshold = 5 * 60 * 1000; // 5 minutes

    this.nodes.forEach((node, nodeId) => {
      if (node.lastSeen && (now - node.lastSeen.getTime()) > inactiveThreshold) {
        this.logger.info(`Removing inactive node: ${nodeId}`);
        this.nodes.delete(nodeId);
        this.connections.delete(nodeId);
        this.emit('nodeInactive', nodeId);
      }
    });
  }

  /**
   * Cleanup old tasks
   */
  private cleanupOldTasks(): void {
    const now = Date.now();
    const taskThreshold = 24 * 60 * 60 * 1000; // 24 hours

    this.tasks.forEach((task, taskId) => {
      if ((now - task.createdAt.getTime()) > taskThreshold) {
        this.logger.info(`Removing old task: ${taskId}`);
        this.tasks.delete(taskId);
      }
    });
  }

  /**
   * Handle server error
   */
  private handleServerError(error: Error): void {
    this.logger.error({ error }, 'Server error');
    this.emit('error', error);
  }

  /**
   * Handle server listening
   */
  private handleServerListening(): void {
    this.logger.info('Server is listening');
    this.emit('listening');
  }

  /**
   * Handle connection error
   */
  private handleConnectionError(_ws: WebSocket, error: Error): void {
    this.logger.error({ error }, 'Connection error');
    this.emit('connectionError', error);
  }

  /**
   * Handle connection close
   */
  private handleConnectionClose(ws: WebSocket): void {
    // Find and remove the node associated with this connection
    let nodeIdToRemove: string | null = null;
    
    this.connections.forEach((connection, nodeId) => {
      if (connection === ws) {
        nodeIdToRemove = nodeId;
      }
    });

    if (nodeIdToRemove) {
      this.nodes.delete(nodeIdToRemove);
      this.connections.delete(nodeIdToRemove);
      this.logger.info(`Connection closed for node: ${nodeIdToRemove}`);
      this.emit('nodeDisconnected', nodeIdToRemove);
      
      // Broadcast node discovery update
      this.broadcastNodeDiscoveryUpdate();
    }
  }

  /**
   * Send error response
   */
  private sendError(ws: WebSocket, id: string | number | null, code: number, message: string): void {
    const errorResponse = Protocol.createResponse(id, null, { code, message });
    ws.send(JSON.stringify(errorResponse));
  }
}

export default RelayServer;
  