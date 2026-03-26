import { OpenClawAdapter } from './openclaw-adapter';
import {
  CollaborationTask,
  CollaborationTaskResult,
  OpenClawTask,
  OpenClawResult,
  ValidationResult,
} from './types';

/**
 * Task type mapping
 */
const TASK_TYPE_MAPPING: Record<string, string> = {
  // Collaboration network task types -> OpenClaw task types
  'text_generation': 'text_generation',
  'code_execution': 'code_execution',
  'web_search': 'web_search',
  'summarization': 'text_generation',
  'translation': 'text_generation',
  'code_review': 'text_generation',
  'data_analysis': 'text_generation',
  'question_answering': 'text_generation',
};

/**
 * Task parameter transformers
 */
const TASK_PARAMETER_TRANSFORMERS: Record<string, (params: any) => any> = {
  text_generation: (params) => ({
    prompt: params.prompt || params.text || params.input,
    model: params.model,
    temperature: params.temperature || 0.7,
    maxTokens: params.max_tokens || params.maxTokens || 2000,
    thinkingLevel: params.thinking_level || params.thinkingLevel || 'medium',
  }),
  
  code_execution: (params) => ({
    prompt: `Please execute the following ${params.language || 'code'}:\n\n${params.code}\n\nPlease provide the execution result.`,
    model: params.model,
    temperature: params.temperature || 0.2,
    maxTokens: params.max_tokens || params.maxTokens || 1000,
    thinkingLevel: params.thinking_level || params.thinkingLevel || 'high',
    parameters: {
      language: params.language,
      code: params.code,
    },
  }),
  
  web_search: (params) => ({
    prompt: `Please search for the following information: ${params.query}\n\nPlease provide a summary of search results.`,
    model: params.model,
    temperature: params.temperature || 0.5,
    maxTokens: params.max_tokens || params.maxTokens || 1500,
    thinkingLevel: params.thinking_level || params.thinkingLevel || 'medium',
    tools: ['web_search'],
    parameters: {
      query: params.query,
    },
  }),
  
  summarization: (params) => ({
    prompt: `Please summarize the following content:\n\n${params.text}\n\nPlease provide a concise summary.`,
    model: params.model,
    temperature: params.temperature || 0.3,
    maxTokens: params.max_tokens || params.maxTokens || 500,
    thinkingLevel: params.thinking_level || params.thinkingLevel || 'low',
  }),
  
  translation: (params) => ({
    prompt: `Please translate the following ${params.source_lang || 'text'} to ${params.target_lang || 'Chinese'}:\n\n${params.text}\n\nPlease provide the translation result.`,
    model: params.model,
    temperature: params.temperature || 0.3,
    maxTokens: params.max_tokens || params.maxTokens || 1000,
    thinkingLevel: params.thinking_level || params.thinkingLevel || 'low',
  }),
};

/**
 * Task Executor
 * Responsible for converting collaboration network tasks to OpenClaw tasks and executing them
 */
export class TaskExecutor {
  private activeTasks = new Map<string, {
    task: CollaborationTask;
    startTime: number;
    timeout: NodeJS.Timeout;
  }>();

  constructor(private adapter: OpenClawAdapter) {}

  /**
   * Execute collaboration network task
   */
  async executeCollaborationTask(task: CollaborationTask): Promise<CollaborationTaskResult> {
    const startTime = Date.now();
    const taskId = task.id;

    try {
      // Validate task
      const validation = this.validateTask(task);
      if (!validation.valid) {
        return this.createErrorResult(taskId, `Task validation failed: ${validation.errors.join(', ')}`, startTime);
      }

      // Transform task format
      const openclawTask = this.transformTaskFormat(task);
      
      // Register task timeout
      const timeout = setTimeout(() => {
        this.activeTasks.delete(taskId);
        // Timeout handling logic
      }, task.metadata.timeout || 300000);

      this.activeTasks.set(taskId, {
        task,
        startTime,
        timeout,
      });

      // Execute OpenClaw task
      const result = await this.adapter.executeTask(openclawTask);
      
      // Clean up task
      this.activeTasks.delete(taskId);
      clearTimeout(timeout);

      // Transform result format
      return this.transformResultFormat(taskId, result, startTime);

    } catch (error) {
      // Clean up task
      const taskInfo = this.activeTasks.get(taskId);
      if (taskInfo) {
        clearTimeout(taskInfo.timeout);
        this.activeTasks.delete(taskId);
      }

      return this.createErrorResult(
        taskId,
        error instanceof Error ? error.message : 'Unknown error',
        startTime,
        error
      );
    }
  }

  /**
   * Validate task
   */
  validateTask(task: CollaborationTask): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // Check if task type is supported
    if (!TASK_TYPE_MAPPING[task.type]) {
      errors.push(`Unsupported task type: ${task.type}`);
    }

    // Check required parameters
    const requiredParams = this.getRequiredParameters(task.type);
    for (const param of requiredParams) {
      if (!task.parameters[param]) {
        errors.push(`Missing required parameter: ${param}`);
      }
    }

    // Check parameter types
    for (const [key, value] of Object.entries(task.parameters)) {
      const validation = this.validateParameter(key, value, task.type);
      if (!validation.valid) {
        errors.push(...validation.errors);
      }
      if (validation.warnings.length > 0) {
        warnings.push(...validation.warnings);
      }
    }

