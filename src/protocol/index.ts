import { z } from 'zod';
import { IdentityManager } from '../identity';
import { NodeIdentity, Task, TaskResult } from '../types';

/**
 * JSON-RPC 2.0 Protocol for OpenClaw Collaboration
 */
export class Protocol {
  /**
   * JSON-RPC 2.0 Request Schema
   */
  static readonly JsonRpcRequestSchema = z.object({
    jsonrpc: z.literal('2.0'),
    method: z.string(),
    params: z.any().optional(),
    id: z.union([z.string(), z.number(), z.null()]).optional(),
  });

  /**
   * JSON-RPC 2.0 Response Schema
   */
  static readonly JsonRpcResponseSchema = z.object({
    jsonrpc: z.literal('2.0'),
    result: z.any().optional(),
    error: z.object({
      code: z.number(),
      message: z.string(),
      data: z.any().optional(),
    }).optional(),
    id: z.union([z.string(), z.number(), z.null()]),
  });

  /**
   * Node Registration Request
   */
  static readonly NodeRegisterRequestSchema = z.object({
    nodeId: z.string(),
    capabilities: z.object({
      list: z.array(z.string()),
      resources: z.record(z.string(), z.union([z.string(), z.number()])),
      pricing: z.enum(['free', 'token_based', 'credit_system']).optional(),
      metadata: z.record(z.string(), z.any()).optional(),
    }),
    endpoint: z.string().optional(),
    timestamp: z.string().datetime(),
  });

  /**
   * Node Heartbeat Request
   */
  static readonly NodeHeartbeatRequestSchema = z.object({
    nodeId: z.string(),
    status: z.enum(['online', 'busy', 'offline']).optional(),
    timestamp: z.string().datetime(),
  });

  /**
   * Task Delegation Request
   */
  static readonly TaskDelegateRequestSchema = z.object({
    requesterId: z.string(),
    taskType: z.string(),
    input: z.any(),
    callbackUrl: z.string().optional(),
    budget: z.union([z.string(), z.number()]).optional(),
    deadline: z.string().datetime().optional(),
    taskId: z.string().optional(),
  });

  /**
   * Task Result Response
   */
  static readonly TaskResultResponseSchema = z.object({
    taskId: z.string(),
    executorId: z.string(),
    result: z.any(),
    error: z.string().optional(),
    executionTime: z.number().optional(),
    completedAt: z.string().datetime(),
  });

  /**
   * Node Discovery Request
   */
  static readonly NodeDiscoveryRequestSchema = z.object({
    capabilities: z.array(z.string()).optional(),
    nodeIds: z.array(z.string()).optional(),
    limit: z.number().optional(),
  });

  /**
   * Node Discovery Response
   */
  static readonly NodeDiscoveryResponseSchema = z.object({
    nodes: z.array(z.object({
      nodeId: z.string(),
      capabilities: z.object({
        list: z.array(z.string()),
        resources: z.record(z.string(), z.union([z.string(), z.number()])),
        pricing: z.enum(['free', 'token_based', 'credit_system']).optional(),
      }),
      endpoint: z.string().optional(),
      lastSeen: z.string().datetime().optional(),
      reputation: z.number().optional(),
    })),
  });

  /**
   * Create a JSON-RPC request
   */
  static createRequest(method: string, params?: any, id?: string | number): any {
    return {
      jsonrpc: '2.0',
      method,
      params: params || {},
      id: id || IdentityManager.generateSessionId(),
    };
  }

  /**
   * Create a JSON-RPC response
   */
  static createResponse(id: string | number | null, result?: any, error?: any): any {
    const response: any = {
      jsonrpc: '2.0',
      id,
    };

    if (error) {
      response.error = {
        code: error.code || -32603,
        message: error.message || 'Internal error',
        data: error.data,
      };
    } else {
      response.result = result || null;
    }

    return response;
  }

  /**
   * Create a signed JSON-RPC request
   */
  static async createSignedRequest(
    method: string,
    params: any,
    identity: NodeIdentity
  ): Promise<any> {
    const request = this.createRequest(method, params);
    const signedMessage = await IdentityManager.createSignedMessage(request, identity);
    
    return {
      ...request,
      signature: signedMessage.signature,
      nodeId: signedMessage.nodeId,
      timestamp: signedMessage.timestamp.toISOString(),
    };
  }

