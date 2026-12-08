# How to Find Your Supabase Service Account UUID

To apply the fix in migration `056_audit_actor_id.sql`, you need to replace the placeholder `SERVICE_ACCOUNT_UUID_HERE` with your actual Supabase service account UUID.

## Method 1: Find Existing User UUID (Easiest)

If you already have user accounts in your Supabase project, you can use one of their UUIDs.

### Option A: Using Supabase Dashboard
1. Go to: https://supabase.com/dashboard
2. Select your project
3. Navigate to **Authentication → Users**
4. Click on any user to see their UUID (it's displayed in the profile)
5. Copy that UUID and replace `SERVICE_ACCOUNT_UUID_HERE` in the migration

### Option B: Using SQL Query (if you have database access)
```sql
SELECT id, email, created_at FROM public.profiles LIMIT 5;
```
or
```sql
SELECT id, email FROM auth.users LIMIT 5;
```
Choose any UUID from the results.

## Method 2: Create a Dedicated Service Account

If you don't want to use an existing user's UUID, create a dedicated service account:

1. Go to Supabase Dashboard → Authentication → Users
2. Click **"Add User"**
3. Enter a service account email (e.g., `service-role@your-project.supabase.com`)
4. Set a password or use magic link
5. Note the UUID that's generated for this user
6. Use that UUID in the migration

## Method 3: Use the Current Admin User

If you want all unattributed system actions to be attributed to a specific admin:
1. Find the admin user's UUID (Clement Phoshoko's UUID, or whatever admin you use)
2. Use that UUID

## Applying the Migration

Once you have your UUID:

1. Open the migration file: `server/src/docs/migrations/056_audit_actor_id.sql`
2. Replace ALL occurrences of `SERVICE_ACCOUNT_UUID_HERE` with your actual UUID
3. Run the migration against your Supabase project

### Using Supabase CLI (recommended):
```bash
supabase db execute --file server/src/docs/migrations/056_audit_actor_id.sql
```

### Using Supabase SQL Editor:
1. Go to Supabase Dashboard → SQL Editor
2. Click "New query"
3. Copy the entire migration content (after replacing the UUID)
4. Run the query

### Using npx supabase (if installed):
```bash
npx supabase db execute --file server/src/docs/migrations/056_audit_actor_id.sql
```

## Verifying the Fix

After applying the migration, verify it worked:

```sql
SELECT id, actor_user_id, action, table_name, record_key, created_at
FROM public.audit_logs
WHERE action = 'UPDATE' AND table_name = 'public.user_roles'
ORDER BY created_at DESC
LIMIT 5;
```

**Before fix**: `actor_user_id` is `null` → shows "UnattributedService"

**After fix**: `actor_user_id` is your service account UUID → shows the UUID (or if you used an admin UUID, shows the admin's name in the UI)

## If You Want to Use the Config-Based Approach Instead

If you prefer the mechanism from migration `046` (where the admin API sets `app.audit_actor_id` before each operation), do this instead:

1. **Keep the original trigger logic** (don't hardcode the UUID in the trigger)
2. **Modify admin controllers** to set the config before modifying `user_roles`:
   ```javascript
   // In adminController.js, before user_roles modifications:
   await supabaseAdmin.rpc('set_audit_actor_id', { p_actor_id: req.user.id });
   -- or directly:
   await supabaseAdmin.from('config').upsert(...);  -- depends on your config table
   ```
3. **Use the original trigger** which reads `app.audit_actor_id` from config

However, the hardcoded UUID approach (above) is simpler and works immediately without changes to your application code.