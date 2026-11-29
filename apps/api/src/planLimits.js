export class PlanLimitError extends Error {
  constructor(resource, limit, current) {
    super('PLAN_LIMIT_REACHED');
    this.status = 403;
    this.code = 'PLAN_LIMIT_REACHED';
    this.resource = resource;
    this.limit = limit;
    this.current = current;
  }
}

export function checkPlanLimit(plan, usage, resource, additional = 1) {
  if (!plan) return null;
  const limitKey = resource === 'trees' ? 'max_trees' : 'max_people';
  const usageKey = resource === 'trees' ? 'trees' : 'persons';
  const limit = plan[limitKey];
  if (limit === null || limit === undefined) return null;
  const numericLimit = Number(limit);
  if (!Number.isFinite(numericLimit) || numericLimit < 0) return null;
  const current = Number(usage?.[usageKey]) || 0;
  if (current + Math.max(0, Number(additional) || 0) <= numericLimit) return null;
  return { resource, limit: numericLimit, current };
}

export async function assertPlanLimit(db, userId, resource, additional = 1) {
  await db.query('select pg_advisory_xact_lock(hashtext($1))', [userId]);
  const planResult = await db.query(`
    select p.max_trees, p.max_people
      from user_plans up
      join plans p on p.id=up.plan_id
     where up.user_id=$1 and up.status='active'
     order by up.started_at desc
     limit 1
  `, [userId]);
  const plan = planResult.rows[0];
  if (!plan) return;

  const usageSql = resource === 'trees'
    ? 'select count(*)::int as current from trees where owner_id=$1'
    : `select count(*)::int as current
         from persons p
         join trees t on t.id=p.tree_id
        where t.owner_id=$1 and p.deleted_at is null`;
  const usageResult = await db.query(usageSql, [userId]);
  const usage = resource === 'trees'
    ? { trees: usageResult.rows[0]?.current || 0 }
    : { persons: usageResult.rows[0]?.current || 0 };
  const result = checkPlanLimit(plan, usage, resource, additional);
  if (result) throw new PlanLimitError(result.resource, result.limit, result.current);
}
