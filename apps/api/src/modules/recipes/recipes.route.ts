import { Router } from 'express';
import { z } from 'zod';
import { idSchema } from '@jb/contracts';
import { auditMeta } from '../../lib/audit';
import { idParam, ok, parse } from '../../lib/http';
import { authorize } from '../../middlewares/authorize';
import * as recipes from './recipes.service';

/** FR-RCP: recipes with versions, estimated cost and copy. */
export const recipesRouter = Router();

recipesRouter.get('/', authorize('recipes', 'view'), async (req, res) => {
  const { data, meta } = await recipes.listRecipes(req.query);
  ok(res, data, { meta });
});

recipesRouter.get('/:id', authorize('recipes', 'view'), async (req, res) => {
  const versionId = req.query.version ? idSchema.parse(req.query.version) : undefined;
  ok(res, await recipes.getRecipe(idParam(req), req.auth!, versionId));
});

recipesRouter.post('/', authorize('recipes', 'create'), async (req, res) => {
  ok(res, await recipes.createRecipe(req.body, req.auth!, auditMeta(req)), {
    status: 201,
    message: 'Recipe saved',
  });
});

recipesRouter.put('/:id', authorize('recipes', 'edit'), async (req, res) => {
  const { recipe, newVersion } = await recipes.updateRecipe(
    idParam(req),
    req.body,
    req.auth!,
    auditMeta(req),
  );
  ok(res, recipe, {
    message: newVersion
      ? `Saved as version ${recipe.version.versionNo}; earlier productions keep their version`
      : 'Recipe saved',
  });
});

recipesRouter.post(
  '/:id/versions/:versionId/activate',
  authorize('recipes', 'edit'),
  async (req, res) => {
    const versionId = idSchema.parse(req.params.versionId);
    ok(res, await recipes.activateVersion(idParam(req), versionId, req.auth!, auditMeta(req)), {
      message: 'Version made active',
    });
  },
);

recipesRouter.patch('/:id/active', authorize('recipes', 'edit'), async (req, res) => {
  const { active } = parse(z.object({ active: z.boolean() }), req.body);
  ok(res, await recipes.setRecipeActive(idParam(req), active, req.auth!, auditMeta(req)), {
    message: active ? 'Recipe switched on' : 'Recipe switched off',
  });
});

recipesRouter.post('/:id/copy', authorize('recipes', 'create'), async (req, res) => {
  ok(res, await recipes.copyRecipe(idParam(req), req.body, req.auth!, auditMeta(req)), {
    status: 201,
    message: 'Recipe copied',
  });
});
