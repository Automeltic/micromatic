import * as fs from 'fs-extra';
import * as path from 'path';
import simpleGit from 'simple-git';
import { ScaffoldParams, Service, ProjectConfig } from './types';
import { TemplateEngine } from './template-engine';
import { ConfigManager } from './config';
import { logger } from '../utils/logger';

export class ScaffoldManager {
  private templateEngine: TemplateEngine;
  private configManager: ConfigManager;

  constructor() {
    this.templateEngine = new TemplateEngine();
    this.configManager = new ConfigManager();
  }

  async scaffoldService(params: ScaffoldParams): Promise<{ service: Service; files: string[] }> {
    logger.startSpinner(`Scaffolding service ${params.serviceName}...`);

    try {
      const serviceDir = path.join(process.cwd(), params.serviceName);

      if (await fs.pathExists(serviceDir)) {
        throw new Error(`Directory ${serviceDir} already exists`);
      }

      await fs.ensureDir(serviceDir);

      const templateName = params.template || params.language;

      await this.templateEngine.renderServiceFiles(templateName, serviceDir, params);

      const envExamplePath = path.join(serviceDir, '.env.example');
      await this.createEnvExample(envExamplePath, params);

      const micromaticJsonPath = path.join(serviceDir, 'micromatic.json');
      await this.createServiceMicromaticJson(micromaticJsonPath, params, templateName);

      await this.initializeGitRepo(serviceDir);

      logger.stopSpinner(true, `Scaffolded service ${params.serviceName}`);
      logger.success(`Service files created in ${serviceDir}`);

      const service: Service = this.buildServiceFromParams(params, templateName);
      const files = await this.listCreatedFiles(serviceDir);

      return { service, files };
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async scaffoldMonorepo(projectName: string): Promise<ProjectConfig> {
    logger.startSpinner(`Creating monorepo ${projectName}...`);

    try {
      const monorepoDir = path.join(process.cwd(), projectName);
      await fs.ensureDir(monorepoDir);

      await fs.writeFile(
        path.join(monorepoDir, 'README.md'),
        `# ${projectName}\n\nMonorepo managed by MicroMatic\n`,
        'utf-8'
      );

      await fs.writeFile(
        path.join(monorepoDir, '.gitignore'),
        'node_modules\ndist\n.env\n*.log\n',
        'utf-8'
      );

      const config = await this.configManager.createDefault(projectName);

      logger.stopSpinner(true, `Created monorepo ${projectName}`);

      return config;
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async initializeGitRepo(dir: string): Promise<void> {
    const git = simpleGit(dir);
    await git.init();
    await git.addConfig('user.email', 'micromatic@local');
    await git.addConfig('user.name', 'MicroMatic');
  }

  private async createEnvExample(envPath: string, params: ScaffoldParams): Promise<void> {
    const lines = ['# Service Environment Variables', `# ${params.serviceName}`, ''];

    if (params.secrets && params.secrets.length > 0) {
      lines.push('# Secrets');
      for (const secret of params.secrets) {
        lines.push(`${secret.key}=${secret.defaultValue || ''}`);
      }
      lines.push('');
    }

    lines.push('# Service Configuration');
    lines.push(`PORT=${params.port}`);
    lines.push(`SERVICE_NAME=${params.serviceName}`);
    lines.push('NODE_ENV=development');
    lines.push('');
    lines.push('# Dependencies');
    if (params.dependencies) {
      for (const dep of params.dependencies) {
        const prefix = (dep.name || '').toUpperCase().replace(/-/g, '_');
        lines.push(`${prefix}_HOST=${dep.name}`);
        lines.push(`${prefix}_PORT=${dep.port}`);
      }
    }

    await fs.writeFile(envPath, lines.join('\n'), 'utf-8');
  }

  private async createServiceMicromaticJson(
    jsonPath: string,
    params: ScaffoldParams,
    templateName: string
  ): Promise<void> {
    const service: Service = this.buildServiceFromParams(params, templateName);
    const projectConfig: ProjectConfig = {
      projectName: params.projectName || params.serviceName,
      orchestrationType: params.orchestrationType || 'docker-compose',
      secretsProvider: params.secretsProvider || 'dotenv',
      services: [service],
      version: '1.0.0'
    };

    await fs.writeJson(jsonPath, projectConfig, { spaces: 2 });
  }

  private buildServiceFromParams(params: ScaffoldParams, templateName: string): Service {
    return {
      name: params.serviceName,
      language: params.language,
      port: params.port,
      template: templateName,
      templateVersion: '1.0.0',
      healthCheckPath: '/health',
      healthCheckInterval: '30s',
      healthCheckTimeout: '5s',
      metricsPort: params.port + 1000,
      logFormat: 'json',
      dependencies: (params.dependencies || []).map(d => ({
        name: d.name,
        type: d.type,
        version: d.version,
        port: d.port,
        envVarPrefix: (d.name || '').toUpperCase().replace(/-/g, '_')
      })),
      secrets: (params.secrets || []).map(s => ({
        key: s.key,
        provider: 'dotenv',
        defaultValue: s.defaultValue || ''
      })),
      observability: {
        metricsPort: params.port + 1000,
        logFormat: 'json'
      },
      ciProvider: params.ciProvider || 'github',
      orchestrationType: params.orchestrationType || 'docker-compose',
      secretsProvider: params.secretsProvider || 'dotenv'
    };
  }

  private toCamelCase(str: string): string {
    return str.replace(/[-_](.)/g, (_, c) => c.toUpperCase());
  }

  private toPascalCase(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1).replace(/[-_](.)/g, (_, c) => c.toUpperCase());
  }

  private toKebabCase(str: string): string {
    return str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  }

  private async listCreatedFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.name === '.git') continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const subFiles = await this.listCreatedFiles(fullPath);
        files.push(...subFiles);
      } else {
        files.push(fullPath);
      }
    }

    return files;
  }
}

export const scaffoldManager = new ScaffoldManager();
