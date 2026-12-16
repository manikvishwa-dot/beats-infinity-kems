const express = require("express");

const {
    listRooms,
    unreadTotal,
    getMessages,
    postMessage,
    moderateMessage,
    muteSinger
} = require("../../controllers/v1/chatController");

const { requireAdmin } = require("../../middleware/requireAdminAuth");

// ==========================================================
// CHAT ROOMS
// ==========================================================
//
// publicRouter mounted at /api/v1/chat   (singers - singer_id pattern)
// adminRouter  mounted at /api/v1/admin  (admins - admin login)
// ==========================================================

const publicRouter = express.Router();

publicRouter.get("/rooms", listRooms);
publicRouter.get("/unread", unreadTotal);
publicRouter.get("/rooms/:room/messages", getMessages);
publicRouter.post("/rooms/:room/messages", postMessage);

const adminRouter = express.Router();

adminRouter.get("/chat/rooms", requireAdmin, listRooms);
adminRouter.get("/chat/rooms/:room/messages", requireAdmin, getMessages);
adminRouter.post("/chat/rooms/:room/messages", requireAdmin, postMessage);
adminRouter.put("/chat/messages/:id", requireAdmin, moderateMessage);
adminRouter.post("/chat/rooms/:room/mute", requireAdmin, muteSinger);

module.exports = {
    publicRouter,
    adminRouter
};
