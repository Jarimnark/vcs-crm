# RUNBOOK: VCS CRM in production

One DigitalOcean droplet (Ubuntu 24.04, 1 GB, Singapore) runs:
- Caddy for HTTPS.
- The Next.js server, as the `crm` systemd service on 127.0.0.1:3000.
- PostgreSQL 16, localhost only, database `crm`.
- cron for the follow-up job and the nightly backup.

The PDF service runs elsewhere. Background: [docs/04-infrastructure.md](docs/04-infrastructure.md).

| Thing | Where |
|---|---|
| Live release | `/srv/crm/current`, a link to `/srv/crm/releases/<time>-<sha>` |
| Uploads and PDFs | `/srv/crm/media` |
| Settings and secrets | `/etc/crm/crm.env` (app), `/etc/crm/backup.env` (backups) |
| Logs | `journalctl -u crm`, `/var/log/crm/cron.log`, `/var/log/crm/backup.log`, `journalctl -u caddy` |
| Local backups | `/var/backups/crm` (7 days); offsite copies in the bucket (90 days) |
| Helper commands | `crm-deploy`, `crm-admin`, `crm-backup` in `/usr/local/bin` |
| This install's values | Host, URLs, bucket, cloud accounts: kept in the owner's private notes, not here, because this repo is public |

---

## 1. First-time setup

Do this once, in order. Items marked ⚠ can't be undone later without pain.

**On your laptop:**

1. Create the droplet: Ubuntu 24.04 LTS, Basic, Regular, $6 (1 GB, 1 CPU, 25 GB), Singapore (SGP1). Add your SSH key and turn on weekly backups ($1.20). Note its IP.
2. At the domain registrar, add an A record from `crm.<your-domain>` to the droplet IP. Wait until `dig +short crm.<your-domain>` shows the IP.
3. Make a deploy key that is used only by GitHub Actions:
   ```bash
   ssh-keygen -t ed25519 -N '' -C gha-deploy@mini-crm -f ~/.ssh/minicrm_gha_deploy
   ```
   Keep keys out of the repo folder, so a private key can never be committed.
4. Make the backup key (⚠ M4.9). Keep the private key in your password manager **and** on paper or a USB stick. It must never be stored on the droplet.
   ```bash
   gpg --quick-gen-key "VCS CRM backup" ed25519 cert never
   gpg --quick-add-key <fingerprint> cv25519 encr never
   mkdir -p ~/crm-keys
   gpg --armor --export "VCS CRM backup" > ~/crm-keys/crm-backup.pub.asc
   gpg --armor --export-secret-keys "VCS CRM backup" > ~/crm-keys/crm-backup.SECRET.asc   # → password manager, then delete
   ```

**Provision the droplet:**

5. From the repo root:
   ```bash
   scp -r deploy ~/crm-keys/crm-backup.pub.asc root@<ip>:/root/
   ssh root@<ip> "DOMAIN=crm.<your-domain> ACME_EMAIL=<you@…> DEPLOY_PUBKEY='$(cat ~/.ssh/minicrm_gha_deploy.pub)' bash /root/deploy/provision.sh"
   ```
   It's safe to run again after a change.

**In GitHub (repo → Settings → Environments → New environment `production`):**

6. Add these settings:

   | Kind | Name | Value |
   |---|---|---|
   | Secret | `DEPLOY_SSH_KEY` | contents of `~/.ssh/minicrm_gha_deploy` (the private one) |
   | Secret | `DEPLOY_KNOWN_HOSTS` | output of `ssh-keyscan -t ed25519 <ip>` |
   | Variable | `DEPLOY_HOST` | the droplet IP |
   | Variable | `PUBLIC_URL` | `https://crm.<your-domain>` |

   Under Settings → Secrets → Actions, add a repository secret `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` set to the output of `openssl rand -base64 32`. ⚠ Generate it once and never change it: it is built into every release.

**Backups (on the droplet, as root):**

7. Set up the backup tools:
   ```bash
   gpg --import /root/crm-backup.pub.asc
   rclone config                  # new remote "b2", type Backblaze B2, app key limited to the bucket
   nano /etc/crm/backup.env       # BACKUP_GPG_RECIPIENT="VCS CRM backup", BACKUP_REMOTE=b2:<bucket>, BACKUP_PING_URL=https://hc-ping.com/<uuid>
   crm-backup                     # must end with "backup … ok"
   rclone ls b2:<bucket> | head   # the .gpg files are there
   ```
   For `BACKUP_PING_URL`, create a free check on healthchecks.io (period 1 day, grace 2 hours). It emails you when a night's backup does **not** report in.

**First deploy and data:**

