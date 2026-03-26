# Contributing Guide

Thank you for your interest in contributing to the OpenClaw Collaboration Platform! This guide will help you understand how to contribute to the project.

## 📋 Table of Contents

- [Code of Conduct](#code-of-conduct)
- [How to Contribute](#how-to-contribute)
- [Development Environment Setup](#development-environment-setup)
- [Code Standards](#code-standards)
- [Testing Guide](#testing-guide)
- [Commit Guidelines](#commit-guidelines)
- [Pull Request Process](#pull-request-process)
- [Project Structure](#project-structure)
- [Common Tasks](#common-tasks)
- [Getting Help](#getting-help)

## 🤝 Code of Conduct

We are committed to creating a friendly, respectful, and inclusive environment for all contributors. Please adhere to the following guidelines:

- Respect different perspectives and experiences
- Accept constructive criticism
- Focus on what is best for the community
- Show empathy towards other community members

Any form of harassment, discrimination, or inappropriate behavior is unacceptable.

## 🚀 How to Contribute

### Reporting Issues

If you find a bug or have a feature suggestion, please first check if there is already a related issue. If not, create a new issue with:

1. **Clear Title**: Briefly describe the issue
2. **Detailed Description**: Problem description, reproduction steps, expected behavior
3. **Environment Information**: Operating system, Node.js version, project version
4. **Relevant Logs**: Error logs, console output
5. **Screenshots/Recordings**: If applicable

### Contributing Code

1. **Fork the Repository**: Click the "Fork" button in the top-right corner of the GitHub page
2. **Clone the Repository**: `git clone https://github.com/gerryqi/openclaw-collab.git`
3. **Create a Branch**: `git checkout -b feature/your-feature-name`
4. **Make Changes**: Follow the code standards
5. **Run Tests**: Ensure all tests pass
6. **Commit Changes**: Follow the commit guidelines
7. **Push Branch**: `git push origin feature/your-feature-name`
8. **Create PR**: Create a Pull Request on GitHub

### Contributing Documentation

Documentation improvements are equally important! You can:

- Fix spelling or grammar errors
- Improve clarity of existing documentation
- Add missing documentation
- Translate documentation to other languages

## 🛠️ Development Environment Setup

### Prerequisites

- Node.js 18+ (recommended 20+)
- npm 9+ or yarn 1.22+ or pnpm 8+
- Git

### Installation Steps

1. **Clone the Repository**
   ```bash
   git clone https://github.com/gerryqi/openclaw-collab.git
   cd openclaw-collab
   ```

2. **Install Dependencies**
   ```bash
   npm install
   # or
   yarn install
   # or
   pnpm install
   ```

3. **Build the Project**
   ```bash
   npm run build
   ```

4. **Run Development Server**
   ```bash
   npm run dev
   ```

### Development Tools

The project uses the following development tools:

- **TypeScript**: Type-safe JavaScript superset
- **ESLint**: Code quality checking
- **Prettier**: Code formatting
- **Vitest**: Unit testing framework
- **tsx**: TypeScript execution environment

## 📝 Code Standards

### Code Style

We use ESLint and Prettier to maintain code consistency. Before committing, please run:

```bash
npm run lint      # Check code quality
npm run format    # Format code
```

### TypeScript Standards

1. **Type Definitions**: All public APIs must have type definitions
2. **Interfaces First**: Prefer interfaces over type aliases
3. **Strict Mode**: Enable TypeScript strict mode
4. **Avoid Any**: Try to avoid using the `any` type

### Naming Conventions

- **Variables/Functions**: camelCase
- **Classes/Interfaces**: PascalCase
- **Constants**: UPPER_SNAKE_CASE
- **Files**: kebab-case.ts
- **Directories**: kebab-case

### File Organization

- Each file should not exceed 500 lines
- Each function should not exceed 50 lines
- Each class should not exceed 1000 lines
- Single Responsibility Principle

### Error Handling

- Use try-catch for asynchronous errors
- Throw meaningful error messages
- Use custom error classes
- Log errors

### Logging

Use Pino for structured logging:

```typescript
import { logger } from './utils/logger';

logger.info({ userId, action }, 'User performed action');
logger.error({ error, context }, 'Operation failed');
```

## 🧪 Testing Guide

### Test Structure

```
tests/
├── unit/           # Unit tests
├── integration/    # Integration tests
├── e2e/           # End-to-end tests
└── fixtures/      # Test data
```

### Running Tests

```bash
npm test           # Run all tests
npm run test:unit  # Run only unit tests
npm run test:cov   # Run tests and generate coverage report
```

### Test Coverage Requirements

- Core functionality: ≥80%
- Public APIs: ≥90%
- Edge cases: Must be tested

### Testing Best Practices

1. **AAA Pattern**: Arrange, Act, Assert
2. **Descriptive Test Names**: `describe('Feature Name', () => {})`
3. **Independent Tests**: Each test should run independently
4. **Mock External Dependencies**: Use Vitest's mock functionality
5. **Clean Up Resources**: Clean up created resources after tests

### Example Test

```typescript
import { describe, it, expect, beforeEach } from 'vitest';
import { IdentityManager } from '../src/identity';

describe('IdentityManager', () => {
  let identityManager: IdentityManager;

  beforeEach(() => {
    identityManager = new IdentityManager();
  });

  it('should generate valid node identity', async () => {
    // Arrange
    const expectedPrefix = 'did:openclaw:ed25519:';
    
    // Act
    const identity = await identityManager.generateNodeIdentity();
    
    // Assert
    expect(identity.nodeId).toMatch(new RegExp(`^${expectedPrefix}`));
    expect(identity.publicKey).toBeDefined();
  });
});
```

## 📤 Commit Guidelines

### Commit Message Format

Use [Conventional Commits](https://www.conventionalcommits.org/) specification:

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

### Commit Types

- **feat**: New feature
- **fix**: Bug fix
- **docs**: Documentation update
- **style**: Code formatting changes (no functional impact)
- **refactor**: Code refactoring
- **test**: Test-related changes
- **chore**: Build process or auxiliary tool changes
- **perf**: Performance optimization
- **ci**: CI configuration changes

### Example

```
feat(identity): Add Ed25519 key pair generation

- Implement key pair generation
- Add DID format support
- Add signature verification functionality

Closes #123
```

### Pre-commit Checks

Before committing, please run:

```bash
npm run lint      # Code checking
npm run test      # Run tests
npm run build     # Ensure build succeeds
```

## 🔄 Pull Request Process

### PR Creation

1. **Ensure Branch is Up-to-Date**:
   ```bash
   git checkout main
   git pull origin main
   git checkout your-branch
   git rebase main
   ```

2. **Resolve Conflicts**: If there are conflicts, resolve them

3. **Push Changes**:
   ```bash
   git push origin your-branch
   ```

4. **Create PR**: Create a Pull Request on GitHub

### PR Description Template

```markdown
## Change Description
<!-- Briefly describe the changes in this PR -->

## Related Issue
<!-- Link related issue, e.g., Closes #123 -->

## Change Type
- [ ] Bug Fix
- [ ] New Feature
- [ ] Documentation Update
- [ ] Code Refactoring
- [ ] Test Addition/Update
- [ ] Other (please describe)

## Testing
- [ ] Unit tests added/updated
- [ ] Integration tests added/updated
- [ ] All tests pass

## Checklist
- [ ] Code follows project standards
- [ ] Documentation updated
- [ ] No new warnings introduced
- [ ] Appropriate tests added
- [ ] Self-tested

## Screenshots/Recordings
<!-- If applicable, add screenshots or recordings -->
```

### PR Review

- At least 1 maintainer approval required
- All CI checks must pass
- Code must follow project standards
- Must have appropriate test coverage

### PR Merge

- Use "Squash and merge" to merge PR
- Write meaningful merge commit message
- Delete feature branch

## 🏗️ Project Structure

```
openclaw-collab/
├── src/                    # Source code
│   ├── identity/          # Identity management
│   │   ├── index.ts       # Main entry
│   │   ├── manager.ts     # Identity manager
│   │   ├── types.ts       # Type definitions
│   │   └── utils.ts       # Utility functions
│   ├── protocol/          # Communication protocol
│   │   ├── index.ts
│   │   ├── message.ts     # Message format
│   │   ├── rpc.ts         # JSON-RPC implementation
│   │   └── validation.ts  # Message validation
│   ├── node/              # Collaboration node
│   │   ├── index.ts
│   │   ├── manager.ts     # Node manager
│   │   ├── discovery.ts   # Node discovery
│   │   └── delegation.ts  # Task delegation
│   ├── relay/             # Relay server
│   │   ├── index.ts
│   │   ├── server.ts      # WebSocket server
│   │   ├── routing.ts     # Message routing
│   │   └── registry.ts    # Node registry
│   ├── config/            # Configuration management
│   │   ├── index.ts
│   │   ├── loader.ts      # Configuration loader
│   │   └── schema.ts      # Configuration schema
│   ├── cli/               # Command-line interface
│   │   ├── index.ts
│   │   ├── commands/      # CLI commands
│   │   └── utils.ts
│   ├── types/             # Global type definitions
│   │   └── index.ts
│   ├── utils/             # Utility functions
│   │   ├── logger.ts      # Logging
│   │   ├── crypto.ts      # Cryptographic utilities
│   │   └── validation.ts  # Validation utilities
│   └── index.ts           # Main entry
├── examples/              # Usage examples
│   └── basic_usage.ts
├── tests/                 # Test files
├── docs/                  # Documentation
├── scripts/               # Build scripts
└── dist/                  # Build output
```

## 🔧 Common Tasks

### Adding New Features

1. **Create Feature Branch**:
   ```bash
   git checkout -b feat/new-feature
   ```

2. **Implement Feature**:
   - Create relevant modules under `src/`
   - Add type definitions
   - Implement core logic
   - Add error handling

3. **Add Tests**:
   - Unit tests
   - Integration tests (if needed)
   - Edge case tests

4. **Update Documentation**:
   - API documentation
   - Usage examples
   - README updates

### Fixing Bugs

1. **Reproduce Bug**:
   - Create minimal reproduction example
   - Add test case

2. **Analyze Cause**:
   - Review related code
   - Check logs
   - Use debugging tools

3. **Fix Bug**:
   - Write fix code
   - Add regression test

4. **Verify Fix**:
   - Run all tests
   - Manual testing

### Refactoring Code

1. **Analyze Current State**:
   - Identify code smells
   - Assess refactoring impact

2. **Create Plan**:
   - Small-step refactoring
   - Keep tests passing

3. **Execute Refactoring**:
   - Use IDE refactoring tools
   - Run tests frequently

4. **Verify Results**:
   - Functionality remains unchanged
   - Performance not degraded

## 📚 Documentation Guidelines

### Documentation Structure

```
docs/
├── api/              # API documentation
├── guides/           # Usage guides
├── architecture/     # Architecture documentation
├── contributing/     # Contributing guide
└── examples/         # Example code
```

### Documentation Standards

- Use Markdown format
- Include code examples
- Keep updated
- Chinese and English versions

### Generating API Documentation

```bash
npm run docs         # Generate API documentation
```

## 🐛 Debugging Guide

### Common Issues

1. **Build Failure**:
   - Check TypeScript errors
   - Check dependency versions
   - Clean node_modules and reinstall

2. **Test Failure**:
   - Check test environment
   - Review test logs
   - Run single test file

3. **Runtime Errors**:
   - Check log level
   - Enable debug mode
   - Use Node.js debugger

### Debugging Tools

- **Node.js Debugger**: `node --inspect`
- **VS Code Debug Configuration**: `.vscode/launch.json`
- **Log Level**: Set `LOG_LEVEL=debug`

## 🤔 Getting Help

### Communication Channels

- **GitHub Issues**: Report bugs and feature requests
- **GitHub Discussions**: Discussions and Q&A
- **Pull Requests**: Code contributions

### Before Seeking Help

1. Check existing documentation
2. Search related issues
3. Try to reproduce the issue
4. Collect relevant information

### Question Template

```
## Problem Description
[Clearly describe the problem]

## Environment Information
- Operating System:
- Node.js Version:
- Project Version:
- Relevant Configuration:

## Reproduction Steps
1. 
2. 
3. 

## Expected Behavior
[Describe expected behavior]

## Actual Behavior
[Describe actual behavior]

## Relevant Logs
[Paste relevant logs]
```

## 🙏 Acknowledgments

Thank you to all contributors for your time and effort! Your contributions make this project better.

---

**Note**: This guide may be updated as the project evolves. Please check for the latest version regularly.