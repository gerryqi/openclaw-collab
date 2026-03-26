import { cosmiconfig } from 'cosmiconfig';
import { z } from 'zod';
import { NodeConfig, RelayConfig, NodeCapabilities } from '../types';
import path from 'path';
import fs from 'fs';

/**
 * Configuration schemas for OpenClaw Collaboration Platform
 */
export class ConfigManager {
  /**
   * Single node configuration schema (legacy format)
   */
  static readonly SingleNodeConfigSchema = z.object({
    node: z.object({
      id: z.string().nullable().optional(),
      privateKey: z.string().nullable().optional(), // base64 encoded
      name: z.string().optional(),
    }),
    relay: z.object({
      url: z.string().url(),
      reconnectInterval: z.number().min(1).default(30),
      timeout: z.number().min(1).default(60),
    }),
    capabilities: z.object({
      list: z.array(z.string()),
      resources: z.record(z.string(), z.union([z.string(), z.number()])),
      pricing: z.enum(['free', 'token_based', 'credit_system']).optional().default('free'),
      metadata: z.record(z.string(), z.any()).optional(),
    }),
    logging: z.object({
      level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
      format: z.enum(['json', 'pretty']).default('pretty'),
      file: z.string().nullable().optional(),
    }),
    security: z.object({
      requireSignatures: z.boolean().default(true),
      maxMessageSize: z.number().default(10 * 1024 * 1024), // 10MB
      allowedOrigins: z.array(z.string()).default(['*']),
    }),
    storage: z.object({
      path: z.string().default('~/.openclaw-collab'),
      maxTasks: z.number().default(1000),
      cleanupInterval: z.number().default(3600), // 1 hour
    }),
  });

  /**
   * Multi-node configuration schema (new format)
   */
  static readonly NodeConfigSchema = z.object({
    nodes: z.record(z.string(), this.SingleNodeConfigSchema).default({}),
    version: z.number().default(2), // Version 2 for multi-node support
  });

  /**
   * Relay configuration schema
   */
  static readonly RelayConfigSchema = z.object({
    server: z.object({
      host: z.string().default('0.0.0.0'),
      port: z.number().min(1).max(65535).default(8080),
      maxConnections: z.number().min(1).default(1000),
      heartbeatInterval: z.number().min(1).default(30),
    }),
    security: z.object({
      requireSignatures: z.boolean().default(true),
      allowedOrigins: z.array(z.string()).default(['*']),
      rateLimit: z.object({
        enabled: z.boolean().default(true),
        windowMs: z.number().default(60000), // 1 minute
        maxRequests: z.number().default(100),
      }),
    }),
    logging: z.object({
      level: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
      format: z.enum(['json', 'pretty']).default('pretty'),
      file: z.string().optional(),
    }),
    persistence: z.object({
      enabled: z.boolean().default(true),
      path: z.string().default('./data'),
      backupInterval: z.number().default(3600), // 1 hour
    }),
    discovery: z.object({
      enabled: z.boolean().default(true),
      advertiseInterval: z.number().default(60), // 1 minute
      ttl: z.number().default(300), // 5 minutes
    }),
  });

  /**
   * Default node configuration (legacy format for backward compatibility)
   */
  static readonly DefaultSingleNodeConfig = {
    node: {
      id: undefined,
      privateKey: undefined,
      name: 'OpenClaw Node',
    },
    relay: {
      url: 'ws://localhost:8080',
      reconnectInterval: 30,
      timeout: 60,
    },
    capabilities: {
      list: ['code_execution', 'web_search'],
      resources: {
        cpu: 4,
        memory: '8gb',
        storage: '10gb',
      },
      pricing: 'free' as const,
      metadata: {},
    },
    logging: {
      level: 'info' as const,
      format: 'pretty' as const,
      file: undefined,
    },
    security: {
      requireSignatures: true,
      maxMessageSize: 10 * 1024 * 1024,
      allowedOrigins: ['*'],
    },
    storage: {
      path: '~/.openclaw-collab',
      maxTasks: 1000,
      cleanupInterval: 3600,
    },
  };

