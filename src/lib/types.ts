export interface Service {
  name: string;
  language: string;
  port: number;
  template: string;
  templateVersion: string;
  healthCheckPath: string;
  healthCheckInterval: string;
  healthCheckTimeout: string;
  metricsPort: number;
  logFormat: string;
  dependencies: Dependency[];
  secrets: Secret[];
  observability: ObservabilityConfig;
  ciProvider: string;
  orchestrationType: string;
  secretsProvider: string;
}

export interface Dependency {
  name: string;
  type: string;
  version: string;
  port: number;
  envVarPrefix: string;
}

export interface Secret {
  key: string;
  provider: string;
  path?: string;
  defaultValue?: string;
}

export interface ObservabilityConfig {
  metricsPort: number;
  logFormat: string;
}

export interface ProjectConfig {
  projectName: string;
  orchestrationType: string;
  secretsProvider: string;
  services: Service[];
  version: string;
}

export interface ScaffoldParams {
  serviceName: string;
  language: string;
  port: number;
  template?: string;
  dependencies?: { name: string; type: string; version: string; port: number; envVarPrefix?: string }[];
  secrets?: { key: string; defaultValue?: string }[];
  ciProvider?: string;
  orchestrationType?: string;
  secretsProvider?: string;
  projectName?: string;
  monorepo?: boolean;
}

export interface TemplateInfo {
  name: string;
  language: string;
  version: string;
  description: string;
  path: string;
}

export interface OrchestrationResult {
  dockerCompose?: string;
  kubernetesManifests?: KubernetesManifests;
}

export interface KubernetesManifests {
  deployment: string;
  service: string;
  configMap: string;
  hpa?: string;
}

export interface CIResult {
  provider: string;
  content: string;
  filePath: string;
}

export interface MicroMaticOptions {
  cwd?: string;
  config?: ProjectConfig;
}
