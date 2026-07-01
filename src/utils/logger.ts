import chalk from 'chalk';
import ora, { Ora } from 'ora';

export class Logger {
  private spinner: Ora | null = null;

  startSpinner(text: string): void {
    this.spinner = ora(text).start();
  }

  stopSpinner(success: boolean, text?: string): void {
    if (this.spinner) {
      if (success) {
        this.spinner.succeed(text || 'Done');
      } else {
        this.spinner.fail(text || 'Failed');
      }
      this.spinner = null;
    }
  }

  info(message: string): void {
    console.log(chalk.blue('ℹ'), message);
  }

  success(message: string): void {
    console.log(chalk.green('✓'), message);
  }

  error(message: string): void {
    console.error(chalk.red('✗'), message);
  }

  warning(message: string): void {
    console.warn(chalk.yellow('⚠'), message);
  }

  debug(message: string): void {
    if (process.env.DEBUG) {
      console.log(chalk.gray('⚙'), message);
    }
  }

  header(message: string): void {
    console.log(chalk.cyan('\n' + message));
  }

  subheader(message: string): void {
    console.log(chalk.cyanBright(message));
  }

  list(items: string[]): void {
    items.forEach(item => console.log(chalk.gray('  →'), item));
  }

  table(headers: string[], rows: string[][]): void {
    const headerRow = headers.map(h => chalk.bold(h)).join(' | ');
    console.log(chalk.gray('─'.repeat(headerRow.length)));
    console.log(headerRow);
    console.log(chalk.gray('─'.repeat(headerRow.length)));
    rows.forEach(row => {
      console.log(row.join(' | '));
    });
  }
}

export const logger = new Logger();
