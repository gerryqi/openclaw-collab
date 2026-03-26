/**
 * OpenClaw Collaboration Platform - TypeScript Implementation
 * 
 * A federated collaboration platform for OpenClaw instances to share
 * capabilities, delegate tasks, and work together in a decentralized network.
 */

export { IdentityManager } from './identity';
export { Protocol } from './protocol';
export { CollaborationNode } from './node';
export { RelayServer } from './relay';
export { ConfigManager } from './config';
export * from './types';

/**
 * OpenClaw Collaboration Platform
 * 
 * This platform enables OpenClaw instances to:
 * 1. Register their capabilities with the network
 * 2. Discover other nodes with specific capabilities
 * 3. Delegate tasks to capable nodes
 * 4. Receive and execute tasks from other nodes
 * 5. Communicate securely using signed messages
 * 
 * Architecture:
 * - Identity Layer: Ed25519-based decentralized identities (DIDs)
 * - Protocol Layer: JSON-RPC 2.0 with signature verification
 * - Node Layer: Individual OpenClaw instances
 * - Relay Layer: Centralized message routing (can be federated)
 * 
 * Usage:
 * 
 * 1. Start a relay server:
 * ```typescript
 * import { RelayServer, ConfigManager } from 'openclaw-collab-ts';
 * 
 * const config = await ConfigManager.loadRelayConfig();
 * const relay = new RelayServer(config);
 * await relay.start();
 * ```
 * 
 * 2. Start a collaboration node:
 * ```typescript
 * import { CollaborationNode, ConfigManager } from 'openclaw-collab-ts';
 * 
 * const config = await ConfigManager.loadNodeConfig();
 * const node = new CollaborationNode(config);
 * 
 * await node.initialize();
 * await node.connect();
 * 
 * // Delegate a task
 * const taskId = await node.delegateTask({
 *   taskType: 'web_scrape',
 *   input: { url: 'https://example.com' },
 *   budget: '100_credits'
 * });
 * ```
 * 
 * 3. Use CLI:
 * ```bash
 * # Start relay server
 * openclaw-collab relay start
 * 
 * # Start collaboration node
 * openclaw-collab node start
 * 
 * # Discover nodes
 * openclaw-collab node discover --capabilities="web_scrape,code_execution"
 * 
 * # Delegate task
 * openclaw-collab node delegate --type="web_scrape" --input='{"url":"https://example.com"}'
 * ```
 */

/**
 * Platform version
 */
export const VERSION = '0.1.0';

/**
 * Platform name
 */
export const PLATFORM_NAME = 'OpenClaw Collaboration Platform';

/**
 * Default capabilities
 */
export const DEFAULT_CAPABILITIES = {
  code_execution: 'Execute code in various languages',
  web_search: 'Search the web for information',
  web_scrape: 'Scrape data from websites',
  data_analysis: 'Analyze and process data',
  file_processing: 'Process and transform files',
  image_generation: 'Generate images from text',
  text_summarization: 'Summarize long texts',
  translation: 'Translate between languages',
  discord_bot: 'Interact with Discord servers',
  memory_retrieval: 'Retrieve information from memory',
} as const;

/**
 * Example task types
 */
export const EXAMPLE_TASKS = {
  web_scrape: {
    description: 'Scrape data from a website',
    input: {
      url: 'https://example.com',
      selector: '.content',
      format: 'json' as const,
    },
  },
  code_execution: {
    description: 'Execute code in a specific language',
    input: {
      language: 'python' as const,
      code: 'print("Hello, World!")',
      timeout: 30,
    },
  },
  data_analysis: {
    description: 'Analyze a dataset',
    input: {
      data: 'csv_data_here',
      analysis_type: 'statistical' as const,
      output_format: 'json' as const,
    },
  },
} as const;

/**
 * Quick start helper
 */
export async function quickStart(options?: {
  relayPort?: number;
  nodeCapabilities?: string[];
}): Promise<{
  relay?: any;
  node?: any;
}> {
  const result: any = {};

  try {
    // Import modules dynamically to avoid circular dependencies
    const { ConfigManager } = await import('./config');
    const { RelayServer } = await import('./relay');
    const { CollaborationNode } = await import('./node');

    // Start relay if not already running
    const relayConfig = ConfigManager.DefaultRelayConfig;
    if (options?.relayPort) {
      relayConfig.server.port = options.relayPort;
    }

    const relay = new RelayServer(ConfigManager.toRelayConfig(relayConfig));
    await relay.start();
    result.relay = relay;

    // Start node - use the first node from default config
    const nodeNames = Object.keys(ConfigManager.DefaultNodeConfig.nodes);
    const nodeName = nodeNames[0] || 'OpenClaw Node';
    const defaultNodeConfig = ConfigManager.DefaultNodeConfig.nodes[nodeName as keyof typeof ConfigManager.DefaultNodeConfig.nodes];
    
    // Create a copy of the default node config
    const nodeConfig = { ...defaultNodeConfig };
    if (options?.nodeCapabilities) {
      nodeConfig.capabilities.list = options.nodeCapabilities;
    }

    // Create a config with just this node
    const singleNodeConfig = {
      nodes: {
        [nodeName]: nodeConfig,
      },
      version: 2,
    };

    const node = new CollaborationNode(ConfigManager.toNodeConfig(singleNodeConfig, nodeName));
    await node.initialize();
    await node.connect();
    result.node = node;

    console.log('Quick start completed!');
    console.log(`- Relay: http://localhost:${relayConfig.server.port}`);
    console.log(`- Node ID: ${node.getNodeInfo()?.identity.nodeId}`);
    console.log(`- Capabilities: ${nodeConfig.capabilities.list.join(', ')}`);

    return result;
  } catch (error) {
    console.error('Quick start failed:', error);
    
    // Cleanup on error
    if (result.relay) {
      result.relay.stop();
    }
    if (result.node) {
      result.node.disconnect();
    }
    
    throw error;
  }
}

export default {
  VERSION,
  PLATFORM_NAME,
  DEFAULT_CAPABILITIES,
  EXAMPLE_TASKS,
  quickStart,
  IdentityManager: () => import('./identity').then(m => m.IdentityManager),
  Protocol: () => import('./protocol').then(m => m.Protocol),
  CollaborationNode: () => import('./node').then(m => m.CollaborationNode),
  RelayServer: () => import('./relay').then(m => m.RelayServer),
  ConfigManager: () => import('./config').then(m => m.ConfigManager),
};
