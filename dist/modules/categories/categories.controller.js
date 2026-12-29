import * as categoriesService from "./categories.service.js";
function sendSuccess(response, message, data) {
    response.json({
        success: true,
        message,
        data,
    });
}
export const getCategories = async (request, response) => {
    const all = request.query.all === "true";
    const data = all
        ? await categoriesService.listAllCategories()
        : await categoriesService.listActiveCategories();
    sendSuccess(response, "Categories loaded.", data);
};
