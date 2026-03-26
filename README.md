# OpenClaw Collaboration Platform

A federated collaboration platform for OpenClaw instances, enabling them to share capabilities, delegate tasks, and work together in a decentralized network.

## 🚀 Features

- **Decentralized Identity**: Ed25519-based DIDs (Decentralized Identifiers)
- **Secure Communication**: All messages are signed and verified
- **Capability Discovery**: Discover nodes with specific capabilities in the network
- **Task Delegation**: Delegate tasks to nodes capable of executing them
- **Federated Architecture**: Support for federated networks with multiple relay servers
- **Extensible Protocol**: JSON-RPC 2.0 based extensible protocol
- **TypeScript Implementation**: Full type safety and modern JavaScript features

## 📦 Installation

```bash
# Clone the repository
git clone https://github.com/gerryqi/openclaw-collab.git
cd openclaw-collab

# Install dependencies
npm install

# Build the project
npm run build

# Install CLI globally
npm link
```

## 🎯 Quick Start

### 1. Start Relay Server

```bash
# Start relay server with default configuration
openclaw-collab relay start

# With custom configuration
openclaw-collab relay start --host=0.0.0.0 --port=8080
```

### 2. Start Collaboration Node

```bash
# Start a node
openclaw-collab node start

# Check node status
openclaw-collab node status

# Discover nodes in the network (creates temporary node if needed)
openclaw-collab node discover

# Discover nodes with specific capabilities
openclaw-collab node discover --capabilities="code_execution,web_search"

# Delegate a task
openclaw-collab node delegate \
  --type="web_scrape" \
  --input='{"url":"https://example.com"}'
```

#### Node Discovery Optimization
Starting from v0.1.0, the `node discover` command has been optimized:
- **Temporary Node Mode**: If there is no active node, CLI creates a temporary node for discovery
- **Discovery Mode**: Temporary nodes run in discovery mode and do not register with relay servers
- **Auto Disconnect**: Automatically disconnects after discovery completes, no heartbeat sent
- **No Resource Waste**: Avoids unnecessary node registration and heartbeat, reducing resource consumption

Previous error log issues have been resolved:
- ❌ Before: `Failed to register node` and `Failed to send heartbeat`
- ✅ Now: Disconnects immediately after discovery, no error logs

### 3. Manage Identity

```bash
# Generate new node identity
openclaw-collab identity generate

# Show current identity
openclaw-collab identity show

# Verify node ID
openclaw-collab identity verify did:openclaw:ed25519:abc123...
```

## 🏗️ Architecture

### Core Components

1. **Identity Layer (Identity)**
   - Ed25519 key pair generation
   - DID format: `did:openclaw:ed25519:{base64(publicKey)}`
   - Message signing and verification

2. **Protocol Layer (Protocol)**
   - JSON-RPC 2.0 protocol
   - Signed request/response support
   - Standardized task format

3. **Node Layer (Node)**
   - Collaboration node implementation
   - Capability registration and discovery
   - Task reception and execution

4. **Relay Layer (Relay)**
   - Message routing server
   - Node registration and heartbeat
   - Task broadcasting and forwarding

### Communication Flow

```
┌─────────┐     ┌─────────┐     ┌─────────┐
│ Node A  │────▶│ Relay   │────▶│ Node B  │
│ (Requester)│  │ Server  │     │ (Executor)│
└─────────┘     └─────────┘     └─────────┘
     │                │                │
     │ 1. Register    │                │
     │    Capabilities│                │
     │───────────────▶│                │
     │                │                │
     │ 2. Delegate    │                │
     │    Task        │                │
     │───────────────▶│                │
     │                │ 3. Broadcast   │
     │                │    Task        │
     │                │───────────────▶│
     │                │                │
     │                │ 4. Execute     │
     │                │    Task        │
     │                │◀───────────────│
     │ 5. Return      │                │
     │    Result      │                │
     │◀───────────────│                │
```

## 📖 API Documentation

### Identity Management

```typescript
import { IdentityManager } from 'openclaw-collab';

// Generate new node identity
const identity = await IdentityManager.generateNodeIdentity();
console.log(identity.nodeId); // did:openclaw:ed25519:...

// Sign message
const signature = await IdentityManager.signJsonPayload(
  { hello: 'world' },
  identity.privateKey!
);

// Verify signature
const isValid = await IdentityManager.verifyJsonPayload(
  { hello: 'world' },
  signature,
  identity.publicKey
);
```

### Collaboration Node

```typescript
import { CollaborationNode, ConfigManager } from 'openclaw-collab';

// Load configuration
const config = await ConfigManager.loadNodeConfig();

// Create node
const node = new CollaborationNode(config);

// Initialize and connect
await node.initialize();
await node.connect();

// Delegate task
const taskId = await node.delegateTask({
  taskType: 'web_scrape',
  input: { url: 'https://example.com' },
  budget: '100_credits'
});

// Discover nodes
const nodes = await node.discoverNodes(['web_scrape', 'code_execution']);
```

