import { OpenClawAdapter } from './openclaw-adapter';
import { TaskExecutor } from './task-executor';
import { CapabilityManager } from './capability-manager';
import {
  OpenClawPluginConfig,
  CollaborationTask,
  CollaborationTaskResult,
  Capability,
  HealthStatus,
  OpenClawPluginConfigSchema,
} from './types';

/**
 * OpenClaw Plugin Interface
 * Defines methods that the plugin must implement
 */
export interface OpenClawPluginInterface {
  /**
   * Initialize the plugin
   */
  initialize(): Promise<void>;

  /**
   * Get plugin name
   */
  getName(): string;

  /**
   * Get plugin version
   */
  getVersion(): string;

  /**
   * Get list of supported capabilities
   */
  getCapabilities(): Capability[];

  /**
   * Execute collaboration network task
   */
  executeTask(task: CollaborationTask): Promise<CollaborationTaskResult>;

  /**
   * Get plugin health status
   */
  getHealthStatus(): HealthStatus;

  /**
   * Shutdown the plugin
   */
  shutdown(): Promise<void>;
}

/**
 * OpenClaw Collaboration Network Plugin
 * Integrates OpenClaw AI capabilities into collaboration networks
 */
export class OpenClawPlugin implements OpenClawPluginInterface {
  private adapter: OpenClawAdapter | null = null;
  private executor: TaskExecutor | null = null;
  private capabilityManager: CapabilityManager | null = null;
  private initialized = false;
  private config: OpenClawPluginConfig;

  constructor(config: Partial<OpenClawPluginConfig> = {}) {
    // Fill missing parts with default configuration
    const parsedConfig = OpenClawPluginConfigSchema.parse({
      enabled: config.enabled !== undefined ? config.enabled : true,
      gateway: {
        url: config.gateway?.url || 'http://localhost:18789',
        apiKey: config.gateway?.apiKey,
        timeout: config.gateway?.timeout || 30000,
        maxRetries: config.gateway?.maxRetries || 3,
        defaultModel: config.gateway?.defaultModel || 'anthropic/claude-opus-4-6',
        reconnectInterval: config.gateway?.reconnectInterval || 5000,
      },
      capabilities: {
        enabled: config.capabilities?.enabled || ['text_generation', 'code_execution', 'summarization'],
        limits: {
          maxConcurrentTasks: config.capabilities?.limits?.maxConcurrentTasks || 5,
          maxTokensPerTask: config.capabilities?.limits?.maxTokensPerTask || 4000,
          rateLimit: config.capabilities?.limits?.rateLimit || '10/minute',
        },
        pricing: {
          model: config.capabilities?.pricing?.model || 'free',
          tokensPerCredit: config.capabilities?.pricing?.tokensPerCredit,
          defaultCredits: config.capabilities?.pricing?.defaultCredits,
        },
      },
      tasks: {
        defaultModel: config.tasks?.defaultModel || 'anthropic/claude-opus-4-6',
        defaultTemperature: config.tasks?.defaultTemperature || 0.7,
        maxExecutionTime: config.tasks?.maxExecutionTime || 300000,
        retryOnFailure: config.tasks?.retryOnFailure !== undefined ? config.tasks.retryOnFailure : true,
        maxRetries: config.tasks?.maxRetries || 2,
      },
    });
    this.config = parsedConfig;
  }

  /**
   * Initialize the plugin
   */
  async initialize(): Promise<void> {
    if (this.initialized) {
      return;
    }

    try {
      console.log('Initializing OpenClaw plugin...');

      // Initialize capability manager
      this.capabilityManager = new CapabilityManager(this.config);
      console.log(`Capability manager initialized, ${this.capabilityManager.getStatistics().enabledCapabilities} capabilities enabled`);

      // Initialize adapter
      this.adapter = new OpenClawAdapter(this.config.gateway);
      
      // Connect to OpenClaw gateway
      console.log(`Connecting to OpenClaw gateway: ${this.config.gateway.url}`);
      await this.adapter.connect();
      console.log('OpenClaw gateway connection successful');

      // Initialize task executor
      this.executor = new TaskExecutor(this.adapter);
      console.log('Task executor initialized');

      this.initialized = true;
      console.log('OpenClaw plugin initialization completed');

    } catch (error) {
      console.error('OpenClaw plugin initialization failed:', error);
      throw error;
    }
  }

