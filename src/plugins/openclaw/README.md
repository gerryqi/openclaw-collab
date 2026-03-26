# OpenClaw Collaboration Network Plugin

Integrates OpenClaw AI capabilities into the OpenClaw-Collab collaboration network, making OpenClaw a capability node that can receive and execute AI tasks from the collaboration network.

## Features

- **AI Capability Integration**: Exposes OpenClaw's AI capabilities (text generation, code execution, web search, etc.) as collaboration network services
- **Task Delegation**: Receives and executes AI tasks from other collaboration nodes
- **Capability Discovery**: Automatically publishes supported capability lists to the collaboration network
- **Health Monitoring**: Real-time monitoring of plugin and OpenClaw gateway health status
- **Configuration Management**: Supports flexible configuration methods (file, environment variables, code)
- **Error Handling**: Comprehensive error handling and retry mechanisms

## Architecture Design

```
┌─────────────────────────────────┐
│     Collaboration Network Node  │
│  ┌─────────────────────────┐    │
│  │   OpenClaw Plugin       │    │
│  │  ┌─────────────────┐    │    │
│  │  │ Capability      │    │    │
│  │  │ Manager         │    │    │
│  │  └─────────────────┘    │    │
│  │  ┌─────────────────┐    │    │
│  │  │ Task Executor   │    │    │
│  │  └─────────────────┘    │    │
│  │  ┌─────────────────┐    │    │
│  │  │ OpenClaw        │◄───┼────┼─────┐
│  │  │ Adapter         │    │    │     │
│  │  └─────────────────┘    │    │     │
│  └─────────────────────────┘    │     │
│                                  │     │
│  ┌─────────────────────────┐    │     │
│  │ Collaboration Network   │    │     │
│  │ Protocol Handler        │    │     │
│  └─────────────────────────┘    │     │
└─────────────────────────────────┘     │
                                        │
┌─────────────────────────────────┐     │
│     OpenClaw Gateway            │     │
│  (running on localhost:18789)   │◄────┘
└─────────────────────────────────┘
```

## Installation

### Prerequisites

1. **OpenClaw Gateway**: Requires running OpenClaw gateway (default port 18789)
2. **Node.js**: Version 16 or higher
3. **OpenClaw-Collab**: Installed and configured collaboration network node

### Installation Steps

1. Copy the plugin directory to the `src/plugins/` directory of the OpenClaw-Collab project:

```bash
cp -r src/plugins/openclaw /path/to/openclaw-collab/src/plugins/
```

2. Install dependencies:

```bash
cd /path/to/openclaw-collab/src/plugins/openclaw
npm install
```

3. Build the plugin:

```bash
npm run build
```

## Configuration

### Configuration File Example

Create configuration file `openclaw-node.config.json`:

```json
{
  "node": {
    "id": "did:openclaw:ed25519:your-node-id",
    "privateKey": "your-private-key-here",
    "name": "OpenClaw AI Node"
  },
  "relay": {
    "url": "ws://localhost:8080",
    "reconnectInterval": 30000,
    "timeout": 60000
  },
  "plugins": {
    "openclaw": {
      "enabled": true,
      "gateway": {
        "url": "http://localhost:18789",
        "apiKey": "optional-api-key",
        "timeout": 30000,
        "maxRetries": 3,
        "defaultModel": "anthropic/claude-opus-4-6",
        "reconnectInterval": 5000
      },
      "capabilities": {
        "enabled": [
          "text_generation",
          "code_execution",
          "web_search",
          "summarization",
          "translation"
        ],
        "limits": {
          "maxConcurrentTasks": 5,
          "maxTokensPerTask": 4000,
          "rateLimit": "10/minute"
        },
        "pricing": {
          "model": "free",
          "tokensPerCredit": 1000,
          "defaultCredits": 1000
        }
      },
      "tasks": {
        "defaultModel": "anthropic/claude-opus-4-6",
        "defaultTemperature": 0.7,
        "maxExecutionTime": 300000,
        "retryOnFailure": true,
        "maxRetries": 2
      }
    }
  }
}
```

### Environment Variable Configuration

Can also be configured via environment variables:

