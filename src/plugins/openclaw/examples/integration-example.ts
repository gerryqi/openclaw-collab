/**
 * OpenClaw Plugin Integration Example
 * 
 * This example demonstrates how to integrate OpenClaw plugin into a collaboration network node,
 * enabling the node to receive and execute AI tasks from the collaboration network.
 */

import { createOpenClawPlugin, OpenClawPlugin } from '../src';
import { CollaborationTask, CollaborationTaskResult, Capability } from '../src/types';

/**
 * Mock collaboration network node interface
 */
interface CollaborationNode {
  /**
   * Start the node
   */
  start(): Promise<void>;
  
  /**
   * Stop the node
   */
  stop(): Promise<void>;
  
  /**
   * Register capabilities to the network
   */
  registerCapabilities(capabilities: Capability[]): Promise<void>;
  
  /**
   * Set task handler
   */
  setTaskHandler(handler: (task: CollaborationTask) => Promise<CollaborationTaskResult>): void;
  
  /**
   * Get node health status
   */
  getHealthStatus(): any;
}

/**
 * Mock collaboration network node implementation
 */
class MockCollaborationNode implements CollaborationNode {
  private taskHandler: ((task: CollaborationTask) => Promise<CollaborationTaskResult>) | null = null;
  private capabilities: Capability[] = [];
  private isRunning = false;

  async start(): Promise<void> {
    console.log('🚀 Starting collaboration network node...');
    this.isRunning = true;
    console.log('✅ Collaboration network node started');
  }

  async stop(): Promise<void> {
    console.log('🛑 Stopping collaboration network node...');
    this.isRunning = false;
    console.log('✅ Collaboration network node stopped');
  }

  async registerCapabilities(capabilities: Capability[]): Promise<void> {
    this.capabilities = capabilities;
    console.log(`📋 Registering ${capabilities.length} capabilities to collaboration network:`);
    capabilities.forEach((cap, index) => {
      console.log(`   ${index + 1}. ${cap.name} (${cap.id})`);
    });
  }

  setTaskHandler(handler: (task: CollaborationTask) => Promise<CollaborationTaskResult>): void {
    this.taskHandler = handler;
    console.log('✅ Task handler set');
  }

  getHealthStatus(): any {
    return {
      status: this.isRunning ? 'healthy' : 'stopped',
      capabilities: this.capabilities.length,
      taskHandler: this.taskHandler ? 'configured' : 'not-configured',
    };
  }

  /**
   * Simulate receiving tasks from the network
   */
  async receiveTaskFromNetwork(task: CollaborationTask): Promise<CollaborationTaskResult> {
    if (!this.taskHandler) {
      throw new Error('Task handler not set');
    }
    
    console.log(`📥 Receiving task from network: ${task.id} (type: ${task.type})`);
    console.log(`   Requester: ${task.metadata.requester}`);
    console.log(`   Priority: ${task.metadata.priority}`);
    console.log(`   Timeout: ${task.metadata.timeout}ms`);
    
    return await this.taskHandler(task);
  }
}

/**
 * Collaboration network node integrated with OpenClaw plugin
 */
class OpenClawIntegratedNode {
  private collaborationNode: MockCollaborationNode;
  private openclawPlugin: OpenClawPlugin;

  constructor(config: any) {
    this.collaborationNode = new MockCollaborationNode();
    
    // Create OpenClaw plugin instance
    this.openclawPlugin = createOpenClawPlugin(config.plugins?.openclaw || {});
  }

  /**
   * Start the integrated node
   */
  async start(): Promise<void> {
    console.log('='.repeat(60));
    console.log('🚀 Starting OpenClaw integrated node');
    console.log('='.repeat(60));

    try {
      // 1. Start collaboration network node
      await this.collaborationNode.start();

      // 2. Initialize OpenClaw plugin
      console.log('\n🔌 Initializing OpenClaw plugin...');
      await this.openclawPlugin.initialize();
      console.log('✅ OpenClaw plugin initialization complete');

      // 3. Get plugin capabilities and register to network
      console.log('\n📋 Getting OpenClaw plugin capabilities...');
      const capabilities = this.openclawPlugin.getCapabilities();
      await this.collaborationNode.registerCapabilities(capabilities);

      // 4. Set task handler
      console.log('\n⚙️ Setting task handler...');
      this.collaborationNode.setTaskHandler(async (task) => {
        return await this.openclawPlugin.executeTask(task);
      });

      // 5. Start health monitoring
      this.startHealthMonitoring();

      console.log('\n' + '='.repeat(60));
      console.log('✅ OpenClaw integrated node startup complete');
      console.log('='.repeat(60));

    } catch (error) {
      console.error('❌ Failed to start node:', error);
      throw error;
    }
  }