### Relay Server

```typescript
import { RelayServer, ConfigManager } from 'openclaw-collab';

// Load configuration
const config = await ConfigManager.loadRelayConfig();

// Create server
const relay = new RelayServer(config);

// Start server
await relay.start();

// Get statistics
const stats = relay.getStats();
console.log(`Connected nodes: ${stats.nodes}`);
```

## 🔧 Configuration

### Node Configuration

Create `openclaw-collab.config.json`:

```json
{
  "node": {
    "id": "did:openclaw:ed25519:...",
    "privateKey": "base64_encoded_private_key",
    "name": "My OpenClaw Node"
  },
  "relay": {
    "url": "ws://localhost:8080",
    "reconnectInterval": 30,
    "timeout": 60
  },
  "capabilities": {
    "list": ["code_execution", "web_search", "data_analysis"],
    "resources": {
      "cpu": 4,
      "memory": "8gb",
      "storage": "10gb"
    },
    "pricing": "free",
    "metadata": {
      "location": "us-east-1",
      "version": "1.0.0"
    }
  },
  "logging": {
    "level": "info",
    "format": "pretty",
    "file": "./logs/node.log"
  }
}
```

### Relay Server Configuration

Create `openclaw-collab-relay.config.json`:

```json
{
  "server": {
    "host": "0.0.0.0",
    "port": 8080,
    "maxConnections": 1000,
    "heartbeatInterval": 30
  },
  "security": {
    "requireSignatures": true,
    "allowedOrigins": ["*"],
    "rateLimit": {
      "enabled": true,
      "windowMs": 60000,
      "maxRequests": 100
    }
  },
  "logging": {
    "level": "info",
    "format": "pretty",
    "file": "./logs/relay.log"
  }
}
```

## 📋 Task Types

The platform supports various task types:

| Task Type | Description | Input Example |
|-----------|-------------|---------------|
| `web_scrape` | Web data scraping | `{url: "...", selector: "..."}` |
| `code_execution` | Code execution | `{language: "python", code: "..."}` |
| `data_analysis` | Data analysis | `{data: "...", analysis_type: "..."}` |
| `image_generation` | Image generation | `{prompt: "...", size: "512x512"}` |
| `text_summarization` | Text summarization | `{text: "...", max_length: 200}` |
| `translation` | Translation | `{text: "...", target_lang: "zh-CN"}` |

## 🔒 Security

### Authentication
- All nodes use Ed25519 key pairs for authentication
- Each message includes a digital signature
- Relay servers can be configured to require signature verification

### Message Security
- Messages use JSON-RPC 2.0 format
- Support for end-to-end encryption (future version)
- Timestamp verification to prevent replay attacks

### Access Control
- Capability-based access control
- Configurable rate limiting
- Node reputation system

## 🧪 Examples

Check the `examples/` directory for complete examples:

```bash
# Run examples
npx tsx examples/basic_usage.ts
```

## 📊 Monitoring and Logging

### Log Levels
- `debug`: Detailed debugging information
- `info`: General operation information
- `warn`: Warning information
- `error`: Error information

### Monitoring Metrics
- Number of connected nodes
- Number of active tasks
- Message throughput
- Node reputation scores

## 🔄 Development

### Project Structure

```
openclaw-collab/
├── src/
│   ├── identity/     # Identity management
│   ├── protocol/     # Communication protocol
│   ├── node/         # Collaboration node
│   ├── relay/        # Relay server
│   ├── config/       # Configuration management
│   ├── cli/          # Command-line interface
│   ├── types/        # TypeScript type definitions
│   └── index.ts      # Main entry point
├── examples/         # Usage examples
├── tests/           # Test files
└── dist/            # Compiled output
```

### Development Commands

```bash
# Development mode (watch for file changes)
npm run dev

# Run tests
npm test

# Code linting
npm run lint

# Code formatting
npm run format

# Build project
npm run build
```

## 🤝 Contributing

Contributions are welcome! Please see [CONTRIBUTING.md](CONTRIBUTING.md) for details.

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 🙏 Acknowledgments

- Thanks to all contributors and users
- Inspired by decentralized computing and federated learning
- Uses excellent open-source libraries: TypeScript, WebSocket, Ed25519, etc.

## 📞 Support

- Issue tracking: [GitHub Issues](https://github.com/gerryqi/openclaw-collab/issues)
- Documentation: [GitHub Wiki](https://github.com/gerryqi/openclaw-collab/wiki)
- Discussions: [GitHub Discussions](https://github.com/gerryqi/openclaw-collab/discussions)

---

**OpenClaw Collaboration Platform** - Enabling OpenClaw instances to work together and create greater value!