import express from 'express';
import { z } from 'zod';
import {
  getAllPlans,
  getPlanById,
  getPlanByName,
  getUserPlan,
  assignPlanToUser,
  cancelUserPlan
} from './store.js';
import { getDb } from './db.js';
import { readUsage } from './usage.js';

const router = express.Router();

// Выбор без оплаты допустим только для активного тарифа с ценой 0. Платёжного
// шлюза нет (оплата отложена, D15). price — numeric, из pg приходит строкой;
// null/пустая строка не должны превращаться в 0.
export function isSelfServicePlan(plan) {
  if (!plan || plan.is_active !== true) return false;
  if (plan.price === null || plan.price === undefined || String(plan.price).trim() === '') return false;
  return Number(plan.price) === 0;
}

router.get('/plans', async (_req, res, next) => {
  try {
    const plans = await getAllPlans();
    res.json({ plans });
  } catch (error) {
    next(error);
  }
});

router.get('/plans/:id', async (req, res, next) => {
  try {
    const plan = await getPlanById(req.params.id);
    if (!plan) {
      return res.status(404).json({ error: 'PLAN_NOT_FOUND' });
    }
    res.json({ plan });
  } catch (error) {
    next(error);
  }
});

router.get('/user/plan', async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHENTICATED' });
    }
    const userPlan = await getUserPlan(req.user.id);
    res.json({ plan: userPlan || null });
  } catch (error) {
    next(error);
  }
});

// Использование аккаунта: только чтение, только свои деревья (см. usage.js).
router.get('/user/usage', async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHENTICATED' });
    }
    res.json({ usage: await readUsage(getDb(), req.user.id) });
  } catch (error) {
    next(error);
  }
});

const selectPlanSchema = z.object({
  planId: z.string().uuid().optional(),
  planName: z.string().optional()
}).refine(
  obj => obj.planId || obj.planName,
  'Either planId or planName is required'
);

router.post('/user/plan/select', async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHENTICATED' });
    }

    const data = selectPlanSchema.parse(req.body);

    let plan;
    if (data.planId) {
      plan = await getPlanById(data.planId);
    } else {
      plan = await getPlanByName(data.planName);
    }

    if (!plan) {
      return res.status(404).json({ error: 'PLAN_NOT_FOUND' });
    }

    // F30: сам пользователь выбирает только бесплатный активный тариф.
    if (!isSelfServicePlan(plan)) {
      return res.status(403).json({ error: 'PLAN_NOT_AVAILABLE' });
    }

    const subscription = await assignPlanToUser(req.user.id, plan.id);

    res.status(201).json({
      message: 'Plan assigned successfully',
      subscription,
      plan: plan
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return res.status(400).json({ error: 'INVALID_INPUT', details: error.flatten() });
    }
    next(error);
  }
});

router.post('/user/plan/cancel', async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ error: 'UNAUTHENTICATED' });
    }

    const currentPlan = await getUserPlan(req.user.id);
    if (!currentPlan) {
      return res.status(400).json({ error: 'NO_ACTIVE_PLAN' });
    }

    await cancelUserPlan(req.user.id, currentPlan.planId);

    res.json({ message: 'Plan cancelled successfully' });
  } catch (error) {
    next(error);
  }
});

export default router;
