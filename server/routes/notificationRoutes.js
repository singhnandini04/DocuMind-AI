// Purpose: Registers endpoints to list, read, and delete notifications.

import express from "express";
import {
  getNotifications,
  markNotificationRead,
  deleteNotification,
} from "../controllers/notificationController.js";
import { requireAuth } from "../middleware/authMiddleware.js";

const router = express.Router();
router.param("id", (req, res, next, id) => {
  if (!/^[a-f0-9]{24}$/i.test(id)) return res.status(400).json({ success: false, message: "Invalid notification ID." });
  next();
});

router.get("/", requireAuth, getNotifications);
router.patch("/:id/read", requireAuth, markNotificationRead);
router.delete("/:id", requireAuth, deleteNotification);

export default router;
