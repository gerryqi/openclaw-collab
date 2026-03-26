import {
  Capability,
  ValidationResult,
  PricingInfo,
  OpenClawPluginConfig,
} from './types';

/**
 * Capability Manager
 * Manages capabilities supported by OpenClaw node, including capability discovery, validation, and pricing
 */
export class CapabilityManager {
  private capabilities: Capability[] = [];
  private enabledCapabilities: Set<string> = new Set();

  constructor(private config: OpenClawPluginConfig) {
    this.initializeCapabilities();
    this.updateEnabledCapabilities();
  }

  /**
   * Initialize list of supported capabilities
   */
  private initializeCapabilities(): void {
    this.capabilities = [
      {
        id: 'text_generation',
        name: 'Text Generation',
        description: 'Generate text content using AI models, supports multiple models and parameter configurations',
        parameters: {
          prompt: 'string',
          model: 'string',
          temperature: 'number',
          max_tokens: 'number',
          thinking_level: 'string',
        },
        constraints: {
          maxTokens: this.config.capabilities.limits.maxTokensPerTask,
          rateLimit: this.config.capabilities.limits.rateLimit,
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.001, // 0.001 credit per token
          costPerRequest: 0.1, // 0.1 credit per request
        },
      },
      {
        id: 'code_execution',
        name: 'Code Execution',
        description: 'Execute code and provide execution results, supports multiple programming languages',
        parameters: {
          code: 'string',
          language: 'string',
          model: 'string',
          temperature: 'number',
        },
        constraints: {
          maxTokens: 1000,
          supportedLanguages: ['python', 'javascript', 'typescript', 'java', 'go', 'rust', 'c', 'cpp'],
          rateLimit: '5/minute',
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.002, // Code execution costs slightly higher
          costPerRequest: 0.2,
        },
      },
      {
        id: 'web_search',
        name: 'Web Search',
        description: 'Search web information and return summary results',
        parameters: {
          query: 'string',
          model: 'string',
          max_results: 'number',
        },
        constraints: {
          maxTokens: 1500,
          rateLimit: '3/minute', // Web search has stricter rate limits
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.0015,
          costPerRequest: 0.15,
        },
      },
      {
        id: 'summarization',
        name: 'Text Summarization',
        description: 'Summarize long text and extract key information',
        parameters: {
          text: 'string',
          model: 'string',
          max_length: 'number',
          temperature: 'number',
        },
        constraints: {
          maxTokens: 500,
          rateLimit: '10/minute',
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.0008,
          costPerRequest: 0.08,
        },
      },
      {
        id: 'translation',
        name: 'Text Translation',
        description: 'Translate text from one language to another',
        parameters: {
          text: 'string',
          source_lang: 'string',
          target_lang: 'string',
          model: 'string',
          temperature: 'number',
        },
        constraints: {
          maxTokens: 1000,
          rateLimit: '10/minute',
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.0009,
          costPerRequest: 0.09,
        },
      },
      {
        id: 'code_review',
        name: 'Code Review',
        description: 'Review code quality and provide improvement suggestions',
        parameters: {
          code: 'string',
          language: 'string',
          model: 'string',
          focus_areas: 'string[]',
        },
        constraints: {
          maxTokens: 2000,
          supportedLanguages: ['python', 'javascript', 'typescript', 'java', 'go', 'rust'],
          rateLimit: '5/minute',
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.0025,
          costPerRequest: 0.25,
        },
      },
      {
        id: 'data_analysis',
        name: 'Data Analysis',
        description: 'Analyze data and provide insights',
        parameters: {
          data: 'string',
          analysis_type: 'string',
          model: 'string',
          format: 'string',
        },
        constraints: {
          maxTokens: 3000,
          rateLimit: '3/minute',
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.003,
          costPerRequest: 0.3,
        },
      },
      {
        id: 'question_answering',
        name: 'Question Answering',
        description: 'Answer user questions',
        parameters: {
          question: 'string',
          context: 'string',
          model: 'string',
          temperature: 'number',
        },
        constraints: {
          maxTokens: 1000,
          rateLimit: '15/minute',
        },
        pricing: {
          model: this.config.capabilities.pricing.model,
          costPerToken: 0.001,
          costPerRequest: 0.1,
        },
      },
    ];
  }

  /**
   * Update list of enabled capabilities
   */
  private updateEnabledCapabilities(): void {
    this.enabledCapabilities = new Set(this.config.capabilities.enabled);
  }

  /**
   * Get all supported capabilities
   */
  getCapabilities(): Capability[] {
    return this.capabilities.filter(cap => this.enabledCapabilities.has(cap.id));
  }

  /**
   * Get specific capability
   */
  getCapability(capabilityId: string): Capability | undefined {
    return this.capabilities.find(cap => cap.id === capabilityId && this.enabledCapabilities.has(cap.id));
  }

