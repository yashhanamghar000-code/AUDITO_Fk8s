// AUDITO CI/CD - Anthropic Claude is the only LLM provider.
// Written for a WINDOWS Jenkins agent with Docker Desktop (uses `bat`).
// Stages: checkout -> unit tests (in Docker) -> build ALL service images -> push -> (optional) Kubernetes deploy of ALL services.
// Secrets come only from Jenkins credentials; nothing sensitive is stored in the repo.

// Every service image: harshpaygude/audito-<name>, Dockerfile at add-ai-<name>/Dockerfile,
// built from the repository root (the Dockerfiles COPY add-ai-core). In Kubernetes the
// deployment and container of each service are named exactly <name> in namespace "audito".
def SERVICES = [
    'frontend', 'backend', 'worker', 'auth-service', 'data-service', 'embeddings-service',
    'reranker-service', 'llm-service', 'parsing-service', 'vectorstore-service',
    'sparseindex-service', 'tts-service'
]

// Services whose image was switched during THIS run: only these are rolled back if the deploy fails.
def updated = []

pipeline {
    agent any

    options {
        disableConcurrentBuilds()
        timestamps()
        timeout(time: 120, unit: 'MINUTES')
    }

    parameters {
        booleanParam(name: 'PUSH_IMAGES', defaultValue: false, description: 'Push all built images to Docker Hub (tagged with the build number)')
        booleanParam(name: 'DEPLOY_TO_K8S', defaultValue: false, description: 'Deploy ALL services to Kubernetes (needs PUSH_IMAGES, plus the kubeconfig and anthropic-api-key credentials)')
    }

    environment {
        DOCKER_NAMESPACE = 'harshpaygude'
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
                script {
                    // The frontend image runs `npm ci` and `npm run build` inside its Dockerfile,
                    // so building it also verifies that the web app compiles.
                    for (svc in SERVICES) {
                        bat "docker build -f add-ai-${svc}/Dockerfile -t %DOCKER_NAMESPACE%/audito-${svc}:%IMAGE_TAG% ."
                    }
                }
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
                    '''
                    script {
                        try {
                            for (svc in SERVICES) {
                                bat "docker push %DOCKER_NAMESPACE%/audito-${svc}:%IMAGE_TAG%"
                            }
                        } finally {
                            bat 'docker logout'
                        }
                    }
                }
            }
        }

        stage('Deploy to Kubernetes') {
            when { expression { params.DEPLOY_TO_K8S } }
            steps {
                script {
                    if (!params.PUSH_IMAGES) {
                        error('DEPLOY_TO_K8S needs PUSH_IMAGES: the cluster pulls the images from Docker Hub.')
                    }
                }
                withCredentials([
                    file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG'),
                    string(credentialsId: 'anthropic-api-key', variable: 'ANTHROPIC_API_KEY')
                ]) {
                    // Namespace, the LLM secret/config and the ingress are applied first. The other
                    // manifests (databases, storage, per-service config and secrets) are NOT re-applied here:
                    // they must already exist in the cluster, so a deploy never resets them to ":latest".
                    bat '''
                        @echo off
                        kubectl apply -f k8s/namespace.yaml
                        kubectl -n %K8S_NAMESPACE% create secret generic llm-service-secret --from-literal=ANTHROPIC_API_KEY=%ANTHROPIC_API_KEY% --dry-run=client -o yaml | kubectl apply -f -
                        kubectl apply -f k8s/llm-service-config.yaml
                        kubectl apply -f k8s/ingress.yaml
                    '''
                    script {
                        // Point every deployment at this build's image, then wait for each rollout.
                        for (svc in SERVICES) {
                            bat "kubectl -n %K8S_NAMESPACE% set image deployment/${svc} ${svc}=%DOCKER_NAMESPACE%/audito-${svc}:%IMAGE_TAG%"
                            updated << svc
                        }
                        for (svc in SERVICES) {
                            bat "kubectl -n %K8S_NAMESPACE% rollout status deployment/${svc} --timeout=5m"
                        }
                    }
                }
            }
            post {
                failure {
                    // Roll back only the services this run changed, so a half-finished deploy is not left running.
                    withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                        script {
                            for (svc in updated) {
                                bat "kubectl -n %K8S_NAMESPACE% rollout undo deployment/${svc} || exit 0"
                            }
                        }
                    }
                }
            }
        }

        stage('Verify') {
            when { expression { params.DEPLOY_TO_K8S } }
            steps {
                withCredentials([file(credentialsId: 'kubeconfig', variable: 'KUBECONFIG')]) {
                    bat '''
                        kubectl -n %K8S_NAMESPACE% get pods
                        kubectl -n %K8S_NAMESPACE% get ingress
                    '''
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
