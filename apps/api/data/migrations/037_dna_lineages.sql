-- Laboratory-reported lineage results; no classifier is implied.
-- Existing rows are not reclassified or backfilled without a separate data operation.
alter table documents add column if not exists is_dna boolean not null default false;
alter table documents add column if not exists dna_owner_id uuid;
alter table documents add column if not exists dna_removed_at timestamptz;
alter table dna_profiles add column if not exists deleted_at timestamptz;
-- Additive only. Database application needs separate approval.
alter table dna_profiles add column if not exists mt_haplogroup text;
alter table dna_profiles add column if not exists mt_haplogroup_source text;
alter table dna_profiles add column if not exists y_haplogroup_source text;
alter table dna_profiles add column if not exists raw_mt_snp_count int;
alter table dna_profiles add column if not exists raw_mt_called_count int;
alter table dna_profiles add column if not exists raw_genome_build text;
alter table dna_profiles add column if not exists raw_error_code text;
alter table dna_matches add column if not exists algorithm_version int;
alter table dna_matches add column if not exists source_document_id uuid;
alter table dna_matches add column if not exists matched_source_document_id uuid;
create table if not exists dna_lineage_consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references dna_profiles(id) on delete cascade,
  kind text not null check (kind in ('y', 'mt')),
  user_id uuid references users(id) on delete set null,
  consent_version text not null,
  given_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  check (withdrawn_at is null or withdrawn_at >= given_at)
);
create unique index if not exists uq_dna_lineage_consent_active on dna_lineage_consents(profile_id, kind) where withdrawn_at is null;
