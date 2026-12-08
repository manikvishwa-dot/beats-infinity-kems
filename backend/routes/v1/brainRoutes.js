const express = require("express");

const {
    askTeam,
    listQuestions,
    updateQuestion
} = require("../../controllers/v1/brainController");

const { requireAdmin } = require("../../middleware/requireAdminAuth");

// ==========================================================
// ASK MR.BRAIN - singer help chatbot: questions he couldn't answer
// ==========================================================
//
// publicRouter mounted at /api/v1/brain
// adminRouter  mounted at /api/v1/admin
// ==========================================================

const publicRouter = express.Router();

// POST /api/v1/brain/questions
publicRouter.post("/questions", askTeam);

const adminRouter = express.Router();

// GET /api/v1/admin/brain/questions?status=Open|Answered
adminRouter.get("/brain/questions", requireAdmin, listQuestions);

// PUT /api/v1/admin/brain/questions/:id
adminRouter.put("/brain/questions/:id", requireAdmin, updateQuestion);

module.exports = {
    publicRouter,
    adminRouter
};
