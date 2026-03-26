#!/usr/bin/env node

// Set up SHA-512 hash function for @noble/ed25519 using CommonJS
// This must be done BEFORE any ES module imports
const crypto = require('crypto');
const ed25519 = require('@noble/ed25519');

// Set sha512Sync before any operations - this is critical
// The ed25519 library needs this set before any operations
ed25519.etc.sha512Sync = (...m: any[]) => {
  const hash = crypto.createHash('sha512');
  for (const item of m) hash.update(item);
  return hash.digest();
};

// Also set it on the global object to ensure it's available
(global as any).__ed25519_sha512_sync = ed25519.etc.sha512Sync;

// Now import ES modules
import { Command } from 'commander';
import { ConfigManager } from '../config';
// Import CollaborationNode and RelayServer directly
import { CollaborationNode } from '../node';
import { RelayServer } from '../relay';
import pino from 'pino';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { z } from 'zod';

// Import IdentityManager dynamically when needed
// This ensures hash function is set before IdentityManager is loaded

/**
 * OpenClaw Collaboration CLI
 */
class OpenClawCLI {
  private program: Command;
  private logger: pino.Logger;

  constructor() {
    this.program = new Command();
    this.logger = pino({
      level: 'info',
      transport: {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname',
        },
      },
    });

