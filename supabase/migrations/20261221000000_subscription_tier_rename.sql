-- Subscription tiers restructured: weekly/monthly/annual -> monthly/bimonthly/semiannual
-- (new pricing: $9.99/mo, $14.99 per 2 months, $29.99 per 6 months).
-- Existing rows with the old tier ids are remapped 1:1 by former role
-- (weekly -> monthly, monthly -> bimonthly, annual -> semiannual) before the
-- constraint is tightened, so no profile loses its paid/trial status.
--
-- The old constraint must be dropped before the remap UPDATEs run, since an
-- intermediate value like 'bimonthly' would otherwise violate it.

alter table profiles drop constraint if exists profiles_subscription_tier_check;

update profiles set subscription_tier = 'bimonthly' where subscription_tier = 'monthly';
update profiles set subscription_tier = 'semiannual' where subscription_tier = 'annual';
update profiles set subscription_tier = 'monthly' where subscription_tier = 'weekly';

alter table profiles add constraint profiles_subscription_tier_check
  check (subscription_tier in ('monthly','bimonthly','semiannual','trial') or subscription_tier is null);