  /**
   * Validate if task parameters meet capability requirements
   */
  validateTaskParameters(capabilityId: string, parameters: Record<string, any>): ValidationResult {
    const capability = this.getCapability(capabilityId);
    if (!capability) {
      return {
        valid: false,
        errors: [`Capability ${capabilityId} does not exist or is not enabled`],
        warnings: [],
      };
    }

    const errors: string[] = [];
    const warnings: string[] = [];

    // Check required parameters
    for (const [paramName, paramType] of Object.entries(capability.parameters)) {
      if (!(paramName in parameters)) {
        errors.push(`Missing required parameter: ${paramName}`);
        continue;
      }

      // Validate parameter type
      const value = parameters[paramName];
      const typeError = this.validateParameterType(paramName, value, paramType);
      if (typeError) {
        errors.push(typeError);
      }
    }

    // Check constraints
    if (capability.constraints.maxTokens) {
      const estimatedTokens = this.estimateTokenCount(parameters, capabilityId);
      if (estimatedTokens > capability.constraints.maxTokens) {
        errors.push(`Estimated token count (${estimatedTokens}) exceeds limit (${capability.constraints.maxTokens})`);
      } else if (estimatedTokens > capability.constraints.maxTokens * 0.8) {
        warnings.push(`Estimated token count approaching limit: ${estimatedTokens}/${capability.constraints.maxTokens}`);
      }
    }

    // Check language support
    if (capability.constraints.supportedLanguages && parameters.language) {
      const language = parameters.language.toLowerCase();
      if (!capability.constraints.supportedLanguages.includes(language)) {
        warnings.push(`Language ${language} may not be fully supported, supported languages: ${capability.constraints.supportedLanguages.join(', ')}`);
      }
    }

    return {
      valid: errors.length === 0,
      errors,
      warnings,
    };
  }

  /**
   * Validate parameter type
   */
  private validateParameterType(paramName: string, value: any, expectedType: string): string | null {
    if (expectedType.endsWith('[]')) {
      // Array type
      const elementType = expectedType.slice(0, -2);
      if (!Array.isArray(value)) {
        return `Parameter ${paramName} must be an array`;
      }
      
      for (const element of value) {
        const error = this.validateParameterType(`${paramName}[element]`, element, elementType);
        if (error) {
          return error;
        }
      }
      return null;
    }

    switch (expectedType) {
      case 'string':
        if (typeof value !== 'string') {
          return `Parameter ${paramName} must be a string`;
        }
        if (value.trim().length === 0) {
          return `Parameter ${paramName} cannot be empty`;
        }
        break;
        
      case 'number':
        if (typeof value !== 'number' || isNaN(value)) {
          return `Parameter ${paramName} must be a number`;
        }
        break;
        
      case 'boolean':
        if (typeof value !== 'boolean') {
          return `Parameter ${paramName} must be a boolean`;
        }
        break;
        
      case 'object':
        if (typeof value !== 'object' || value === null || Array.isArray(value)) {
          return `Parameter ${paramName} must be an object`;
        }
        break;
    }
    
    return null;
  }

  /**
   * Estimate token count
   */
  private estimateTokenCount(parameters: Record<string, any>, capabilityId: string): number {
    let totalTokens = 0;
    
    // Simple estimation: approximately 0.25 tokens per character
    for (const [, value] of Object.entries(parameters)) {
      if (typeof value === 'string') {
        totalTokens += Math.ceil(value.length * 0.25);
      } else if (typeof value === 'number') {
        totalTokens += 1;
      } else if (Array.isArray(value)) {
        totalTokens += value.length * 2;
      } else if (typeof value === 'object' && value !== null) {
        totalTokens += Object.keys(value).length * 3;
      }
    }
    
    // Adjust based on capability type
    const capabilityMultipliers: Record<string, number> = {
      text_generation: 1.2,
      code_execution: 1.5,
      web_search: 1.3,
      summarization: 1.1,
      translation: 1.2,
      code_review: 1.4,
      data_analysis: 1.6,
      question_answering: 1.1,
    };
    
    const multiplier = capabilityMultipliers[capabilityId] || 1.0;
    return Math.ceil(totalTokens * multiplier);
  }

  /**
   * Get pricing information
   */
  getPricingInfo(capabilityId: string, parameters: Record<string, any>): PricingInfo {
    const capability = this.getCapability(capabilityId);
    if (!capability) {
      return {
        model: 'free',
        estimatedCost: 0,
      };
    }

    const estimatedTokens = this.estimateTokenCount(parameters, capabilityId);
    let estimatedCost = 0;

    switch (capability.pricing.model) {
      case 'token_based':
        if (capability.pricing.costPerToken) {
          estimatedCost = estimatedTokens * capability.pricing.costPerToken;
        }
        if (capability.pricing.costPerRequest) {
          estimatedCost += capability.pricing.costPerRequest;
        }
        break;
        
      case 'credit_system':
        if (this.config.capabilities.pricing.tokensPerCredit) {
          estimatedCost = Math.ceil(estimatedTokens / this.config.capabilities.pricing.tokensPerCredit);
        }
        break;
        
      case 'free':
      default:
        estimatedCost = 0;
    }

    return {
      model: capability.pricing.model,
      costPerToken: capability.pricing.costPerToken,
      costPerRequest: capability.pricing.costPerRequest,
      estimatedCost,
    };
  }

  /**
   * Check if capability is enabled
   */
  isCapabilityEnabled(capabilityId: string): boolean {
    return this.enabledCapabilities.has(capabilityId);
  }

  /**
   * Enable capability
   */
  enableCapability(capabilityId: string): boolean {
    const capability = this.capabilities.find(cap => cap.id === capabilityId);
    if (capability) {
      this.enabledCapabilities.add(capabilityId);
      return true;
    }
    return false;
  }

  /**
   * Disable capability
   */
  disableCapability(capabilityId: string): boolean {
    return this.enabledCapabilities.delete(capabilityId);
  }

  /**
   * Update configuration
   */
  updateConfig(config: OpenClawPluginConfig): void {
    this.config = config;
    this.updateEnabledCapabilities();
  }

  /**
   * Get capability statistics
   */
  getStatistics(): {
    totalCapabilities: number;
    enabledCapabilities: number;
    disabledCapabilities: number;
  } {
    return {
      totalCapabilities: this.capabilities.length,
      enabledCapabilities: this.enabledCapabilities.size,
      disabledCapabilities: this.capabilities.length - this.enabledCapabilities.size,
    };
  }
}