    this.setupCommands();
  }

  /**
   * Get node status file path for a specific node
   */
  private getNodeStatusPath(nodeName?: string): string {
    const homeDir = os.homedir();
    const statusDir = path.join(homeDir, '.openclaw-collab', 'nodes');
    
    if (nodeName) {
      const safeNodeName = nodeName.replace(/[^a-zA-Z0-9_-]/g, '_');
      return path.join(statusDir, `${safeNodeName}-status.json`);
    }
    
    // Legacy path for backward compatibility
    return path.join(homeDir, '.openclaw-collab', 'node-status.json');
  }

  /**
   * Save node status for a specific node
   */
  private saveNodeStatus(nodeInfo: any, nodeName?: string): void {
    try {
      const statusPath = this.getNodeStatusPath(nodeName);
      const statusDir = path.dirname(statusPath);
      
      // Create directory if it doesn't exist
      if (!fs.existsSync(statusDir)) {
        fs.mkdirSync(statusDir, { recursive: true });
      }
      
      const status = {
        ...nodeInfo,
        nodeName: nodeName || 'default',
        pid: process.pid,
        timestamp: new Date().toISOString(),
      };
      
      fs.writeFileSync(statusPath, JSON.stringify(status, null, 2), 'utf-8');
    } catch (error) {
      this.logger.warn({ error }, 'Failed to save node status');
    }
  }

  /**
   * Load node status for a specific node
   */
  private loadNodeStatus(nodeName?: string): any | null {
    try {
      const statusPath = this.getNodeStatusPath(nodeName);
      if (fs.existsSync(statusPath)) {
        const content = fs.readFileSync(statusPath, 'utf-8');
        return JSON.parse(content);
      }
    } catch (error) {
      this.logger.warn({ error }, 'Failed to load node status');
    }
    return null;
  }

  /**
   * Clear node status for a specific node
   */
  private clearNodeStatus(nodeName?: string): void {
    try {
      const statusPath = this.getNodeStatusPath(nodeName);
      if (fs.existsSync(statusPath)) {
        fs.unlinkSync(statusPath);
      }
    } catch (error) {
      this.logger.warn({ error }, 'Failed to clear node status');
    }
  }

  /**
   * Check if node is running
   */
  private isNodeRunning(nodeName?: string): boolean {
    const status = this.loadNodeStatus(nodeName);
    if (!status) {
      return false;
    }

    // Check if process is still alive
    try {
      // On Windows, we can check if process exists
      process.kill(status.pid, 0);
      return true;
    } catch (error) {
      // Process doesn't exist or we don't have permission
      this.clearNodeStatus(nodeName);
      return false;
    }
  }

  /**
   * Get all running node statuses
   */
  private getAllNodeStatuses(): Array<{nodeName: string, status: any}> {
    const homeDir = os.homedir();
    const statusDir = path.join(homeDir, '.openclaw-collab', 'nodes');
    const results: Array<{nodeName: string, status: any}> = [];
    
    try {
      if (!fs.existsSync(statusDir)) {
        return results;
      }
      
      const files = fs.readdirSync(statusDir);
      
      for (const file of files) {
        if (file.endsWith('-status.json')) {
          const nodeName = file.replace('-status.json', '');
          const statusPath = path.join(statusDir, file);
          
          try {
            const content = fs.readFileSync(statusPath, 'utf-8');
            const status = JSON.parse(content);
            
            // Check if process is still alive
            try {
              process.kill(status.pid, 0);
              results.push({ nodeName, status });
            } catch {
              // Process is dead, remove the status file
              fs.unlinkSync(statusPath);
            }
          } catch (error) {
            this.logger.warn({ error, file }, 'Failed to read node status file');
          }
        }
      }
    } catch (error) {
      this.logger.warn({ error }, 'Failed to list node statuses');
    }
    
    return results;
  }

  /**
   * Get active node instance or create a new one from status
   */
  private async getActiveNode(): Promise<CollaborationNode | null> {
    // First check global variable (for same process)
    const globalNode = (global as any).currentNode as CollaborationNode;
    if (globalNode) {
      return globalNode;
    }

    // Check if node is running in another process
    if (!this.isNodeRunning()) {
      return null;
    }

    // Try to create a new node instance from saved status
    try {
      const status = this.loadNodeStatus();
      if (!status) {
        return null;
      }

      // Use saved config if available, otherwise load default
      let nodeConfig;
      if (status.config) {
        // Use saved config
        nodeConfig = status.config;
        
        // If config has nodeId but no privateKey, we need to load from config file
        if (nodeConfig.nodeId && !nodeConfig.privateKey) {
          // Try to load from config file
          const config = await ConfigManager.loadNodeConfig();
          const fileConfig = ConfigManager.toNodeConfig(config);
          
          // If config file has private key, use it
          if (fileConfig.privateKey) {
            nodeConfig.privateKey = fileConfig.privateKey;
          }
        }
      } else {
        // Load configuration
        const config = await ConfigManager.loadNodeConfig();
        nodeConfig = ConfigManager.toNodeConfig(config);
      }

      // Create node instance
      const node = new CollaborationNode(nodeConfig);
      
      // Initialize with saved identity if available
      if (status.identity) {
        // Set the identity directly (node will use it during initialization)
        // We need to create a mock identity object
        const { IdentityManager } = await import('../identity');
        
        // Create identity from saved data
        const identity = {
          nodeId: status.identity.nodeId,
          publicKey: IdentityManager.publicKeyFromNodeId(status.identity.nodeId),
          // Note: private key is not saved for security reasons
          // The node will need to generate a new one or use existing config
        };
        
        // Set identity directly (this is a hack, but works for discovery)
        (node as any).identity = identity;
        
        // Connect to relay
        await node.connect();
        
        // Store in global variable for this session
        (global as any).currentNode = node;
        return node;
      }
    } catch (error) {
      this.logger.warn({ error }, 'Failed to restore node from status');
    }

    return null;
  }

  /**
   * Setup CLI commands
   */
  private setupCommands(): void {
    this.program
      .name('openclaw-collab')
      .description('OpenClaw Collaboration Platform CLI')
      .version('0.1.0');

    // Node commands
    const nodeCmd = this.program
      .command('node')
      .description('Manage OpenClaw collaboration node');

    nodeCmd
      .command('start')
      .description('Start collaboration node')
      .option('-n, --name <name>', 'Node name (default: "OpenClaw Node")')
      .option('-c, --config <path>', 'Configuration file path')
      .option('-r, --relay <url>', 'Relay server URL')
      .option('-l, --log-level <level>', 'Log level (debug, info, warn, error)')
      .action(async (options) => {
        await this.startNode(options);
      });

    nodeCmd
      .command('list')
      .description('List all configured nodes')
      .action(() => {
        this.listNodes();
      });

    nodeCmd
      .command('stop')
      .description('Stop collaboration node')
      .option('-n, --name <name>', 'Node name to stop (if not specified, stops all nodes)')
      .option('-a, --all', 'Stop all running nodes')
      .action((options) => {
        this.stopNode(options);
      });

    nodeCmd
      .command('status')
      .description('Show node status')
      .option('-n, --name <name>', 'Node name to show status for (if not specified, shows all nodes)')
      .action((options) => {
        this.showNodeStatus(options);
      });

    nodeCmd
      .command('discover')
      .description('Discover nodes in the network')
      .option('-c, --capabilities <list>', 'Filter by capabilities (comma-separated)')
      .option('-l, --limit <number>', 'Limit number of results')
      .action(async (options) => {
        await this.discoverNodes(options);
      });

    nodeCmd
      .command('delegate')
      .description('Delegate a task to the network')
      .requiredOption('-t, --type <type>', 'Task type')
      .requiredOption('-i, --input <json>', 'Task input (JSON string)')
      .option('-b, --budget <budget>', 'Task budget')
      .option('-d, --deadline <deadline>', 'Task deadline (ISO date)')
      .action(async (options) => {
        await this.delegateTask(options);
      });

    // Relay commands
    const relayCmd = this.program
      .command('relay')
      .description('Manage OpenClaw collaboration relay');

    relayCmd
      .command('start')
      .description('Start relay server')
      .option('-c, --config <path>', 'Configuration file path')
      .option('-h, --host <host>', 'Server host')
      .option('-p, --port <port>', 'Server port')
      .option('-l, --log-level <level>', 'Log level (debug, info, warn, error)')
      .action(async (options) => {
        await this.startRelay(options);
      });

    relayCmd
      .command('stop')
      .description('Stop relay server')
      .action(() => {
        this.stopRelay();
      });

    relayCmd
      .command('stats')
      .description('Show relay server statistics')
      .action(() => {
        this.showRelayStats();
      });

    relayCmd
      .command('nodes')
      .description('List connected nodes')
      .action(() => {
        this.listConnectedNodes();
      });

    // Identity commands
    const identityCmd = this.program
      .command('identity')
      .description('Manage node identities');

    identityCmd
      .command('generate')
      .description('Generate new node identity')
      .option('-o, --output <path>', 'Output configuration file path')
      .action(async (options) => {
        await this.generateIdentity(options);
      });

    identityCmd
      .command('show')
      .description('Show current node identity')
      .action(() => {
        this.showIdentity();
      });

    identityCmd
      .command('verify <nodeId>')
      .description('Verify node ID format')
      .action((nodeId) => {
        this.verifyNodeId(nodeId);
      });

    // Config commands
    const configCmd = this.program
      .command('config')
      .description('Manage configuration');

    configCmd
      .command('init')
      .description('Initialize configuration file')
      .option('-t, --type <type>', 'Configuration type (node, relay)', 'node')
      .option('-o, --output <path>', 'Output file path')
      .action(async (options) => {
        await this.initConfig(options);
      });

    configCmd
      .command('show')
      .description('Show current configuration')
      .option('-t, --type <type>', 'Configuration type (node, relay)', 'node')
      .action(async (options) => {
        await this.showConfig(options);
      });

    configCmd
      .command('validate')
      .description('Validate configuration file')
      .option('-t, --type <type>', 'Configuration type (node, relay)', 'node')
      .option('-f, --file <path>', 'Configuration file path')
      .action(async (options) => {
        await this.validateConfig(options);
      });
  }

  /**
   * Generate or load node identity for a specific node
   */
  private async ensureNodeIdentity(
    config: z.infer<typeof ConfigManager.NodeConfigSchema>,
    nodeName: string,
    configPath?: string
  ): Promise<z.infer<typeof ConfigManager.NodeConfigSchema>> {
    // Get node configuration
    const nodeConfig = ConfigManager.getNodeConfigByName(config, nodeName);
    
    if (!nodeConfig) {
      throw new Error(`Node configuration not found for name: ${nodeName}`);
    }

    // Check if identity already exists in config
    if (nodeConfig.node.id && nodeConfig.node.privateKey) {
      this.logger.info('Using existing node identity from configuration');
      return config;
    }

    // Generate new identity
    this.logger.info('Generating new node identity...');
    
    // Dynamically import IdentityManager to ensure hash function is set
    const { IdentityManager } = await import('../identity');
    const identity = await IdentityManager.generateNodeIdentity();
    
    // Update node config with new identity
    const updatedNodeConfig = {
      ...nodeConfig,
      node: {
        ...nodeConfig.node,
        id: identity.nodeId,
        privateKey: Buffer.from(identity.privateKey!).toString('base64')
      }
    };

    // Update the main config
    const updatedConfig = ConfigManager.addOrUpdateNodeConfig(config, nodeName, updatedNodeConfig);

    // Save updated config if configPath is provided
    if (configPath) {
      await ConfigManager.saveNodeConfig(updatedConfig, configPath);
      this.logger.info(`Updated configuration saved to: ${configPath}`);
    }

    return updatedConfig;
  }

  /**
   * Start collaboration node with support for multiple nodes
   */
  private async startNode(options: any): Promise<void> {
    try {
      // Get node name from options, default to "OpenClaw Node"
      const nodeName = options.name || 'OpenClaw Node';
      this.logger.info(`Starting collaboration node: ${nodeName}`);

      // Load configuration
      let config = await ConfigManager.loadNodeConfig(options.config);
      
      // Check if node exists in config
      if (!ConfigManager.nodeExists(config, nodeName)) {
        this.logger.info(`Node "${nodeName}" not found in config, creating new configuration...`);
        
        // Create new node configuration
        const newNodeConfig = ConfigManager.createNewNodeConfig(nodeName);
        const updatedConfig = ConfigManager.addOrUpdateNodeConfig(config, nodeName, newNodeConfig);
        
        // Save updated config
        const configPath = options.config || path.join(process.cwd(), 'openclaw-collab.config.json');
        await ConfigManager.saveNodeConfig(updatedConfig, configPath);
        
        // Reload config with new node
        config = await ConfigManager.loadNodeConfig(configPath);
      }
      
      // Ensure node identity exists (generate if needed)
      const configWithIdentity = await this.ensureNodeIdentity(config, nodeName, options.config);
      
      // Get node configuration for this specific node
      const nodeConfig = ConfigManager.getNodeConfigByName(configWithIdentity, nodeName);
      if (!nodeConfig) {
        throw new Error(`Failed to get configuration for node: ${nodeName}`);
      }

      // Override config with CLI options
      const updatedNodeConfig = { ...nodeConfig };
      if (options.relay) {
        updatedNodeConfig.relay.url = options.relay;
      }
      if (options.logLevel) {
        updatedNodeConfig.logging.level = options.logLevel;
      }

      // Update the main config with overrides
      const finalConfig = ConfigManager.addOrUpdateNodeConfig(configWithIdentity, nodeName, updatedNodeConfig);

      // Convert to NodeConfig for the CollaborationNode constructor
      const collaborationNodeConfig = ConfigManager.toNodeConfig(finalConfig, nodeName);

      // Create and start node
      const node = new CollaborationNode(collaborationNodeConfig);
      
      // Setup event listeners
      node.on('initialized', (identity) => {
        this.logger.info(`Node initialized: ${identity.nodeId}`);
      });

      node.on('connected', () => {
        this.logger.info('Connected to relay server');
      });

      node.on('disconnected', () => {
        this.logger.warn('Disconnected from relay server');
      });

      node.on('taskReceived', (task) => {
        this.logger.info(`Task received: ${task.id} (${task.taskType})`);
      });

      node.on('taskDelegated', (task) => {
        this.logger.info(`Task delegated: ${task.id}`);
      });

      node.on('error', (error: any) => {
        this.logger.error({ error }, 'Node error');
      });

      // Initialize and connect
      await node.initialize();
      await node.connect();

      // Store node instance with node name
      (global as any)[`currentNode_${nodeName}`] = node;

      // Save node status with node name
      const nodeInfo = node.getNodeInfo();
      if (nodeInfo) {
        this.saveNodeStatus({
          identity: nodeInfo.identity,
          capabilities: nodeInfo.capabilities,
          config: collaborationNodeConfig,
          nodeName: nodeName,
        }, nodeName);
      }

      // Save configuration to file if specified
      if (options.config) {
        this.logger.info(`Configuration saved to: ${options.config}`);
      } else {
        // Save to default location
        const defaultConfigPath = path.join(process.cwd(), 'openclaw-collab.config.json');
        await ConfigManager.saveNodeConfig(finalConfig, defaultConfigPath);
        this.logger.info(`Configuration saved to: ${defaultConfigPath}`);
      }

      this.logger.info(`Collaboration node "${nodeName}" started successfully`);
      
      // Keep process alive
      process.on('SIGINT', () => {
        this.logger.info(`Shutting down node "${nodeName}"...`);
        node.disconnect();
        this.clearNodeStatus(nodeName);
        process.exit(0);
      });

    } catch (error) {
      this.logger.error({ 
        error: error instanceof Error ? {
          message: error.message,
          stack: error.stack,
          name: error.name
        } : error 
      }, 'Failed to start node');
      process.exit(1);
    }
  }

  /**
   * List all configured nodes
   */
  private async listNodes(): Promise<void> {
    try {
      // Load configuration
      const config = await ConfigManager.loadNodeConfig();
      const nodeNames = ConfigManager.listNodeNames(config);
      
      // Get running nodes
      const runningNodes = this.getAllNodeStatuses();
      const runningNodeNames = new Set(runningNodes.map(n => n.nodeName));
      
      console.log('=== Configured Nodes ===');
      console.log(`Total: ${nodeNames.length}`);
      
      if (nodeNames.length === 0) {
        console.log('No nodes configured.');
        console.log('To create a node, run: openclaw-collab node start --name <node-name>');
        return;
      }
      
      for (const nodeName of nodeNames) {
        const nodeConfig = ConfigManager.getNodeConfigByName(config, nodeName);
        if (nodeConfig) {
          const isRunning = runningNodeNames.has(nodeName);
          const status = isRunning ? 'Running' : 'Stopped';
          
          console.log(`\n${nodeName}`);
          console.log(`  Status: ${status}`);
          console.log(`  Node ID: ${nodeConfig.node.id || 'Not set (will be generated)'}`);
          console.log(`  Relay URL: ${nodeConfig.relay.url}`);
          console.log(`  Capabilities: ${nodeConfig.capabilities.list.join(', ')}`);
          
          if (isRunning) {
            const runningStatus = runningNodes.find(n => n.nodeName === nodeName)?.status;
            if (runningStatus) {
              console.log(`  PID: ${runningStatus.pid}`);
              console.log(`  Started: ${runningStatus.timestamp || 'Unknown'}`);
            }
          }
        }
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to list nodes');
    }
  }

  /**
   * Stop collaboration node
   */
  private stopNode(options?: any): void {
    try {
      const nodeName = options?.name;
      const stopAll = options?.all || !nodeName;
      
      if (nodeName) {
        // Stop specific node
        const node = (global as any)[`currentNode_${nodeName}`] as CollaborationNode;
        if (node) {
          node.disconnect();
          this.clearNodeStatus(nodeName);
          this.logger.info(`Node "${nodeName}" stopped`);
        } else {
          // Check if node is running in another process
          if (this.isNodeRunning(nodeName)) {
            const status = this.loadNodeStatus(nodeName);
            if (status?.pid) {
              try {
                process.kill(status.pid, 'SIGTERM');
                this.clearNodeStatus(nodeName);
                this.logger.info(`Node "${nodeName}" (PID: ${status.pid}) stopped`);
              } catch (error) {
                this.logger.warn(`Failed to stop node "${nodeName}": ${error}`);
              }
            }
          } else {
            this.logger.warn(`Node "${nodeName}" not found or not running`);
          }
        }
      } else if (stopAll) {
        // Stop all nodes
        const runningNodes = this.getAllNodeStatuses();
        let stoppedCount = 0;
        
        for (const { nodeName, status } of runningNodes) {
          try {
            // Try to stop via global variable first
            const node = (global as any)[`currentNode_${nodeName}`] as CollaborationNode;
            if (node) {
              node.disconnect();
            }
            
            // Try to kill process
            if (status.pid) {
              try {
                process.kill(status.pid, 'SIGTERM');
              } catch (error) {
                // Process might already be dead
              }
            }
            
            this.clearNodeStatus(nodeName);
            stoppedCount++;
            this.logger.info(`Node "${nodeName}" stopped`);
          } catch (error) {
            this.logger.warn(`Failed to stop node "${nodeName}": ${error}`);
          }
        }
        
        if (stoppedCount === 0) {
          this.logger.info('No running nodes found');
        } else {
          this.logger.info(`Stopped ${stoppedCount} node(s)`);
        }
      } else {
        // Legacy behavior - stop current node
        const node = (global as any).currentNode as CollaborationNode;
        if (node) {
          node.disconnect();
          this.clearNodeStatus();
          this.logger.info('Node stopped');
        } else {
          this.logger.warn('No active node found');
        }
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to stop node');
    }
  }

  /**
   * Show node status
   */
  private async showNodeStatus(options?: any): Promise<void> {
    try {
      const nodeName = options?.name;
      
      if (nodeName) {
        // Show status for specific node
        await this.showSingleNodeStatus(nodeName);
      } else {
        // Show status for all nodes
        await this.showAllNodesStatus();
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to show node status');
    }
  }

  /**
   * Show status for a single node
   */
  private async showSingleNodeStatus(nodeName: string): Promise<void> {
    const isRunning = this.isNodeRunning(nodeName);
    const status = this.loadNodeStatus(nodeName);
    
    console.log(`=== Node Status: ${nodeName} ===`);
    
    if (status && isRunning) {
      // Show local status information
      console.log(`Node ID: ${status.identity?.nodeId || 'Unknown'}`);
      console.log(`Process Status: Running (PID: ${status.pid})`);
      console.log(`Started: ${status.timestamp || 'Unknown'}`);
      console.log(`Connected: Checking...`);
      
      // To get network status, create temporary read-only node
      // Use discovery-only mode to avoid registration and heartbeat
      try {
        // Load configuration
        const config = await ConfigManager.loadNodeConfig();
        const nodeConfig = ConfigManager.toNodeConfig(config, nodeName);
        
        // Create temporary read-only node
        const tempNode = new CollaborationNode(nodeConfig, { discoveryOnly: true });
        
        // Initialize node (but don't auto-connect)
        await tempNode.initialize();
        
        // Try to connect to get network status
        this.logger.debug('Connecting to relay for status check...');
        await tempNode.connect();
        
        // Get node information
        const connectedNodes = tempNode.getConnectedNodes();
        const pendingTasks = tempNode.getPendingTasks();
        
        console.log(`Connected: Yes`);
        console.log(`Connected Nodes: ${connectedNodes.length}`);
        console.log(`Pending Tasks: ${pendingTasks.length}`);
        
        if (connectedNodes.length > 0) {
          console.log('\n=== Connected Nodes ===');
          connectedNodes.forEach((node, index) => {
            console.log(`${index + 1}. ${node.identity.nodeId}`);
            console.log(`   Capabilities: ${node.capabilities.list.join(', ')}`);
            console.log(`   Last Seen: ${node.lastSeen?.toISOString() || 'Unknown'}`);
          });
        }
        
        // Disconnect temporary node
        tempNode.disconnect();
        
      } catch (networkError) {
        // Network connection failed, only show local status
        console.log(`Connected: No (Failed to connect to relay)`);
        console.log(`Connected Nodes: 0`);
        console.log(`Pending Tasks: 0`);
        this.logger.debug({ error: networkError }, 'Failed to get network status');
      }
      
    } else if (status && !isRunning) {
      // Node has status record but process is not running
      console.log(`Node ID: ${status.identity?.nodeId || 'Unknown'}`);
      console.log(`Process Status: Not running (was PID: ${status.pid})`);
      console.log(`Last Seen: ${status.timestamp || 'Unknown'}`);
      console.log(`Connected: No`);
      console.log(`Connected Nodes: 0`);
      console.log(`Pending Tasks: 0`);
      
      // Clean up expired status file
      this.clearNodeStatus(nodeName);
      
    } else {
      // No active node
      console.log('Node not found or not running');
      console.log(`To start this node, run: openclaw-collab node start --name "${nodeName}"`);
    }
  }

  /**
   * Show status for all nodes
   */
  private async showAllNodesStatus(): Promise<void> {
    // Load configuration
    const config = await ConfigManager.loadNodeConfig();
    const nodeNames = ConfigManager.listNodeNames(config);
    
    // Get running nodes
    const runningNodes = this.getAllNodeStatuses();
    const runningNodeNames = new Set(runningNodes.map(n => n.nodeName));
    
    console.log('=== All Nodes Status ===');
    console.log(`Configured: ${nodeNames.length}`);
    console.log(`Running: ${runningNodes.length}`);
    
    if (nodeNames.length === 0) {
      console.log('\nNo nodes configured.');
      console.log('To create a node, run: openclaw-collab node start --name <node-name>');
      return;
    }
    
    for (const nodeName of nodeNames) {
      const nodeConfig = ConfigManager.getNodeConfigByName(config, nodeName);
      if (nodeConfig) {
        const isRunning = runningNodeNames.has(nodeName);
        const status = isRunning ? 'Running' : 'Stopped';
        
        console.log(`\n${nodeName}`);
        console.log(`  Status: ${status}`);
        console.log(`  Node ID: ${nodeConfig.node.id || 'Not set (will be generated)'}`);
        
        if (isRunning) {
          const runningStatus = runningNodes.find(n => n.nodeName === nodeName)?.status;
          if (runningStatus) {
            console.log(`  PID: ${runningStatus.pid}`);
            console.log(`  Started: ${runningStatus.timestamp || 'Unknown'}`);
          }
        }
      }
    }
    
    if (runningNodes.length > 0) {
      console.log('\n=== Quick Commands ===');
      console.log('To stop all nodes: openclaw-collab node stop --all');
      console.log('To stop specific node: openclaw-collab node stop --name <node-name>');
    }
  }

  /**
   * Discover nodes
   */
  private async discoverNodes(options: any): Promise<void> {
    try {
      this.logger.info('Creating temporary discovery node...');
      
      // Load configuration
      const config = await ConfigManager.loadNodeConfig();
      const nodeConfig = ConfigManager.toNodeConfig(config);
      
      // Always create a temporary node in discovery-only mode
      // This ensures we don't use any active node and avoid registration/heartbeat
      const node = new CollaborationNode(nodeConfig, { discoveryOnly: true });
      
      // Initialize node
      await node.initialize();
      
      // Connect to relay
      this.logger.info('Connecting to relay server...');
      await node.connect();
      
      this.logger.info('Connected to relay server');

      // Parse options
      const capabilities = options.capabilities 
        ? options.capabilities.split(',').map((c: string) => c.trim())
        : undefined;
      
      const limit = options.limit ? parseInt(options.limit) : undefined;

      // Discover nodes
      this.logger.info('Discovering nodes...');
      const nodes = await node.discoverNodes(capabilities, undefined, limit);

      // Display results
      console.log('=== Discovered Nodes ===');
      console.log(`Total: ${nodes.length}`);
      
      if (nodes.length === 0) {
        console.log('No nodes discovered in the network.');
      } else {
        nodes.forEach((nodeInfo, index) => {
          console.log(`\n${index + 1}. ${nodeInfo.identity.nodeId}`);
          console.log(`   Capabilities: ${nodeInfo.capabilities.list.join(', ')}`);
          console.log(`   Resources: ${JSON.stringify(nodeInfo.capabilities.resources)}`);
          console.log(`   Pricing: ${nodeInfo.capabilities.pricing || 'free'}`);
          console.log(`   Endpoint: ${nodeInfo.endpoint || 'Not specified'}`);
          console.log(`   Last Seen: ${nodeInfo.lastSeen || 'Unknown'}`);
          console.log(`   Reputation: ${nodeInfo.reputation || 'N/A'}`);
        });
      }

      // Always disconnect the temporary node
      this.logger.debug('Disconnecting temporary discovery node...');
      node.disconnect();

    } catch (error) {
      this.logger.error({ 
        error: error instanceof Error ? {
          message: error.message,
          name: error.name,
          stack: error.stack
        } : error 
      }, 'Failed to discover nodes');
    }
  }

  /**
   * Delegate task
   */
  private async delegateTask(options: any): Promise<void> {
    try {
      const node = await this.getActiveNode();
      if (!node) {
        this.logger.error('No active node found. Start a node first.');
        return;
      }

      // Parse input JSON
      let input;
      try {
        input = JSON.parse(options.input);
      } catch {
        throw new Error('Invalid JSON input');
      }

      const task = {
        requesterId: '', // Will be filled by node
        taskType: options.type,
        input,
        budget: options.budget,
        deadline: options.deadline ? new Date(options.deadline) : undefined,
      };

      this.logger.info(`Delegating task: ${options.type}`);
      const taskId = await node.delegateTask(task);
      
      console.log(`Task delegated successfully`);
      console.log(`Task ID: ${taskId}`);
      console.log(`Type: ${options.type}`);

    } catch (error) {
      this.logger.error({ error }, 'Failed to delegate task');
    }
  }

  /**
   * Start relay server
   */
  private async startRelay(options: any): Promise<void> {
    try {
      this.logger.info('Starting relay server...');

      // Load configuration
      const config = await ConfigManager.loadRelayConfig(options.config);
      
      // Override config with CLI options
      if (options.host) {
        config.server.host = options.host;
      }
      if (options.port) {
        config.server.port = parseInt(options.port);
      }
      if (options.logLevel) {
        config.logging.level = options.logLevel;
      }

      // Convert to RelayConfig
      const relayConfig = ConfigManager.toRelayConfig(config);

      // Create and start relay server
      const relay = new RelayServer(relayConfig);
      
      // Setup event listeners
      relay.on('started', () => {
        this.logger.info('Relay server started');
      });

      relay.on('stopped', () => {
        this.logger.info('Relay server stopped');
      });

      relay.on('nodeRegistered', (nodeInfo) => {
        this.logger.info(`Node registered: ${nodeInfo.identity.nodeId}`);
      });

      relay.on('nodeUnregistered', (nodeId) => {
        this.logger.info(`Node unregistered: ${nodeId}`);
      });

      relay.on('taskDelegated', (task) => {
        this.logger.info(`Task delegated: ${task.id} by ${task.requesterId}`);
      });

      relay.on('taskCompleted', (result) => {
        this.logger.info(`Task completed: ${result.taskId} by ${result.executorId}`);
      });

      relay.on('error', (error) => {
        this.logger.error('Relay error:', error);
      });

      // Start server
      await relay.start();

      // Store relay instance
      (global as any).currentRelay = relay;

      this.logger.info(`Relay server running on ${relayConfig.host}:${relayConfig.port}`);
      
      // Keep process alive
      process.on('SIGINT', () => {
        this.logger.info('Shutting down relay...');
        relay.stop();
        process.exit(0);
      });

    } catch (error) {
      this.logger.error({ error }, 'Failed to start relay');
      process.exit(1);
    }
  }

  /**
   * Stop relay server
   */
  private stopRelay(): void {
    const relay = (global as any).currentRelay as RelayServer;
    if (relay) {
      relay.stop();
      this.logger.info('Relay server stopped');
    } else {
      this.logger.warn('No active relay server found');
    }
  }

  /**
   * Show relay statistics
   */
  private showRelayStats(): void {
    const relay = (global as any).currentRelay as RelayServer;
    if (relay) {
      const stats = relay.getStats();
      const nodes = relay.getConnectedNodes();

      console.log('=== Relay Server Statistics ===');
      console.log(`Connected Nodes: ${stats.nodes}`);
      console.log(`Active Connections: ${stats.connections}`);
      console.log(`Active Tasks: ${stats.tasks}`);
      
      if (nodes.length > 0) {
        console.log('\n=== Connected Nodes ===');
        nodes.forEach((node, index) => {
          console.log(`${index + 1}. ${node.identity.nodeId}`);
          console.log(`   Capabilities: ${node.capabilities.list.join(', ')}`);
          console.log(`   Last Seen: ${node.lastSeen?.toISOString() || 'Unknown'}`);
          console.log(`   Reputation: ${node.reputation || 'N/A'}`);
        });
      }
    } else {
      this.logger.warn('No active relay server found');
    }
  }

  /**
   * List connected nodes
   */
  private listConnectedNodes(): void {
    this.showRelayStats(); // Reuse stats display
  }

  /**
   * Generate new identity
   */
  private async generateIdentity(options: any): Promise<void> {
    try {
      this.logger.info('Generating new node identity...');
      
      // Dynamically import IdentityManager to ensure hash function is set
      const { IdentityManager } = await import('../identity');
      const identity = await IdentityManager.generateNodeIdentity();
      
      console.log('=== New Node Identity ===');
      console.log(`Node ID: ${identity.nodeId}`);
      console.log(`Public Key: ${Buffer.from(identity.publicKey).toString('base64')}`);
      console.log(`Private Key: ${Buffer.from(identity.privateKey!).toString('base64')}`);
      
      // Save to config file if requested
      if (options.output) {
        // Create a new node configuration with the generated identity
        const nodeName = 'OpenClaw Node';
        const newNodeConfig = ConfigManager.createNewNodeConfig(nodeName);
        newNodeConfig.node.id = identity.nodeId;
        newNodeConfig.node.privateKey = Buffer.from(identity.privateKey!).toString('base64');
        
        const config = ConfigManager.addOrUpdateNodeConfig(
          ConfigManager.DefaultNodeConfig,
          nodeName,
          newNodeConfig
        );
        
        await ConfigManager.saveNodeConfig(config, options.output);
        this.logger.info(`Configuration saved to: ${options.output}`);
      }

    } catch (error) {
      this.logger.error({ error }, 'Failed to generate identity');
    }
  }

  /**
   * Show current identity
   */
  private async showIdentity(): Promise<void> {
    try {
      const node = await this.getActiveNode();
      if (node) {
        const nodeInfo = node.getNodeInfo();
        if (nodeInfo) {
          console.log('=== Current Node Identity ===');
          console.log(`Node ID: ${nodeInfo.identity.nodeId}`);
          console.log(`Public Key: ${Buffer.from(nodeInfo.identity.publicKey).toString('base64')}`);
        } else {
          this.logger.warn('Node not initialized');
        }
      } else {
        this.logger.warn('No active node found');
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to show identity');
    }
  }

  /**
   * Verify node ID
   */
  private async verifyNodeId(nodeId: string): Promise<void> {
    try {
      // Dynamically import IdentityManager to ensure hash function is set
      const { IdentityManager } = await import('../identity');
      const publicKey = IdentityManager.publicKeyFromNodeId(nodeId);
      console.log(`Node ID is valid: ${nodeId}`);
      console.log(`Public Key: ${Buffer.from(publicKey).toString('base64')}`);
    } catch (error) {
      console.error(`Invalid node ID: ${nodeId}`);
      console.error(`Error: ${(error as Error).message}`);
    }
  }

  /**
   * Initialize configuration
   */
  private async initConfig(options: any): Promise<void> {
    try {
      const configType = options.type || 'node';
      const outputPath = options.output || `openclaw-collab-${configType}.config.json`;

      if (configType === 'node') {
        await ConfigManager.saveNodeConfig(ConfigManager.DefaultNodeConfig, outputPath);
      } else if (configType === 'relay') {
        await ConfigManager.saveRelayConfig(ConfigManager.DefaultRelayConfig, outputPath);
      } else {
        throw new Error(`Invalid config type: ${configType}`);
      }

      console.log(`Configuration file created: ${outputPath}`);
      console.log('You can now edit this file to customize your settings.');
    } catch (error) {
      this.logger.error({ error }, 'Failed to initialize configuration');
    }
  }

  /**
   * Show configuration
   */
  private async showConfig(options: any): Promise<void> {
    try {
      const configType = options.type || 'node';

      if (configType === 'node') {
        const config = await ConfigManager.loadNodeConfig();
        console.log('=== Node Configuration ===');
        console.log(JSON.stringify(config, null, 2));
      } else if (configType === 'relay') {
        const config = await ConfigManager.loadRelayConfig();
        console.log('=== Relay Configuration ===');
        console.log(JSON.stringify(config, null, 2));
      } else {
        throw new Error(`Invalid config type: ${configType}`);
      }
    } catch (error) {
      this.logger.error({ error }, 'Failed to show configuration');
    }
  }

  /**
   * Validate configuration
   */
  private async validateConfig(options: any): Promise<void> {
    try {
      const configType = options.type || 'node';
      const configPath = options.file;

      if (configType === 'node') {
        const config = await ConfigManager.loadNodeConfig(configPath);
        console.log('✅ Node configuration is valid');
        
        // Show information about all nodes
        const nodeNames = ConfigManager.listNodeNames(config);
        console.log(`Total nodes: ${nodeNames.length}`);
        
        if (nodeNames.length > 0) {
          console.log('\n=== Node Details ===');
          for (const nodeName of nodeNames) {
            const nodeConfig = ConfigManager.getNodeConfigByName(config, nodeName);
            if (nodeConfig) {
              console.log(`\nNode: ${nodeName}`);
              console.log(`  Node ID: ${nodeConfig.node.id || 'Not set (will be generated)'}`);
              console.log(`  Relay URL: ${nodeConfig.relay.url}`);
              console.log(`  Capabilities: ${nodeConfig.capabilities.list.join(', ')}`);
            }
          }
        }
      } else if (configType === 'relay') {
        const config = await ConfigManager.loadRelayConfig(configPath);
        console.log('✅ Relay configuration is valid');
        console.log(`Host: ${config.server.host}`);
        console.log(`Port: ${config.server.port}`);
        console.log(`Max Connections: ${config.server.maxConnections}`);
      } else {
        throw new Error(`Invalid config type: ${configType}`);
      }
    } catch (error) {
      console.error('❌ Configuration validation failed:');
      console.error((error as Error).message);
    }
  }

  /**
   * Run CLI
   */
  async run(): Promise<void> {
    try {
      await this.program.parseAsync(process.argv);
    } catch (error) {
      this.logger.error({ error }, 'CLI error');
      process.exit(1);
    }
  }
}

// Create and run CLI
const cli = new OpenClawCLI();
cli.run().catch((error) => {
  console.error('Fatal error:', error);
  process.exit(1);
});
