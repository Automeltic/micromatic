import { Command } from 'commander';
import { ObservabilityStack } from '../lib/observability';
import { ConfigManager } from '../lib/config';
import { logger } from '../utils/logger';

export const StatusCommand = new Command('status')
  .description('Show status of local development environment')
  .option('-s, --service <name>', 'Service name')
  .action(async (options) => {
    try {
      logger.header('Micromatic Status');

      const configManager = new ConfigManager();
      const config = await configManager.load();

      if (config) {
        logger.subheader(`Project: ${config.projectName}`);
        logger.subheader('Services:');

        for (const service of config.services) {
          console.log(`  - ${service.name} (${service.language}) on port ${service.port}`);
        }
        console.log();
      }

      const observabilityStack = new ObservabilityStack();
      const status = await observabilityStack.getStatus();

      logger.subheader('Observability Stack:');
      if (status.running) {
        logger.success('Running');
        logger.list(status.services);
      } else {
        logger.warning('Not running');
      }

      console.log();
      console.log('  To start: micromatic up');
      console.log('  To stop:  micromatic down');
    } catch (error) {
      logger.error(`Failed to get status: ${error}`);
      process.exit(1);
    }
  });
