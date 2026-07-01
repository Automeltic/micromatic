import { Command } from 'commander';
import { NewCommand } from './new';
import { InitCommand } from './init';
import { GenerateCommand } from './generate';
import { UpCommand } from './up';
import { DownCommand } from './down';
import { StatusCommand } from './status';
import { TemplateCommand } from './template';
import { SecretsCommand } from './secrets';
import { logger } from '../utils/logger';

export class CLI {
  private program: Command;

  constructor() {
    this.program = new Command();
    this.setupProgram();
  }

  private setupProgram(): void {
    this.program
      .name('micromatic')
      .description('NodeJS-based CLI that streamlines the lifecycle of microservices')
      .version('1.0.0');

    this.program.addCommand(NewCommand);
    this.program.addCommand(InitCommand);
    this.program.addCommand(GenerateCommand);
    this.program.addCommand(UpCommand);
    this.program.addCommand(DownCommand);
    this.program.addCommand(StatusCommand);
    this.program.addCommand(TemplateCommand);
    this.program.addCommand(SecretsCommand);

    this.program.on('command:*', () => {
      logger.error(`Invalid command: ${this.program.args.join(' ')}`);
      logger.info(`Run 'micromatic --help' for available commands`);
      process.exit(1);
    });
  }

  async run(args: string[]): Promise<void> {
    try {
      await this.program.parseAsync(args);
    } catch (error) {
      logger.error(`Command failed: ${error}`);
      process.exit(1);
    }
  }
}

export const cli = new CLI();