  /**
   * Get plugin name
   */
  getName(): string {
    return 'openclaw';
  }

  /**
   * Get plugin version
   */
  getVersion(): string {
    return '1.0.0';
  }

  /**
   * Get list of supported capabilities
   */
  getCapabilities(): Capability[] {
    if (!this.capabilityManager) {
      throw new Error('Plugin not initialized');
    }
    return this.capabilityManager.getCapabilities();
  }

  /**
   * Execute collaboration network task
   */
  async executeTask(task: CollaborationTask): Promise<CollaborationTaskResult> {
    if (!this.initialized || !this.executor) {
      throw new Error('Plugin not initialized');
    }

    // Validate if task type is supported
    const capability = this.capabilityManager!.getCapability(task.type);
    if (!capability) {
      return {
        taskId: task.id,
        result: null,
        error: `Unsupported task type: ${task.type}`,
        usage: {
          executionTime: 0,
        },
        metadata: {
          errorType: 'UnsupportedTaskType',
          processedAt: new Date().toISOString(),
        },
      };
    }

    // Validate task parameters
    const validation = this.capabilityManager!.validateTaskParameters(task.type, task.parameters);
    if (!validation.valid) {
      return {
        taskId: task.id,
        result: null,
        error: `Task parameter validation failed: ${validation.errors.join(', ')}`,
        usage: {
          executionTime: 0,
        },
        metadata: {
          errors: validation.errors,
          warnings: validation.warnings,
          processedAt: new Date().toISOString(),
        },
      };
    }

    // Check cost limit
    if (task.metadata.costLimit !== undefined) {
      const pricingInfo = this.capabilityManager!.getPricingInfo(task.type, task.parameters);
      if (pricingInfo.estimatedCost > task.metadata.costLimit) {
        return {
          taskId: task.id,
          result: null,
          error: `Estimated cost (${pricingInfo.estimatedCost}) exceeds limit (${task.metadata.costLimit})`,
          usage: {
            executionTime: 0,
          },
          metadata: {
            estimatedCost: pricingInfo.estimatedCost,
            costLimit: task.metadata.costLimit,
            processedAt: new Date().toISOString(),
          },
        };
      }
    }

    // Execute task
    try {
      console.log(`Starting task ${task.id} (type: ${task.type}, priority: ${task.metadata.priority})`);
      const result = await this.executor.executeCollaborationTask(task);
      console.log(`Task ${task.id} completed`);
      return result;
    } catch (error) {
      console.error(`Task ${task.id} execution failed:`, error);
      return {
        taskId: task.id,
        result: null,
        error: error instanceof Error ? error.message : 'Task execution failed',
        usage: {
          executionTime: 0,
        },
        metadata: {
          errorType: error instanceof Error ? error.constructor.name : 'UnknownError',
          stackTrace: error instanceof Error ? error.stack : undefined,
          processedAt: new Date().toISOString(),
        },
      };
    }
  }