  /**
   * Verify a signed JSON-RPC request
   */
  static async verifySignedRequest(request: any): Promise<boolean> {
    try {
      // Extract signature, nodeId, and timestamp from request
      const { signature, nodeId, timestamp, ...payload } = request;
      
      if (!signature || !nodeId) {
        return false;
      }

      // Extract public key from nodeId
      const publicKey = IdentityManager.publicKeyFromNodeId(nodeId);
      
      // Verify signature (payload should not include signature, nodeId, or timestamp)
      return await IdentityManager.verifyJsonPayload(payload, signature, publicKey);
    } catch (error) {
      return false;
    }
  }

  /**
   * Parse and validate JSON-RPC request
   */
  static parseRequest(data: any): {
    valid: boolean;
    request?: any;
    error?: any;
  } {
    try {
      // Validate the data against the schema but return the original data
      // to preserve all fields (signature, nodeId, timestamp, etc.)
      this.JsonRpcRequestSchema.parse(data);
      return { valid: true, request: data };
    } catch (error: any) {
      return {
        valid: false,
        error: {
          code: -32700,
          message: 'Parse error',
          data: error,
        },
      };
    }
  }

  /**
   * Parse and validate JSON-RPC response
   */
  static parseResponse(data: any): {
    valid: boolean;
    response?: any;
    error?: any;
  } {
    try {
      const parsed = this.JsonRpcResponseSchema.parse(data);
      return { valid: true, response: parsed };
    } catch (error: any) {
      return {
        valid: false,
        error: {
          code: -32700,
          message: 'Parse error',
          data: error,
        },
      };
    }
  }

  /**
   * Create task delegation request
   */
  static createTaskDelegateRequest(task: Omit<Task, 'id' | 'createdAt' | 'status'>): any {
    const taskId = IdentityManager.generateTaskId();
    
    return {
      requesterId: task.requesterId,
      taskType: task.taskType,
      input: task.input,
      callbackUrl: task.callbackUrl,
      budget: task.budget,
      deadline: task.deadline?.toISOString(),
      taskId,
    };
  }

  /**
   * Create task result response
   */
  static createTaskResultResponse(result: TaskResult): any {
    return {
      taskId: result.taskId,
      executorId: result.executorId,
      result: result.result,
      error: result.error,
      executionTime: result.executionTime,
      completedAt: result.completedAt.toISOString(),
    };
  }

  /**
   * Create node registration request
   */
  static createNodeRegisterRequest(
    nodeId: string,
    capabilities: any,
    endpoint?: string
  ): any {
    return {
      nodeId,
      capabilities,
      endpoint,
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Create node heartbeat request
   */
  static createNodeHeartbeatRequest(nodeId: string, status?: 'online' | 'busy' | 'offline'): any {
    return {
      nodeId,
      status: status || 'online',
      timestamp: new Date().toISOString(),
    };
  }

  /**
   * Create node discovery request
   */
  static createNodeDiscoveryRequest(
    capabilities?: string[],
    nodeIds?: string[],
    limit?: number
  ): any {
    return {
      capabilities,
      nodeIds,
      limit,
    };
  }

  /**
   * Supported RPC methods
   */
  static readonly Methods = {
    // Node management
    NODE_REGISTER: 'node.register',
    NODE_HEARTBEAT: 'node.heartbeat',
    NODE_UNREGISTER: 'node.unregister',
    
    // Task management
    TASK_DELEGATE: 'task.delegate',
    TASK_RESULT: 'task.result',
    TASK_CANCEL: 'task.cancel',
    
    // Discovery
    DISCOVERY_NODES: 'discovery.nodes',
    DISCOVERY_CAPABILITIES: 'discovery.capabilities',
    
    // Direct messaging
    MESSAGE_SEND: 'message.send',
    MESSAGE_BROADCAST: 'message.broadcast',
    
    // System
    PING: 'system.ping',
    INFO: 'system.info',
  } as const;

  /**
   * Error codes
   */
  static readonly ErrorCodes = {
    // JSON-RPC 2.0 standard errors
    PARSE_ERROR: -32700,
    INVALID_REQUEST: -32600,
    METHOD_NOT_FOUND: -32601,
    INVALID_PARAMS: -32602,
    INTERNAL_ERROR: -32603,
    
    // Custom errors
    UNAUTHORIZED: -32001,
    INVALID_SIGNATURE: -32002,
    NODE_NOT_FOUND: -32003,
    TASK_NOT_FOUND: -32004,
    INSUFFICIENT_BUDGET: -32005,
    DEADLINE_EXCEEDED: -32006,
    CAPABILITY_MISMATCH: -32007,
  } as const;
}

export default Protocol;