import { Command } from 'commander';
import * as path from 'path';
import * as fs from 'fs-extra';
import { ObservabilityStack } from '../lib/observability';
import { ConfigManager } from '../lib/config';
import { logger } from '../utils/logger';

export const UpCommand = new Command('up')
  .description('Start local development environment with observability stack')
  .option('-s, --service <name>', 'Service name to include in metrics')
  .option('-d, --dev', 'Start with hot reload (development mode)')
  .action(async (options) => {
    try {
      logger.header('Starting Local Development Environment');

      const configManager = new ConfigManager();
      const config = await configManager.load();

      let services: any[] = [];
      if (config) {
        services = config.services;
      }

      if (options.service) {
        const service = services.find(s => s.name === options.service);
        if (service) {
          services = [service];
        }
      }

      const observabilityStack = new ObservabilityStack();

      if (!(await fs.pathExists(path.join(process.cwd(), 'observability', 'docker-compose.yml')))) {
        await observabilityStack.setupStack();
      }

      await observabilityStack.startStack(services);

      if (options.dev) {
        logger.info('Starting development mode with hot reload...');
        logger.warning('Development mode requires nodemon to be installed in your project');
      }

      logger.success('Local development environment started!');
      console.log(`
  View services at: http://localhost:3000 (Grafana)
  Prometheus at:    http://localhost:9090

  Press Ctrl+C to stop the environment.
`);
    } catch (error) {
      logger.error(`Failed to start environment: ${error}`);
      process.exit(1);
    }
  });
