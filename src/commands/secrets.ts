import { Command } from 'commander';
import * as fs from 'fs-extra';
import * as path from 'path';
import { SecretInjector } from '../lib/secret-injector';
import { ConfigManager } from '../lib/config';
import { logger } from '../utils/logger';

export const SecretsCommand = new Command('secrets')
  .description('Manage service secrets')
  .addCommand(
    new Command('inject')
      .description('Inject secrets into a service')
      .option('-s, --service <name>', 'Service name')
      .option('-p, --provider <provider>', 'Secret provider: dotenv|vault|aws', 'dotenv')
      .action(async (options) => {
        try {
          logger.header('Inject Secrets');

          const configManager = new ConfigManager();
          const config = await configManager.load();

          if (!config) {
            logger.error('No micromatic.json found. Run micromatic init first.');
            process.exit(1);
          }

          let service = config.services[0];
          if (options.service) {
            service = config.services.find(s => s.name === options.service) || service;
          }

          if (!service) {
            logger.error('Service not found');
            process.exit(1);
          }

          const secretInjector = new SecretInjector();
          const serviceDir = path.join(process.cwd(), service.name);

          if (options.provider === 'dotenv') {
            await secretInjector.injectSecrets(service, serviceDir);
          } else {
            await secretInjector.injectSecretsFromProvider(service, serviceDir, options.provider);
          }

          logger.success('Secrets injected!');
        } catch (error) {
          logger.error(`Failed to inject secrets: ${error}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('generate')
      .description('Generate .env from .env.example')
      .option('-s, --service <name>', 'Service name')
      .action(async (options) => {
        try {
          logger.header('Generate .env from .env.example');

          const configManager = new ConfigManager();
          const config = await configManager.load();

          if (!config) {
            logger.error('No micromatic.json found. Run micromatic init first.');
            process.exit(1);
          }

          let service = config.services[0];
          if (options.service) {
            service = config.services.find(s => s.name === options.service) || service;
          }

          if (!service) {
            logger.error('Service not found');
            process.exit(1);
          }

          const secretInjector = new SecretInjector();
          const serviceDir = path.join(process.cwd(), service.name);
          const envPath = await secretInjector.generateEnvFromExamples(serviceDir);

          logger.success(`.env generated at ${envPath}`);
        } catch (error) {
          logger.error(`Failed to generate .env: ${error}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('list')
      .description('List secret keys for a service')
      .option('-s, --service <name>', 'Service name')
      .action(async (options) => {
        try {
          logger.header('Service Secrets');

          const configManager = new ConfigManager();
          const config = await configManager.load();

          if (!config) {
            logger.error('No micromatic.json found. Run micromatic init first.');
            process.exit(1);
          }

          let service = config.services[0];
          if (options.service) {
            service = config.services.find(s => s.name === options.service) || service;
          }

          if (!service) {
            logger.error('Service not found');
            process.exit(1);
          }

          if (service.secrets.length === 0) {
            logger.warning('No secrets configured for this service');
            return;
          }

          const headers = ['Key', 'Provider', 'Path/Default'];
          const rows = service.secrets.map(s => [
            s.key,
            s.provider,
            s.path || s.defaultValue || '(prompt)'
          ]);

          logger.table(headers, rows);
        } catch (error) {
          logger.error(`Failed to list secrets: ${error}`);
          process.exit(1);
        }
      })
  );
