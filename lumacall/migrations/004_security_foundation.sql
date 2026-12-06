-- Additive migration. Apply to the validation branch first.
CREATE TABLE IF NOT EXISTS lc_rate_limits (
  bucket_hash text PRIMARY KEY,
  hits integer NOT NULL CHECK (hits > 0),
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS lc_rate_limits_expiry_idx ON lc_rate_limits(expires_at);
