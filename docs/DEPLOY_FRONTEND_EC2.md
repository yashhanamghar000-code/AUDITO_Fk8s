# Deploy the frontend to EC2 (Docker Compose)

Only the `frontend` container is rebuilt. Postgres, Redis, Qdrant, the gateway, backend and HTTPS are not touched.
The compose file builds the image locally on the server, so **never run `docker compose pull`** (it would replace local builds with older registry images).

Run these on the EC2 host, in `~/AUDITO/AUDITO` (the directory that holds `docker-compose.yml`).

## 1. Get the code
```bash
cd ~/AUDITO/AUDITO
git fetch origin
git status --short                 # should be clean; if not, stop and look
git checkout main && git pull --ff-only origin main
git log --oneline -1               # expect f9f643c or newer
```
If the server directory is not a git checkout, copy `add-ai-frontend/` and `docker-compose.yml` from your machine instead:
`scp -r add-ai-frontend docker-compose.yml <user>@<ec2-host>:~/AUDITO/AUDITO/`

## 2. Save a rollback image and a config backup
```bash
DATE=$(date +%F)
docker tag harshpaygude/audito-frontend:latest audito-frontend:rollback-$DATE
mkdir -p ~/recovery/$DATE-frontend && cp docker-compose.yml ~/recovery/$DATE-frontend/
docker images | grep audito-frontend   # confirm the rollback tag exists
```

## 3. Build and replace only the frontend
```bash
docker compose build frontend
docker compose up -d --no-deps --force-recreate frontend
```
`--no-deps` stops compose from recreating backend or other services.

## 4. Verify
```bash
docker compose ps frontend                      # State: running
docker compose logs --tail=50 frontend          # no stack traces
curl -sI https://auditoai.online | head -1      # HTTP/2 200
```
In a browser: hard-refresh (Ctrl+Shift+R), sign in, ask a question about an uploaded PDF, then check the new **Download icon** under the answer:
- **Download as Word** saves a `.doc` containing the question, answer and a Sources list.
- **Save as PDF** opens the print dialog (allow pop-ups for the site).
Also confirm citation chips still open the PDF panel and the mic / Listen buttons still work.

## 5. Roll back (if anything is wrong)
```bash
docker tag audito-frontend:rollback-$DATE harshpaygude/audito-frontend:latest
docker compose up -d --no-deps --force-recreate frontend
```
Use the same `$DATE` as step 2 (or type the date literally, e.g. `rollback-2026-12-12`).

## Notes
- The Jenkins pipeline builds and tests images but does not deploy to this EC2 host. These steps are manual.
- If `docker compose build` runs out of disk, free space with `docker image prune -f` (dangling images only), then retry.