```bash
# Node configuration
export NODE_ID="did:openclaw:ed25519:your-node-id"
export NODE_PRIVATE_KEY="your-private-key-here"
export NODE_NAME="OpenClaw AI Node"

# Relay configuration
export RELAY_URL="ws://localhost:8080"
export RELAY_RECONNECT_INTERVAL="30000"
export RELAY_TIMEOUT="60000"

# OpenClaw plugin configuration
export OPENCLAW_ENABLED="true"
export OPENCLAW_GATEWAY_URL="http://localhost:18789"
export OPENCLAW_API_KEY="optional-api-key"
export OPENCLAW_DEFAULT_MODEL="anthropic/claude-opus-4-6"
export OPENCLAW_CAPABILITIES="text_generation,code_execution,web_search"
export OPENCLAW_MAX_CONCURRENT_TASKS="5"
export OPENCLAW_MAX_TOKENS_PER_TASK="4000"
```

## Usage

### Using in Code

```typescript
import { createOpenClawPlugin } from './src/plugins/openclaw/src';

// Create plugin instance
const plugin = createOpenClawPlugin({
  enabled: true,
  gateway: {
    url: 'http://localhost:18789',
    timeout: 30000,
  },
});

// Initialize plugin
await plugin.initialize();

// Execute task
const task = {
  id: 'task-123',
  type: 'text_generation',
  parameters: {
    prompt: 'Please write a short article about artificial intelligence',
    model: 'anthropic/claude-opus-4-6',
    temperature: 0.7,
    max_tokens: 500,
  },
  metadata: {
    requester: 'node-456',
    priority: 'medium',
    timeout: 60000,
  },
};

const result = await plugin.executeTask(task);
console.log('Task result:', result);

// Get health status
const health = plugin.getHealthStatus();
console.log('Plugin health status:', health);

// Shutdown plugin
await plugin.shutdown();
```

### Integrating into Collaboration Network Node

Integrate plugin into collaboration network node:

```typescript
import { createOpenClawPlugin } from './plugins/openclaw/src';

class OpenClawNode {
  private plugin: OpenClawPlugin;
  
  constructor(config: any) {
    this.plugin = createOpenClawPlugin(config.plugins?.openclaw);
  }
  
  async start() {
    // Initialize plugin
    await this.plugin.initialize();
    
    // Register capabilities to collaboration network
    const capabilities = this.plugin.getCapabilities();
    await this.registerCapabilities(capabilities);
    
    // Set task handler
    this.setTaskHandler(async (task) => {
      return await this.plugin.executeTask(task);
    });
  }
  
  async stop() {
    await this.plugin.shutdown();
  }
  
  getHealthStatus() {
    return this.plugin.getHealthStatus();
  }
}
```

## Supported Capabilities

### 1. Text Generation (text_generation)
- **Description**: Generate text content using AI models
- **Parameters**:
  - `prompt`: Prompt text (required)
  - `model`: Model name (optional)
  - `temperature`: Temperature parameter 0-2 (optional, default 0.7)
  - `max_tokens`: Maximum token count (optional, default 2000)
  - `thinking_level`: Thinking level (optional)

### 2. Code Execution (code_execution)
- **Description**: Execute code and provide execution results
- **Parameters**:
  - `code`: Code content (required)
  - `language`: Programming language (optional)
  - `model`: Model name (optional)
  - `temperature`: Temperature parameter (optional, default 0.2)

### 3. Web Search (web_search)
- **Description**: Search web information and return summaries
- **Parameters**:
  - `query`: Search query (required)
  - `model`: Model name (optional)
  - `max_results`: Maximum number of results (optional)

### 4. Text Summarization (summarization)
- **Description**: Summarize long text content
- **Parameters**:
  - `text`: Original text content (required)
  - `model`: Model name (optional)
  - `max_length`: Maximum summary length (optional)

### 5. Text Translation (translation)
- **Description**: Translate text from one language to another
- **Parameters**:
  - `text`: Original text content (required)
  - `source_lang`: Source language (optional)
  - `target_lang`: Target language (optional)
  - `model`: Model name (optional)

### 6. Code Review (code_review)
- **Description**: Review code quality and provide improvement suggestions
- **Parameters**:
  - `code`: Code content (required)
  - `language`: Programming language (optional)
  - `focus_areas`: Focus areas array (optional)

