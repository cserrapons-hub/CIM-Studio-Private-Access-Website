-- Existing subjects retain their original attribution. No historical coupon is issued here.
ALTER TABLE referral_signups ADD COLUMN referring_owner TEXT REFERENCES referral_owners(owner_hash);
UPDATE referral_signups SET referring_owner=owner_hash;
DROP INDEX idx_referral_signups_owner;
ALTER TABLE referral_signups DROP COLUMN owner_hash;
ALTER TABLE referral_signups RENAME COLUMN referring_owner TO owner_hash;
CREATE INDEX idx_referral_signups_owner ON referral_signups(owner_hash,status);