  /**
   * Default multi-node configuration
   */
  static readonly DefaultNodeConfig = {
    nodes: {
      'OpenClaw Node': {
        node: {
          id: undefined,
          privateKey: undefined,
          name: 'OpenClaw Node',
        },
        relay: {
          url: 'ws://localhost:8080',
          reconnectInterval: 30,
          timeout: 60,
        },
        capabilities: {
          list: ['code_execution', 'web_search'],
          resources: {
            cpu: 4,
            memory: '8gb',
            storage: '10gb',
          },
          pricing: 'free' as const,
          metadata: {},
        },
        logging: {
          level: 'info' as const,
          format: 'pretty' as const,
          file: undefined,
        },
        security: {
          requireSignatures: true,
          maxMessageSize: 10 * 1024 * 1024,
          allowedOrigins: ['*'],
        },
        storage: {
          path: '~/.openclaw-collab',
          maxTasks: 1000,
          cleanupInterval: 3600,
        },
      },
    },
    version: 2,
  };

  /**
   * Default relay configuration
   */
  static readonly DefaultRelayConfig = {
    server: {
      host: '0.0.0.0',
      port: 8080,
      maxConnections: 1000,
      heartbeatInterval: 30,
    },
    security: {
      requireSignatures: true,
      allowedOrigins: ['*'],
      rateLimit: {
        enabled: true,
        windowMs: 60000,
        maxRequests: 100,
      },
    },
    logging: {
      level: 'info' as const,
      format: 'pretty' as const,
      file: undefined,
    },
    persistence: {
      enabled: true,
      path: './data',
      backupInterval: 3600,
    },
    discovery: {
      enabled: true,
      advertiseInterval: 60,
      ttl: 300,
    },
  };

  /**
   * Load node configuration with backward compatibility
   */
  static async loadNodeConfig(configPath?: string): Promise<z.infer<typeof this.NodeConfigSchema>> {
    const explorer = cosmiconfig('openclaw-collab', {
      searchPlaces: [
        'openclaw-collab.config.json',
        'openclaw-collab.config.js',
        'openclaw-collab.config.ts',
        'openclaw-collab.config.cjs',
        'openclaw-collab.config.mjs',
        '.openclaw-collabrc',
        '.openclaw-collabrc.json',
        '.openclaw-collabrc.js',
        '.openclaw-collabrc.ts',
        '.openclaw-collabrc.cjs',
        '.openclaw-collabrc.mjs',
        'package.json',
      ],
    });

    try {
      const result = configPath 
        ? await explorer.load(configPath)
        : await explorer.search();

      if (result?.config) {
        // Check if config is in legacy format (has 'node' property at root)
        const config = result.config;
        
        if (config.node && !config.nodes) {
          // Legacy format detected - convert to new format
          const nodeName = config.node.name || 'OpenClaw Node';
          const convertedConfig = {
            nodes: {
              [nodeName]: {
                node: config.node,
                relay: config.relay,
                capabilities: config.capabilities,
                logging: config.logging,
                security: config.security,
                storage: config.storage,
              },
            },
            version: 2,
          };
          
          const validated = this.NodeConfigSchema.parse({
            ...this.DefaultNodeConfig,
            ...convertedConfig,
          });
          return validated;
        } else {
          // New format or already converted
          const validated = this.NodeConfigSchema.parse({
            ...this.DefaultNodeConfig,
            ...config,
          });
          return validated;
        }
      }

      return this.DefaultNodeConfig;
    } catch (error) {
      console.warn('Failed to load configuration, using defaults:', error);
      return this.DefaultNodeConfig;
    }
  }

