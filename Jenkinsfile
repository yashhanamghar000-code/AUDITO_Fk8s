// AUDITO CI/CD - Anthropic Claude is the only LLM provider.
// Written for a WINDOWS Jenkins agent with Docker Desktop (uses `bat`).
// Stages: checkout -> unit tests (in Docker) -> build images -> push -> (optional) Kubernetes deploy.
// Secrets come only from Jenkins credentials; nothing sensitive is stored in the repo.
pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timestamps()
        timeout(time: 45, unit: 'MINUTES')
    }

    parameters {
        booleanParam(name: 'PUSH_IMAGES', defaultValue: false, description: 'Push the built images to Docker Hub')
        booleanParam(name: 'DEPLOY_TO_K8S', defaultValue: false, description: 'Deploy llm-service to Kubernetes (needs the kubeconfig and anthropic-api-key credentials)')
    }

    environment {
        DOCKER_NAMESPACE = 'harshpaygude'
        LLM_IMAGE        = "${DOCKER_NAMESPACE}/audito-llm-service"
        BACKEND_IMAGE    = "${DOCKER_NAMESPACE}/audito-backend"
        IMAGE_TAG        = "${BUILD_NUMBER}"
        K8S_NAMESPACE    = 'audito'
    }

    stages {
        stage('Checkout') {
            steps {
                checkout scm
            }
        }

        stage('Test LLM service') {
            steps {
                // The anthropic SDK is faked in these tests: no network and no real API key needed.
                bat '''
                    docker run --rm -e ANTHROPIC_API_KEY=dummy-not-a-real-key -v "%WORKSPACE%:/w" -w /w/add-ai-llm-service python:3.11-slim sh -c "pip install -q /w/add-ai-core -r requirements.txt pytest httpx && python -m pytest -q"
                '''
            }
        }

        stage('Test backend') {
            steps {
                bat '''
                    docker run --rm -v "%WORKSPACE%:/w" -w /w/add-ai-backend python:3.11-slim sh -c "pip install -q /w/add-ai-core && pip install -q /w/add-ai-core -r requirements.txt pytest httpx && python -m pytest -q"
                '''
            }
        }

        stage('Build images') {
            steps {
                // The Dockerfiles COPY add-ai-core, so the build context is the repository root.
                bat '''
                    docker build -f add-ai-llm-service/Dockerfile -t %LLM_IMAGE%:%IMAGE_TAG% .
                    docker build -f add-ai-backend/Dockerfile -t %BACKEND_IMAGE%:%IMAGE_TAG% .
                '''
            }
        }

        stage('Push images') {
            when { expression { params.PUSH_IMAGES } }
            steps {
                withCredentials([usernamePassword(
                    credentialsId: 'dockerhub-creds',
                    usernameVariable: 'DOCKERHUB_USERNAME',
                    passwordVariable: 'DOCKERHUB_TOKEN'
                )]) {
                    bat '''
                        @echo off
                        echo %DOCKERHUB_TOKEN%| docker login -u %DOCKERHUB_USERNAME% --password-stdin
                        docker push %LLM_IMAGE%:%IMAGE_TAG%
                        docker push %BACKEND_IMAGE%:%IMAGE_TAG%
                        docker logout
                    '''
                }
            }
        }

        stage('Deploy to Kubernetes') {
            when { expression { params.DEPLOY_TO_K8S } }
            steps {
                withCredentials([
                    file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG'),
                    string(credentialsId: 'anthropic-api-key', variable: 'ANTHROPIC_API_KEY')
                ]) {
                    bat '''
                        @echo off
                        kubectl apply -f k8s/namespace.yaml
                        kubectl -n %K8S_NAMESPACE% create secret generic llm-service-secret --from-literal=ANTHROPIC_API_KEY=%ANTHROPIC_API_KEY% --dry-run=client -o yaml | kubectl apply -f -
                        kubectl apply -f k8s/llm-service-config.yaml
                        kubectl apply -f k8s/llm-service.yaml
                        kubectl -n %K8S_NAMESPACE% set image deployment/llm-service llm-service=%LLM_IMAGE%:%IMAGE_TAG%
                        kubectl -n %K8S_NAMESPACE% rollout status deployment/llm-service --timeout=5m
                    '''
                }
            }
        }

        stage('Verify') {
            when { expression { params.DEPLOY_TO_K8S } }
            steps {
                withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                    bat 'kubectl -n %K8S_NAMESPACE% get pods'
                }
            }
        }
    }

    post {
        always {
            cleanWs()
        }
    }
}
