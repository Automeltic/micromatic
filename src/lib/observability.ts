import * as fs from 'fs-extra';
import * as path from 'path';
import * as yaml from 'yaml';
import { Service } from './types';
import { logger } from '../utils/logger';
import { exec } from 'shelljs';

export class ObservabilityStack {
  private composeDir: string;
  private prometheusConfig: string;
  private grafanaDashboards: string;

  constructor(composeDir?: string) {
    this.composeDir = composeDir || path.join(process.cwd(), 'observability');
    this.prometheusConfig = path.join(this.composeDir, 'prometheus');
    this.grafanaDashboards = path.join(this.prometheusConfig, 'dashboards');
  }

  async setupStack(): Promise<void> {
    logger.startSpinner('Setting up observability stack...');

    try {
      await fs.ensureDir(this.prometheusConfig);
      await fs.ensureDir(this.grafanaDashboards);
      await fs.ensureDir(path.join(this.composeDir, 'grafana', 'provisioning', 'dashboards'));
      await fs.ensureDir(path.join(this.composeDir, 'grafana', 'provisioning', 'datasources'));

      await this.createDockerCompose();
      await this.createPrometheusConfig();
      await this.createGrafanaProvisioning();
      await this.createServiceDashboard();

      logger.stopSpinner(true, 'Observability stack set up');
      logger.info(`Configuration created in ${this.composeDir}`);
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async startStack(services: Service[] = []): Promise<void> {
    logger.startSpinner('Starting observability stack...');

    try {
      const composeFile = path.join(this.composeDir, 'docker-compose.yml');
      if (!(await fs.pathExists(composeFile))) {
        await this.setupStack();
      }

      const result = exec(
        `docker compose -f "${composeFile}" up -d`,
        { silent: true }
      );

      if (result.code !== 0) {
        throw new Error(`Failed to start stack: ${result.stderr}`);
      }

      await this.updatePrometheusConfig(services);

      logger.stopSpinner(true, 'Observability stack started');
      this.printAccessInfo();
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async stopStack(): Promise<void> {
    logger.startSpinner('Stopping observability stack...');

    try {
      const composeFile = path.join(this.composeDir, 'docker-compose.yml');
      const result = exec(
        `docker compose -f "${composeFile}" down`,
        { silent: true }
      );

      if (result.code !== 0) {
        throw new Error(`Failed to stop stack: ${result.stderr}`);
      }

      logger.stopSpinner(true, 'Observability stack stopped');
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async restartStack(): Promise<void> {
    await this.stopStack();
    await this.startStack();
  }

  async getStatus(): Promise<{ running: boolean; services: string[] }> {
    try {
      const composeFile = path.join(this.composeDir, 'docker-compose.yml');
      const result = exec(
        `docker compose -f "${composeFile}" ps --format json`,
        { silent: true }
      );

      if (result.code !== 0) {
        return { running: false, services: [] };
      }

      const lines = (result.stdout as string).trim().split('\n').filter(Boolean);
      const services = lines.map(line => {
        try {
          const parsed = JSON.parse(line);
          return parsed.Service || parsed.Name || '';
        } catch {
          return '';
        }
      }).filter(Boolean);

      return { running: services.length > 0, services };
    } catch {
      return { running: false, services: [] };
    }
  }

  private async createDockerCompose(): Promise<void> {
    const composeContent = `version: '3.8'

services:
  prometheus:
    image: prom/prometheus:v2.47.0
    container_name: micromatic-prometheus
    ports:
      - "9090:9090"
    volumes:
      - ./prometheus/prometheus.yml:/etc/prometheus/prometheus.yml
      - ./prometheus/rules:/etc/prometheus/rules
      - prometheus-data:/prometheus
    command:
      - '--config.file=/etc/prometheus/prometheus.yml'
      - '--storage.tsdb.path=/prometheus'
      - '--web.console.libraries=/etc/prometheus/console_libraries'
      - '--web.console.templates=/etc/prometheus/consoles'
      - '--web.enable-lifecycle'
    networks:
      - micromatic-obs
    restart: unless-stopped

  grafana:
    image: grafana/grafana:10.2.0
    container_name: micromatic-grafana
    ports:
      - "3000:3000"
    environment:
      - GF_SECURITY_ADMIN_USER=admin
      - GF_SECURITY_ADMIN_PASSWORD=admin
      - GF_USERS_ALLOW_SIGN_UP=false
    volumes:
      - ./grafana/provisioning:/etc/grafana/provisioning
      - grafana-data:/var/lib/grafana
    networks:
      - micromatic-obs
    restart: unless-stopped
    depends_on:
      - prometheus

  node-exporter:
    image: prom/node-exporter:v1.6.1
    container_name: micromatic-node-exporter
    ports:
      - "9100:9100"
    networks:
      - micromatic-obs
    restart: unless-stopped
    command:
      - '--path.procfs=/host/proc'
      - '--path.sysfs=/host/sys'
      - '--collector.filesystem.mount-points-exclude=^/(sys|proc|dev|host|etc)($$|/*)'

  cadvisor:
    image: gcr.io/cadvisor/cadvisor:v0.47.2
    container_name: micromatic-cadvisor
    ports:
      - "8080:8080"
    volumes:
      - /:/rootfs:ro
      - /var/run:/var/run:ro
      - /sys:/sys:ro
      - /var/lib/docker/:/var/lib/docker:ro
      - /dev/disk/:/dev/disk:ro
    networks:
      - micromatic-obs
    restart: unless-stopped

networks:
  micromatic-obs:
    driver: bridge

volumes:
  prometheus-data:
  grafana-data:
`;

    await fs.writeFile(
      path.join(this.composeDir, 'docker-compose.yml'),
      composeContent,
      'utf-8'
    );
  }

  private async createPrometheusConfig(): Promise<void> {
    const prometheusContent = `global:
  scrape_interval: 15s
  evaluation_interval: 15s

alerting:
  alertmanagers:
    - static_configs:
        - targets: []

rule_files:
  - /etc/prometheus/rules/*.yml

scrape_configs:
  - job_name: 'prometheus'
    static_configs:
      - targets: ['localhost:9090']

  - job_name: 'node-exporter'
    static_configs:
      - targets: ['node-exporter:9100']

  - job_name: 'cadvisor'
    static_configs:
      - targets: ['cadvisor:8080']

  - job_name: 'grafana'
    static_configs:
      - targets: ['grafana:3000']
`;

    await fs.writeFile(
      path.join(this.prometheusConfig, 'prometheus.yml'),
      prometheusContent,
      'utf-8'
    );

    const rulesDir = path.join(this.prometheusConfig, 'rules');
    await fs.ensureDir(rulesDir);

    const alertRules = `groups:
  - name: service-alerts
    rules:
      - alert: HighErrorRate
        expr: rate(http_requests_total{status=~"5.."}[5m]) > 0.05
        for: 5m
        labels:
          severity: critical
        annotations:
          summary: "High error rate detected"
          description: "Service {{ $labels.service }} has an error rate above 5%"

      - alert: ServiceDown
        expr: up == 0
        for: 1m
        labels:
          severity: critical
        annotations:
          summary: "Service is down"
          description: "Service {{ $labels.job }} has been down for more than 1 minute"

      - alert: HighLatency
        expr: histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m])) > 1
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "High latency detected"
          description: "Service {{ $labels.service }} p95 latency is above 1 second"
`;

    await fs.writeFile(
      path.join(rulesDir, 'alerts.yml'),
      alertRules,
      'utf-8'
    );
  }

  private async createGrafanaProvisioning(): Promise<void> {
    const datasourceConfig = `apiVersion: 1

datasources:
  - name: Prometheus
    type: prometheus
    access: proxy
    url: http://prometheus:9090
    isDefault: true
    editable: false
`;

    await fs.writeFile(
      path.join(this.composeDir, 'grafana', 'provisioning', 'datasources', 'prometheus.yml'),
      datasourceConfig,
      'utf-8'
    );

    const dashboardProviders = `apiVersion: 1

providers:
  - name: 'Micromatic Dashboards'
    orgId: 1
    folder: ''
    folderUid: ''
    type: file
    disableDeletion: false
    updateIntervalSeconds: 10
    allowUiUpdates: true
    options:
      path: /etc/grafana/provisioning/dashboards
`;

    await fs.writeFile(
      path.join(this.composeDir, 'grafana', 'provisioning', 'dashboards', 'dashboard.yml'),
      dashboardProviders,
      'utf-8'
    );
  }

  private async createServiceDashboard(): Promise<void> {
    const dashboard = {
      dashboard: {
        title: 'Micromatic Service Dashboard',
        uid: 'micromatic-service',
        panels: [
          {
            title: 'Request Rate',
            type: 'graph',
            gridPos: { h: 8, w: 12, x: 0, y: 0 },
            targets: [
              {
                expr: 'rate(http_requests_total[5m])',
                legendFormat: '{{service}} - {{method}}',
                refId: 'A'
              }
            ]
          },
          {
            title: 'Error Rate',
            type: 'graph',
            gridPos: { h: 8, w: 12, x: 12, y: 0 },
            targets: [
              {
                expr: 'rate(http_requests_total{status=~"5.."}[5m])',
                legendFormat: '{{service}} - 5xx',
                refId: 'A'
              }
            ]
          },
          {
            title: 'Latency (p95)',
            type: 'graph',
            gridPos: { h: 8, w: 12, x: 0, y: 8 },
            targets: [
              {
                expr: 'histogram_quantile(0.95, rate(http_request_duration_seconds_bucket[5m]))',
                legendFormat: '{{service}} p95',
                refId: 'A'
              }
            ]
          },
          {
            title: 'CPU Usage',
            type: 'graph',
            gridPos: { h: 8, w: 12, x: 12, y: 8 },
            targets: [
              {
                expr: 'rate(process_cpu_seconds_total[5m]) * 100',
                legendFormat: '{{service}}',
                refId: 'A'
              }
            ]
          },
          {
            title: 'Memory Usage',
            type: 'graph',
            gridPos: { h: 8, w: 12, x: 0, y: 16 },
            targets: [
              {
                expr: 'process_resident_memory_bytes',
                legendFormat: '{{service}}',
                refId: 'A'
              }
            ]
          },
          {
            title: 'Health Status',
            type: 'stat',
            gridPos: { h: 4, w: 6, x: 12, y: 16 },
            targets: [
              {
                expr: 'up',
                refId: 'A'
              }
            ],
            options: {
              colorMode: 'value',
              graphMode: 'none',
              orientation: 'auto'
            }
          }
        ],
        time: { from: 'now-1h', to: 'now' },
        refresh: '5s'
      }
    };

    await fs.writeFile(
      path.join(this.composeDir, 'grafana', 'provisioning', 'dashboards', 'micromatic.json'),
      JSON.stringify(dashboard, null, 2),
      'utf-8'
    );
  }

  private async updatePrometheusConfig(services: Service[]): Promise<void> {
    if (services.length === 0) return;

    const configPath = path.join(this.prometheusConfig, 'prometheus.yml');
    const configContent = await fs.readFile(configPath, 'utf-8');
    const config = yaml.parse(configContent);

    for (const service of services) {
      const jobName = service.name.replace(/-/g, '_');
      config.scrape_configs.push({
        job_name: jobName,
        static_configs: [{
          targets: [`${service.name}:${service.observability.metricsPort}`]
        }],
        metrics_path: '/metrics'
      });
    }

    await fs.writeFile(configPath, yaml.stringify(config), 'utf-8');

    try {
      exec(
        `curl -X POST http://localhost:9090/-/reload`,
        { silent: true }
      );
    } catch {
      logger.warning('Could not reload Prometheus config. Restart may be needed.');
    }
  }

  private printAccessInfo(): void {
    logger.header('Observability Stack Started');
    console.log(`
  Prometheus:  http://localhost:9090
  Grafana:     http://localhost:3000
  Node Exp:    http://localhost:9100
  Cadvisor:    http://localhost:8080

  Default credentials: admin / admin
`);
  }
}

export const observabilityStack = new ObservabilityStack();