### 7. Data Analysis (data_analysis)
- **Description**: Analyze data and provide insights
- **Parameters**:
  - `data`: Data content (required)
  - `analysis_type`: Analysis type (optional)
  - `format`: Output format (optional)

### 8. Question Answering (question_answering)
- **Description**: Answer user questions
- **Parameters**:
  - `question`: Question content (required)
  - `context`: Context information (optional)
  - `model`: Model name (optional)

## Error Handling

The plugin provides comprehensive error handling mechanisms:

### Error Types

1. **Configuration Error**: Configuration validation failed
2. **Connection Error**: Unable to connect to OpenClaw gateway
3. **Task Error**: Task execution failed
4. **Validation Error**: Task parameter validation failed
5. **Timeout Error**: Task execution timeout

### Error Response Format

```typescript
{
  taskId: string,
  result: null,
  error: "Error description",
  usage: {
    credits: 0,
    tokens: 0,
    executionTime: number
  },
  metadata: {
    errorType: "Error type",
    stackTrace: "Stack trace (development environment)",
    processedAt: "Timestamp"
  }
}
```

## Monitoring and Logging

### Health Check

The plugin provides health status checking:

```typescript
const health = plugin.getHealthStatus();
// Returns:
// {
//   status: 'healthy' | 'degraded' | 'unhealthy',
//   details: {
//     gatewayConnected: boolean,
//     lastHeartbeat: Date,
//     activeTasks: number,
//     errorRate: number
//   }
// }
```

### Log Levels

The plugin supports the following log levels:
- **INFO**: Regular operation logs
- **WARN**: Warning messages
- **ERROR**: Error messages
- **DEBUG**: Debug information (development environment)

## Performance Optimization

### Connection Pool Management

- Automatic reconnection mechanism
- Heartbeat detection
- Connection timeout handling

### Task Management

- Concurrent task limits
- Task priority handling
- Timeout task cleanup

### Resource Management

- Memory usage monitoring
- Token usage limits
- Request rate limiting

## Development Guide

### Project Structure

```
src/plugins/openclaw/
├── package.json              # Dependency configuration
├── README.md                 # This document
├── src/
│   ├── index.ts             # Plugin main entry
│   ├── types.ts             # Type definitions
│   ├── openclaw-adapter.ts  # OpenClaw gateway adapter
│   ├── task-executor.ts     # Task executor
│   └── capability-manager.ts # Capability manager
└── config/
    └── schema.ts            # Configuration schema
```

### Adding New Capabilities

1. Add capability definition in `capability-manager.ts`
2. Add task transformation logic in `task-executor.ts`
3. Update type definitions (if needed)
4. Add test cases

### Testing

Run tests:

```bash
# Unit tests
npm test

# Integration tests
npm run test:integration

# End-to-end tests
npm run test:e2e
```

## Troubleshooting

### Common Issues

1. **Cannot connect to OpenClaw gateway**
   - Check if gateway is running: `curl http://localhost:18789/health`
   - Check network connection
   - Verify API key (if used)

2. **Task execution failed**
   - Check task parameter format
   - Check OpenClaw gateway logs
   - Check model availability

3. **Performance issues**
   - Adjust concurrent task limits
   - Optimize task timeout settings
   - Monitor resource usage

### Debug Mode

Enable debug logging:

```typescript
const plugin = createOpenClawPlugin({
  // ... configuration
  debug: true  // Enable debug mode
});
```

## Contribution Guidelines

1. Fork the project
2. Create feature branch
3. Commit changes
4. Push to branch
5. Create Pull Request

### Code Standards

- Write in TypeScript
- Follow project code style
- Add appropriate comments
- Write unit tests

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) file for details.

## Support

- Issue Reporting: [GitHub Issues](https://github.com/your-repo/issues)
- Documentation: [Project Wiki](https://github.com/your-repo/wiki)
- Discussions: [GitHub Discussions](https://github.com/your-repo/discussions)

## Changelog

### v1.0.0 (2024-01-01)
- Initial version release
- Support for basic AI capabilities
- Integration into collaboration network
- Configuration management and health monitoring