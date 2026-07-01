import * as fs from 'fs-extra';
import * as path from 'path';
import { ProjectConfig, Service } from './types';

export class ConfigManager {
  private configPath: string;
  private config: ProjectConfig | null = null;

  constructor(cwd: string = process.cwd()) {
    this.configPath = path.join(cwd, 'micromatic.json');
  }

  async load(): Promise<ProjectConfig | null> {
    try {
      if (await fs.pathExists(this.configPath)) {
        const content = await fs.readFile(this.configPath, 'utf-8');
        this.config = JSON.parse(content);
        return this.config;
      }
      return null;
    } catch (error) {
      throw new Error(`Failed to load config from ${this.configPath}: ${error}`);
    }
  }

  async save(config: ProjectConfig): Promise<void> {
    try {
      await fs.writeFile(
        this.configPath,
        JSON.stringify(config, null, 2),
        'utf-8'
      );
      this.config = config;
    } catch (error) {
      throw new Error(`Failed to save config to ${this.configPath}: ${error}`);
    }
  }

  async updateService(serviceName: string, updates: Partial<Service>): Promise<void> {
    const config = await this.load();
    if (!config) {
      throw new Error('No micromatic.json found. Run micromatic init first.');
    }

    const serviceIndex = config.services.findIndex(s => s.name === serviceName);
    if (serviceIndex === -1) {
      throw new Error(`Service ${serviceName} not found in micromatic.json`);
    }

    config.services[serviceIndex] = { ...config.services[serviceIndex], ...updates };
    await this.save(config);
  }

  async addService(service: Service): Promise<void> {
    const config = await this.load();
    if (!config) {
      throw new Error('No micromatic.json found. Run micromatic init first.');
    }

    const existingIndex = config.services.findIndex(s => s.name === service.name);
    if (existingIndex !== -1) {
      throw new Error(`Service ${service.name} already exists`);
    }

    config.services.push(service);
    await this.save(config);
  }

  async removeService(serviceName: string): Promise<void> {
    const config = await this.load();
    if (!config) {
      throw new Error('No micromatic.json found. Run micromatic init first.');
    }

    const serviceIndex = config.services.findIndex(s => s.name === serviceName);
    if (serviceIndex === -1) {
      throw new Error(`Service ${serviceName} not found`);
    }

    config.services.splice(serviceIndex, 1);
    await this.save(config);
  }

  getConfig(): ProjectConfig | null {
    return this.config;
  }

  async exists(): Promise<boolean> {
    return fs.pathExists(this.configPath);
  }

  async createDefault(projectName: string): Promise<ProjectConfig> {
    const defaultConfig: ProjectConfig = {
      projectName,
      orchestrationType: 'docker-compose',
      secretsProvider: 'dotenv',
      services: [],
      version: '1.0.0'
    };

    await this.save(defaultConfig);
    return defaultConfig;
  }

  async getService(serviceName: string): Promise<Service | null> {
    const config = await this.load();
    if (!config) return null;
    return config.services.find(s => s.name === serviceName) || null;
  }

  async getAllServices(): Promise<Service[]> {
    const config = await this.load();
    return config?.services || [];
  }
}

export const configManager = new ConfigManager();