  /**
   * Stop the integrated node
   */
  async stop(): Promise<void> {
    console.log('\n' + '='.repeat(60));
    console.log('🛑 Stopping OpenClaw integrated node');
    console.log('='.repeat(60));

    try {
      // 1. Stop health monitoring
      this.stopHealthMonitoring();

      // 2. Stop OpenClaw plugin
      console.log('\n🔌 Stopping OpenClaw plugin...');
      await this.openclawPlugin.shutdown();
      console.log('✅ OpenClaw plugin stopped');

      // 3. Stop collaboration network node
      console.log('\n🌐 Stopping collaboration network node...');
      await this.collaborationNode.stop();
      console.log('✅ Collaboration network node stopped');

      console.log('\n' + '='.repeat(60));
      console.log('✅ OpenClaw integrated node fully stopped');
      console.log('='.repeat(60));

    } catch (error) {
      console.error('❌ Failed to stop node:', error);
      throw error;
    }
  }

  /**
   * Get node status
   */
  getStatus(): any {
    const pluginHealth = this.openclawPlugin.getHealthStatus();
    const nodeHealth = this.collaborationNode.getHealthStatus();

    return {
      timestamp: new Date().toISOString(),
      plugin: {
        initialized: this.openclawPlugin.isInitialized(),
        adapterConnected: this.openclawPlugin.isAdapterConnected(),
        activeTasks: this.openclawPlugin.getActiveTaskCount(),
        health: pluginHealth,
      },
      collaborationNode: nodeHealth,
      config: {
        enabled: this.openclawPlugin.getConfig().enabled,
        capabilities: this.openclawPlugin.getCapabilities().length,
      },
    };
  }

  /**
   * Simulate receiving and processing network tasks
   */
  async simulateNetworkTask(task: CollaborationTask): Promise<CollaborationTaskResult> {
    console.log('\n' + '='.repeat(60));
    console.log('🧪 Simulating network task processing');
    console.log('='.repeat(60));

    console.log(`\n📨 Task details:`);
    console.log(`   ID: ${task.id}`);
    console.log(`   Type: ${task.type}`);
    console.log(`   Requester: ${task.metadata.requester}`);
    console.log(`   Priority: ${task.metadata.priority}`);
    console.log(`   Timeout: ${task.metadata.timeout}ms`);
    
    if (task.metadata.costLimit !== undefined) {
      console.log(`   Cost limit: ${task.metadata.costLimit}`);
    }

    console.log(`\n📊 Task parameters:`);
    Object.entries(task.parameters).forEach(([key, value]) => {
      if (typeof value === 'string' && value.length > 50) {
        console.log(`   ${key}: ${value.substring(0, 50)}...`);
      } else {
        console.log(`   ${key}: ${value}`);
      }
    });

    console.log('\n⚡ Starting task processing...');
    const startTime = Date.now();
    
    try {
      const result = await this.collaborationNode.receiveTaskFromNetwork(task);
      const endTime = Date.now();
      const duration = endTime - startTime;

      console.log(`\n✅ Task processing completed (${duration}ms):`);
      console.log(`   Task ID: ${result.taskId}`);
      console.log(`   Error: ${result.error || 'None'}`);
      console.log(`   Tokens used: ${result.usage.tokens || 0}`);
      console.log(`   Execution time: ${result.usage.executionTime}ms`);
      
      if (result.result?.content) {
        const content = result.result.content;
        console.log(`\n📝 Result content (first 200 characters):`);
        console.log('   ' + content.substring(0, 200) + (content.length > 200 ? '...' : ''));
      }

      return result;

    } catch (error) {
      console.error(`\n❌ Task processing failed:`, error);
      throw error;
    } finally {
      console.log('\n' + '='.repeat(60));
      console.log('🧪 Simulated task processing ended');
      console.log('='.repeat(60));
    }
  }

  /**
   * Start health monitoring
   */
  private startHealthMonitoring(): void {
    console.log('\n📊 Starting health monitoring...');
    
    // Check health status every 30 seconds
    const monitorInterval = setInterval(() => {
      const status = this.getStatus();
      
      console.log('\n📈 Health monitoring report:');
      console.log(`   Time: ${new Date().toLocaleTimeString()}`);
      console.log(`   Plugin status: ${status.plugin.health.status}`);
      console.log(`   Adapter connected: ${status.plugin.adapterConnected}`);
      console.log(`   Active tasks: ${status.plugin.activeTasks}`);
      console.log(`   Node status: ${status.collaborationNode.status}`);
      console.log(`   Registered capabilities: ${status.collaborationNode.capabilities}`);
      
      // Log warning if status is not healthy
      if (status.plugin.health.status !== 'healthy') {
        console.warn('⚠️  Plugin health status abnormal:', status.plugin.health);
      }
    }, 30000);

    // Save interval ID for cleanup
    (this as any)._monitorInterval = monitorInterval;
    
    console.log('✅ Health monitoring started (checking every 30 seconds)');
  }

