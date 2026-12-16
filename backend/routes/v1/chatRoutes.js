const express = require("express");

const {
    listRooms,
    unreadTotal,
    getMessages,
    postMessage,
    photoSignature,
    openDm,
    setBlock,
    vote,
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
publicRouter.post("/rooms/:room/photo-signature", photoSignature);
publicRouter.post("/dms", openDm);
publicRouter.post("/blocks", setBlock);
publicRouter.post("/messages/:id/vote", vote);

const adminRouter = express.Router();

adminRouter.get("/chat/rooms", requireAdmin, listRooms);
adminRouter.get("/chat/rooms/:room/messages", requireAdmin, getMessages);
adminRouter.post("/chat/rooms/:room/messages", requireAdmin, postMessage);
adminRouter.post("/chat/rooms/:room/photo-signature", requireAdmin, photoSignature);
adminRouter.post("/chat/dms", requireAdmin, openDm);
adminRouter.post("/chat/messages/:id/vote", requireAdmin, vote);
adminRouter.put("/chat/messages/:id", requireAdmin, moderateMessage);
adminRouter.post("/chat/rooms/:room/mute", requireAdmin, muteSinger);

module.exports = {
    publicRouter,
    adminRouter
};
