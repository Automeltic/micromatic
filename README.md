# MicroMatic

MicroMatic is a NodeJS-based command-line interface that streamlines the lifecycle of microservices. With a single command, developers can scaffold a new service from a choice of language templates, automatically wire up Docker Compose or Kubernetes manifests, inject secrets from environment managers, and spin up an integrated Prometheus-Grafana stack for observability.

## Features

- **Multi-Language Support**: Scaffold services in Node.js, Go, Python, Java, or Rust
- **Container Orchestration**: Generate Docker Compose or Kubernetes manifests with health checks and resource limits
- **Secret Management**: Inject secrets from dotenv, HashiCorp Vault, or AWS Secrets Manager
- **Observability Stack**: Spin up Prometheus and Grafana with pre-configured dashboards
- **CI/CD Pipeline Generation**: Generate GitHub Actions, GitLab CI, CircleCI, or Jenkins pipelines
- **Template System**: Extensible template registry for custom service templates

## Installation

```bash
npm install -g micromatic
```

Or install from source:

```bash
git clone https://github.com/your-org/micromatic.git
cd micromatic
npm install
npm run build
npm link
```

## Quick Start

### Initialize a new project

```bash
micromatic init
```

### Create a new microservice

```bash
micromatic new
```

Follow the interactive prompts to configure your service:

1. Enter service name (lowercase, hyphenated)
2. Select language (Node.js, Go, Python, Java, Rust)
3. Set port number
4. Choose dependencies (PostgreSQL, Redis, MongoDB, RabbitMQ)
5. Add secret keys
6. Select CI/CD provider
7. Choose orchestration type (Docker Compose, Kubernetes, or both)

### Generated Service Structure

```
my-service/
├── src/                    # Source code
├── test/                   # Tests
├── .env.example            # Environment variables template
├── docker-compose.yml       # Docker Compose configuration
├── k8s/                    # Kubernetes manifests
│   ├── deployment.yaml
│   ├── service.yaml
│   └── configmap.yaml
├── .github/workflows/       # GitHub Actions CI
│   └── ci.yml
└── micromatic.json          # Service configuration
```

## Commands

### `micromatic new`
Scaffold a new microservice from templates.

### `micromatic init`
Initialize a new MicroMatic project or monorepo.

### `micromatic generate`
Generate additional configuration files.

```bash
micromatic generate orchestration --service my-service --type docker-compose
micromatic generate ci --service my-service --provider github
micromatic generate secrets --service my-service --provider dotenv
```

### `micromatic up`
Start the local development environment with observability stack.

```bash
micromatic up                    # Start all services
micromatic up --service my-service  # Start specific service
micromatic up --dev              # Start with hot reload
```

### `micromatic down`
Stop the local development environment.

```bash
micromatic down
```

### `micromatic status`
Show status of local development environment.

```bash
micromatic status
```

### `micromatic template`
Manage service templates.

```bash
micromatic template list        # List available templates
micromatic template add         # Add a template from git
micromatic template remove <name>  # Remove a template
```

### `micromatic secrets`
Manage service secrets.

```bash
micromatic secrets inject --service my-service --provider dotenv
micromatic secrets generate --service my-service
micromatic secrets list --service my-service
```

## Configuration

### micromatic.json

The `micromatic.json` file is the single source of truth for service configuration:

```json
{
  "projectName": "my-microservices",
  "orchestrationType": "docker-compose",
  "secretsProvider": "dotenv",
  "services": [
    {
      "name": "user-svc",
      "language": "go",
      "port": 8080,
      "template": "go-gin",
      "templateVersion": "1.0.0",
      "healthCheckPath": "/health",
      "healthCheckInterval": "30s",
      "healthCheckTimeout": "5s",
      "metricsPort": 9090,
      "logFormat": "json",
      "dependencies": [
        {
          "name": "postgres",
          "type": "postgresql",
          "version": "15",
          "port": 5432,
          "envVarPrefix": "DB"
        }
      ],
      "secrets": [
        {
          "key": "JWT_SECRET",
          "provider": "vault",
          "path": "secret/user-svc/jwt"
        }
      ],
      "observability": {
        "metricsPort": 9090,
        "logFormat": "json"
      },
      "ciProvider": "github",
      "orchestrationType": "docker-compose",
      "secretsProvider": "dotenv"
    }
  ],
  "version": "1.0.0"
}
```

## Observability Stack

MicroMatic includes a pre-configured observability stack:

- **Prometheus**: Metrics collection and alerting
- **Grafana**: Visualization and dashboards
- **Node Exporter**: System metrics
- **cAdvisor**: Container metrics

Access points:
- Grafana: http://localhost:3000 (admin/admin)
- Prometheus: http://localhost:9090

## CI/CD Templates

MicroMatic generates CI pipelines with:

- **Lint**: Code quality checks
- **Test**: Unit and integration tests with service dependencies
- **Build**: Docker image builds with layer caching
- **Deploy**: Deployment to staging/production

## Development

### Prerequisites

- Node.js 18+
- Docker and Docker Compose
- kubectl (for Kubernetes features)

### Building from Source

```bash
git clone https://github.com/your-org/micromatic.git
cd micromatic
npm install
npm run build
```

### Running Tests

```bash
npm test
```

### Linking for Local Development

```bash
npm link
micromatic --help
```

## Architecture

MicroMatic follows a modular architecture:

```
┌─────────────────────────────────────────────────────┐
│                    CLI Entry                        │
│                   (Commander.js)                   │
└─────────────────────┬───────────────────────────────┘
                      │
┌─────────────────────┴───────────────────────────────┐
│                   Core Modules                       │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────┐  │
│  │   Template   │  │   Scaffold  │  │   Config   │  │
│  │   Engine     │  │   Manager   │  │   Manager  │  │
│  └──────────────┘  └──────────────┘  └────────────┘  │
│  ┌──────────────┐  ┌──────────────┐  ┌────────────┐  │
│  │ Orchestration│  │    Secret    │  │    CI     │  │
│  │  Generator   │  │   Injector   │  │  Generator │  │
│  └──────────────┘  └──────────────┘  └────────────┘  │
│  ┌──────────────┐                                     │
│  │ Observability│                                     │
│  │    Stack     │                                     │
│  └──────────────┘                                     │
└─────────────────────────────────────────────────────┘
```

## Contributing

Contributions are welcome! Please read our contributing guidelines before submitting PRs.

## License

MIT License - see LICENSE file for details.
