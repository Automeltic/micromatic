import * as fs from 'fs-extra';
import * as path from 'path';
import Handlebars from 'handlebars';
import { TemplateInfo, ScaffoldParams, Service } from './types';

export class TemplateEngine {
  private templatesPath: string;

  constructor(templatesPath?: string) {
    this.templatesPath = templatesPath || path.join(__dirname, '..', '..', '..', 'templates');
  }

  async listTemplates(): Promise<TemplateInfo[]> {
    const templates: TemplateInfo[] = [];
    const entries = await fs.readdir(this.templatesPath, { withFileTypes: true });

    for (const entry of entries) {
      if (entry.isDirectory()) {
        const templatePath = path.join(this.templatesPath, entry.name);
        const manifestPath = path.join(templatePath, 'manifest.json');

        if (await fs.pathExists(manifestPath)) {
          const manifest = await fs.readJson(manifestPath);
          templates.push({
            name: manifest.name,
            language: manifest.language,
            version: manifest.version,
            description: manifest.description,
            path: templatePath
          });
        }
      }
    }

    return templates;
  }

  async getTemplate(name: string): Promise<TemplateInfo | null> {
    const templates = await this.listTemplates();
    return templates.find(t => t.name === name) || null;
  }

  async renderTemplate(
    templateName: string,
    templateFile: string,
    context: Record<string, any>
  ): Promise<string> {
    const templatePath = path.join(this.templatesPath, templateName, templateFile);

    if (!(await fs.pathExists(templatePath))) {
      throw new Error(`Template ${templateName}/${templateFile} not found`);
    }

    const templateContent = await fs.readFile(templatePath, 'utf-8');
    const compiled = Handlebars.compile(templateContent);
    return compiled(context);
  }

  async renderServiceFiles(
    templateName: string,
    serviceDir: string,
    params: ScaffoldParams
  ): Promise<void> {
    const templatePath = path.join(this.templatesPath, templateName);

    if (!(await fs.pathExists(templatePath))) {
      throw new Error(`Template ${templateName} not found`);
    }

    const templateFiles = await this.getTemplateFiles(templatePath);
    const context = this.buildContext(params);

    for (const file of templateFiles) {
      const relativePath = path.relative(templatePath, file);
      const destPath = path.join(serviceDir, relativePath);

      const ext = path.extname(file);
      if (ext === '.hbs') {
        const templateContent = await fs.readFile(file, 'utf-8');
        const compiled = Handlebars.compile(templateContent);
        const rendered = compiled(context);
        const finalPath = destPath.replace(/\.hbs$/, '');
        await fs.ensureDir(path.dirname(finalPath));
        await fs.writeFile(finalPath, rendered, 'utf-8');
      } else if (ext === '.json' && path.basename(file) === 'manifest.json') {
        continue;
      } else {
        await fs.ensureDir(path.dirname(destPath));
        await fs.copy(file, destPath);
      }
    }
  }

  private async getTemplateFiles(dir: string): Promise<string[]> {
    const files: string[] = [];
    const entries = await fs.readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        const subFiles = await this.getTemplateFiles(fullPath);
        files.push(...subFiles);
      } else {
        files.push(fullPath);
      }
    }

    return files;
  }

  private buildContext(params: ScaffoldParams): Record<string, any> {
    return {
      serviceName: params.serviceName,
      language: params.language,
      port: params.port,
      template: params.template || params.language,
      projectName: params.projectName || 'my-project',
      dependencies: params.dependencies || [],
      secrets: params.secrets || [],
      ciProvider: params.ciProvider || 'github',
      orchestrationType: params.orchestrationType || 'docker-compose',
      secretsProvider: params.secretsProvider || 'dotenv',
      healthCheckPath: '/health',
      healthCheckInterval: '30s',
      healthCheckTimeout: '5s',
      metricsPort: params.port + 1000,
      logFormat: 'json',
      year: new Date().getFullYear(),
      camelServiceName: this.toCamelCase(params.serviceName),
      pascalServiceName: this.toPascalCase(params.serviceName),
      kebabServiceName: this.toKebabCase(params.serviceName)
    };
  }

  private toCamelCase(str: string): string {
    return str.replace(/[-_](.)/g, (_, c) => c.toUpperCase());
  }

  private toPascalCase(str: string): string {
    return str.charAt(0).toUpperCase() + str.slice(1).replace(/[-_](.)/g, (_, c) => c.toUpperCase());
  }

  private toKebabCase(str: string): string {
    return str.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  }

  async addTemplateFromUrl(url: string, name: string): Promise<void> {
    const tempPath = path.join(this.templatesPath, '.temp');
    await fs.ensureDir(tempPath);
    throw new Error('Template registry from URL not yet implemented');
  }

  async removeTemplate(name: string): Promise<void> {
    const templatePath = path.join(this.templatesPath, name);
    if (await fs.pathExists(templatePath)) {
      await fs.remove(templatePath);
    }
  }
}

export const templateEngine = new TemplateEngine();
