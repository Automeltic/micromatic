import { Command } from 'commander';
import { TemplateEngine } from '../lib/template-engine';
import { logger } from '../utils/logger';

export const TemplateCommand = new Command('template')
  .description('Manage service templates')
  .addCommand(
    new Command('list')
      .description('List available templates')
      .action(async () => {
        try {
          logger.header('Available Templates');

          const templateEngine = new TemplateEngine();
          const templates = await templateEngine.listTemplates();

          if (templates.length === 0) {
            logger.warning('No templates found');
            return;
          }

          const headers = ['Name', 'Language', 'Version', 'Description'];
          const rows = templates.map(t => [
            t.name,
            t.language,
            t.version,
            t.description
          ]);

          logger.table(headers, rows);
        } catch (error) {
          logger.error(`Failed to list templates: ${error}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('add')
      .description('Add a template from a git repository')
      .action(async () => {
        try {
          logger.header('Add Template');

          const { default: inquirer } = await import('inquirer');
          const answers = await inquirer.prompt([
            {
              type: 'input',
              name: 'name',
              message: 'Template name:',
              validate: (input: string) => {
                if (!input.match(/^[a-z0-9-]+$/)) {
                  return 'Template name must be lowercase alphanumeric with hyphens';
                }
                return true;
              }
            },
            {
              type: 'input',
              name: 'url',
              message: 'Git repository URL:',
              validate: (input: string) => {
                if (!input.startsWith('http') && !input.startsWith('git')) {
                  return 'Please enter a valid git URL';
                }
                return true;
              }
            }
          ]);

          const templateEngine = new TemplateEngine();
          await templateEngine.addTemplateFromUrl(answers.url, answers.name);

          logger.success(`Template ${answers.name} added!`);
        } catch (error) {
          logger.error(`Failed to add template: ${error}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('remove')
      .description('Remove a template')
      .argument('<name>', 'Template name to remove')
      .action(async (name: string) => {
        try {
          const templateEngine = new TemplateEngine();
          await templateEngine.removeTemplate(name);
          logger.success(`Template ${name} removed!`);
        } catch (error) {
          logger.error(`Failed to remove template: ${error}`);
          process.exit(1);
        }
      })
  );
