# GAMLB Greek archive (1739–1959)

This pipeline imports only reviewed, source-linked JSONL records. It does not discover historical records automatically. `verified_records.jsonl` is initially empty. The SQLite file and manifest are created by the workflow. Hourly scheduled workflows run on the default branch only; this feature branch must be reviewed and merged before scheduled execution begins. GitHub Actions schedule timing may be delayed. ZIP backups are uploaded as workflow artifacts (30-day retention), with a 100 MiB upper bound. For durable off-repository backups, additional storage must be configured.

Record format: one JSON object per line. Source records require `type: source`, `id`, `title`, `archive_reference`, `verification_note`. Person records require `type: person`, `id`, `original_name`, `source_id`, `citation_detail`, `confidence` (`verified` or `probable`). Source lines must precede person lines. Never add unsupported names or facts.
