import { z } from 'zod';

/**
 * OpenClaw Gateway Configuration
 */
export interface OpenClawGatewayConfig {
  url: string;
  apiKey?: string | undefined;
  timeout: number;
  maxRetries: number;
  defaultModel: string;
  reconnectInterval: number;
}

/**
 * OpenClaw Plugin Configuration
 */
export interface OpenClawPluginConfig {
  enabled: boolean;
  gateway: OpenClawGatewayConfig;
  capabilities: {
    enabled: string[];
    limits: {
      maxConcurrentTasks: number;
      maxTokensPerTask: number;
      rateLimit: string;
    };
    pricing: {
      model: 'free' | 'token_based' | 'credit_system';
      tokensPerCredit?: number | undefined;
      defaultCredits?: number | undefined;
    };
  };
  tasks: {
    defaultModel: string;
    defaultTemperature: number;
    maxExecutionTime: number;
    retryOnFailure: boolean;
    maxRetries: number;
  };
}

/**
 * OpenClaw Task
 */
export interface OpenClawTask {
  type: string;
  prompt: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  thinkingLevel?: 'off' | 'minimal' | 'low' | 'medium' | 'high' | 'xhigh';
  tools?: any[];
  parameters?: Record<string, any>;
}

/**
 * OpenClaw Task Result
 */
export interface OpenClawResult {
  content: string;
  usage: {
    tokens: number;
    promptTokens?: number;
    completionTokens?: number;
    totalTokens?: number;
  };
  model: string;
  error?: string;
  metadata?: Record<string, any>;
}

/**
 * Collaboration Network Task
 */
export interface CollaborationTask {
  id: string;
  type: string;
  parameters: Record<string, any>;
  metadata: {
    requester: string;
    priority: 'low' | 'medium' | 'high' | 'critical';
    timeout: number;
    costLimit?: number;
  };
}

/**
 * Collaboration Network Task Result
 */
export interface CollaborationTaskResult {
  taskId: string;
  result: any;
  error?: string | undefined;
  usage: {
    credits?: number;
    tokens?: number;
    executionTime: number;
  };
  metadata: Record<string, any>;
}

/**
 * Capability Definition
 */
export interface Capability {
  id: string;
  name: string;
  description: string;
  parameters: Record<string, string>;
  constraints: {
    maxTokens: number;
    supportedLanguages?: string[];
    rateLimit?: string;
  };
  pricing: {
    model: 'free' | 'token_based' | 'credit_system';
    costPerToken?: number;
    costPerRequest?: number;
  };
}

/**
 * Validation Result
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

/**
 * Pricing Information
 */
export interface PricingInfo {
  model: 'free' | 'token_based' | 'credit_system';
  costPerToken?: number | undefined;
  costPerRequest?: number | undefined;
  estimatedCost: number;
}

/**
 * Health Status
 */
export interface HealthStatus {
  status: 'healthy' | 'degraded' | 'unhealthy';
  details: {
    gatewayConnected: boolean;
    lastHeartbeat: Date;
    activeTasks: number;
    errorRate: number;
  };
}

/**
 * Configuration Schema
 */
export const OpenClawGatewayConfigSchema = z.object({
  url: z.string().url(),
  apiKey: z.string().optional(),
  timeout: z.number().min(1000).default(30000),
  maxRetries: z.number().min(0).default(3),
  defaultModel: z.string().default('anthropic/claude-opus-4-6'),
  reconnectInterval: z.number().min(1000).default(5000),
});

export const OpenClawPluginConfigSchema = z.object({
  enabled: z.boolean().default(true),
  gateway: OpenClawGatewayConfigSchema,
  capabilities: z.object({
    enabled: z.array(z.string()).default([
      'text_generation',
      'code_execution',
      'web_search',
      'summarization',
      'translation'
    ]),
    limits: z.object({
      maxConcurrentTasks: z.number().min(1).default(5),
      maxTokensPerTask: z.number().min(100).default(4000),
      rateLimit: z.string().default('10/minute'),
    }),
    pricing: z.object({
      model: z.enum(['free', 'token_based', 'credit_system']).default('free'),
      tokensPerCredit: z.number().optional(),
      defaultCredits: z.number().optional(),
    }),
  }),
  tasks: z.object({
    defaultModel: z.string().default('anthropic/claude-opus-4-6'),
    defaultTemperature: z.number().min(0).max(2).default(0.7),
    maxExecutionTime: z.number().min(1000).default(300000),
    retryOnFailure: z.boolean().default(true),
    maxRetries: z.number().min(0).default(2),
  }),
});