    // Check timeout settings
    if (task.metadata.timeout && task.metadata.timeout > 600000) {
      warnings.push('Task timeout is too long (over 10 minutes)');
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Transform task format
   */
  transformTaskFormat(task: CollaborationTask): OpenClawTask {
    const openclawTaskType = TASK_TYPE_MAPPING[task.type] || 'text_generation';
    
    // Get corresponding transformer, ensure there's always a value
    const transformerKey = task.type in TASK_PARAMETER_TRANSFORMERS ? task.type : 'text_generation';
    const transformer = TASK_PARAMETER_TRANSFORMERS[transformerKey]!; // Use non-null assertion since we know it exists
    
    const baseParams = transformer(task.parameters);
    
    return {
      type: openclawTaskType,
      prompt: baseParams.prompt,
      model: baseParams.model || task.parameters.model,
      temperature: baseParams.temperature,
      maxTokens: baseParams.maxTokens,
      thinkingLevel: baseParams.thinkingLevel,
      tools: baseParams.tools,
      parameters: {
        ...baseParams.parameters,
        originalTaskType: task.type,
        taskId: task.id,
        requester: task.metadata.requester,
        priority: task.metadata.priority,
      },
    };
  }

  /**
   * Transform result format
   */
  transformResultFormat(taskId: string, result: OpenClawResult, startTime: number): CollaborationTaskResult {
    const executionTime = Date.now() - startTime;
    
    // Calculate cost (simplified implementation)
    const estimatedCost = this.calculateCost(result);
    
    return {
      taskId,
      result: {
        content: result.content,
        model: result.model,
        thinking: result.metadata?.thinking,
        toolsUsed: result.metadata?.toolsUsed,
      },
      error: result.error,
      usage: {
        credits: estimatedCost,
        tokens: result.usage.tokens,
        executionTime,
      },
      metadata: {
        ...result.metadata,
        adapterVersion: '1.0.0',
        processedAt: new Date().toISOString(),
      },
    };
  }

  /**
   * Create error result
   */
  private createErrorResult(
    taskId: string,
    errorMessage: string,
    startTime: number,
    originalError?: any
  ): CollaborationTaskResult {
    const executionTime = Date.now() - startTime;
    
    return {
      taskId,
      result: null,
      error: errorMessage,
      usage: {
        credits: 0,
        tokens: 0,
        executionTime,
      },
      metadata: {
        errorType: originalError?.constructor?.name || 'UnknownError',
        stackTrace: originalError?.stack,
        processedAt: new Date().toISOString(),
      },
    };
  }

  /**
   * Get required parameters
   */
  private getRequiredParameters(taskType: string): string[] {
    const requiredParams: Record<string, string[]> = {
      text_generation: ['prompt', 'text', 'input'],
      code_execution: ['code'],
      web_search: ['query'],
      summarization: ['text'],
      translation: ['text'],
    };
    
    return requiredParams[taskType] || ['prompt', 'text', 'input'];
  }

  /**
   * Validate parameter
   */
  private validateParameter(key: string, value: any, taskType: string): ValidationResult {
    const errors: string[] = [];
    const warnings: string[] = [];

    // General parameter validation
    switch (key) {
      case 'model':
        if (typeof value !== 'string') {
          errors.push(`Parameter ${key} must be a string`);
        }
        break;
        
      case 'temperature':
        if (typeof value !== 'number' || value < 0 || value > 2) {
          errors.push(`Parameter ${key} must be a number between 0 and 2`);
        }
        break;
        
      case 'max_tokens':
      case 'maxTokens':
        if (typeof value !== 'number' || value < 1 || value > 10000) {
          errors.push(`Parameter ${key} must be a number between 1 and 10000`);
        }
        break;
        
      case 'prompt':
      case 'text':
      case 'input':
      case 'code':
      case 'query':
        if (typeof value !== 'string' || value.trim().length === 0) {
          errors.push(`Parameter ${key} cannot be empty`);
        }
        if (value.length > 10000) {
          warnings.push(`Parameter ${key} is too long and may be truncated`);
        }
        break;
        
      case 'language':
        if (typeof value !== 'string') {
          errors.push(`Parameter ${key} must be a string`);
        }
        const supportedLanguages = ['python', 'javascript', 'typescript', 'java', 'go', 'rust'];
        if (!supportedLanguages.includes(value.toLowerCase())) {
          warnings.push(`Language ${value} may not be fully supported`);
        }
        break;
    }

    // Task-specific parameter validation
    if (taskType === 'code_execution' && key === 'code') {
      if (typeof value !== 'string' || value.length > 5000) {
        warnings.push('Code is too long and may affect execution performance');
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Calculate task cost
   */
  private calculateCost(result: OpenClawResult): number {
    // Simplified cost calculation: 1 credit per 1000 tokens
    const tokens = result.usage.tokens;
    return Math.ceil(tokens / 1000);
  }

  /**
   * Get active task count
   */
  getActiveTaskCount(): number {
    return this.activeTasks.size;
  }

  /**
   * Cancel task
   */
  cancelTask(taskId: string): boolean {
    const taskInfo = this.activeTasks.get(taskId);
    if (taskInfo) {
      clearTimeout(taskInfo.timeout);
      this.activeTasks.delete(taskId);
      return true;
    }
    return false;
  }

  /**
   * Clean up timeout tasks
   */
  cleanupTimeoutTasks(): number {
    const now = Date.now();
    let cleaned = 0;
    
    for (const [taskId, taskInfo] of this.activeTasks.entries()) {
      const elapsed = now - taskInfo.startTime;
      const timeout = taskInfo.task.metadata.timeout || 300000;
      
      if (elapsed > timeout) {
        clearTimeout(taskInfo.timeout);
        this.activeTasks.delete(taskId);
        cleaned++;
      }
    }
    
    return cleaned;
  }
}