import * as fs from 'fs-extra';
import * as path from 'path';
import Handlebars from 'handlebars';
import { Service, CIResult } from './types';
import { logger } from '../utils/logger';

Handlebars.registerHelper('eq', function (a: any, b: any) {
  return a === b;
});

export class CIPipelineGenerator {
  async generateGitHubActions(service: Service, outputPath: string): Promise<CIResult> {
    logger.startSpinner('Generating GitHub Actions pipeline...');

    try {
      const template = `name: CI Pipeline

on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main, develop]

env:
  SERVICE_NAME: {{serviceName}}
  DOCKER_REGISTRY: ghcr.io
  IMAGE_TAG: \${{ github.sha }}

jobs:
  lint:
    name: Lint
    runs-on: ubuntu-latest
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: Run linter
        run: npm run lint

  test:
    name: Test
    runs-on: ubuntu-latest
    services:
{{#each dependencies}}
{{#if (eq type 'postgresql')}}
      postgres:
        image: postgres:{{version}}
        env:
          POSTGRES_USER: user
          POSTGRES_PASSWORD: password
          POSTGRES_DB: {{name}}
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - {{port}}:5432
{{/if}}
{{#if (eq type 'redis')}}
      redis:
        image: redis:{{version}}-alpine
        options: >-
          --health-cmd "redis-cli ping"
          --health-interval 10s
          --health-timeout 5s
          --health-retries 5
        ports:
          - {{port}}:6379
{{/if}}
{{/each}}
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup Node.js
        uses: actions/setup-node@v4
        with:
          node-version: '20'
          cache: 'npm'

      - name: Install dependencies
        run: npm ci

      - name: Run tests
        run: npm test

  build:
    name: Build
    runs-on: ubuntu-latest
    needs: [lint, test]
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Login to Container Registry
        uses: docker/login-action@v3
        with:
          registry: \${{ env.DOCKER_REGISTRY }}
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}

      - name: Build and push Docker image
        uses: docker/build-push-action@v5
        with:
          context: ./{{serviceName}}
          push: true
          tags: |
            \${{ env.DOCKER_REGISTRY }}/\${{ github.repository }}/\${{ env.SERVICE_NAME }}:\${{ env.IMAGE_TAG }}
            \${{ env.DOCKER_REGISTRY }}/\${{ github.repository }}/\${{ env.SERVICE_NAME }}:latest
          cache-from: type=gha
          cache-to: type=gha,mode=max

  deploy-staging:
    name: Deploy to Staging
    runs-on: ubuntu-latest
    needs: [build]
    if: github.ref == 'refs/heads/develop'
    environment: staging
    steps:
      - name: Checkout code
        uses: actions/checkout@v4

      - name: Setup kubectl
        uses: azure/setup-kubectl@v3

      - name: Configure kubectl
        run: |
          echo "\${{ secrets.KUBE_CONFIG_STAGING }}" | base64 -d > kubeconfig
          echo "KUBECONFIG=kubeconfig" >> $GITHUB_ENV

      - name: Deploy to staging
        run: |
          kubectl apply -f ./{{serviceName}}/k8s/
          kubectl rollout status deployment/{{serviceName}} -n staging
`;

      const compiled = Handlebars.compile(template);
      const content = compiled({
        serviceName: service.name,
        port: service.port,
        dependencies: service.dependencies,
        metricsPort: service.observability.metricsPort
      });

      await fs.ensureDir(path.dirname(outputPath));
      await fs.writeFile(outputPath, content, 'utf-8');

      logger.stopSpinner(true, 'GitHub Actions pipeline generated');
      return { provider: 'github', content, filePath: outputPath };
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async generateGitLabCI(service: Service, outputPath: string): Promise<CIResult> {
    logger.startSpinner('Generating GitLab CI pipeline...');

    try {
      const template = `image: docker:24

stages:
  - lint
  - test
  - build
  - deploy

variables:
  SERVICE_NAME: {{serviceName}}
  DOCKER_REGISTRY: registry.gitlab.com
  DOCKER_IMAGE: $DOCKER_REGISTRY/$CI_PROJECT_PATH/$SERVICE_NAME

lint:
  stage: lint
  image: node:20-alpine
  before_script:
    - npm ci
  script:
    - npm run lint
  only:
    - main
    - develop
    - merge_requests

test:
  stage: test
  image: node:20-alpine
  services:
    - postgres:15
    - redis:7-alpine
  variables:
    POSTGRES_DB: {{serviceName}}
    POSTGRES_USER: user
    POSTGRES_PASSWORD: password
  before_script:
    - npm ci
  script:
    - npm test
  only:
    - main
    - develop
    - merge_requests

build:
  stage: build
  image: docker:24
  services:
    - docker:24-dind
  before_script:
    - docker login -u $CI_REGISTRY_USER -p $CI_REGISTRY_PASSWORD $DOCKER_REGISTRY
  script:
    - docker build -t $DOCKER_IMAGE:$CI_COMMIT_SHA -t $DOCKER_IMAGE:latest ./{{serviceName}}
    - docker push $DOCKER_IMAGE:$CI_COMMIT_SHA
    - docker push $DOCKER_IMAGE:latest
  only:
    - main
    - develop

deploy-staging:
  stage: deploy
  image: bitnami/kubectl:latest
  environment:
    name: staging
    url: https://staging.example.com
  script:
    - kubectl config use-context staging
    - kubectl apply -f ./{{serviceName}}/k8s/
    - kubectl rollout status deployment/{{serviceName}} -n staging
  only:
    - develop
`;

      const compiled = Handlebars.compile(template);
      const content = compiled({
        serviceName: service.name,
        port: service.port,
        dependencies: service.dependencies
      });

      await fs.ensureDir(path.dirname(outputPath));
      await fs.writeFile(outputPath, content, 'utf-8');

      logger.stopSpinner(true, 'GitLab CI pipeline generated');
      return { provider: 'gitlab', content, filePath: outputPath };
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async generateCircleCI(service: Service, outputPath: string): Promise<CIResult> {
    logger.startSpinner('Generating CircleCI pipeline...');

    try {
      const template = `version: 2.1

orbs:
  node: circleci/node@5.1.0
  docker: circleci/docker@4.7.1
  kubectl: circleci/kubectl@1.4.0

jobs:
  lint:
    docker:
      - image: cimg/node:20.10
    steps:
      - checkout
      - node/install-packages
      - run:
          name: Run linter
          command: npm run lint

  test:
    docker:
      - image: cimg/node:20.10
      - image: postgres:15
        environment:
          POSTGRES_DB: {{serviceName}}
          POSTGRES_USER: user
          POSTGRES_PASSWORD: password
      - image: redis:7-alpine
    steps:
      - checkout
      - node/install-packages
      - run:
          name: Run tests
          command: npm test

  build:
    docker:
      - image: cimg/node:20.10
    steps:
      - checkout
      - setup_remote_docker:
          version: 24.04
      - docker/check
      - docker/build:
          image: $DOCKER_REGISTRY/{{serviceName}}
          tag: $CIRCLE_SHA1
      - docker/push:
          image: $DOCKER_REGISTRY/{{serviceName}}
          tag: $CIRCLE_SHA1,latest

  deploy-staging:
    docker:
      - image: cimg/base:2024.01
    steps:
      - kubectl/install
      - checkout
      - run:
          name: Deploy to staging
          command: |
            kubectl config use-context staging
            kubectl apply -f ./{{serviceName}}/k8s/
            kubectl rollout status deployment/{{serviceName}} -n staging

workflows:
  build-and-deploy:
    jobs:
      - lint
      - test:
          requires:
            - lint
      - build:
          requires:
            - test
      - deploy-staging:
          requires:
            - build
          filters:
            branches:
              only: develop
`;

      const compiled = Handlebars.compile(template);
      const content = compiled({
        serviceName: service.name,
        port: service.port,
        dependencies: service.dependencies
      });

      await fs.ensureDir(path.dirname(outputPath));
      await fs.writeFile(outputPath, content, 'utf-8');

      logger.stopSpinner(true, 'CircleCI pipeline generated');
      return { provider: 'circleci', content, filePath: outputPath };
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async generateJenkinsfile(service: Service, outputPath: string): Promise<CIResult> {
    logger.startSpinner('Generating Jenkinsfile...');

    try {
      const template = `pipeline {
  agent any

  environment {
    SERVICE_NAME = '{{serviceName}}'
    DOCKER_REGISTRY = 'registry.example.com'
    DOCKER_IMAGE = "\${DOCKER_REGISTRY}/\${SERVICE_NAME}"
  }

  stages {
    stage('Lint') {
      steps {
        sh 'npm ci'
        sh 'npm run lint'
      }
    }

    stage('Test') {
      steps {
        sh 'npm ci'
        sh 'npm test'
      }
    }

    stage('Build') {
      steps {
        sh '''
          docker build -t \${DOCKER_IMAGE}:\${BUILD_NUMBER} -t \${DOCKER_IMAGE}:latest ./{{serviceName}}
        '''
        sh '''
          docker push \${DOCKER_IMAGE}:\${BUILD_NUMBER}
          docker push \${DOCKER_IMAGE}:latest
        '''
      }
    }

    stage('Deploy to Staging') {
      when {
        branch 'develop'
      }
      steps {
        sh '''
          kubectl config use-context staging
          kubectl apply -f ./{{serviceName}}/k8s/
          kubectl rollout status deployment/\${SERVICE_NAME} -n staging
        '''
      }
    }
  }

  post {
    always {
      cleanWs()
    }
  }
}
`;

      const compiled = Handlebars.compile(template);
      const content = compiled({
        serviceName: service.name,
        port: service.port
      });

      await fs.ensureDir(path.dirname(outputPath));
      await fs.writeFile(outputPath, content, 'utf-8');

      logger.stopSpinner(true, 'Jenkinsfile generated');
      return { provider: 'jenkins', content, filePath: outputPath };
    } catch (error) {
      logger.stopSpinner(false);
      throw error;
    }
  }

  async generate(service: Service, provider: string, outputPath: string): Promise<CIResult> {
    switch (provider.toLowerCase()) {
      case 'github':
        return this.generateGitHubActions(service, outputPath);
      case 'gitlab':
        return this.generateGitLabCI(service, outputPath);
      case 'circleci':
        return this.generateCircleCI(service, outputPath);
      case 'jenkins':
        return this.generateJenkinsfile(service, outputPath);
      default:
        throw new Error(`Unknown CI provider: ${provider}`);
    }
  }
}

export const ciPipelineGenerator = new CIPipelineGenerator();
