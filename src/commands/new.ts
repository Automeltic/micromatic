import { Command } from 'commander';
import * as path from 'path';
import * as fs from 'fs-extra';
import { ScaffoldManager } from '../lib/scaffold-manager';
import { SecretInjector } from '../lib/secret-injector';
import { CIPipelineGenerator } from '../lib/ci-generator';
import { OrchestrationGenerator } from '../lib/orchestration';
import { logger } from '../utils/logger';
import { ScaffoldParams } from '../lib/types';

export const NewCommand = new Command('new')
  .description('Scaffold a new microservice')
  .action(async () => {
    try {
      logger.header('Create New Microservice');

      const { default: inquirer } = await import('inquirer');
      const answers = await inquirer.prompt([
        {
          type: 'input',
          name: 'serviceName',
          message: 'Service name:',
          validate: (input: string) => {
            if (!input.match(/^[a-z0-9-]+$/)) {
              return 'Service name must be lowercase alphanumeric with hyphens';
            }
            return true;
          }
        },
        {
          type: 'list',
          name: 'language',
          message: 'Select language:',
          choices: ['nodejs', 'go', 'python', 'java', 'rust']
        },
        {
          type: 'number',
          name: 'port',
          message: 'Service port:',
          default: 3000
        },
        {
          type: 'checkbox',
          name: 'dependencies',
          message: 'Select dependencies:',
          choices: [
            { name: 'PostgreSQL', value: { name: 'postgres', type: 'postgresql', version: '15', port: 5432 } },
            { name: 'Redis', value: { name: 'redis', type: 'redis', version: '7', port: 6379 } },
            { name: 'MongoDB', value: { name: 'mongodb', type: 'mongodb', version: '6', port: 27017 } },
            { name: 'RabbitMQ', value: { name: 'rabbitmq', type: 'rabbitmq', version: '3', port: 5672 } }
          ]
        },
        {
          type: 'input',
          name: 'secrets',
          message: 'Secret keys (comma-separated, e.g., JWT_SECRET,DB_PASSWORD):',
          filter: (input: string) => {
            if (!input.trim()) return [];
            return input.split(',').map((s: string) => s.trim()).filter(Boolean).map((key: string) => ({
              key,
              defaultValue: ''
            }));
          }
        },
        {
          type: 'list',
          name: 'ciProvider',
          message: 'CI/CD provider:',
          choices: ['github', 'gitlab', 'none']
        },
        {
          type: 'list',
          name: 'orchestrationType',
          message: 'Orchestration:',
          choices: ['docker-compose', 'kubernetes', 'both']
        }
      ]);

      const params: ScaffoldParams = {
        serviceName: answers.serviceName,
        language: answers.language,
        port: answers.port,
        dependencies: answers.dependencies || [],
        secrets: answers.secrets || [],
        ciProvider: answers.ciProvider,
        orchestrationType: answers.orchestrationType
      };

      const scaffoldManager = new ScaffoldManager();
      const result = await scaffoldManager.scaffoldService(params);

      logger.success(`Service ${params.serviceName} scaffolded successfully!`);
      logger.list(result.files);

      const serviceDir = path.join(process.cwd(), params.serviceName);

      const secretInjector = new SecretInjector();
      await secretInjector.injectSecrets(result.service, serviceDir);

      if (params.ciProvider !== 'none') {
        const ciGenerator = new CIPipelineGenerator();

        if (params.ciProvider === 'github') {
          await fs.ensureDir(path.join(serviceDir, '.github/workflows'));
          await ciGenerator.generateGitHubActions(result.service, path.join(serviceDir, `.github/workflows/ci.yml`));
        } else if (params.ciProvider === 'gitlab') {
          await ciGenerator.generateGitLabCI(result.service, path.join(serviceDir, `.gitlab-ci.yml`));
        }
      }

      if (params.orchestrationType === 'docker-compose' || params.orchestrationType === 'both') {
        const orchestrationGenerator = new OrchestrationGenerator();
        await orchestrationGenerator.generateDockerCompose(
          [result.service],
          path.join(serviceDir, 'docker-compose.yml')
        );
      }

      if (params.orchestrationType === 'kubernetes' || params.orchestrationType === 'both') {
        const orchestrationGenerator = new OrchestrationGenerator();
        await fs.ensureDir(path.join(serviceDir, 'k8s'));
        await orchestrationGenerator.generateKubernetesManifests(
          result.service,
          path.join(serviceDir, 'k8s')
        );
      }

      logger.success('All files generated!');
      console.log(`\nTo get started:`);
      console.log(`  cd ${params.serviceName}`);
      console.log(`  npm install`);
      console.log(`  npm run dev`);
    } catch (error) {
      logger.error(`Failed to create service: ${error}`);
      process.exit(1);
    }
  });