  /**
   * Load relay configuration
   */
  static async loadRelayConfig(configPath?: string): Promise<z.infer<typeof this.RelayConfigSchema>> {
    const explorer = cosmiconfig('openclaw-collab-relay', {
      searchPlaces: [
        'openclaw-collab-relay.config.json',
        'openclaw-collab-relay.config.js',
        'openclaw-collab-relay.config.ts',
        'openclaw-collab-relay.config.cjs',
        'openclaw-collab-relay.config.mjs',
        '.openclaw-collab-relayrc',
        '.openclaw-collab-relayrc.json',
        '.openclaw-collab-relayrc.js',
        '.openclaw-collab-relayrc.ts',
        '.openclaw-collab-relayrc.cjs',
        '.openclaw-collab-relayrc.mjs',
      ],
    });

    try {
      const result = configPath 
        ? await explorer.load(configPath)
        : await explorer.search();

      if (result?.config) {
        const validated = this.RelayConfigSchema.parse({
          ...this.DefaultRelayConfig,
          ...result.config,
        });
        return validated;
      }

      return this.DefaultRelayConfig;
    } catch (error) {
      console.warn('Failed to load relay configuration, using defaults:', error);
      return this.DefaultRelayConfig;
    }
  }

  /**
   * Save node configuration
   */
  static async saveNodeConfig(
    config: z.infer<typeof this.NodeConfigSchema>,
    configPath?: string
  ): Promise<void> {
    const configDir = configPath 
      ? path.dirname(configPath)
      : process.cwd();
    
    const configFile = configPath || path.join(configDir, 'openclaw-collab.config.json');
    
    try {
      await fs.promises.mkdir(path.dirname(configFile), { recursive: true });
      await fs.promises.writeFile(
        configFile,
        JSON.stringify(config, null, 2),
        'utf-8'
      );
    } catch (error) {
      throw new Error(`Failed to save configuration: ${error}`);
    }
  }

  /**
   * Save relay configuration
   */
  static async saveRelayConfig(
    config: z.infer<typeof this.RelayConfigSchema>,
    configPath?: string
  ): Promise<void> {
    const configDir = configPath 
      ? path.dirname(configPath)
      : process.cwd();
    
    const configFile = configPath || path.join(configDir, 'openclaw-collab-relay.config.json');
    
    try {
      await fs.promises.mkdir(path.dirname(configFile), { recursive: true });
      await fs.promises.writeFile(
        configFile,
        JSON.stringify(config, null, 2),
        'utf-8'
      );
    } catch (error) {
      throw new Error(`Failed to save relay configuration: ${error}`);
    }
  }

  /**
   * Convert node config to NodeConfig type for a specific node
   */
  static toNodeConfig(config: z.infer<typeof this.NodeConfigSchema>, nodeName?: string): NodeConfig {
    // If no node name specified, use the first node (for backward compatibility)
    const targetNodeName = nodeName || Object.keys(config.nodes)[0] || 'OpenClaw Node';
    const nodeConfig = config.nodes[targetNodeName];
    
    if (!nodeConfig) {
      throw new Error(`Node configuration not found for name: ${targetNodeName}`);
    }
    
    return {
      nodeId: nodeConfig.node.id || undefined,
      privateKey: nodeConfig.node.privateKey || undefined,
      relayUrl: nodeConfig.relay.url,
      capabilities: nodeConfig.capabilities as NodeCapabilities,
      reconnectInterval: nodeConfig.relay.reconnectInterval,
      logLevel: nodeConfig.logging.level,
    };
  }

  /**
   * Convert relay config to RelayConfig type
   */
  static toRelayConfig(config: z.infer<typeof this.RelayConfigSchema>): RelayConfig {
    return {
      host: config.server.host,
      port: config.server.port,
      maxConnections: config.server.maxConnections,
      heartbeatInterval: config.server.heartbeatInterval,
      requireSignatures: config.security.requireSignatures,
      allowedOrigins: config.security.allowedOrigins,
    };
  }

