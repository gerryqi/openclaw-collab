/**
 * OpenClaw Collaboration Platform TypeScript Types
 */

export interface KeyPair {
  publicKey: Uint8Array;
  privateKey: Uint8Array;
}

export interface NodeIdentity {
  nodeId: string; // did:openclaw:ed25519:{base64(publicKey)}
  publicKey: Uint8Array;
  privateKey?: Uint8Array; // Optional, only available locally
}

export interface NodeCapabilities {
  list: string[];
  resources: Record<string, string | number>;
  pricing?: 'free' | 'token_based' | 'credit_system' | undefined;
  metadata?: Record<string, any> | undefined;
}

export interface NodeInfo {
  identity: NodeIdentity;
  capabilities: NodeCapabilities;
  endpoint?: string | undefined; // WebSocket endpoint for direct connection
  lastSeen?: Date | undefined;
  reputation?: number | undefined;
}

export interface Task {
  id: string;
  requesterId: string;
  taskType: string;
  input: any;
  callbackUrl?: string | undefined;
  budget?: string | number | undefined;
  deadline?: Date | undefined;
  createdAt: Date;
  status: 'pending' | 'processing' | 'completed' | 'failed';
}

export interface TaskResult {
  taskId: string;
  executorId: string;
  result: any;
  error?: string;
  executionTime?: number;
  completedAt: Date;
}

export interface SignedMessage {
  payload: any;
  signature: string;
  nodeId: string;
  timestamp: Date;
}

export interface RelayConfig {
  host: string;
  port: number;
  maxConnections: number;
  heartbeatInterval: number;
  requireSignatures: boolean;
  allowedOrigins: string[];
}

export interface NodeConfig {
  nodeId?: string | undefined;
  privateKey?: string | undefined; // base64 encoded
  relayUrl: string;
  capabilities: NodeCapabilities;
  reconnectInterval: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
}
