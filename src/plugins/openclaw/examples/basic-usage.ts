/**
 * OpenClaw Plugin Basic Usage Example
 * 
 * This example demonstrates how to:
 * 1. Create and configure OpenClaw plugin
 * 2. Initialize plugin and connect to OpenClaw gateway
 * 3. Execute different types of AI tasks
 * 4. Monitor plugin health status
 * 5. Gracefully stop the plugin
 */

import { createOpenClawPlugin } from '../src';

/**
 * Basic usage example
 */
async function basicUsageExample() {
  console.log('=== OpenClaw Plugin Basic Usage Example ===\n');

  // 1. Create plugin instance
  console.log('1. Creating OpenClaw plugin instance...');
  const plugin = createOpenClawPlugin({
    enabled: true,
    gateway: {
      url: 'http://localhost:18789', // OpenClaw gateway address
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
  });

  try {
    // 2. Initialize plugin
    console.log('2. Initializing plugin...');
    await plugin.initialize();
    console.log('✅ Plugin initialization successful\n');

    // 3. Get plugin information
    console.log('3. Plugin information:');
    console.log(`   - Name: ${plugin.getName()}`);
    console.log(`   - Version: ${plugin.getVersion()}`);
    console.log(`   - Initialized: ${plugin.isInitialized()}`);
    console.log(`   - Adapter connected: ${plugin.isAdapterConnected()}\n`);

    // 4. Get supported capabilities
    console.log('4. Supported capabilities:');
    const capabilities = plugin.getCapabilities();
    capabilities.forEach((cap, index) => {
      console.log(`   ${index + 1}. ${cap.name} (${cap.id})`);
      console.log(`      Description: ${cap.description}`);
      console.log(`      Parameters: ${Object.keys(cap.parameters).join(', ')}`);
    });
    console.log();

    // 5. Get health status
    console.log('5. Plugin health status:');
    const health = plugin.getHealthStatus();
    console.log(`   - Status: ${health.status}`);
    console.log(`   - Gateway connected: ${health.details.gatewayConnected}`);
    console.log(`   - Active tasks: ${health.details.activeTasks}`);
    console.log(`   - Error rate: ${health.details.errorRate}`);
    console.log(`   - Last heartbeat: ${health.details.lastHeartbeat.toISOString()}\n`);

    // 6. Execute text generation task
    console.log('6. Executing text generation task...');
    const textGenerationTask = {
      id: 'task-text-gen-001',
      type: 'text_generation',
      parameters: {
        prompt: 'Please write a short paragraph about the future development of artificial intelligence, about 100 words.',
        model: 'anthropic/claude-opus-4-6',
        temperature: 0.7,
        max_tokens: 200,
      },
      metadata: {
        requester: 'example-client',
        priority: 'medium' as const,
        timeout: 60000,
      },
    };

    const textResult = await plugin.executeTask(textGenerationTask);
    console.log('✅ Text generation task completed');
    console.log(`   - Task ID: ${textResult.taskId}`);
    console.log(`   - Error: ${textResult.error || 'None'}`);
    console.log(`   - Tokens used: ${textResult.usage.tokens || 0}`);
    console.log(`   - Execution time: ${textResult.usage.executionTime}ms`);
    if (textResult.result?.content) {
      console.log(`   - Result preview: ${textResult.result.content.substring(0, 100)}...\n`);
    }

    // 7. Execute code execution task
    console.log('7. Executing code execution task...');
    const codeExecutionTask = {
      id: 'task-code-exec-001',
      type: 'code_execution',
      parameters: {
        code: 'def fibonacci(n):\n    if n <= 1:\n        return n\n    return fibonacci(n-1) + fibonacci(n-2)\n\nprint(fibonacci(10))',
        language: 'python',
        model: 'anthropic/claude-opus-4-6',
        temperature: 0.2,
      },
      metadata: {
        requester: 'example-client',
        priority: 'medium' as const,
        timeout: 60000,
      },
    };

    const codeResult = await plugin.executeTask(codeExecutionTask);
    console.log('✅ Code execution task completed');
    console.log(`   - Task ID: ${codeResult.taskId}`);
    console.log(`   - Error: ${codeResult.error || 'None'}`);
    console.log(`   - Tokens used: ${codeResult.usage.tokens || 0}`);
    console.log(`   - Execution time: ${codeResult.usage.executionTime}ms`);
    if (codeResult.result?.content) {
      console.log(`   - Result preview: ${codeResult.result.content.substring(0, 100)}...\n`);
    }

    // 8. Execute text summarization task
    console.log('8. Executing text summarization task...');
    const longText = `Artificial Intelligence (AI) is a branch of computer science that aims to create machines capable of performing tasks that typically require human intelligence.
These tasks include learning, reasoning, problem-solving, perception, and language understanding. AI can be divided into two categories: weak AI and strong AI.
Weak AI refers to systems designed for specific tasks, such as speech recognition or image classification. Strong AI refers to systems with general cognitive abilities comparable to or surpassing human intelligence.
In recent years, advances in machine learning techniques such as deep learning have driven rapid development in AI, making it widely applicable in various fields including healthcare, finance, and transportation.
However, the development of AI also brings ethical and social issues, such as employment impact, privacy concerns, and algorithmic bias.`;

    const summarizationTask = {
      id: 'task-summary-001',
      type: 'summarization',
      parameters: {
        text: longText,
        model: 'anthropic/claude-opus-4-6',
        max_length: 100,
        temperature: 0.3,
      },
      metadata: {
        requester: 'example-client',
        priority: 'low' as const,
        timeout: 60000,
      },
    };

    const summaryResult = await plugin.executeTask(summarizationTask);
    console.log('✅ Text summarization task completed');
    console.log(`   - Task ID: ${summaryResult.taskId}`);
    console.log(`   - Error: ${summaryResult.error || 'None'}`);
    console.log(`   - Tokens used: ${summaryResult.usage.tokens || 0}`);
    console.log(`   - Execution time: ${summaryResult.usage.executionTime}ms`);
    if (summaryResult.result?.content) {
      console.log(`   - Summary result: ${summaryResult.result.content}\n`);
    }

    // 9. Check health status again
    console.log('9. Health status after task execution:');
    const finalHealth = plugin.getHealthStatus();
    console.log(`   - Status: ${finalHealth.status}`);
    console.log(`   - Active tasks: ${finalHealth.details.activeTasks}`);
    console.log(`   - Error rate: ${finalHealth.details.errorRate}\n`);

    // 10. Get configuration
    console.log('10. Current plugin configuration:');
    const config = plugin.getConfig();
    console.log(`   - Enabled: ${config.enabled}`);
    console.log(`   - Gateway URL: ${config.gateway.url}`);
    console.log(`   - Default model: ${config.gateway.defaultModel}`);
    console.log(`   - Enabled capabilities: ${config.capabilities.enabled.length}`);
    console.log(`   - Max concurrent tasks: ${config.capabilities.limits.maxConcurrentTasks}\n`);

    console.log('✅ All example tasks completed!\n');

  } catch (error) {
    console.error('❌ Example execution failed:', error);
  } finally {
    // 11. Stop plugin
    console.log('11. Stopping plugin...');
    try {
      await plugin.shutdown();
      console.log('✅ Plugin successfully stopped');
    } catch (error) {
      console.error('❌ Error stopping plugin:', error);
    }
  }

  console.log('\n=== Example ended ===');
}

/**
 * Error handling example
 */
async function errorHandlingExample() {
  console.log('\n=== Error Handling Example ===\n');

  // Create plugin with invalid configuration
  const plugin = createOpenClawPlugin({
    gateway: {
      url: 'http://invalid-url:9999', // Invalid URL
      timeout: 5000, // Very short timeout
      maxRetries: 3,
      defaultModel: 'anthropic/claude-opus-4-6',
      reconnectInterval: 5000,
    },
  });

  try {
    console.log('1. Attempting to initialize plugin with invalid configuration...');
    await plugin.initialize();
    console.log('❌ Expected to fail, but succeeded');
  } catch (error) {
    console.log('✅ Expected initialization failure:');
    console.log(`   Error: ${error instanceof Error ? error.message : error}`);
  }

  // Create normal plugin but execute invalid tasks
  const validPlugin = createOpenClawPlugin({
    gateway: {
      url: 'http://localhost:18789',
      timeout: 30000,
      maxRetries: 3,
      defaultModel: 'anthropic/claude-opus-4-6',
      reconnectInterval: 5000,
    },
  });

  try {
    await validPlugin.initialize();
    
    console.log('\n2. Executing invalid task type...');
    const invalidTask = {
      id: 'task-invalid-001',
      type: 'invalid_capability', // Invalid capability type
      parameters: {
        some_param: 'value',
      },
      metadata: {
        requester: 'test',
        priority: 'medium' as const,
        timeout: 10000,
      },
    };

    const result = await validPlugin.executeTask(invalidTask);
    console.log('✅ Invalid task handled correctly:');
    console.log(`   Error: ${result.error}`);
    console.log(`   Error type: ${result.metadata?.errorType}`);

    console.log('\n3. Executing task with missing required parameters...');
    const missingParamTask = {
      id: 'task-missing-param-001',
      type: 'text_generation',
      parameters: {
        // Missing required prompt parameter
        model: 'anthropic/claude-opus-4-6',
      },
      metadata: {
        requester: 'test',
        priority: 'medium' as const,
        timeout: 10000,
      },
    };

    const missingParamResult = await validPlugin.executeTask(missingParamTask);
    console.log('✅ Task with missing parameters handled correctly:');
    console.log(`   Error: ${missingParamResult.error}`);

  } catch (error) {
    console.error('❌ Error handling example failed:', error);
  } finally {
    try {
      await validPlugin.shutdown();
    } catch (error) {
      // Ignore shutdown errors
    }
  }

  console.log('\n=== Error handling example ended ===');
}

/**
 * Configuration management example
 */
async function configManagementExample() {
  console.log('\n=== Configuration Management Example ===\n');

  const plugin = createOpenClawPlugin();

  console.log('1. Default configuration:');
  const defaultConfig = plugin.getConfig();
  console.log(`   - Enabled: ${defaultConfig.enabled}`);
  console.log(`   - Default model: ${defaultConfig.gateway.defaultModel}`);
  console.log(`   - Enabled capabilities: ${defaultConfig.capabilities.enabled.join(', ')}\n`);

  console.log('2. Updating configuration...');
  plugin.updateConfig({
    capabilities: {
      enabled: ['text_generation', 'translation'], // Only enable two capabilities
      limits: {
        maxConcurrentTasks: 2, // Reduce concurrent tasks
        maxTokensPerTask: 2000,
        rateLimit: '5/minute',
      },
      pricing: {
        model: 'free',
      },
    },
    tasks: {
      defaultModel: 'anthropic/claude-opus-4-6',
      defaultTemperature: 0.5, // Adjust default temperature
      maxExecutionTime: 120000,
      retryOnFailure: true,
      maxRetries: 2,
    },
  });

  const updatedConfig = plugin.getConfig();
  console.log('✅ Configuration updated:');
  console.log(`   - Enabled capabilities: ${updatedConfig.capabilities.enabled.join(', ')}`);
  console.log(`   - Max concurrent tasks: ${updatedConfig.capabilities.limits.maxConcurrentTasks}`);
  console.log(`   - Default temperature: ${updatedConfig.tasks.defaultTemperature}\n`);

  console.log('3. Checking plugin status:');
  console.log(`   - Initialized: ${plugin.isInitialized()}`);
  console.log(`   - Adapter connected: ${plugin.isAdapterConnected()}`);

  console.log('\n=== Configuration management example ended ===');
}

/**
 * Main function
 */
async function main() {
  console.log('Starting OpenClaw plugin examples...\n');

  // Run basic usage example
  await basicUsageExample();

  // Run error handling example
  await errorHandlingExample();

  // Run configuration management example
  await configManagementExample();

  console.log('\nAll examples completed!');
}

// Run main function
if (require.main === module) {
  main().catch(console.error);
}

export {
  basicUsageExample,
  errorHandlingExample,
  configManagementExample,
  main,
};