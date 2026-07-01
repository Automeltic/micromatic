import { Command } from 'commander';
import { ScaffoldManager } from '../lib/scaffold-manager';
import { ConfigManager } from '../lib/config';
import { logger } from '../utils/logger';

export const InitCommand = new Command('init')
  .description('Initialize a new micromatic project or monorepo')
  .option('-n, --name <name>', 'Project name')
  .option('-m, --monorepo', 'Create as monorepo with multiple services')
  .action(async (options) => {
    try {
      logger.header('Initialize MicroMatic Project');

      let projectName = options.name;
      let isMonorepo = options.monorepo || false;

      if (!projectName) {
        const { default: inquirer } = await import('inquirer');
        const answers = await inquirer.prompt([
          {
            type: 'input',
            name: 'projectName',
            message: 'Project name:',
            validate: (input: string) => {
              if (!input.match(/^[a-z0-9-]+$/)) {
                return 'Project name must be lowercase alphanumeric with hyphens';
              }
              return true;
            }
          },
          {
            type: 'confirm',
            name: 'isMonorepo',
            message: 'Create as monorepo (multiple services)?',
            default: false
          }
        ]);
        projectName = answers.projectName;
        isMonorepo = answers.isMonorepo;
      }

      const configManager = new ConfigManager();

      if (await configManager.exists()) {
        const { default: inquirer } = await import('inquirer');
        logger.warning('micromatic.json already exists in this directory');
        const answer = await inquirer.prompt([
          {
            type: 'confirm',
            name: 'overwrite',
            message: 'Overwrite existing configuration?',
            default: false
          }
        ]);
        if (!answer.overwrite) {
          logger.info('Initialization cancelled');
          return;
        }
      }

      const scaffoldManager = new ScaffoldManager();

      if (isMonorepo) {
        await scaffoldManager.scaffoldMonorepo(projectName);
      } else {
        await configManager.createDefault(projectName);
      }

      logger.success(`Project ${projectName} initialized!`);

      if (isMonorepo) {
        logger.info('Monorepo structure created. Use `micromatic new` to add services.');
      } else {
        logger.info('Single service project created. Use `micromatic new` to scaffold a service.');
      }
    } catch (error) {
      logger.error(`Failed to initialize project: ${error}`);
      process.exit(1);
    }
  });