  /**
   * Generate default configuration file paths
   */
  static getDefaultConfigPaths() {
    const homeDir = process.env.HOME || process.env.USERPROFILE || '~';
    return {
      node: {
        global: path.join(homeDir, '.openclaw-collab', 'config.json'),
        local: path.join(process.cwd(), 'openclaw-collab.config.json'),
      },
      relay: {
        global: path.join(homeDir, '.openclaw-collab-relay', 'config.json'),
        local: path.join(process.cwd(), 'openclaw-collab-relay.config.json'),
      },
    };
  }

  /**
   * Validate capabilities configuration
   */
  static validateCapabilities(capabilities: any): boolean {
    try {
      const schema = z.object({
        list: z.array(z.string()).min(1),
        resources: z.record(z.string(), z.union([z.string(), z.number()])),
        pricing: z.enum(['free', 'token_based', 'credit_system']).optional(),
        metadata: z.record(z.string(), z.any()).optional(),
      });
      
      schema.parse(capabilities);
      return true;
    } catch (error: any) {
      return false;
    }
  }

  /**
   * Get node configuration by name
   */
  static getNodeConfigByName(config: z.infer<typeof this.NodeConfigSchema>, nodeName: string): z.infer<typeof this.SingleNodeConfigSchema> | null {
    return config.nodes[nodeName] || null;
  }

  /**
   * Add or update node configuration
   */
  static addOrUpdateNodeConfig(
    config: z.infer<typeof this.NodeConfigSchema>,
    nodeName: string,
    nodeConfig: z.infer<typeof this.SingleNodeConfigSchema>
  ): z.infer<typeof this.NodeConfigSchema> {
    return {
      ...config,
      nodes: {
        ...config.nodes,
        [nodeName]: nodeConfig,
      },
    };
  }

  /**
   * Remove node configuration
   */
  static removeNodeConfig(
    config: z.infer<typeof this.NodeConfigSchema>,
    nodeName: string
  ): z.infer<typeof this.NodeConfigSchema> {
    const newNodes = { ...config.nodes };
    delete newNodes[nodeName];
    
    return {
      ...config,
      nodes: newNodes,
    };
  }

  /**
   * List all node names
   */
  static listNodeNames(config: z.infer<typeof this.NodeConfigSchema>): string[] {
    return Object.keys(config.nodes);
  }

  /**
   * Check if node exists
   */
  static nodeExists(config: z.infer<typeof this.NodeConfigSchema>, nodeName: string): boolean {
    return nodeName in config.nodes;
  }

  /**
   * Create new node configuration
   */
  static createNewNodeConfig(nodeName: string, options?: Partial<z.infer<typeof this.SingleNodeConfigSchema>>): z.infer<typeof this.SingleNodeConfigSchema> {
    const baseConfig = {
      node: {
        id: undefined,
        privateKey: undefined,
        name: nodeName,
      },
      relay: {
        url: 'ws://localhost:8080',
        reconnectInterval: 30,
        timeout: 60,
      },
      capabilities: {
        list: ['code_execution', 'web_search'],
        resources: {
          cpu: 4,
          memory: '8gb',
          storage: '10gb',
        },
        pricing: 'free' as const,
        metadata: {},
      },
      logging: {
        level: 'info' as const,
        format: 'pretty' as const,
        file: undefined,
      },
      security: {
        requireSignatures: true,
        maxMessageSize: 10 * 1024 * 1024,
        allowedOrigins: ['*'],
      },
      storage: {
        path: '~/.openclaw-collab',
        maxTasks: 1000,
        cleanupInterval: 3600,
      },
    };

    return this.mergeConfigs(baseConfig, options || {});
  }

  /**
   * Merge configurations
   */
  static mergeConfigs<T>(defaults: T, overrides: Partial<T>): T {
    return {
      ...defaults,
      ...overrides,
    };
  }
}

export default ConfigManager;