8. Merge into `main` and push:
   ```bash
   git checkout main && git merge --ff-only <branch> && git push origin main
   ```
   CI tests, builds and deploys. Watch it under Actions → CI → "Deploy to the droplet".
9. On the droplet:
   ```bash
   crm-admin seed                                  # company row, picklists, snippets
   crm-admin psql                                  # ⚠ M5.5: set the REAL next quotation number
   #   UPDATE company SET quotation_number_next = <real next number> WHERE id = 1;
   crm-admin create-manager "Full name" you@company.com   # prints a temporary password once
   ```
   Then sign in at `https://crm.<your-domain>`, change the password, and fill in Admin → Company, Picklists and Users.
10. PDF service: Cloud Run, see §8.
11. Check by hand (M5.4):
    - The browser shows the padlock.
    - `curl -sI https://crm.<your-domain> | grep -i strict` shows HSTS.
    - `swapon --show` lists a 2 GB swap file.
    - `ss -ltn` shows 5432 and 3000 on 127.0.0.1 only.
    - `ufw status` allows only 22, 80 and 443.
    - After `reboot`, the site comes back and you're still signed in.
12. ⚠ Rehearse a restore (§7) before real users arrive.

---

## 2. Deploying

A push to `main` deploys, so work happens on feature branches and is merged into `main` when it's ready:

```bash
git checkout main && git merge --ff-only <branch> && git push origin main
```

On every push, CI runs typecheck, lint, the tests and the build. On `main` it also uploads the build and runs `crm-deploy` on the droplet:
1. Unpack the build.
2. Run migrations.
3. Switch `current` to the new release.
4. Restart, then wait for `/sign-in` to answer.

If the new release doesn't answer within 60 s, `crm-deploy` switches back to the previous release by itself, and the CI job fails.

To re-deploy without a new commit, use Actions → CI → Run workflow → branch `main`.

---

## 3. The site is down

Check these in order:

1. **Caddy:** `systemctl status caddy` and `journalctl -u caddy -n 50`. A certificate error usually means DNS no longer points here.
2. **The app:**
   - `systemctl status crm`, then `journalctl -u crm -n 100`.
   - Restart with `systemctl restart crm`.
   - Check locally with `curl -sI http://127.0.0.1:3000/sign-in`.
3. **Postgres:** `systemctl status postgresql` and `crm-admin psql -c 'select 1'`.
4. **Disk:** `df -h /`. If it's full, see §4.
5. **Memory:** `free -m`. If swap is full and the app keeps restarting, run `systemctl restart crm postgresql`, then watch `journalctl -u crm -f`.

"Failed to find Server Action" for a user after a deploy is normal. Refreshing the page fixes it.

---

## 4. The disk is full

```bash
df -h /
du -sh /srv/crm/media /srv/crm/releases /var/backups/crm /var/log/crm /var/lib/postgresql
```

- **Old releases:** `crm-deploy` keeps 5. You can delete all but the newest 2 by hand; `crm-deploy --list` shows them, with `*` marking the live one, which you must keep.
- **Local backups:** `/var/backups/crm` keeps 7 days. Deleting older folders is safe once `rclone ls` shows them offsite.
- **Logs:** `journalctl --vacuum-size=200M`.
- **Media is growing for real:** add a DigitalOcean volume ($5/month for 50 GB). Then:
  1. Mount it at `/mnt/media`.
  2. `systemctl stop crm`
  3. `rsync -a /srv/crm/media/ /mnt/media/`
  4. Set `MEDIA_ROOT=/mnt/media` in `/etc/crm/crm.env`.
  5. Add `/mnt/media` to `ReadWritePaths` in `/etc/systemd/system/crm.service`.
  6. `systemctl daemon-reload && systemctl start crm`

---

## 5. Backups stopped

You'll find out from a healthchecks.io email, or from the weekly look at the bucket.

1. Run it by hand to see the error: `crm-backup`, then `tail -50 /var/log/crm/backup.log`.
2. Check cron is set up: `cat /etc/cron.d/crm` and `grep CRON /var/log/syslog | tail`.
3. Check the bucket is reachable: `rclone lsd b2:` (an expired or revoked app key is the usual cause).
4. Check GPG: `gpg --list-keys "VCS CRM backup"` must show the public key.
5. After a fix, `crm-backup` must end with `ok`, and the healthchecks.io check turns green.

---

## 6. Deploy failed / roll back

- **CI failed before "Deploy":** nothing changed on the droplet. Fix the code and push again.
- **The deploy step failed:** the droplet has already switched back by itself. Read the CI log; the last 40 app log lines are printed there.
- **The release is live but wrong:** run `crm-deploy --rollback`. It goes to the previous release; `crm-deploy --list` shows them all.

