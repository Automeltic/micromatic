import * as fs from 'fs-extra';
import * as path from 'path';
import YAML from 'yaml';
import Handlebars from 'handlebars';
import { Service, OrchestrationResult, KubernetesManifests } from './types';
import { logger } from '../utils/logger';

export class OrchestrationGenerator {
  async generateDockerCompose(services: Service[], outputPath: string): Promise<string> {
    logger.startSpinner('Generating Docker Compose file...');

    try {
      const dockerCompose = {
        version: '3.8',
        services: {} as Record<string, any>,
        networks: {
          micromatic: {
            driver: 'bridge'
          }
        },
        volumes: {} as Record<string, any>
      };

      for (const service of services) {
        const serviceConfig = this.buildDockerComposeService(service);
        dockerCompose.services[service.name] = serviceConfig;

        for (const dep of service.dependencies) {
          if (!dockerCompose.services[dep.name]) {
            dockerCompose.services[dep.name] = this.buildDependencyService(dep);
          }
        }

        if (service.dependencies.some(d => d.type === 'postgresql')) {
          dockerCompose.volumes[`${service.name}-db-data`] = null;
        }
      }

      const yamlContent = YAML.stringify(dockerCompose);
      await fs.writeFile(outputPath, yamlContent, 'utf-8');

      logger.stopSpinner(true, 'Docker Compose file generated');
      return outputPath;
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async generateKubernetesManifests(
    service: Service,
    outputDir: string
  ): Promise<KubernetesManifests> {
    logger.startSpinner('Generating Kubernetes manifests...');

    try {
      await fs.ensureDir(outputDir);

      const deployment = await this.generateDeployment(service);
      const serviceManifest = await this.generateService(service);
      const configMap = await this.generateConfigMap(service);

      const manifests: KubernetesManifests = {
        deployment: path.join(outputDir, 'deployment.yaml'),
        service: path.join(outputDir, 'service.yaml'),
        configMap: path.join(outputDir, 'configmap.yaml')
      };

      await fs.writeFile(manifests.deployment, deployment, 'utf-8');
      await fs.writeFile(manifests.service, serviceManifest, 'utf-8');
      await fs.writeFile(manifests.configMap, configMap, 'utf-8');

      if (service.dependencies.length > 0) {
        const hpa = await this.generateHPA(service);
        manifests.hpa = path.join(outputDir, 'hpa.yaml');
        await fs.writeFile(manifests.hpa, hpa, 'utf-8');
      }

      logger.stopSpinner(true, 'Kubernetes manifests generated');
      return manifests;
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  private buildDockerComposeService(service: Service): any {
    const config: any = {
      build: {
        context: `./${service.name}`,
        dockerfile: 'Dockerfile'
      },
      container_name: service.name,
      ports: [`${service.port}:${service.port}`],
      environment: this.buildEnvironment(service),
      networks: ['micromatic'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD', 'wget', '--no-verbose', '--tries=1', '--spider', `http://localhost:${service.port}${service.healthCheckPath}`],
        interval: service.healthCheckInterval,
        timeout: service.healthCheckTimeout,
        retries: 3,
        start_period: '30s'
      },
      volumes: [
        `./${service.name}:/app`
      ],
      depends_on: this.buildDependsOn(service)
    };

    if (service.observability.metricsPort) {
      config.ports.push(`${service.observability.metricsPort}:${service.observability.metricsPort}`);
    }

    return config;
  }

  private buildDependencyService(dep: any): any {
    const config: any = {
      image: this.getDependencyImage(dep.type, dep.version),
      container_name: dep.name,
      ports: [`${dep.port}:${dep.port}`],
      environment: {},
      networks: ['micromatic'],
      restart: 'unless-stopped',
      healthcheck: {
        test: ['CMD', 'redis-cli', 'ping'],
        interval: '30s',
        timeout: '5s',
        retries: 3
      }
    };

    if (dep.type === 'postgresql') {
      config.environment = {
        POSTGRES_USER: 'user',
        POSTGRES_PASSWORD: 'password',
        POSTGRES_DB: dep.name
      };
      config.volumes = [`${dep.name}-db-data:/var/lib/postgresql/data`];
    }

    return config;
  }

  private getDependencyImage(type: string, version: string): string {
    const images: Record<string, string> = {
      postgresql: `postgres:${version || '15'}`,
      redis: `redis:${version || '7'}-alpine`,
      mongodb: `mongo:${version || '6'}`,
      mysql: `mysql:${version || '8'}`,
      rabbitmq: `rabbitmq:${version || '3-management'}`,
      kafka: `confluentinc/cp-kafka:${version || '7.4.0'}`,
      elasticsearch: `elasticsearch:${version || '8.10.0'}`,
      memcached: `memcached:${version || '1.6'}-alpine`
    };

    return images[type] || `${type}:${version || 'latest'}`;
  }

  private buildEnvironment(service: Service): Record<string, string> {
    const env: Record<string, string> = {
      SERVICE_NAME: service.name,
      PORT: String(service.port),
      NODE_ENV: 'development'
    };

    for (const dep of service.dependencies) {
      const prefix = (dep.envVarPrefix || dep.name).toUpperCase().replace(/-/g, '_');
      env[`${prefix}_HOST`] = dep.name;
      env[`${prefix}_PORT`] = String(dep.port);
    }

    return env;
  }

  private buildDependsOn(service: Service): Record<string, any> {
    const depends: Record<string, any> = {};

    for (const dep of service.dependencies) {
      depends[dep.name] = {
        condition: 'service_healthy'
      };
    }

    return depends;
  }

  private async generateDeployment(service: Service): Promise<string> {
    const template = `apiVersion: apps/v1
kind: Deployment
metadata:
  name: {{serviceName}}
  labels:
    app: {{serviceName}}
    version: v1
spec:
  replicas: 2
  selector:
    matchLabels:
      app: {{serviceName}}
  template:
    metadata:
      labels:
        app: {{serviceName}}
        version: v1
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "{{metricsPort}}"
        prometheus.io/path: "/metrics"
    spec:
      containers:
        - name: {{serviceName}}
          image: {{serviceName}}:latest
          imagePullPolicy: IfNotPresent
          ports:
            - name: http
              containerPort: {{port}}
              protocol: TCP
            - name: metrics
              containerPort: {{metricsPort}}
              protocol: TCP
          envFrom:
            - configMapRef:
                name: {{serviceName}}-config
          env:
            - name: SERVICE_NAME
              value: "{{serviceName}}"
          livenessProbe:
            httpGet:
              path: {{healthCheckPath}}
              port: http
            initialDelaySeconds: 30
            periodSeconds: 10
            timeoutSeconds: 5
            failureThreshold: 3
          readinessProbe:
            httpGet:
              path: {{healthCheckPath}}
              port: http
            initialDelaySeconds: 5
            periodSeconds: 5
            timeoutSeconds: 3
            failureThreshold: 3
          resources:
            requests:
              memory: "128Mi"
              cpu: "100m"
            limits:
              memory: "512Mi"
              cpu: "500m"
`;

    const compiled = Handlebars.compile(template);
    return compiled({
      serviceName: service.name,
      port: service.port,
      metricsPort: service.observability.metricsPort,
      healthCheckPath: service.healthCheckPath
    });
  }

  private async generateService(service: Service): Promise<string> {
    const template = `apiVersion: v1
kind: Service
metadata:
  name: {{serviceName}}
  labels:
    app: {{serviceName}}
spec:
  type: ClusterIP
  ports:
    - name: http
      port: {{port}}
      targetPort: http
      protocol: TCP
    - name: metrics
      port: {{metricsPort}}
      targetPort: metrics
      protocol: TCP
  selector:
    app: {{serviceName}}
`;

    const compiled = Handlebars.compile(template);
    return compiled({
      serviceName: service.name,
      port: service.port,
      metricsPort: service.observability.metricsPort
    });
  }

  private async generateConfigMap(service: Service): Promise<string> {
    const template = `apiVersion: v1
kind: ConfigMap
metadata:
  name: {{serviceName}}-config
  labels:
    app: {{serviceName}}
data:
  SERVICE_NAME: "{{serviceName}}"
  PORT: "{{port}}"
  NODE_ENV: "production"
{{#each dependencies}}
  {{envVarPrefix}}_HOST: "{{name}}"
  {{envVarPrefix}}_PORT: "{{port}}"
{{/each}}
`;

    const compiled = Handlebars.compile(template);
    return compiled({
      serviceName: service.name,
      port: service.port,
      dependencies: service.dependencies.map(d => ({
        name: d.name,
        envVarPrefix: (d.envVarPrefix || d.name).toUpperCase().replace(/-/g, '_'),
        port: d.port
      }))
    });
  }

  private async generateHPA(service: Service): Promise<string> {
    const template = `apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: {{serviceName}}-hpa
  labels:
    app: {{serviceName}}
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: {{serviceName}}
  minReplicas: 2
  maxReplicas: 10
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 70
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 80
`;

    const compiled = Handlebars.compile(template);
    return compiled({ serviceName: service.name });
  }

  async generateTestDockerCompose(services: Service[], outputPath: string): Promise<string> {
    logger.startSpinner('Generating test Docker Compose file...');

    try {
      const dockerCompose = {
        version: '3.8',
        services: {} as Record<string, any>,
        networks: {
          micromatic_test: {
            driver: 'bridge'
          }
        }
      };

      for (const service of services) {
        const serviceConfig = {
          build: {
            context: `./${service.name}`,
            dockerfile: 'Dockerfile'
          },
          container_name: `${service.name}_test`,
          command: 'npm test',
          environment: this.buildEnvironment(service),
          networks: ['micromatic_test'],
          depends_on: this.buildDependsOn(service),
          volumes: [
            `./${service.name}:/app`
          ]
        };

        dockerCompose.services[`${service.name}_test`] = serviceConfig;

        for (const dep of service.dependencies) {
          if (!dockerCompose.services[dep.name]) {
            dockerCompose.services[dep.name] = this.buildDependencyService(dep);
            dockerCompose.services[dep.name].networks = ['micromatic_test'];
          }
        }
      }

      const yamlContent = YAML.stringify(dockerCompose);
      await fs.writeFile(outputPath, yamlContent, 'utf-8');

      logger.stopSpinner(true, 'Test Docker Compose file generated');
      return outputPath;
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }
}

export const orchestrationGenerator = new OrchestrationGenerator();
