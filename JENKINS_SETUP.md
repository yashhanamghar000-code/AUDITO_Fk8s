# Jenkins deployment setup

This pipeline tests the LLM service and backend, builds the images of **all 12 services** (frontend, backend, worker, auth, data, embeddings,
reranker, llm, parsing, vectorstore, sparseindex, tts), optionally pushes them to Docker Hub tagged with the build number, and deploys **all of them**
to Kubernetes (`kubectl set image` + `rollout status` per service, namespace `audito`). If a rollout fails, the services changed by that run are rolled back.
`DEPLOY_TO_K8S` requires `PUSH_IMAGES`. The namespace, LLM secret/config and ingress are applied each run; databases, storage and the other
per-service config/secrets must already exist in the cluster.

## 1. Jenkins agent requirements

Install Docker, `kubectl`, Git, and the Jenkins Credentials Binding plugin on
the agent. The agent user must be allowed to run Docker.

## 2. Add Jenkins credentials

In **Manage Jenkins > Credentials > System > Global credentials**, make sure these exist:

| ID | Kind | Value | Needed for |
|---|---|---|---|
| `github-audito` | Username with password | GitHub user and token | Checkout (already exists on the local Jenkins) |
| `dockerhub-creds` | Username with password | Docker Hub user and access token | `PUSH_IMAGES` (already exists on the local Jenkins) |
| `anthropic-api-key` | Secret text | Anthropic API key | `DEPLOY_TO_K8S` |
| `kubeconfig` | Secret file | Kubeconfig of the target cluster | `DEPLOY_TO_K8S` |

Add the Anthropic key only through the Jenkins UI. Never put it in Git, build parameters or a Dockerfile.

The pipeline has two switches (build parameters, both off by default): `PUSH_IMAGES` and `DEPLOY_TO_K8S`.
With both off it checks out, runs the LLM-service and backend tests in Docker, and builds both images: a safe CI run.

NOTE: this pipeline uses `bat` steps, so it expects a Windows agent with Docker Desktop and `kubectl`.
Production (auditoai.online) currently runs on EC2 with Docker Compose, not Kubernetes, so `DEPLOY_TO_K8S` has no live target today.

## 3. Prepare Kubernetes

Install an NGINX ingress controller in the cluster. The rest of the application
manifests and their required secrets must already be deployed; this pipeline
updates the LLM service and public ingress only.

Check the ingress controller's public address:

```bash
kubectl get ingressclass
kubectl -n ingress-nginx get service ingress-nginx-controller
```

At the DNS provider for `auditoai.online`, create an `A` record pointing to the
ingress controller's external IP. If the provider returns a hostname instead,
create the appropriate `CNAME` record.

## 4. Create the Jenkins job

1. Push `Jenkinsfile` and the related source/manifests to the Git repository.
2. In Jenkins, select **New Item > Pipeline**.
3. Under **Pipeline**, choose **Pipeline script from SCM** and select Git.
4. Enter the repository URL and credentials, use branch `*/main` (or `*/merge/production-into-main` until it is merged), and keep the
   script path as `Jenkinsfile`.
5. Run **Build Now**.

## 5. Verify

```bash
kubectl -n audito get pods
kubectl -n audito get ingress
kubectl -n audito logs deployment/llm-service --tail=100
curl -I https://auditoai.online
```

The LLM pod should show `Running` and `READY 1/1`. DNS changes can take time to
propagate depending on the DNS provider's TTL.
