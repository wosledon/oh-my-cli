# Security Policy

## Supported versions

Security fixes are applied to the latest release on `main` and the newest published version.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub Security Advisories for `wosledon/oh-my-cli`. Do not open a public issue with exploit details, API keys, or configuration files containing secrets.

Include the affected version, reproduction steps, impact, and any suggested mitigation. You should receive an acknowledgement before public disclosure is coordinated.

## Security model

- Environment-variable credentials are preferred over inline keys.
- Configuration writes support rollback and optional private backups.
- Release archives are checksummed and attested by the release workflow.
- `OH_MY_CLI_VERIFY_ATTESTATION=1` enables GitHub CLI provenance verification for installers and self-update.
- Custom release API endpoints never receive `GH_TOKEN` or `GITHUB_TOKEN`.

The tool writes local configuration only. It does not call model APIs or validate API keys.