Migrations are forward-only, so a rollback restores the code but not the database. If a migration itself broke data, restore the database (§7).

---

## 7. Restore

This is also the rehearsal to do before launch (M6.1). Target: under 2 hours.

1. **Machine:** either create a droplet from the newest DigitalOcean weekly backup, or start from a fresh droplet and run §1 steps 5–8.
2. **Fetch the newest offsite backup** (on the droplet):
   ```bash
   rclone lsd b2:<bucket> | tail -3
   rclone copy b2:<bucket>/<TS> /root/restore
   ```
3. **Decrypt it.** This needs the private key from your password manager, imported temporarily:
   ```bash
   gpg --import crm-backup.SECRET.asc
   gpg -o /root/restore/crm.dump -d /root/restore/crm.dump.gpg
   gpg -o /root/restore/media.tar.gz -d /root/restore/media.tar.gz.gpg
   gpg --delete-secret-keys "VCS CRM backup"   # the private key must not stay here
   ```
4. **Load it:**
   ```bash
   systemctl stop crm
   sudo -u postgres pg_restore --clean --if-exists --no-owner --role=crm -d crm /root/restore/crm.dump
   tar -xzf /root/restore/media.tar.gz -C /srv/crm && chown -R crm:crm /srv/crm/media
   systemctl start crm
   rm -rf /root/restore
   ```
5. If this is a new machine, point DNS at it.
6. **Check:**
   - You can sign in.
   - The newest quotation's PDF opens.
   - Margin figures match.
   - A recently uploaded document opens.

Write down how long it took and anything that surprised you, here.

### 7a. Quick check without touching production

Proves the newest offsite backup decrypts and loads, without a new machine and without stopping the app. The private key stays on the Mac.

1. On the droplet: `rclone copy b2:<bucket>/<TS> /root/restore`
2. Copy `/root/restore/*.gpg` to the Mac with `scp`, then decrypt there (asks for the backup key's passphrase):
   ```bash
   gpg -o crm.dump -d crm.dump.gpg && gpg -o media.tar.gz -d media.tar.gz.gpg
   ```
3. Copy `crm.dump` back to `/tmp` on the droplet and load it into a scratch database:
   ```bash
   sudo -u postgres createdb crm_restore
   sudo -u postgres pg_restore --no-owner --exit-on-error -d crm_restore /tmp/crm.dump
   ```
4. Compare row counts per table between `crm` and `crm_restore`, and `drizzle.__drizzle_migrations`.
5. Clean up: `dropdb crm_restore`, `shred -u` the plain dump on the droplet, `rm -P` the plain files on the Mac, `rm -rf /root/restore`.

### Rehearsal log

| Date | Kind | Result |
|---|---|---|
| 2026-12-26 | 7a, backup `20261225T193001Z` | Fetched from B2, decrypted on the Mac, loaded in under 1 s. 23/23 tables, 6 migrations and `pg_trgm` match live. About 15 minutes in all, most of it the passphrase step. Media was empty (nothing uploaded yet). `backup.log` still shows a "Fill /etc/crm/backup.env" line from the night before backups were configured; harmless |
| — | §7 full, new droplet | To do before real users, once there is real data |

---

## 8. PDF service (Cloud Run)

Service `vcs-pdf` in Google Cloud project `vcs-crm-518706`, region `asia-southeast1`, owned by the personal Google account (gcloud configuration `personal`, not the work one). It scales to zero, so the first PDF after a quiet spell takes 5–10 s.

**Redeploy after changing `pdf-service/`:**
```bash
gcloud config configurations activate personal
gcloud run deploy vcs-pdf --source pdf-service --region asia-southeast1 --quiet
```
Settings and the secret carry over from the last revision.

**Settings that matter:**
- `--no-invoker-iam-check`: required. With it on, Google's front end reads our `Authorization: Bearer <secret>` header as a Google token and rejects it with 401 before it reaches the app. Our own secret check in `app.py` is the only gate.
- `--concurrency 1 --max-instances 2 --min-instances 0 --memory 512Mi`: one render at a time per copy, and a hard ceiling on cost.
- `/healthz` can't be reached on Cloud Run (paths ending in `z` are reserved by Google). Check with a `POST /render` without a secret instead: it must answer 401.

**Change the secret** (if it may have leaked):
```bash
S=$(openssl rand -hex 32)
gcloud run services update vcs-pdf --region asia-southeast1 --update-env-vars PDF_SERVICE_SECRET=$S
ssh root@<ip> "sed -i 's|^PDF_SERVICE_SECRET=.*|PDF_SERVICE_SECRET=$S|' /etc/crm/crm.env && systemctl restart crm"
unset S
```
PDFs fail between the two commands, so do it when nobody is exporting.