  /**
   * Stop health monitoring
   */
  private stopHealthMonitoring(): void {
    const monitorInterval = (this as any)._monitorInterval;
    if (monitorInterval) {
      clearInterval(monitorInterval);
      console.log('✅ Health monitoring stopped');
    }
  }
}

/**
 * Example configuration
 */
const exampleConfig = {
  node: {
    id: 'did:openclaw:ed25519:example-node-001',
    privateKey: 'example-private-key',
    name: 'OpenClaw AI Example Node',
  },
  relay: {
    url: 'ws://localhost:8080',
    reconnectInterval: 30000,
    timeout: 60000,
  },
  plugins: {
    openclaw: {
      enabled: true,
      gateway: {
        url: 'http://localhost:18789',
        apiKey: process.env.OPENCLAW_API_KEY,
        timeout: 30000,
        maxRetries: 3,
        defaultModel: 'anthropic/claude-opus-4-6',
        reconnectInterval: 5000,
      },
      capabilities: {
        enabled: ['text_generation', 'code_execution', 'summarization'],
        limits: {
          maxConcurrentTasks: 3,
          maxTokensPerTask: 2000,
          rateLimit: '5/minute',
        },
        pricing: {
          model: 'free',
        },
      },
      tasks: {
        defaultModel: 'anthropic/claude-opus-4-6',
        defaultTemperature: 0.7,
        maxExecutionTime: 120000,
        retryOnFailure: true,
        maxRetries: 2,
      },
    },
  },
};

/**
 * Run integration example
 */
async function runIntegrationExample() {
  console.log('='.repeat(60));
  console.log('🚀 OpenClaw Plugin Integration Example');
  console.log('='.repeat(60));

  // Create integrated node
  const integratedNode = new OpenClawIntegratedNode(exampleConfig);

  try {
    // 1. Start node
    await integratedNode.start();

    // Wait 2 seconds for node to stabilize
    await new Promise(resolve => setTimeout(resolve, 2000));

    // 2. Get initial status
    console.log('\n📊 Initial node status:');
    const initialState = integratedNode.getStatus();
    console.log(JSON.stringify(initialState, null, 2));

    // 3. Simulate network tasks
    console.log('\n' + '='.repeat(60));
    console.log('🧪 Starting network task simulation');
    console.log('='.repeat(60));

    // Simulate text generation task
    const textTask: CollaborationTask = {
      id: 'network-task-001',
      type: 'text_generation',
      parameters: {
        prompt: 'Please explain what machine learning is and provide a simple example.',
        model: 'anthropic/claude-opus-4-6',
        temperature: 0.7,
        max_tokens: 300,
      },
      metadata: {
        requester: 'network-node-123',
        priority: 'medium' as const,
        timeout: 60000,
        costLimit: 10,
      },
    };

    await integratedNode.simulateNetworkTask(textTask);

    // Wait 1 second
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Simulate code execution task
    const codeTask: CollaborationTask = {
      id: 'network-task-002',
      type: 'code_execution',
      parameters: {
        code: 'function factorial(n) {\n  if (n <= 1) return 1;\n  return n * factorial(n - 1);\n}\n\nconsole.log(factorial(5));',
        language: 'javascript',
        model: 'anthropic/claude-opus-4-6',
        temperature: 0.2,
      },
      metadata: {
        requester: 'network-node-456',
        priority: 'high' as const,
        timeout: 30000,
      },
    };

    await integratedNode.simulateNetworkTask(codeTask);

    // Wait 1 second
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Simulate text summarization task
    const summaryTask: CollaborationTask = {
      id: 'network-task-003',
      type: 'summarization',
      parameters: {
        text: `Deep learning is a subfield of machine learning that uses algorithmic models called neural networks.
These neural networks are inspired by the structure of the human brain, consisting of interconnected nodes (neurons).
Deep learning models can automatically learn feature representations from data without manual feature engineering.
It has achieved breakthrough progress in fields such as image recognition, natural language processing, and speech recognition.
Common deep learning architectures include Convolutional Neural Networks (CNN), Recurrent Neural Networks (RNN), and Transformers.
Deep learning requires large amounts of data and computational resources, but its performance on many tasks surpasses traditional machine learning methods.`,
        model: 'anthropic/claude-opus-4-6',
        max_length: 100,
        temperature: 0.3,
      },
      metadata: {
        requester: 'network-node-789',
        priority: 'low' as const,
        timeout: 45000,
      },
    };

    await integratedNode.simulateNetworkTask(summaryTask);

    // 4. Get final status
    console.log('\n📊 Final node status:');
    const finalState = integratedNode.getStatus();
    console.log(JSON.stringify(finalState, null, 2));

    // 5. Stop node
    await new Promise(resolve => setTimeout(resolve, 2000));
    await integratedNode.stop();

    console.log('\n' + '='.repeat(60));
    console.log('✅ Integration example completed');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('\n❌ Integration example failed:', error);
    
    // Try to gracefully stop the node
    try {
      await integratedNode.stop();
    } catch (stopError) {
      console.error('Error stopping node:', stopError);
    }
    
    throw error;
  }
}

