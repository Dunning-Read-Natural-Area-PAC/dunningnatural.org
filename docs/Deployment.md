# dunningnatural.org deployment

The "source of truth" for most things is this repository, so you can likely figure most everything out from here, but this doc aims to provide a little more information on how things were initially setup & how it hangs together.

## CloudFlare

A single CloudFlare account holds:

- the `dunningnatural.org` domain name registration
- the `dunningnatural.org` DNS records
- a CloudFlare pages project that GitHub Actions deploys to
  - this pages project makes use of CloudFlare Pages Functions to enable fetching Instgram posts from the server side

Access to this account is manual, or using an API token. The Instagram function has its own (see [Instagram](Instagram.md)), and there are two others:

- `drna-github-pages-deploy` publishes the site. It can only edit CloudFlare Pages. It belongs to the account rather than to a person, and is stored as the `CLOUDFLARE_PAGES_TOKEN` secret in GitHub Actions. To replace it, create another under **Manage account** > **Settings** > **Account API tokens** with just the Pages edit permission, update the secret, then delete the old token.
- `drna-terraform` manages the infrastructure. It is a user API token created under @mdjnewman's user.

The `drna-terraform` token, which is stored in Secret Manager in the GCP project, has fairly broad access to the account:

![A screenshot of the CloudFlare UI, showing the token has account-level edit access to CloudFlare Pages, account-level read access to Account Settings, and zone-level edit access to all zones.](drna-terraform-permissions.png)

The token was manually and stored into Secret Manager by @mdjnewman.

### Analytics

[CloudFlare Web Analytics](https://developers.cloudflare.com/web-analytics/) is enabled for `dunningnatural.org`. CloudFlare adds its script to each page as it is served, so there is no trace of it in this repository or in Terraform. Don't add the script to the templates as well, as only one copy can be used per page.

To see the numbers, open **Web Analytics** in the CloudFlare dashboard. It shows page views and visits by page, device type, country and referrer for the last six months, without using cookies. It can't count clicks, so it shows how often the audio tour page is opened but not which stops are played. Visitors using an ad blocker are not counted.

## Google Cloud

GCP usage is fairly limited at the moment, really only for:

- storing the `drna-terraform` CloudFlare token described above (which could have easily been a GHA environment secret); and
- state storage for Terraform
- periodically rotating the long-lived user access token for the Instagram Basic Display API.

A note on bootstrapping - most resources in [bootstrapping.tf](https://github.com/mdjnewman/dunningnatural.org/blob/c4854e5bef67353b61565702741a218d6b35ad0e/deployment/bootstrapping.tf) were created using @mdjnewman's Owner access to the GCP project.

GitHub Actions has the ability to read these resources (mostly through the premissive `roles/viewer` role), but trying to update them will fail. This is somewhat by design, as there has to be a bootstrapping step somewhere & GitHub Actions won't be allowed access to GCP IAM.

## GitHub Actions

GitHub Actions workflows build the static site and update infrastructure.

The site is built and deployed by separate jobs. The build runs code from many npm packages, so it has no credentials. The deploy job has a CloudFlare token that can only edit Pages, and Wrangler is the only npm package it runs. Neither job can use GCP.

`Build site` and `Deploy site` must both be required checks on `main`. GitHub counts a skipped job as passed, and `Deploy site` is skipped when the build fails.

If changes to the infrastructure are required, this needs to be approved by someone listed as a reviewer on the `Infra - Prod` environment.

### Dependency updates

Dependabot opens pull requests for new versions once they are 7 days old. Security updates don't wait. The [`dependabot-auto-merge`](../.github/workflows/dependabot-auto-merge.yml) workflow turns on auto-merge, so GitHub merges them, major versions included, once the required checks pass.

Dependabot's pull requests are built but not deployed, so they have no preview site. This keeps new package versions away from our credentials until they're merged.

These merges don't start a deployment. Instead, the site and the Instagram function are deployed every Monday. Terraform provider updates take effect the next time the infrastructure is deployed.

Some need a person to merge them:

- updates to GitHub Actions, as GitHub doesn't let a workflow's built-in token merge changes to workflow files. These come as one pull request a month.
- any where a required check failed.

Actions are pinned to a full commit SHA, with the version in a comment. Dependabot updates both.
