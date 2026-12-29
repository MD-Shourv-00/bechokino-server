import { ApiError } from "../utils/api-error.js";
export const USER_ROLES = ["buyer", "seller", "admin"];
export function isUserRole(value) {
    return USER_ROLES.includes(value);
}
/**
 * Require the authenticated principal to hold one of the given canonical
 * roles. Must run after `authenticate`.
 */
export function authorize(...roles) {
    return (request, _response, next) => {
        const user = request.authenticatedUser;
        if (!user) {
            next(new ApiError(401, "Authentication is required."));
            return;
        }
        if (!roles.includes(user.role)) {
            next(new ApiError(403, "You do not have permission to access this resource."));
            return;
        }
        next();
    };
}