/**
 * Error handling example
 */
async function runErrorHandlingExample() {
  console.log('\n' + '='.repeat(60));
  console.log('🧪 Error Handling Example');
  console.log('='.repeat(60));

  // Create node with invalid configuration
  const errorConfig = {
    ...exampleConfig,
    plugins: {
      openclaw: {
        ...exampleConfig.plugins.openclaw,
        gateway: {
          ...exampleConfig.plugins.openclaw.gateway,
          url: 'http://invalid-gateway:9999', // Invalid gateway address
          timeout: 5000, // Very short timeout
        },
      },
    },
  };

  const errorNode = new OpenClawIntegratedNode(errorConfig);

  try {
    console.log('\nAttempting to start node with invalid configuration...');
    await errorNode.start();
    console.log('❌ Expected to fail, but succeeded');
  } catch (error) {
    console.log('✅ Expected startup failure:');
    console.log(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // Create normal node but execute invalid tasks
  const validNode = new OpenClawIntegratedNode(exampleConfig);

  try {
    console.log('\nStarting normal node...');
    await validNode.start();
    
    // Wait for plugin initialization
    await new Promise(resolve => setTimeout(resolve, 1000));

    // Execute invalid task type
    console.log('\nExecuting invalid task type...');
    const invalidTask: CollaborationTask = {
      id: 'error-task-001',
      type: 'invalid_capability',
      parameters: {
        some_param: 'value',
      },
      metadata: {
        requester: 'test-client',
        priority: 'medium' as const,
        timeout: 10000,
      },
    };

    const invalidResult = await validNode.simulateNetworkTask(invalidTask);
    console.log('✅ Invalid task type handled correctly:');
    console.log(`   Error: ${invalidResult.error}`);
    console.log(`   Error type: ${invalidResult.metadata?.errorType}`);

    // Execute task with missing parameters
    console.log('\nExecuting task with missing parameters...');
    const missingParamTask: CollaborationTask = {
      id: 'error-task-002',
      type: 'text_generation',
      parameters: {
        // Missing required prompt parameter
        model: 'anthropic/claude-opus-4-6',
      },
      metadata: {
        requester: 'test-client',
        priority: 'medium' as const,
        timeout: 10000,
      },
    };

    const missingParamResult = await validNode.simulateNetworkTask(missingParamTask);
    console.log('✅ Task with missing parameters handled correctly:');
    console.log(`   Error: ${missingParamResult.error}`);

    // Stop node
    await validNode.stop();

  } catch (error) {
    console.error('❌ Error handling example failed:', error);
    
    // Try to gracefully stop the node
    try {
      await validNode.stop();
    } catch (stopError) {
      console.error('Error stopping node:', stopError);
    }
  }

  console.log('\n' + '='.repeat(60));
  console.log('✅ Error handling example completed');
  console.log('='.repeat(60));
}

/**
 * Main function
 */
async function main() {
  console.log('='.repeat(60));
  console.log('🚀 OpenClaw Plugin Integration Example');
  console.log('='.repeat(60));

  try {
    // Run integration example
    await runIntegrationExample();
    
    // Run error handling example
    await runErrorHandlingExample();

    console.log('\n' + '='.repeat(60));
    console.log('✅ All integration examples completed');
    console.log('='.repeat(60));

  } catch (error) {
    console.error('\n❌ Integration example failed:', error);
    throw error;
  }
}

// Export functions
export {
  OpenClawIntegratedNode,
  runIntegrationExample,
  runErrorHandlingExample,
  main,
};

// If this file is run directly, execute main function
if (require.main === module) {
  main().catch(console.error);
}
