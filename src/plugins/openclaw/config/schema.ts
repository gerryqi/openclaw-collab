import { z } from 'zod';
import { OpenClawPluginConfigSchema } from '../src/types';

/**
 * Complete node configuration schema, including OpenClaw plugin configuration
 */
export const NodeConfigWithOpenClawSchema = z.object({
  node: z.object({
    id: z.string(),
    privateKey: z.string(),
    name: z.string().optional(),
  }),
  relay: z.object({
    url: z.string().url(),
    reconnectInterval: z.number().min(1000).default(30000),
    timeout: z.number().min(1000).default(60000),
  }),
  plugins: z.object({
    openclaw: OpenClawPluginConfigSchema,
  }).optional(),
});

/**
 * Default OpenClaw plugin configuration
 */
export const defaultOpenClawPluginConfig = OpenClawPluginConfigSchema.parse({});

/**
 * Complete default node configuration
 */
export const defaultNodeConfig = NodeConfigWithOpenClawSchema.parse({
  node: {
    id: 'did:openclaw:ed25519:your-node-id',
    privateKey: 'your-private-key-here',
    name: 'OpenClaw AI Node',
  },
  relay: {
    url: 'ws://localhost:8080',
    reconnectInterval: 30000,
    timeout: 60000,
  },
  plugins: {
    openclaw: defaultOpenClawPluginConfig,
  },
});

/**
 * Validate node configuration
 */
export function validateNodeConfig(config: any): { valid: boolean; errors?: string[] } {
  try {
    NodeConfigWithOpenClawSchema.parse(config);
    return { valid: true };
  } catch (error: any) {
    return {
      valid: false,
      errors: error.errors?.map((err: any) => `${err.path.join('.')}: ${err.message}`) || [error.message],
    };
  }
}

/**
 * Generate configuration template
 */
export function generateConfigTemplate(): string {
  return JSON.stringify(defaultNodeConfig, null, 2);
}

/**
 * Merge configurations
 */
export function mergeConfigs(base: any, override: any): any {
  const result = { ...base };
  
  for (const key in override) {
    if (override[key] !== undefined) {
      if (typeof override[key] === 'object' && override[key] !== null && !Array.isArray(override[key])) {
        if (typeof result[key] === 'object' && result[key] !== null) {
          result[key] = mergeConfigs(result[key], override[key]);
        } else {
          result[key] = override[key];
        }
      } else {
        result[key] = override[key];
      }
    }
  }
  
  return result;
}

/**
 * Load configuration from environment variables
 */
export function loadConfigFromEnv(): any {
  const config: any = {};
  
  // Node configuration
  if (process.env.NODE_ID) config.node = { ...config.node, id: process.env.NODE_ID };
  if (process.env.NODE_PRIVATE_KEY) config.node = { ...config.node, privateKey: process.env.NODE_PRIVATE_KEY };
  if (process.env.NODE_NAME) config.node = { ...config.node, name: process.env.NODE_NAME };
  
  // Relay configuration
  if (process.env.RELAY_URL) config.relay = { ...config.relay, url: process.env.RELAY_URL };
  if (process.env.RELAY_RECONNECT_INTERVAL) config.relay = { ...config.relay, reconnectInterval: parseInt(process.env.RELAY_RECONNECT_INTERVAL) };
  if (process.env.RELAY_TIMEOUT) config.relay = { ...config.relay, timeout: parseInt(process.env.RELAY_TIMEOUT) };
  
  // OpenClaw plugin configuration
  if (process.env.OPENCLAW_ENABLED !== undefined) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.enabled = process.env.OPENCLAW_ENABLED === 'true';
  }
  
  if (process.env.OPENCLAW_GATEWAY_URL) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.gateway = config.plugins.openclaw.gateway || {};
    config.plugins.openclaw.gateway.url = process.env.OPENCLAW_GATEWAY_URL;
  }
  
  if (process.env.OPENCLAW_API_KEY) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.gateway = config.plugins.openclaw.gateway || {};
    config.plugins.openclaw.gateway.apiKey = process.env.OPENCLAW_API_KEY;
  }
  
  if (process.env.OPENCLAW_DEFAULT_MODEL) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.gateway = config.plugins.openclaw.gateway || {};
    config.plugins.openclaw.gateway.defaultModel = process.env.OPENCLAW_DEFAULT_MODEL;
  }
  
  // Capabilities configuration
  if (process.env.OPENCLAW_CAPABILITIES) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.capabilities = config.plugins.openclaw.capabilities || {};
    config.plugins.openclaw.capabilities.enabled = process.env.OPENCLAW_CAPABILITIES.split(',');
  }
  
  if (process.env.OPENCLAW_MAX_CONCURRENT_TASKS) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.capabilities = config.plugins.openclaw.capabilities || {};
    config.plugins.openclaw.capabilities.limits = config.plugins.openclaw.capabilities.limits || {};
    config.plugins.openclaw.capabilities.limits.maxConcurrentTasks = parseInt(process.env.OPENCLAW_MAX_CONCURRENT_TASKS);
  }
  
  if (process.env.OPENCLAW_MAX_TOKENS_PER_TASK) {
    config.plugins = config.plugins || {};
    config.plugins.openclaw = config.plugins.openclaw || {};
    config.plugins.openclaw.capabilities = config.plugins.openclaw.capabilities || {};
    config.plugins.openclaw.capabilities.limits = config.plugins.openclaw.capabilities.limits || {};
    config.plugins.openclaw.capabilities.limits.maxTokensPerTask = parseInt(process.env.OPENCLAW_MAX_TOKENS_PER_TASK);
  }
  
  return config;
}

/**
 * Configuration manager class
 */
export class ConfigManager {
  private config: any;
  
  constructor(initialConfig: any = {}) {
    this.config = mergeConfigs(defaultNodeConfig, initialConfig);
  }
  
  /**
   * Get configuration
   */
  getConfig(): any {
    return { ...this.config };
  }
  
  /**
   * Update configuration
   */
  updateConfig(updates: any): void {
    this.config = mergeConfigs(this.config, updates);
  }
  
  /**
   * Load configuration from file
   */
  async loadFromFile(filePath: string): Promise<void> {
    // Actual file reading logic needed here
    // Simplified implementation: assume file content is JSON
    console.log(`Loading configuration from file: ${filePath}`);
    // Actual implementation should use fs.readFile
  }
  
  /**
   * Save configuration to file
   */
  async saveToFile(filePath: string): Promise<void> {
    // Actual file writing logic needed here
    // Simplified implementation: assume file content is JSON
    console.log(`Saving configuration to file: ${filePath}`);
    // Actual implementation should use fs.writeFile
  }
  
  /**
   * Validate current configuration
   */
  validate(): { valid: boolean; errors?: string[] } {
    return validateNodeConfig(this.config);
  }
  
  /**
   * Get OpenClaw plugin configuration
   */
  getOpenClawConfig(): any {
    return this.config.plugins?.openclaw || defaultOpenClawPluginConfig;
  }
  
  /**
   * Update OpenClaw plugin configuration
   */
  updateOpenClawConfig(updates: any): void {
    this.config.plugins = this.config.plugins || {};
    this.config.plugins.openclaw = mergeConfigs(this.config.plugins.openclaw || defaultOpenClawPluginConfig, updates);
  }
}