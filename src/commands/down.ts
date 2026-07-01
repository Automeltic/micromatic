import { Command } from 'commander';
import { ObservabilityStack } from '../lib/observability';
import { logger } from '../utils/logger';

export const DownCommand = new Command('down')
  .description('Stop local development environment')
  .action(async () => {
    try {
      logger.header('Stopping Local Development Environment');

      const observabilityStack = new ObservabilityStack();
      await observabilityStack.stopStack();

      logger.success('Local development environment stopped!');
    } catch (error) {
      logger.error(`Failed to stop environment: ${error}`);
      process.exit(1);
    }
  });