  /**
   * Get plugin health status
   */
  getHealthStatus(): HealthStatus {
    if (!this.initialized || !this.adapter) {
      return {
        status: 'unhealthy',
        details: {
          gatewayConnected: false,
          lastHeartbeat: new Date(0),
          activeTasks: this.executor ? this.executor.getActiveTaskCount() : 0,
          errorRate: 1.0,
        },
      };
    }

    const adapterHealth = this.adapter.getHealthStatus();
    const activeTasks = this.executor ? this.executor.getActiveTaskCount() : 0;

    // If adapter is unhealthy, plugin is also unhealthy
    if (adapterHealth.status === 'unhealthy') {
      return {
        status: 'unhealthy',
        details: {
          ...adapterHealth.details,
          activeTasks,
        },
      };
    }

    // Check active task count
    const maxConcurrentTasks = this.config.capabilities.limits.maxConcurrentTasks;
    if (activeTasks >= maxConcurrentTasks) {
      return {
        status: 'degraded',
        details: {
          ...adapterHealth.details,
          activeTasks,
          errorRate: 0.5, // Assume 50% error rate
        },
      };
    }

    return {
      status: 'healthy',
      details: {
        ...adapterHealth.details,
        activeTasks,
        errorRate: 0.0,
      },
    };
  }

  /**
   * Shutdown the plugin
   */
  async shutdown(): Promise<void> {
    if (!this.initialized) {
      return;
    }

    console.log('Stopping OpenClaw plugin...');

    try {
      // Disconnect adapter
      if (this.adapter) {
        await this.adapter.disconnect();
      }

      // Clean up resources
      this.adapter = null;
      this.executor = null;
      this.capabilityManager = null;
      this.initialized = false;

      console.log('OpenClaw plugin stopped');
    } catch (error) {
      console.error('Error stopping OpenClaw plugin:', error);
      throw error;
    }
  }

  /**
   * Get configuration
   */
  getConfig(): OpenClawPluginConfig {
    return { ...this.config };
  }

  /**
   * Update configuration
   */
  updateConfig(config: Partial<OpenClawPluginConfig>): void {
    const newConfig = OpenClawPluginConfigSchema.parse({
      ...this.config,
      ...config,
    });
    
    this.config = newConfig;
    
    // Update capability manager configuration
    if (this.capabilityManager) {
      this.capabilityManager.updateConfig(newConfig);
    }
  }

  /**
   * Check if plugin is initialized
   */
  isInitialized(): boolean {
    return this.initialized;
  }

  /**
   * Get adapter connection status
   */
  isAdapterConnected(): boolean {
    return this.adapter?.isConnected() || false;
  }

  /**
   * Get active task count
   */
  getActiveTaskCount(): number {
    return this.executor?.getActiveTaskCount() || 0;
  }

  /**
   * Cancel a task
   */
  cancelTask(taskId: string): boolean {
    return this.executor?.cancelTask(taskId) || false;
  }

  /**
   * Clean up timeout tasks
   */
  cleanupTimeoutTasks(): number {
    return this.executor?.cleanupTimeoutTasks() || 0;
  }
}

/**
 * Factory function to create OpenClaw plugin instance
 */
export function createOpenClawPlugin(config: Partial<OpenClawPluginConfig> = {}): OpenClawPlugin {
  return new OpenClawPlugin(config);
}

/**
 * Default configuration
 */
export const defaultConfig: OpenClawPluginConfig = OpenClawPluginConfigSchema.parse({
  enabled: true,
  gateway: {
    url: 'http://localhost:18789',
    timeout: 30000,
    maxRetries: 3,
    defaultModel: 'anthropic/claude-opus-4-6',
    reconnectInterval: 5000,
  },
  capabilities: {
    enabled: ['text_generation', 'code_execution', 'summarization'],
    limits: {
      maxConcurrentTasks: 5,
      maxTokensPerTask: 4000,
      rateLimit: '10/minute',
    },
    pricing: {
      model: 'free',
    },
  },
  tasks: {
    defaultModel: 'anthropic/claude-opus-4-6',
    defaultTemperature: 0.7,
    maxExecutionTime: 300000,
    retryOnFailure: true,
    maxRetries: 2,
  },
});

/**
 * Validate configuration
 */
export function validateConfig(config: any): { valid: boolean; errors?: string[] } {
  try {
    OpenClawPluginConfigSchema.parse(config);
    return { valid: true };
  } catch (error: any) {
    return {
      valid: false,
      errors: error.errors?.map((err: any) => `${err.path.join('.')}: ${err.message}`) || [error.message],
    };
  }
}