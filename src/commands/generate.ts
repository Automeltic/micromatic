import { Command } from 'commander';
import * as path from 'path';
import * as fs from 'fs-extra';
import { OrchestrationGenerator } from '../lib/orchestration';
import { CIPipelineGenerator } from '../lib/ci-generator';
import { SecretInjector } from '../lib/secret-injector';
import { ConfigManager } from '../lib/config';
import { logger } from '../utils/logger';

export const GenerateCommand = new Command('generate')
  .description('Generate orchestration, CI, or secret files')
  .addCommand(
    new Command('orchestration')
      .description('Generate Docker Compose or Kubernetes manifests')
      .option('-s, --service <name>', 'Service name')
      .option('-t, --type <type>', 'Type: docker-compose|kubernetes|both', 'both')
      .action(async (options) => {
        try {
          logger.header('Generate Orchestration Files');

          const configManager = new ConfigManager();
          const config = await configManager.load();

          if (!config) {
            logger.error('No micromatic.json found. Run micromatic init first.');
            process.exit(1);
          }

          let service = config.services[0];
          if (options.service) {
            service = config.services.find(s => s.name === options.service) || config.services[0];
          }

          if (!service) {
            logger.error('Service not found');
            process.exit(1);
          }

          const orchestrationGenerator = new OrchestrationGenerator();

          if (options.type === 'docker-compose' || options.type === 'both') {
            const outputPath = path.join(process.cwd(), service.name, 'docker-compose.yml');
            await orchestrationGenerator.generateDockerCompose(config.services, outputPath);
          }

          if (options.type === 'kubernetes' || options.type === 'both') {
            const outputDir = path.join(process.cwd(), service.name, 'k8s');
            await fs.ensureDir(outputDir);
            await orchestrationGenerator.generateKubernetesManifests(service, outputDir);
          }

          logger.success('Orchestration files generated!');
        } catch (error) {
          logger.error(`Failed to generate orchestration: ${error}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('ci')
      .description('Generate CI pipeline')
      .option('-s, --service <name>', 'Service name')
      .option('-p, --provider <provider>', 'CI provider: github|gitlab|circleci|jenkins', 'github')
      .action(async (options) => {
        try {
          logger.header('Generate CI Pipeline');

          const configManager = new ConfigManager();
          const config = await configManager.load();

          if (!config) {
            logger.error('No micromatic.json found. Run micromatic init first.');
            process.exit(1);
          }

          let service = config.services[0];
          if (options.service) {
            service = config.services.find(s => s.name === options.service) || config.services[0];
          }

          if (!service) {
            logger.error('Service not found');
            process.exit(1);
          }

          const ciGenerator = new CIPipelineGenerator();
          const serviceDir = path.join(process.cwd(), service.name);

          if (options.provider === 'github') {
            await fs.ensureDir(path.join(serviceDir, '.github/workflows'));
            await ciGenerator.generateGitHubActions(
              service,
              path.join(serviceDir, '.github/workflows/ci.yml')
            );
          } else if (options.provider === 'gitlab') {
            await ciGenerator.generateGitLabCI(
              service,
              path.join(serviceDir, '.gitlab-ci.yml')
            );
          } else if (options.provider === 'circleci') {
            await fs.ensureDir(path.join(serviceDir, '.circleci'));
            await ciGenerator.generateCircleCI(
              service,
              path.join(serviceDir, '.circleci/config.yml')
            );
          } else if (options.provider === 'jenkins') {
            await ciGenerator.generateJenkinsfile(
              service,
              path.join(serviceDir, 'Jenkinsfile')
            );
          }

          logger.success('CI pipeline generated!');
        } catch (error) {
          logger.error(`Failed to generate CI: ${error}`);
          process.exit(1);
        }
      })
  )
  .addCommand(
    new Command('secrets')
      .description('Generate secrets from provider')
      .option('-s, --service <name>', 'Service name')
      .option('-p, --provider <provider>', 'Provider: dotenv|vault|aws', 'dotenv')
      .action(async (options) => {
        try {
          logger.header('Generate Secrets');

          const configManager = new ConfigManager();
          const config = await configManager.load();

          if (!config) {
            logger.error('No micromatic.json found. Run micromatic init first.');
            process.exit(1);
          }

          let service = config.services[0];
          if (options.service) {
            service = config.services.find(s => s.name === options.service) || config.services[0];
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

          logger.success('Secrets generated!');
        } catch (error) {
          logger.error(`Failed to generate secrets: ${error}`);
          process.exit(1);
        }
      })
  );
