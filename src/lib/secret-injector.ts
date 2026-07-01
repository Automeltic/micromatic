import * as fs from 'fs-extra';
import * as path from 'path';
import * as dotenv from 'dotenv';
import { Service, Secret } from './types';
import { logger } from '../utils/logger';

export interface SecretProvider {
  name: string;
  read(key: string, options?: any): Promise<string | null>;
  write(key: string, value: string, options?: any): Promise<void>;
}

export class DotEnvProvider implements SecretProvider {
  name = 'dotenv';
  private envPath: string;

  constructor(envPath?: string) {
    this.envPath = envPath || path.join(process.cwd(), '.env');
  }

  async read(key: string): Promise<string | null> {
    if (await fs.pathExists(this.envPath)) {
      const content = await fs.readFile(this.envPath, 'utf-8');
      const envConfig = dotenv.parse(content);
      return envConfig[key] || null;
    }
    return null;
  }

  async write(key: string, value: string): Promise<void> {
    const existing: Record<string, string> = {};
    if (await fs.pathExists(this.envPath)) {
      const content = await fs.readFile(this.envPath, 'utf-8');
      const envConfig = dotenv.parse(content);
      Object.assign(existing, envConfig);
    }
    existing[key] = value;
    const lines = Object.entries(existing).map(([k, v]) => `${k}=${v}`);
    await fs.writeFile(this.envPath, lines.join('\n'), 'utf-8');
  }

  async readAll(): Promise<Record<string, string>> {
    if (await fs.pathExists(this.envPath)) {
      return dotenv.parse(await fs.readFile(this.envPath, 'utf-8'));
    }
    return {};
  }
}

export class VaultProvider implements SecretProvider {
  name = 'vault';
  private url: string;
  private token: string;
  private pathPrefix: string;

  constructor(url?: string, token?: string, pathPrefix?: string) {
    this.url = url || process.env.VAULT_URL || 'http://localhost:8200';
    this.token = token || process.env.VAULT_TOKEN || '';
    this.pathPrefix = pathPrefix || 'secret';
  }

  async read(key: string, options?: { path?: string }): Promise<string | null> {
    const secretPath = options?.path || `${this.pathPrefix}/${key}`;
    throw new Error('Vault provider requires axios. Implement HTTP calls to Vault API.');
  }

  async write(key: string, value: string, options?: { path?: string }): Promise<void> {
    throw new Error('Vault write not implemented. Use Vault CLI or API directly.');
  }
}

export class AWSProvider implements SecretProvider {
  name = 'aws-secrets-manager';
  private region: string;

  constructor(region?: string) {
    this.region = region || process.env.AWS_REGION || 'us-east-1';
  }

  async read(key: string): Promise<string | null> {
    throw new Error('AWS Secrets Manager requires AWS SDK. Implement credential-based access.');
  }

  async write(key: string, value: string): Promise<void> {
    throw new Error('AWS Secrets Manager write not implemented.');
  }
}

export class SecretInjector {
  private providers: Map<string, SecretProvider>;

  constructor() {
    this.providers = new Map();
    this.registerProvider(new DotEnvProvider());
  }

  registerProvider(provider: SecretProvider): void {
    this.providers.set(provider.name, provider);
  }

  getProvider(name: string): SecretProvider | undefined {
    return this.providers.get(name);
  }

  async injectSecrets(service: Service, serviceDir: string): Promise<void> {
    logger.startSpinner(`Injecting secrets for ${service.name}...`);

    try {
      const envPath = path.join(serviceDir, '.env');
      const envExamplePath = path.join(serviceDir, '.env.example');

      if (!(await fs.pathExists(envExamplePath))) {
        logger.warning('No .env.example found, skipping secret injection');
        return;
      }

      const exampleContent = await fs.readFile(envExamplePath, 'utf-8');
      const existingEnv = await fs.pathExists(envPath)
        ? await fs.readFile(envPath, 'utf-8')
        : '';

      const existingValues = this.parseEnvFile(existingEnv);
      const exampleValues = this.parseEnvFile(exampleContent);

      const finalEnv: Record<string, string> = { ...exampleValues };

      for (const secret of service.secrets) {
        if (existingValues[secret.key]) {
          finalEnv[secret.key] = existingValues[secret.key];
        } else if (secret.defaultValue) {
          finalEnv[secret.key] = secret.defaultValue;
        } else if (secret.provider === 'dotenv') {
          const value = await this.promptForSecret(secret.key);
          finalEnv[secret.key] = value;
        }
      }

      const lines = Object.entries(finalEnv)
        .filter(([_, v]) => v !== undefined && v !== '')
        .map(([k, v]) => `${k}=${v}`);

      await fs.writeFile(envPath, lines.join('\n') + '\n', 'utf-8');

      logger.stopSpinner(true, `Secrets injected for ${service.name}`);
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async injectSecretsFromProvider(
    service: Service,
    serviceDir: string,
    providerName: string
  ): Promise<void> {
    const provider = this.getProvider(providerName);
    if (!provider) {
      throw new Error(`Unknown secret provider: ${providerName}`);
    }

    const envPath = path.join(serviceDir, '.env');

    for (const secret of service.secrets) {
      if (secret.provider === providerName) {
        const value = await provider.read(secret.key, { path: secret.path });
        if (value) {
          const existing = await fs.pathExists(envPath)
            ? await fs.readFile(envPath, 'utf-8')
            : '';
          const envVars = this.parseEnvFile(existing);
          envVars[secret.key] = value;
          const lines = Object.entries(envVars).map(([k, v]) => `${k}=${v}`);
          await fs.writeFile(envPath, lines.join('\n') + '\n', 'utf-8');
        }
      }
    }
  }

  async generateEnvFromExamples(serviceDir: string): Promise<string> {
    const envExamplePath = path.join(serviceDir, '.env.example');
    const envPath = path.join(serviceDir, '.env');

    if (await fs.pathExists(envExamplePath)) {
      const exampleContent = await fs.readFile(envExamplePath, 'utf-8');
      await fs.writeFile(envPath, exampleContent, 'utf-8');
      return envPath;
    }

    throw new Error('.env.example not found');
  }

  private parseEnvFile(content: string): Record<string, string> {
    const result: Record<string, string> = {};
    const lines = content.split('\n');

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex > 0) {
        const key = trimmed.substring(0, eqIndex).trim();
        const value = trimmed.substring(eqIndex + 1).trim();
        result[key] = value;
      }
    }

    return result;
  }

  private async promptForSecret(key: string): Promise<string> {
    return new Promise((resolve) => {
      const readline = require('readline');
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout
      });

      rl.question(`Enter value for ${key} (or press Enter to leave empty): `, (answer: string) => {
        rl.close();
        resolve(answer.trim());
      });
    });
  }
}

export const secretInjector = new SecretInjector();
