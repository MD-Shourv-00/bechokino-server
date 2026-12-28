import { Router } from "express";
import type { NextFunction, Request, Response } from "express";
import { authenticate } from "../../middlewares/authenticate.js";
import { authorize } from "../../middlewares/authorize.js";
import * as categoriesController from "./categories.controller.js";

const categoriesRouter = Router();

// The public route returns only active categories. The opt-in `all=true`
// query requires the admin role, so authentication runs only for that case.
function requireAdminForAll(request: Request, response: Response, next: NextFunction): void {
  if (request.query.all !== "true") {
    next();
    return;
  }
  authenticate(request, response, (error) => {
    if (error) {
      next(error);
      return;
    }
    authorize("admin")(request, response, next);
  });
}

categoriesRouter.get("/api/categories", requireAdminForAll, categoriesController.getCategories);

export default categoriesRouter;
